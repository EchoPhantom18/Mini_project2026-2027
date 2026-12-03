"""
backend/test_sos.py - Automated Test Suite for Citizen SOS Urgency Triage & Prioritization.
Smart India Hackathon (Team Enigma)

Verifies:
1. Multi-factor urgency score computation (water depth, medical, infants, elderly, zone risk).
2. Priority tier categorization (Critical, High, Moderate, Low).
3. Rescue triage queue ranking and aggregate statistics.
4. Nearest shelter resolution for evacuee transport.
5. Operational lifecycle updates (Pending -> Dispatched -> Rescued / Cancelled).
6. FastAPI endpoints: POST /sos, GET /sos/triage, GET /sos/{id}, PATCH /sos/{id}/status.
"""

import pytest
from datetime import datetime, timedelta, timezone
from fastapi.testclient import TestClient

from backend.main import app
from backend import model_service
from backend.db.session import init_db, get_db
from backend.db.models import SOSRequest
from backend.sos.triage import (
    calculate_urgency_score,
    get_priority_level,
    get_triage_queue,
    update_rescue_status
)


@pytest.fixture(scope="module", autouse=True)
def setup_services():
    """Ensure models and database are initialized."""
    model_service.ensure_loaded()
    init_db()


@pytest.fixture(scope="module")
def client():
    """Test client."""
    return TestClient(app)


@pytest.fixture(scope="module")
def db():
    """Database session fixture."""
    return next(get_db())


def test_urgency_water_depth_scaling():
    """Verify deeper water produces higher urgency scores."""
    score_submerged = calculate_urgency_score("Submerged")
    score_chest = calculate_urgency_score("Chest")
    score_waist = calculate_urgency_score("Waist")
    score_knee = calculate_urgency_score("Knee")
    score_ankle = calculate_urgency_score("Ankle")

    assert score_submerged > score_chest > score_waist > score_knee > score_ankle
    assert score_submerged >= 90.0
    assert score_ankle == 15.0


def test_urgency_vulnerability_boosters():
    """Verify medical emergency, infants, and elderly increase urgency."""
    baseline = calculate_urgency_score("Waist")  # 50.0

    with_medical = calculate_urgency_score("Waist", has_medical_emergency=True)
    with_infants = calculate_urgency_score("Waist", has_infants=True)
    with_elderly = calculate_urgency_score("Waist", has_elderly=True)
    with_all = calculate_urgency_score(
        "Waist",
        has_medical_emergency=True,
        has_infants=True,
        has_elderly=True,
        people_count=4
    )

    assert with_medical == baseline + 25.0
    assert with_infants == baseline + 15.0
    assert with_elderly == baseline + 10.0
    # Clamped to 100.0 maximum
    assert with_all <= 100.0
    assert with_all > with_medical


def test_urgency_environmental_zone_risk_booster():
    """Verify enclosing zone flood risk elevates urgency."""
    safe_zone_urgency = calculate_urgency_score("Knee", zone_risk_score=10.0)
    flooded_zone_urgency = calculate_urgency_score("Knee", zone_risk_score=85.0)

    assert flooded_zone_urgency - safe_zone_urgency == 15.0


def test_priority_tier_classification():
    """Test priority tier boundaries."""
    assert get_priority_level(95.0) == "Critical"
    assert get_priority_level(85.0) == "Critical"
    assert get_priority_level(75.0) == "High"
    assert get_priority_level(65.0) == "High"
    assert get_priority_level(50.0) == "Moderate"
    assert get_priority_level(40.0) == "Moderate"
    assert get_priority_level(25.0) == "Low"


def test_get_triage_queue_functionality(db):
    """Test triage queue returns ordered items, summary, and nearest shelters."""
    triage = get_triage_queue(db=db, district="Kamrup Metropolitan")

    assert "summary" in triage
    assert "queue" in triage
    summary = triage["summary"]
    assert summary["total_requests"] >= 5
    assert "priority_breakdown" in summary

    queue = triage["queue"]
    assert len(queue) >= 5

    # Check strict descending urgency order
    scores = [item["urgency_score"] for item in queue]
    assert scores == sorted(scores, reverse=True)

    # Check queue position numbering
    for i, item in enumerate(queue, start=1):
        assert item["queue_position"] == i
        assert "nearest_shelter" in item


def test_update_rescue_lifecycle(db):
    """Test updating SOS request across Received -> Acknowledged -> Team assigned (demo) -> En route (demo) -> Resolved."""
    # Create a clean test request so lifecycle always starts from Received
    from backend.sos.triage import generate_sos_reference_code
    req = SOSRequest(
        citizen_name="Lifecycle Test Citizen",
        phone="+91-98765-00001",
        lat=26.1554,
        lon=91.6631,
        zone_id="KAMP_0033",
        people_count=2,
        water_depth_level="Waist",
        urgency_score=55.0,
        status="Received",
        reference_code=generate_sos_reference_code(db),
        updated_by="citizen_submission",
        is_simulated=True,
    )
    db.add(req)
    db.commit()
    db.refresh(req)
    req_id = req.id

    # Invalid direct jump Received -> Resolved must be rejected
    with pytest.raises(ValueError) as exc_jump:
        update_rescue_status(
            sos_id=req_id,
            status="Resolved",
            db=db,
            updated_by="Officer A"
        )
    assert "Invalid transition" in str(exc_jump.value)

    # 1. Acknowledged
    ack = update_rescue_status(
        sos_id=req_id,
        status="Acknowledged",
        db=db,
        updated_by="Officer A",
        notes="Acknowledged by control room"
    )
    assert ack.status == "Acknowledged"
    assert ack.updated_by == "Officer A"

    # 2. Team assigned (demo)
    assigned = update_rescue_status(
        sos_id=req_id,
        status="Team assigned (demo)",
        db=db,
        updated_by="Officer A",
        assigned_team="NDRF Team Bravo - Boat 2",
        estimated_eta_min=15,
        notes="Rescue boat assigned"
    )
    assert assigned.status == "Team assigned (demo)"
    assert assigned.assigned_team == "NDRF Team Bravo - Boat 2"
    assert assigned.estimated_eta_min == 15

    # 3. En route (demo)
    en_route = update_rescue_status(
        sos_id=req_id,
        status="En route (demo)",
        db=db,
        updated_by="Officer B",
        notes="Boat underway"
    )
    assert en_route.status == "En route (demo)"

    # 4. Resolved
    resolved = update_rescue_status(
        sos_id=req_id,
        status="Resolved",
        db=db,
        updated_by="Officer B",
        notes="Citizen safely evacuated to Sarusajai"
    )
    assert resolved.status == "Resolved"
    assert len(resolved.history) >= 4

    # Terminal transition Resolved -> Acknowledged must be rejected
    with pytest.raises(ValueError) as exc_back:
        update_rescue_status(
            sos_id=req_id,
            status="Acknowledged",
            db=db,
            updated_by="Officer B"
        )
    assert "Invalid transition" in str(exc_back.value)


def test_update_rescue_invalid_status(db):
    """Test that invalid operational status raises ValueError."""
    with pytest.raises(ValueError) as excinfo:
        update_rescue_status(sos_id=1, status="InvalidStatus", db=db, updated_by="Officer A")
    assert "Invalid status" in str(excinfo.value)


def test_api_post_sos(client):
    """Test POST /sos endpoint creates distress call with reference code and Received status."""
    payload = {
        "citizen_name": "Ramen Boro",
        "phone": "+91-98640-54321",
        "lat": 26.1445,
        "lon": 91.6631,
        "people_count": 3,
        "has_elderly": True,
        "has_infants": False,
        "has_medical_emergency": True,
        "water_depth_level": "Chest",
        "notes": "Trapped on terrace with elderly grandparent",
        "is_simulated": True
    }
    response = client.post("/sos", json=payload)
    assert response.status_code == 201

    data = response.json()
    assert data["citizen_name"] == "Ramen Boro"
    assert data["status"] == "Received"
    assert data["reference_code"].startswith("JLD-")
    assert data["urgency_score"] >= 90.0  # Chest (75) + Medical (25) = 100
    assert data["is_simulated"] is True
    assert len(data["timeline"]) == 1
    assert data["timeline"][0]["to_status"] == "Received"


def test_api_get_sos_triage_dashboard(client):
    """Test GET /sos/triage endpoint returns ranked dashboard queue."""
    response = client.get("/sos/triage?district=Kamrup%20Metropolitan")
    assert response.status_code == 200

    data = response.json()
    assert "summary" in data
    assert "queue" in data
    assert data["summary"]["total_requests"] > 0
    assert len(data["queue"]) > 0

    first_item = data["queue"][0]
    assert first_item["queue_position"] == 1
    assert "priority_level" in first_item
    assert "allowed_next_statuses" in first_item


def test_api_patch_sos_status(client):
    """Test PATCH /sos/{id}/status enforces allowed transitions and persists updated_by."""
    res = client.post("/sos", json={
        "citizen_name": "Test Citizen Dispatch",
        "phone": "+91-99999-12345",
        "lat": 26.1554,
        "lon": 91.6631,
        "people_count": 1,
        "has_elderly": False,
        "has_infants": False,
        "has_medical_emergency": False,
        "water_depth_level": "Waist",
        "is_simulated": True
    })
    sos_id = res.json()["id"]

    # Invalid jump Received -> Resolved returns 400
    bad_res = client.patch(f"/sos/{sos_id}/status", json={
        "status": "Resolved",
        "updated_by": "Duty Officer",
    })
    assert bad_res.status_code == 400
    assert "Invalid transition" in bad_res.json()["detail"]

    # Valid transition Received -> Team assigned (demo)
    patch_res = client.patch(f"/sos/{sos_id}/status", json={
        "status": "Team assigned (demo)",
        "updated_by": "Duty Officer",
        "assigned_team": "SDRF Boat Unit 1",
        "estimated_eta_min": 20,
        "notes": "Demo team assigned"
    })
    assert patch_res.status_code == 200
    updated = patch_res.json()
    assert updated["status"] == "Team assigned (demo)"
    assert updated["updated_by"] == "Duty Officer"
    assert updated["assigned_team"] == "SDRF Boat Unit 1"
    assert updated["estimated_eta_min"] == 20
    assert len(updated["timeline"]) == 2


def test_api_citizen_track_reference_code(client):
    """Test GET /sos/track/{reference_code} returns timeline without PII and rejects invalid codes."""
    post_res = client.post("/sos", json={
        "citizen_name": "Private Citizen Name",
        "phone": "+91-98111-22233",
        "lat": 26.1554,
        "lon": 91.6631,
        "people_count": 2,
        "has_elderly": False,
        "has_infants": False,
        "has_medical_emergency": False,
        "water_depth_level": "Knee",
        "is_simulated": True
    })
    assert post_res.status_code == 201
    created = post_res.json()
    ref_code = created["reference_code"]
    assert ref_code.startswith("JLD-")

    # Transition in authority view
    patch_res = client.patch(f"/sos/{created['id']}/status", json={
        "status": "Acknowledged",
        "updated_by": "Duty Officer X",
    })
    assert patch_res.status_code == 200

    # Track via reference code
    track_res = client.get(f"/sos/track/{ref_code}")
    assert track_res.status_code == 200
    tracked = track_res.json()
    assert tracked["reference_code"] == ref_code
    assert tracked["status"] == "Acknowledged"
    assert len(tracked["timeline"]) == 2
    assert tracked["timeline"][1]["status"] == "Acknowledged"
    assert "phone" not in tracked
    assert "citizen_name" not in tracked
    assert tracked["demo_notice"] == "Demo status. No team is dispatched. In a real emergency, call 112."

    # Invalid / wrong reference codes must be rejected with 404
    bad1 = client.get("/sos/track/WRONG-CODE-999")
    assert bad1.status_code == 404
    bad2 = client.get(f"/sos/track/{created['id']}")
    assert bad2.status_code == 404
