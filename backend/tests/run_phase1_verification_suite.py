"""
backend/tests/run_phase1_verification_suite.py - Verification Workflow Comprehensive Test Suite.

Runs and prints actual outputs for all Phase 1 requirements:
1. Migration row preservation and default unverified check.
2. Auth rejection (401 without / with wrong X-Authority-Key).
3. Input validation (400 on empty inputs / invalid id).
4. Verify shelter #1 and audit log creation.
5. E2E Multi-Agent query execution showing changed shelter verification counts and warning.
6. Staleness test using a temporary TEST DB copy with verified_at backdated to 10 days ago.
7. Unverify shelter #1 and audit log verification.
"""

import os
import sys
import shutil
import sqlite3
from datetime import datetime, timedelta
from pathlib import Path

# Add project root to sys.path
ROOT = Path(__file__).resolve().parent.parent.parent
sys.path.insert(0, str(ROOT))

from fastapi.testclient import TestClient
from backend.main import app, compute_data_status
from backend.agents.schemas import AgentQueryRequest
from backend.agents.coordinator import run_emergency_coordinator
from backend.db.session import get_session
from backend.db.models import Shelter, VerificationLog

client = TestClient(app)
AUTHORITY_KEY = os.getenv("AUTHORITY_API_KEY", "jaldhrishti-authority-dev-secret")


def run_all_tests():
    print("=" * 80)
    print("JALDHRISHTI PHASE 1 VERIFICATION WORKFLOW SUITE")
    print(f"Timestamp: {datetime.utcnow().isoformat()}Z")
    print("=" * 80)

    # ---------------------------------------------------------
    # TEST 1: Database Migration Row Preservation & Default Unverified
    # ---------------------------------------------------------
    print("\n[TEST 1] Verifying Migration Preserved Existing Rows & Defaults Unverified...")
    session = get_session()
    shelters = session.query(Shelter).all()
    print(f"-> Total shelters found in database: {len(shelters)}")
    assert len(shelters) == 8, f"Expected 8 shelters, found {len(shelters)}"

    unverified_count = 0
    for s in shelters:
        assert s.verification_status in ["unverified", "verified", "stale"]
        if s.verification_status == "unverified":
            unverified_count += 1
            assert s.verified_at is None, f"Shelter {s.id} has non-null verified_at while unverified!"
            assert s.verified_by is None, f"Shelter {s.id} has non-null verified_by while unverified!"
    print(f"-> All {len(shelters)} shelters intact. Unverified count: {unverified_count}/{len(shelters)}")
    print("-> No fabricated or pre-verified values detected.")
    print("RESULT: PASSED")
    session.close()

    # ---------------------------------------------------------
    # TEST 2: Shared-Secret Auth Rejection (401 Unauthorized)
    # ---------------------------------------------------------
    print("\n[TEST 2] Verifying Shared-Secret Authority Auth Rejection (401)...")
    payload = {
        "verified_by": "DDMA Officer",
        "source": "Physical Site Inspection",
        "note": "Generator operational"
    }
    # Case A: Missing header
    r_no_auth = client.post("/api/verify/shelter/1", json=payload)
    print(f"-> POST /api/verify/shelter/1 without header: HTTP {r_no_auth.status_code} ({r_no_auth.json()['detail']})")
    assert r_no_auth.status_code == 401

    # Case B: Invalid header
    r_bad_auth = client.post("/api/verify/shelter/1", json=payload, headers={"X-Authority-Key": "invalid-secret-key"})
    print(f"-> POST /api/verify/shelter/1 with invalid key: HTTP {r_bad_auth.status_code} ({r_bad_auth.json()['detail']})")
    assert r_bad_auth.status_code == 401
    print("RESULT: PASSED")

    # ---------------------------------------------------------
    # TEST 3: Input Validation (400 Bad Request)
    # ---------------------------------------------------------
    print("\n[TEST 3] Verifying Input Validation...")
    # Empty verified_by
    r_empty_by = client.post("/api/verify/shelter/1", json={"verified_by": "  ", "source": "DC Office"}, headers={"X-Authority-Key": AUTHORITY_KEY})
    print(f"-> Empty verified_by: HTTP {r_empty_by.status_code} ({r_empty_by.json()['detail']})")
    assert r_empty_by.status_code == 400

    # Empty source
    r_empty_src = client.post("/api/verify/shelter/1", json={"verified_by": "Officer", "source": "  "}, headers={"X-Authority-Key": AUTHORITY_KEY})
    print(f"-> Empty source: HTTP {r_empty_src.status_code} ({r_empty_src.json()['detail']})")
    assert r_empty_src.status_code == 400

    # Non-integer shelter ID
    r_bad_id = client.post("/api/verify/shelter/abc", json={"verified_by": "Officer", "source": "DC Office"}, headers={"X-Authority-Key": AUTHORITY_KEY})
    print(f"-> Non-integer shelter id 'abc': HTTP {r_bad_id.status_code} ({r_bad_id.json()['detail']})")
    assert r_bad_id.status_code == 400

    # Non-existent shelter ID
    r_not_found = client.post("/api/verify/shelter/99999", json={"verified_by": "Officer", "source": "DC Office"}, headers={"X-Authority-Key": AUTHORITY_KEY})
    print(f"-> Non-existent shelter id 99999: HTTP {r_not_found.status_code} ({r_not_found.json()['detail']})")
    assert r_not_found.status_code == 404
    print("RESULT: PASSED")

    # ---------------------------------------------------------
    # TEST 4: Shelter Verification & Audit Log Creation
    # ---------------------------------------------------------
    print("\n[TEST 4] Verifying Shelter #1 via Authority Endpoint...")
    verify_payload = {
        "verified_by": "Inspector Baruah (DDMA Kamrup)",
        "source": "Physical Site Inspection & Ground Survey",
        "note": "Backup diesel generator active, 55m SRTM elevation confirmed dry"
    }
    r_verify = client.post("/api/verify/shelter/1", json=verify_payload, headers={"X-Authority-Key": AUTHORITY_KEY})
    assert r_verify.status_code == 200
    v_data = r_verify.json()
    print(f"-> Verify Response: {v_data['message']}")
    print(f"-> Shelter #1 Data Status: {v_data['entity']['data_status']}")
    print(f"-> Shelter #1 Verified By: {v_data['entity']['verified_by']}")
    print(f"-> Shelter #1 Verified At: {v_data['entity']['verified_at']}")

    # Check Summary Endpoint
    r_sum = client.get("/api/verification/summary?district=Kamrup Metropolitan")
    assert r_sum.status_code == 200
    sum_data = r_sum.json()
    print(f"-> Verification Summary: Total={sum_data['total']}, Verified={sum_data['verified']}, Stale={sum_data['stale']}, Unverified={sum_data['unverified']}")
    assert sum_data["verified"] == 1
    assert sum_data["unverified"] == 7

    # Check Audit Log
    r_hist = client.get("/api/verification/history/shelter/1")
    assert r_hist.status_code == 200
    hist = r_hist.json()
    print(f"-> Audit Log Entries for Shelter #1: {len(hist)} entry(ies)")
    print(f"   Latest: Action='{hist[0]['action']}', By='{hist[0]['by']}', Source='{hist[0]['source']}'")
    assert hist[0]["action"] == "verify"
    assert hist[0]["by"] == "Inspector Baruah (DDMA Kamrup)"
    print("RESULT: PASSED")

    # ---------------------------------------------------------
    # TEST 5: E2E Multi-Agent Query Showing Changed Report
    # ---------------------------------------------------------
    print("\n[TEST 5] Running E2E Multi-Agent Query with 1 Verified Shelter...")
    req = AgentQueryRequest(
        query="Analyse high-risk zones in Kamrup Metropolitan and prepare an evacuation planning report."
    )
    agent_resp = run_emergency_coordinator(req)
    print(f"-> Agents Invoked: {agent_resp.agents_invoked}")
    
    # Inspect Evacuation Plan Shelter Audit
    evac_audit = agent_resp.evacuation_plan["shelter_audit"]
    v_counts = evac_audit["verification_counts"]
    print(f"-> Multi-Agent Shelter Audit DB Counts:")
    print(f"   - Listed: {v_counts['listed']}")
    print(f"   - Verified (fresh): {v_counts['verified']}")
    print(f"   - Stale: {v_counts['stale']}")
    print(f"   - Unverified: {v_counts['unverified']}")
    assert v_counts["verified"] == 1
    assert v_counts["unverified"] == 7

    # Inspect Changed Limitations & Warnings
    print(f"-> Agent Limitations & Warnings Generated ({len(agent_resp.limitations_and_warnings)} items):")
    shelter_warnings = [w for w in agent_resp.limitations_and_warnings if "SHELTER" in w]
    for sw in shelter_warnings:
        print(f"   * {sw}")
    assert any("7 unverified" in sw for sw in shelter_warnings), "Expected warning to report 7 unverified shelters!"
    print("RESULT: PASSED")

    # ---------------------------------------------------------
    # TEST 6: Staleness Test in TEST DB Copy
    # ---------------------------------------------------------
    print("\n[TEST 6] Testing Staleness Logic in TEST DB Copy (verified_at = 10 days ago)...")
    live_db_path = ROOT / "data" / "jaldhrishti.db"
    test_db_path = ROOT / "data" / "test_staleness_copy.db"

    try:
        shutil.copyfile(live_db_path, test_db_path)
        # Directly backdate verified_at to 10 days ago in test db
        ten_days_ago = (datetime.utcnow() - timedelta(days=10)).strftime("%Y-%m-%d %H:%M:%S")
        conn = sqlite3.connect(test_db_path)
        cursor = conn.cursor()
        cursor.execute("UPDATE shelters SET verified_at = ? WHERE id = 1", (ten_days_ago,))
        conn.commit()
        
        # Query back
        cursor.execute("SELECT id, name, verification_status, verified_at FROM shelters WHERE id = 1")
        row = cursor.fetchone()
        conn.close()

        print(f"-> Test DB Shelter #1: Name='{row[1]}', Status='{row[2]}', Backdated verified_at='{row[3]}'")
        
        # Test staleness function with 7-day threshold
        backdated_dt = datetime.strptime(row[3], "%Y-%m-%d %H:%M:%S")
        status_with_7d_thresh = compute_data_status(row[2], backdated_dt, stale_days=7)
        print(f"-> Staleness computed at read time (STALE_AFTER_DAYS=7): '{status_with_7d_thresh}'")
        assert status_with_7d_thresh == "stale", f"Expected 'stale', got '{status_with_7d_thresh}'"

        status_with_14d_thresh = compute_data_status(row[2], backdated_dt, stale_days=14)
        print(f"-> Staleness computed with 14-day threshold: '{status_with_14d_thresh}'")
        assert status_with_14d_thresh == "verified"
        print("RESULT: PASSED (Staleness dynamically computed at read time without modifying database status)")
    finally:
        if test_db_path.exists():
            test_db_path.unlink()
            print("-> Test DB copy cleaned up successfully.")

    # ---------------------------------------------------------
    # TEST 7: Revocation (Unverify) Lifecycle & Clean State
    # ---------------------------------------------------------
    print("\n[TEST 7] Revoking Verification for Shelter #1 (Full Audit Cycle)...")
    unv_payload = {
        "by": "DDMA Lead Operator",
        "note": "Standard test cycle cleanup; reset facility to unverified"
    }
    r_unv = client.post("/api/unverify/shelter/1", json=unv_payload, headers={"X-Authority-Key": AUTHORITY_KEY})
    assert r_unv.status_code == 200
    unv_data = r_unv.json()
    print(f"-> Unverify Response: {unv_data['message']}")
    print(f"-> Shelter #1 Data Status: {unv_data['entity']['data_status']}")
    assert unv_data["entity"]["data_status"] == "unverified"
    assert unv_data["entity"]["verification_status"] == "unverified"
    assert unv_data["entity"]["verified_by"] is None

    # Check Audit Log has unverify record
    r_hist_final = client.get("/api/verification/history/shelter/1")
    final_hist = r_hist_final.json()
    print(f"-> Total audit log entries for Shelter #1: {len(final_hist)}")
    print(f"   Latest: Action='{final_hist[0]['action']}', By='{final_hist[0]['by']}', Note='{final_hist[0]['note']}'")
    assert final_hist[0]["action"] == "unverify"

    # Final summary check
    r_final_sum = client.get("/api/verification/summary?district=Kamrup Metropolitan")
    final_sum = r_final_sum.json()
    print(f"-> Final Database Summary: Verified={final_sum['verified']}, Unverified={final_sum['unverified']}, Total={final_sum['total']}")
    assert final_sum["verified"] == 0
    assert final_sum["unverified"] == 8
    print("RESULT: PASSED")

    print("\n" + "=" * 80)
    print("ALL PHASE 1 TESTS PASSED SUCCESSFULLY (7/7)")
    print("=" * 80)


if __name__ == "__main__":
    run_all_tests()
