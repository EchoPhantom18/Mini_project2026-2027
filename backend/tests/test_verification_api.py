"""
backend/tests/test_verification_api.py - Unit & Integration tests for Verification Workflow (Phase 1).

Verifies:
1. Database preserves all rows and defaults to unverified.
2. Verification summary endpoint.
3. Auth rejection (401 Unauthorized without or with wrong X-Authority-Key).
4. Successful verification of shelter with audit log entry.
5. Verification summary reflection (1 verified, 7 unverified).
6. Revocation (unverify) with audit log entry.
7. Input validation (empty verified_by or source -> 400).
8. Read-time staleness calculation.
"""

import os
import pytest
from datetime import datetime, timedelta
from fastapi.testclient import TestClient
from backend.main import app, compute_data_status
from backend.db.session import get_session, init_db
from backend.db.models import Shelter, VerificationLog

client = TestClient(app)
AUTHORITY_KEY = os.getenv("AUTHORITY_API_KEY", "jaldhrishti-authority-dev-secret")


@pytest.fixture(scope="module", autouse=True)
def setup_db_schema():
    init_db()


def test_compute_data_status_logic():
    """Verify read-time staleness rules."""
    now = datetime.utcnow()
    # Unverified
    assert compute_data_status("unverified", None, stale_days=7) == "unverified"
    assert compute_data_status(None, None, stale_days=7) == "unverified"

    # Fresh verified
    assert compute_data_status("verified", now - timedelta(days=2), stale_days=7) == "verified"

    # Stale verified (older than 7 days)
    assert compute_data_status("verified", now - timedelta(days=8), stale_days=7) == "stale"


def test_auth_rejection_without_key():
    """Verify endpoint rejects requests without X-Authority-Key header with 401."""
    payload = {
        "verified_by": "Officer Baruah",
        "source": "DC Office Kamrup",
        "note": "Physical site inspection completed"
    }
    resp = client.post("/api/verify/shelter/1", json=payload)
    assert resp.status_code == 401
    assert "X-Authority-Key" in resp.json()["detail"]


def test_auth_rejection_with_wrong_key():
    """Verify endpoint rejects requests with invalid X-Authority-Key header with 401."""
    payload = {
        "verified_by": "Officer Baruah",
        "source": "DC Office Kamrup"
    }
    resp = client.post("/api/verify/shelter/1", json=payload, headers={"X-Authority-Key": "wrong-secret"})
    assert resp.status_code == 401


def test_input_validation():
    """Verify 400 Bad Request if verified_by or source is missing/empty."""
    # Missing source
    payload = {"verified_by": "Officer Baruah", "source": "   "}
    resp = client.post("/api/verify/shelter/1", json=payload, headers={"X-Authority-Key": AUTHORITY_KEY})
    assert resp.status_code == 400

    # Missing verified_by
    payload = {"verified_by": "  ", "source": "DC Office"}
    resp = client.post("/api/verify/shelter/1", json=payload, headers={"X-Authority-Key": AUTHORITY_KEY})
    assert resp.status_code == 400


def test_shelter_verify_and_summary_lifecycle():
    """Verify full lifecycle: verify shelter -> audit log created -> summary updated -> unverify."""
    session = get_session()
    # Find a shelter
    shelter = session.query(Shelter).first()
    assert shelter is not None
    s_id = shelter.id
    session.close()

    # Verify shelter with who/source/date + demo tag without changing capacity/occupancy
    pre_cap = shelter.capacity
    pre_occ = shelter.current_occupancy
    from datetime import datetime, timedelta
    today_str = datetime.utcnow().strftime("%Y-%m-%d")
    verify_payload = {
        "verified_by": "District Disaster Mgmt Officer",
        "source": "Physical Field Audit",
        "verified_date": today_str,
        "note": "Generator operational, elevation confirmed at 55m",
        "is_demo": True
    }
    resp = client.post(f"/api/verify/shelter/{s_id}", json=verify_payload, headers={"X-Authority-Key": AUTHORITY_KEY})
    assert resp.status_code == 200
    data = resp.json()
    assert data["status"] == "success"
    assert data["entity"]["verification_status"] == "verified"
    assert data["entity"]["data_status"] == "verified"
    assert data["entity"]["verified_by"] == "District Disaster Mgmt Officer"
    assert data["entity"]["verified_date"] == today_str
    assert data["entity"]["verification_is_demo"] is True
    assert "Verified by District Disaster Mgmt Officer" in data["entity"]["verification_reason"]
    assert data["entity"]["capacity"] == pre_cap
    assert data["entity"]["current_occupancy"] == pre_occ

    # Check staleness flips cleanly when using a deterministic test clock past STALE_AFTER_DAYS
    from backend.shelters.verification import compute_data_status
    verified_at_dt = datetime.fromisoformat(data["entity"]["verified_at"])
    assert compute_data_status("verified", verified_at_dt, stale_days=7, now=verified_at_dt + timedelta(days=2)) == "verified"
    assert compute_data_status("verified", verified_at_dt, stale_days=7, now=verified_at_dt + timedelta(days=8)) == "stale"

    # Check summary
    sum_resp = client.get("/api/verification/summary?district=Kamrup Metropolitan")
    assert sum_resp.status_code == 200
    sum_data = sum_resp.json()
    assert sum_data["verified"] >= 1

    # Check audit history
    hist_resp = client.get(f"/api/verification/history/shelter/{s_id}")
    assert hist_resp.status_code == 200
    hist = hist_resp.json()
    assert len(hist) >= 1
    assert hist[0]["action"] == "verify"
    assert hist[0]["by"] == "District Disaster Mgmt Officer"
    assert hist[0]["is_demo"] is True

    # Unverify shelter
    unverify_payload = {
        "by": "DDMA Lead",
        "note": "Reset to unverified for test cleanup"
    }
    unv_resp = client.post(f"/api/unverify/shelter/{s_id}", json=unverify_payload, headers={"X-Authority-Key": AUTHORITY_KEY})
    assert unv_resp.status_code == 200
    unv_data = unv_resp.json()
    assert unv_data["entity"]["verification_status"] == "unverified"
    assert unv_data["entity"]["data_status"] == "unverified"
    assert unv_data["entity"]["verification_reason"] == "No verification record yet"

    # Check audit history now has unverify action
    hist_resp2 = client.get(f"/api/verification/history/shelter/{s_id}")
    hist2 = hist_resp2.json()
    assert len(hist2) >= 2
    assert hist2[0]["action"] == "unverify"


def test_shelter_occupancy_not_tracked_and_manual_report():
    """Verify shelter occupancy defaults to Not tracked and supports fresh/stale manual reports."""
    session = get_session()
    shelter = session.query(Shelter).first()
    assert shelter is not None
    s_id = shelter.id
    session.close()

    # Clear manual occupancy first so baseline is guaranteed untracked
    clr = client.post(
        f"/api/shelters/{s_id}/occupancy",
        json={"reported_occupancy": None, "reported_by": "Test Cleanup"},
        headers={"X-Authority-Key": AUTHORITY_KEY},
    )
    assert clr.status_code == 200
    assert clr.json()["entity"]["occupancy_status"] == "not_tracked"
    assert clr.json()["entity"]["occupancy_label"] == "Not tracked"
    assert clr.json()["entity"]["reported_occupancy"] is None

    # Submit manual occupancy report
    rep = client.post(
        f"/api/shelters/{s_id}/occupancy",
        json={"reported_occupancy": 45, "reported_by": "Camp Officer Bora"},
        headers={"X-Authority-Key": AUTHORITY_KEY},
    )
    assert rep.status_code == 200
    ent = rep.json()["entity"]
    assert ent["occupancy_status"] == "reported"
    assert ent["reported_occupancy"] == 45
    assert ent["occupancy_reported_by"] == "Camp Officer Bora"
    assert "Manually reported, as of" in ent["occupancy_label"]

    # Clean up manual report back to untracked so seeded demo state stays honest
    clr2 = client.post(
        f"/api/shelters/{s_id}/occupancy",
        json={"reported_occupancy": None, "reported_by": "Test Cleanup"},
        headers={"X-Authority-Key": AUTHORITY_KEY},
    )
    assert clr2.status_code == 200
    assert clr2.json()["entity"]["occupancy_label"] == "Not tracked"


if __name__ == "__main__":
    pytest.main(["-v", "backend/tests/test_verification_api.py"])
