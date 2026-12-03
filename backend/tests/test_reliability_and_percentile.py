"""
backend/tests/test_reliability_and_percentile.py - Automated Test Suite for Phase 2:
Reliability Badges, Percentile Ranks, and Urban Waterlogging Guardrails.

Verifies:
1. Zone API (/zones) exposes reliability_label, reliability_basis, and percentile_rank in GeoJSON properties.
2. Single zone API (/zones/{zone_id}) exposes reliability_label, reliability_basis, and percentile_rank.
3. Reliability threshold classification: High (>=0.75), Moderate (>=0.65), Low (<0.65), Not available.
4. Fold mapping verification: Kamrup Metropolitan shares Fold 4 (AUC 0.6054, weakest fold) with Barpeta.
5. Multi-Agent AI system incorporates percentile rank, reliability tier, and Kamrup urban waterlogging limitation.
6. Scientific guardrail: Risk score is never called a probability.
"""

import pytest
from fastapi.testclient import TestClient
from backend.main import app
from ml.reliability_config import (
    classify_reliability_score,
    get_district_reliability,
    RELIABILITY_THRESHOLDS,
    KAMRUP_URBAN_LIMITATION
)
from backend.agents.schemas import AgentQueryRequest
from backend.agents.coordinator import run_emergency_coordinator

client = TestClient(app)


def test_reliability_classification_logic():
    """Verify threshold boundary classification."""
    assert classify_reliability_score(0.85) == "High"
    assert classify_reliability_score(0.75) == "High"
    assert classify_reliability_score(0.7499) == "Moderate"
    assert classify_reliability_score(0.65) == "Moderate"
    assert classify_reliability_score(0.6499) == "Low"
    assert classify_reliability_score(0.40) == "Low"
    assert classify_reliability_score(None) == "Not available"


def test_district_reliability_lookup_and_fold_sharing():
    """Verify DB-stored district metrics and GroupKFold reliability (Kamrup must NOT be High)."""
    # Kamrup Metropolitan shares Fold 4 (AUC 0.6054) -> Low (never High)
    km_rel = get_district_reliability("Kamrup Metropolitan")
    assert km_rel["reliability_label"] == "Low"
    assert km_rel["reliability_label"] != "High"
    assert km_rel["reliability_basis"] == "fold-level (shared with: Barpeta)"
    assert km_rel["metric_value"] == 0.6054
    assert km_rel["pr_auc"] is not None
    assert km_rel["threshold"] == 0.5
    assert km_rel["base_rate"] is not None
    assert km_rel["predicted_positive_count"] is not None
    assert km_rel["fold_context"]["fold"] == 4
    assert km_rel["fold_context"]["fold_auc"] == 0.6054
    assert km_rel["fold_context"]["shared_with"] == ["Barpeta"]
    assert km_rel["fold_context"]["is_weakest_fold"] is True
    assert "URBAN WATERLOGGING LIMITATION" in km_rel["limitation_note"]

    # Unknown district with missing metrics -> Not available
    unknown = get_district_reliability("NonExistentDistrict")
    assert unknown["reliability_label"] == "Not available"
    assert unknown["reliability_basis"] == "none"
    assert unknown["metric_value"] is None


def test_zones_api_reliability_and_percentile():
    """Verify GET /zones includes reliability_label, reliability_basis, and percentile_rank."""
    resp = client.get("/zones?district=Kamrup Metropolitan")
    assert resp.status_code == 200
    data = resp.json()

    assert data["type"] == "FeatureCollection"
    assert len(data["features"]) == 904

    # Check summary
    summary = data["summary"]
    assert "reliability" in summary
    assert summary["reliability"]["reliability_label"] == "Low"
    assert summary["reliability"]["reliability_label"] != "High"
    assert summary["reliability"]["reliability_basis"] == "fold-level (shared with: Barpeta)"
    assert "urban_waterlogging_limitation" in summary
    assert "Fold 4" in summary["urban_waterlogging_limitation"]

    # Check features
    sample_feature = data["features"][0]
    props = sample_feature["properties"]
    assert "risk_score" in props
    assert "reliability_label" in props
    assert "reliability_basis" in props
    assert "percentile_rank" in props

    assert props["reliability_label"] == "Low"
    assert props["reliability_basis"] == "fold-level (shared with: Barpeta)"
    assert 0.0 <= props["percentile_rank"] <= 100.0

    # Verify percentile rank distribution across all 904 zones
    pct_ranks = [f["properties"]["percentile_rank"] for f in data["features"]]
    assert min(pct_ranks) >= 0.0
    assert max(pct_ranks) <= 100.0
    # There should be spread across percentiles
    assert max(pct_ranks) > 90.0
    assert min(pct_ranks) < 20.0


def test_single_zone_api_reliability_and_percentile():
    """Verify GET /zones/{zone_id} includes reliability and percentile."""
    resp = client.get("/zones/KAMP_0001")
    assert resp.status_code == 200
    data = resp.json()

    assert data["zone_id"] == "KAMP_0001"
    assert data["reliability_label"] == "Low"
    assert data["reliability_label"] != "High"
    assert data["reliability_basis"] == "fold-level (shared with: Barpeta)"
    assert data["percentile_rank"] is not None
    assert 0.0 <= data["percentile_rank"] <= 100.0
    assert "urban_waterlogging_limitation" in data
    assert "Fold 4" in data["urban_waterlogging_limitation"]


def test_agent_decision_report_incorporates_reliability_and_limitations():
    """Verify Multi-Agent AI system incorporates percentile rank and urban waterlogging limitation."""
    req = AgentQueryRequest(
        query="Analyse high-risk zones in Kamrup Metropolitan and prepare an evacuation planning report."
    )
    result = run_emergency_coordinator(req)
    assert result.status == "completed"

    # Check risk analysis SHAP explanation
    shap_reports = result.risk_analysis["shap_explanations"]
    assert len(shap_reports) > 0
    sh0 = shap_reports[0]
    assert "reliability_label" in sh0
    assert "percentile_rank" in sh0
    assert "reliability_basis" in sh0

    # Check that Kamrup urban drainage limitation is present in limitations and warnings
    all_warnings = " ".join(result.limitations_and_warnings)
    assert "URBAN WATERLOGGING LIMITATION" in all_warnings
    assert "Fold 4" in all_warnings
    assert "0.6054" in all_warnings

    # Guardrail check: NEVER call risk score a flood probability
    assert "GUARDRAIL: Risk scores indicate susceptibility, NOT deterministic flood probability" in all_warnings


if __name__ == "__main__":
    pytest.main(["-v", "backend/tests/test_reliability_and_percentile.py"])
