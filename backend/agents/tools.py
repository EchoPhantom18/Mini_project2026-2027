"""
backend/agents/tools.py - Reusable operational tools for specialist agents.
Directly interfaces with existing models, databases, routing, and SHAP explainability.
"""
import time
import os
from datetime import datetime, timedelta
from typing import Dict, Any, List, Optional, Tuple
import httpx
import pandas as pd
import numpy as np
import shap

from backend import model_service
from backend.db.session import get_session
from backend.db.models import Shelter, SOSRequest
from backend.shelters.recommender import recommend_shelters
from backend.routing.router import find_safe_route
from backend.sos.triage import get_triage_queue
from backend.simulation.simulator import run_flood_simulation, SIMULATION_PRESETS
from backend.agents.schemas import ToolResult
from backend.agents.guardrails import (
    MANDATORY_REVIEW_LABEL,
    MANDATORY_SCENARIO_LABEL,
    MANDATORY_TRANSLATION_LABEL,
    UNVERIFIED_SHELTER_NOTICE,
    TRANSLATION_UNAVAILABLE_MSG,
    check_banned_phrases,
    check_number_traceability,
    extract_numbers_from_obj,
    validate_alert_draft,
)
from ml.config import FEATURE_COLUMNS

# Global cache for SHAP explainer to prevent redundant recalculation
_SHAP_EXPLAINER: Optional[shap.TreeExplainer] = None


def get_shap_explainer() -> shap.TreeExplainer:
    """Lazily initializes and caches the SHAP TreeExplainer for the Random Forest model."""
    global _SHAP_EXPLAINER
    if _SHAP_EXPLAINER is None:
        model_service.ensure_loaded()
        payload = model_service._MODEL_PAYLOAD
        model = payload["model"]
        # Extract base Random Forest from CalibratedClassifierCV
        if hasattr(model, "calibrated_classifiers_") and len(model.calibrated_classifiers_) > 0:
            base_rf = model.calibrated_classifiers_[0].estimator
        elif hasattr(model, "estimator"):
            base_rf = model.estimator
        else:
            base_rf = model
        _SHAP_EXPLAINER = shap.TreeExplainer(base_rf)
    return _SHAP_EXPLAINER


def tool_evaluate_district_flood_risk(
    district: str = "Kamrup Metropolitan",
    rain_7d: Optional[float] = None,
    rain_15d: Optional[float] = None,
    rain_30d: Optional[float] = None,
    simulated: bool = False
) -> Dict[str, Any]:
    """
    Evaluates all 1km grid zones in a district using the calibrated ML model.
    Returns aggregated risk counts, percentages, and top critical hotspots.
    """
    start_time = time.time()
    model_service.ensure_loaded()

    zones_geojson = model_service.get_zones_with_risk(
        district=district,
        rain_7d=rain_7d,
        rain_15d=rain_15d,
        rain_30d=rain_30d,
        simulated=simulated
    )

    features = zones_geojson.get("features", [])
    total_zones = len(features)

    critical_zones = []
    high_zones = []
    moderate_zones = []
    safe_zones = []

    for f in features:
        props = f.get("properties", {})
        score = props.get("risk_score", 0.0)
        level = props.get("risk_level", "Safe")

        zone_info = {
            "zone_id": props.get("zone_id"),
            "risk_score": score,
            "risk_level": level,
            "percentile_rank": props.get("percentile_rank"),
            "reliability_label": props.get("reliability_label", "Not available"),
            "reliability_basis": props.get("reliability_basis", "none"),
            "elevation_mean": props.get("elevation_mean"),
            "dist_to_river_m": props.get("dist_to_river_m"),
            "centroid_lat": props.get("centroid_lat"),
            "centroid_lon": props.get("centroid_lon")
        }

        if level == "Critical":
            critical_zones.append(zone_info)
        elif level == "High":
            high_zones.append(zone_info)
        elif level == "Moderate":
            moderate_zones.append(zone_info)
        else:
            safe_zones.append(zone_info)

    # Sort descending by risk score
    critical_zones.sort(key=lambda x: x["risk_score"], reverse=True)
    high_zones.sort(key=lambda x: x["risk_score"], reverse=True)

    elapsed_ms = round((time.time() - start_time) * 1000, 2)
    summary_obj = zones_geojson.get("summary", {})

    return {
        "district": district,
        "total_zones_evaluated": total_zones,
        "district_reliability": summary_obj.get("reliability", {}),
        "urban_waterlogging_limitation": summary_obj.get("urban_waterlogging_limitation"),
        "risk_breakdown": {
            "critical_count": len(critical_zones),
            "high_count": len(high_zones),
            "moderate_count": len(moderate_zones),
            "safe_count": len(safe_zones)
        },
        "critical_percentage": round((len(critical_zones) / max(total_zones, 1)) * 100, 1),
        "high_or_critical_total": len(critical_zones) + len(high_zones),
        "top_critical_zones": critical_zones[:6],
        "top_high_zones": high_zones[:4],
        "rainfall_scenario": {
            "rain_7d_mm": rain_7d or 65.0,
            "rain_15d_mm": rain_15d or 145.0,
            "rain_30d_mm": rain_30d or 280.0,
            "is_simulated": simulated
        },
        "execution_ms": elapsed_ms,
        "data_source": "SRTM DEM (NASA) + HydroRIVERS + ML Random Forest Model"
    }


def tool_explain_zone_risk_shap(
    zone_id: str,
    district: str = "Kamrup Metropolitan",
    rain_7d: Optional[float] = None,
    rain_15d: Optional[float] = None,
    rain_30d: Optional[float] = None
) -> Dict[str, Any]:
    """
    Computes local SHAP (SHapley Additive exPlanations) for a specific 1km grid zone.
    Quantifies exact feature contributions toward elevated flood susceptibility.
    """
    start_time = time.time()
    model_service.ensure_loaded()
    df = model_service._STATIC_FEATURES_DF

    matching = df[df["zone_id"] == zone_id]
    if matching.empty:
        return {
            "zone_id": zone_id,
            "error": f"Zone {zone_id} not found in static features catalog.",
            "status": "failed"
        }

    row = matching.iloc[0].to_dict()

    r7 = rain_7d if rain_7d is not None else 65.0
    r15 = rain_15d if rain_15d is not None else 145.0
    r30 = rain_30d if rain_30d is not None else 280.0

    eval_row = {
        "elevation_mean": float(row["elevation_mean"]),
        "elevation_min": float(row["elevation_min"]),
        "slope_mean": float(row["slope_mean"]),
        "dist_to_river_m": float(row["dist_to_river_m"]),
        "drainage_density": float(row["drainage_density"]),
        "rain_7d_mm": min(float(r7), 100.0),
        "rain_15d_mm": min(float(r15), 200.0),
        "rain_30d_mm": min(float(r30), 380.0)
    }

    input_df = pd.DataFrame([eval_row])[FEATURE_COLUMNS]

    # Compute prediction
    risk_score, risk_level, confidence = model_service.predict_single(eval_row)

    # Compute SHAP
    explainer = get_shap_explainer()
    shap_vals = explainer.shap_values(input_df)

    # Handle shape (1, n_features, 2) or (1, n_features)
    if isinstance(shap_vals, list):
        # Multi-class list format: class 1 is flood
        sv = shap_vals[1][0]
    elif len(shap_vals.shape) == 3:
        sv = shap_vals[0, :, 1]
    else:
        sv = shap_vals[0]

    feature_contributions = []
    for col, val, s_val in zip(FEATURE_COLUMNS, input_df.iloc[0], sv):
        direction = "increases_risk" if s_val > 0 else "decreases_risk"
        feature_contributions.append({
            "feature": col,
            "observed_value": round(float(val), 2),
            "shap_attribution": round(float(s_val), 4),
            "impact_direction": direction
        })

    # Sort by absolute SHAP attribution
    feature_contributions.sort(key=lambda x: abs(x["shap_attribution"]), reverse=True)

    elapsed_ms = round((time.time() - start_time) * 1000, 2)
    z_detail = model_service.get_single_zone_info(
        zone_id=zone_id,
        rain_7d=r7,
        rain_15d=r15,
        rain_30d=r30
    )

    return {
        "zone_id": zone_id,
        "district": row.get("district", district),
        "predicted_risk_score": risk_score,
        "risk_level": risk_level,
        "confidence": confidence,
        "reliability_label": z_detail.get("reliability_label", "Not available"),
        "reliability_basis": z_detail.get("reliability_basis", "none"),
        "percentile_rank": z_detail.get("percentile_rank"),
        "urban_waterlogging_limitation": z_detail.get("urban_waterlogging_limitation"),
        "top_contributing_factors": feature_contributions[:5],
        "all_factors": feature_contributions,
        "domain_interpretation": [
            f"{f['feature']} = {f['observed_value']} ({f['impact_direction'].replace('_', ' ')})"
            for f in feature_contributions[:3]
        ],
        "methodology": "TreeSHAP on calibrated Random Forest",
        "execution_ms": elapsed_ms,
        "data_source": "Trained ML Model + Static DEM/Hydrology Features"
    }


def tool_query_shelters_capacity(district: str = "Kamrup Metropolitan") -> Dict[str, Any]:
    """
    Queries relief shelters, verification status, available capacity, and current occupancy.
    Flags shelters at or near maximum capacity and reports verified, stale, and unverified counts.
    """
    start_time = time.time()
    stale_days = int(os.getenv("STALE_AFTER_DAYS", "7"))
    now = datetime.utcnow()
    session = get_session()
    try:
        query = session.query(Shelter)
        if district and district.lower() != "all":
            query = query.filter(Shelter.district.ilike(district.strip()))
        shelters = query.all()

        total_capacity = 0
        total_occupancy = 0
        shelter_list = []
        bottlenecks = []
        v_count = 0
        s_count = 0
        u_count = 0

        for s in shelters:
            d = s.to_dict()
            cap = d.get("capacity", 0)
            occ = d.get("current_occupancy", 0)
            avail = d.get("available_capacity", max(0, cap - occ))
            pct = round((occ / max(cap, 1)) * 100, 1)

            total_capacity += cap
            total_occupancy += occ

            # Compute read-time staleness
            v_status = s.verification_status or "unverified"
            v_at = s.verified_at
            if v_status.lower() == "verified" and v_at:
                if (now - v_at) > timedelta(days=stale_days):
                    item_data_status = "stale"
                    s_count += 1
                else:
                    item_data_status = "verified"
                    v_count += 1
            else:
                item_data_status = "unverified"
                u_count += 1

            item = {
                "id": d["id"],
                "name": d["name"],
                "capacity": cap,
                "current_occupancy": occ,
                "available_beds": avail,
                "occupancy_pct": pct,
                "elevation_m": d.get("elevation_m"),
                "status": d.get("status", "Active"),
                "lat": d.get("lat"),
                "lon": d.get("lon"),
                "data_status": item_data_status,
                "verification_status": v_status,
                "verified_by": s.verified_by,
                "verified_at": s.verified_at.isoformat() if s.verified_at else None,
                "verification_source": s.verification_source,
                "verification_note": s.verification_note
            }
            shelter_list.append(item)

            if pct >= 85.0 or d.get("status", "").lower() == "full":
                bottlenecks.append(f"{d['name']} is at {pct}% capacity ({avail} beds remaining)")

        overall_pct = round((total_occupancy / max(total_capacity, 1)) * 100, 1)
        elapsed_ms = round((time.time() - start_time) * 1000, 2)

        return {
            "district": district,
            "total_shelters": len(shelter_list),
            "total_capacity_beds": total_capacity,
            "total_occupied_beds": total_occupancy,
            "total_available_beds": max(0, total_capacity - total_occupancy),
            "overall_occupancy_pct": overall_pct,
            "shelters": shelter_list,
            "bottlenecks": bottlenecks,
            "verification_counts": {
                "listed": len(shelter_list),
                "verified": v_count,
                "stale": s_count,
                "unverified": u_count,
                "stale_threshold_days": stale_days
            },
            "data_label": "DEMO DATA (Capacity and occupancy for hackathon demonstration)",
            "verification_disclaimer": "Shelter verification confirms facility existence and location only; capacity and occupancy are DEMO DATA.",
            "execution_ms": elapsed_ms,
            "data_source": "SQLite shelters table (data/jaldhrishti.db)"
        }
    finally:
        session.close()


def tool_evaluate_evacuation_corridors(
    origin_lat: float = 26.1812,
    origin_lon: float = 91.7510,
    district: str = "Kamrup Metropolitan",
    rain_7d: Optional[float] = None
) -> Dict[str, Any]:
    """
    Evaluates candidate evacuation routes from a populated staging location to recommended shelters.
    Compares flood-risk-weighted safe route versus direct shortest path.
    """
    start_time = time.time()
    session = get_session()
    try:
        recs = recommend_shelters(
            lat=origin_lat,
            lon=origin_lon,
            db=session,
            district=district,
            limit=2,
            include_route=True,
            rain_7d=rain_7d
        )

        shelters_list = recs.get("recommended_shelters", [])
        top_shelter = shelters_list[0] if len(shelters_list) > 0 else None

        route_comparison = None
        if top_shelter:
            sh_lat = top_shelter["lat"]
            sh_lon = top_shelter["lon"]

            # Compute route explicitly to verify safe vs shortest
            r_eval = find_safe_route(
                start_lat=origin_lat,
                start_lon=origin_lon,
                end_lat=sh_lat,
                end_lon=sh_lon,
                alpha_penalty=15.0,
                district=district,
                rain_7d=rain_7d
            )

            safe = r_eval.get("routes", {}).get("safe", {})
            shortest = r_eval.get("routes", {}).get("shortest", {})

            route_comparison = {
                "destination_shelter": top_shelter["name"],
                "safe_route": {
                    "distance_km": safe.get("total_distance_km"),
                    "avg_risk": safe.get("avg_risk"),
                    "max_risk": safe.get("max_risk"),
                    "risk_penalty_score": safe.get("risk_penalty_score")
                },
                "shortest_route": {
                    "distance_km": shortest.get("total_distance_km"),
                    "avg_risk": shortest.get("avg_risk"),
                    "max_risk": shortest.get("max_risk")
                },
                "safety_delta": {
                    "risk_reduction_pct": round(max(0, (shortest.get("avg_risk", 0) - safe.get("avg_risk", 0)) / max(shortest.get("avg_risk", 1), 0.1)) * 100, 1),
                    "distance_overhead_km": round(safe.get("total_distance_km", 0) - shortest.get("total_distance_km", 0), 2)
                }
            }

        elapsed_ms = round((time.time() - start_time) * 1000, 2)

        return {
            "origin": {"lat": origin_lat, "lon": origin_lon},
            "district": district,
            "recommended_shelters_count": len(recs.get("recommended_shelters", [])),
            "top_shelter": top_shelter,
            "route_comparison": route_comparison,
            "verification_status": "Verified on OSM road network for Kamrup Metropolitan",
            "execution_ms": elapsed_ms,
            "data_source": "NetworkX road graph + ML zone penalties"
        }
    finally:
        session.close()


def tool_check_active_sos_queue(district: str = "Kamrup Metropolitan") -> Dict[str, Any]:
    """
    Fetches the live SOS triage queue to locate trapped citizens and medical emergencies.
    """
    start_time = time.time()
    session = get_session()
    try:
        triage = get_triage_queue(db=session, district=district)
        queue = triage.get("queue", [])
        summary = triage.get("summary", {})

        elapsed_ms = round((time.time() - start_time) * 1000, 2)
        return {
            "district": district,
            "summary": summary,
            "pending_count": summary.get("pending_requests", 0),
            "people_at_risk": summary.get("total_people_at_risk", 0),
            "medical_emergencies": summary.get("medical_emergencies_pending", 0),
            "top_urgent_calls": queue[:4],
            "data_label": "DEMO DATA (Simulated citizen distress requests for demonstration)",
            "execution_ms": elapsed_ms,
            "data_source": "SQLite sos_requests table"
        }
    finally:
        session.close()


# ===========================================================================
# Phase 1 Tools: Scenario / What-If Agent (thin wrappers over simulator.py)
# ===========================================================================

def _resolve_preset(preset_query: Optional[str]) -> Optional[Dict[str, Any]]:
    """Resolves a preset entry from SIMULATION_PRESETS by id or name substring."""
    if not preset_query:
        return None
    q = preset_query.strip().lower()
    for p in SIMULATION_PRESETS:
        if p["id"].lower() == q or p["name"].lower() == q:
            return p
    # Fuzzy keyword matching for natural language queries
    if "heavy" in q or "surge" in q or "downpour" in q or "150" in q:
        return next((p for p in SIMULATION_PRESETS if p["id"] == "heavy_monsoon_surge"), None)
    if "cloudburst" in q or "flash" in q or "extreme" in q or "300" in q:
        return next((p for p in SIMULATION_PRESETS if p["id"] == "extreme_cloudburst"), None)
    if "catastrophic" in q or "century" in q or "overflow" in q or "500" in q or "100-year" in q:
        return next((p for p in SIMULATION_PRESETS if p["id"] == "catastrophic_century_flood"), None)
    if "baseline" in q or "normal" in q:
        return next((p for p in SIMULATION_PRESETS if p["id"] == "monsoon_baseline"), None)
    return None


def tool_list_scenarios() -> ToolResult:
    """Lists available hand-authored what-if simulation presets."""
    start_time = time.time()
    presets = [
        {
            "id": p["id"],
            "label": p["name"],
            "severity": p["severity"],
            "assumed_rainfall_mm": {
                "rain_7d": p["rain_7d_mm"],
                "rain_15d": p["rain_15d_mm"],
                "rain_30d": p["rain_30d_mm"],
            },
            "note": "Hand-authored demo assumption; label is not a return-period forecast.",
        }
        for p in SIMULATION_PRESETS
    ]
    return ToolResult(
        tool_name="list_scenarios",
        status="success",
        data_status="simulated",
        data={
            "presets": presets,
            "data_status": "simulated",
            "preset_disclaimer": "Preset values are hand-authored demo assumptions; preset names (such as '100-Year') are demo labels only.",
        },
        data_source="backend.simulation.simulator.SIMULATION_PRESETS",
        execution_ms=round((time.time() - start_time) * 1000, 2),
        warnings=["Preset rainfall amounts are hand-authored demo assumptions."],
    )


def tool_run_scenario(
    preset: Optional[str] = None,
    rain_7d_mm: Optional[float] = None,
    rain_15d_mm: Optional[float] = None,
    rain_30d_mm: Optional[float] = None,
    scenario_name: Optional[str] = None,
    district: str = "Kamrup Metropolitan",
    cache: Optional[Dict[str, Any]] = None,
) -> ToolResult:
    """
    Thin wrapper around existing run_flood_simulation() with per-request caching.
    Reports risk-score changes only; strictly tags data_status='simulated'.
    """
    start_time = time.time()
    matched_preset = _resolve_preset(preset)

    if matched_preset is not None:
        r7 = rain_7d_mm if rain_7d_mm is not None else matched_preset["rain_7d_mm"]
        r15 = rain_15d_mm if rain_15d_mm is not None else matched_preset["rain_15d_mm"]
        r30 = rain_30d_mm if rain_30d_mm is not None else matched_preset["rain_30d_mm"]
        label = scenario_name or matched_preset["name"]
        preset_id = matched_preset["id"]
    else:
        r7 = rain_7d_mm if rain_7d_mm is not None else 180.0
        r15 = rain_15d_mm if rain_15d_mm is not None else max(r7 * 1.8, 320.0)
        r30 = rain_30d_mm if rain_30d_mm is not None else max(r15 * 1.6, 520.0)
        label = scenario_name or "Custom Rainfall Assumption (Demo)"
        preset_id = "custom"

    cache_key = f"{district.strip().lower()}:{r7}:{r15}:{r30}"
    if cache is not None and cache_key in cache:
        cached = dict(cache[cache_key])
        cached["cache_hit"] = True
        return ToolResult(
            tool_name="run_scenario",
            status="success",
            data_status="simulated",
            data=cached,
            data_source="backend.simulation.simulator.run_flood_simulation (request cache)",
            execution_ms=round((time.time() - start_time) * 1000, 2),
        )

    session = get_session()
    try:
        sim_out = run_flood_simulation(
            rain_7d_mm=float(r7),
            rain_15d_mm=float(r15),
            rain_30d_mm=float(r30),
            scenario_name=label,
            district=district,
            db=session,
        )
    finally:
        session.close()

    zi = sim_out.get("zone_impact", {})
    base_sum = zi.get("baseline_summary", {})
    sim_sum = zi.get("simulated_summary", {})
    base_high_crit = int(base_sum.get("High", 0)) + int(base_sum.get("Critical", 0))
    sim_high_crit = int(sim_sum.get("High", 0)) + int(sim_sum.get("Critical", 0))

    compromised_shelters = sim_out.get("shelter_impact", {}).get("compromised_shelters", [])
    newly_high_shelters = [s for s in compromised_shelters if s.get("newly_high_risk")]

    structured = {
        "data_status": "simulated",
        "preset_id": preset_id,
        "scenario_label": label,
        "district": district,
        "assumed_rainfall_mm": {
            "rain_7d_mm": float(r7),
            "rain_15d_mm": float(r15),
            "rain_30d_mm": float(r30),
        },
        "baseline_rainfall_mm": {
            "rain_7d_mm": 65.0,
            "rain_15d_mm": 145.0,
            "rain_30d_mm": 280.0,
        },
        "zones_rescored": zi.get("total_zones_evaluated", 0),
        "baseline_high_or_critical_count": base_high_crit,
        "simulated_high_or_critical_count": sim_high_crit,
        "high_risk_zone_delta": sim_high_crit - base_high_crit,
        "newly_critical_zones_count": zi.get("newly_critical_zones_count", 0),
        "newly_high_risk_zones_count": zi.get("newly_high_risk_zones_count", 0),
        "mean_risk_score_change": zi.get("mean_risk_increase", 0.0),
        "max_risk_score_change": zi.get("max_risk_increase", 0.0),
        "top_changed_zones": zi.get("top_changed_zones", [])[:5],
        "shelters_in_newly_high_risk_zones": newly_high_shelters,
        "all_elevated_risk_shelters": compromised_shelters,
        "baseline_summary": base_sum,
        "simulated_summary": sim_sum,
        "preset_note": "Preset values are hand-authored demo assumptions; scenario names are labels only and not return-period predictions.",
        "raw_simulation": sim_out,
        "cache_hit": False,
    }

    if cache is not None:
        cache[cache_key] = structured

    return ToolResult(
        tool_name="run_scenario",
        status="success",
        data_status="simulated",
        data=structured,
        data_source="backend.simulation.simulator.run_flood_simulation",
        execution_ms=round((time.time() - start_time) * 1000, 2),
        warnings=[
            "Simulated risk-score changes only; does not predict flood probability, water depth, extent, or timing."
        ],
    )


def tool_compare_scenarios(
    scenario_a: str = "monsoon_baseline",
    scenario_b: str = "heavy_monsoon_surge",
    district: str = "Kamrup Metropolitan",
    cache: Optional[Dict[str, Any]] = None,
) -> ToolResult:
    """Compares two what-if scenarios using cached run_scenario calls."""
    start_time = time.time()
    res_a = tool_run_scenario(preset=scenario_a, district=district, cache=cache).data
    res_b = tool_run_scenario(preset=scenario_b, district=district, cache=cache).data

    comparison = {
        "data_status": "simulated",
        "district": district,
        "scenario_a": {
            "label": res_a["scenario_label"],
            "assumed_rainfall_mm": res_a["assumed_rainfall_mm"],
            "high_or_critical_count": res_a["simulated_high_or_critical_count"],
            "mean_risk_score_change": res_a["mean_risk_score_change"],
        },
        "scenario_b": {
            "label": res_b["scenario_label"],
            "assumed_rainfall_mm": res_b["assumed_rainfall_mm"],
            "high_or_critical_count": res_b["simulated_high_or_critical_count"],
            "mean_risk_score_change": res_b["mean_risk_score_change"],
        },
        "high_risk_zone_count_diff": res_b["simulated_high_or_critical_count"] - res_a["simulated_high_or_critical_count"],
        "elevated_shelter_count_diff": len(res_b["all_elevated_risk_shelters"]) - len(res_a["all_elevated_risk_shelters"]),
    }

    return ToolResult(
        tool_name="compare_scenarios",
        status="success",
        data_status="simulated",
        data=comparison,
        data_source="backend.simulation.simulator.run_flood_simulation (cached comparison)",
        execution_ms=round((time.time() - start_time) * 1000, 2),
    )


# ===========================================================================
# Phase 2 Tools: Citizen Alert Drafting Agent
# ===========================================================================

def tool_get_alert_context(
    district: str = "Kamrup Metropolitan",
    zone_id: Optional[str] = None,
    risk_data: Optional[Dict[str, Any]] = None,
    evac_data: Optional[Dict[str, Any]] = None,
    scenario_data: Optional[Dict[str, Any]] = None,
) -> ToolResult:
    """
    Assembles strictly verified/tool-backed alert context from EXISTING tool outputs only.
    Never reads or copies SOS citizen personal details (names, phones, notes).
    """
    start_time = time.time()
    target_zid = zone_id

    # 1. Determine rainfall context if a simulated scenario is active
    sim_rain = scenario_data.get("assumed_rainfall_mm") if scenario_data else None
    r7 = sim_rain.get("rain_7d_mm") if sim_rain else None
    r15 = sim_rain.get("rain_15d_mm") if sim_rain else None
    r30 = sim_rain.get("rain_30d_mm") if sim_rain else None

    # 2. Find target zone (explicit zone_id OR highest-risk zone from existing/tool risk output)
    if not target_zid and scenario_data and scenario_data.get("top_changed_zones"):
        # Pick highest simulated score zone from scenario output if available
        top_sim = sorted(
            scenario_data["top_changed_zones"],
            key=lambda x: x.get("simulated_score", 0.0),
            reverse=True,
        )
        if top_sim:
            target_zid = top_sim[0]["zone_id"]

    if not target_zid and risk_data:
        hotspots = risk_data.get("top_hotspots") or []
        if hotspots:
            target_zid = hotspots[0].get("zone_id")

    if not target_zid:
        risk_eval = tool_evaluate_district_flood_risk(
            district=district, rain_7d=r7, rain_15d=r15, rain_30d=r30, simulated=bool(scenario_data)
        )
        cands = risk_eval.get("top_critical_zones") or risk_eval.get("top_high_zones") or []
        if cands:
            target_zid = cands[0]["zone_id"]

    if not target_zid:
        model_service.ensure_loaded()
        df_match = model_service._STATIC_FEATURES_DF[
            model_service._STATIC_FEATURES_DF["district"].str.lower() == district.strip().lower()
        ]
        if df_match.empty:
            raise ValueError(f"No zones found for district '{district}'.")
        target_zid = str(df_match.iloc[0]["zone_id"])

    zone_detail = model_service.get_single_zone_info(
        zone_id=target_zid, rain_7d=r7, rain_15d=r15, rain_30d=r30, simulated=bool(scenario_data)
    )
    z_lat = zone_detail["centroid"]["lat"]
    z_lon = zone_detail["centroid"]["lon"]

    # 3. Resolve nearest shelter & its real DB verification status (never invent)
    session = get_session()
    nearest_shelter_info: Dict[str, Any] = {
        "name": None,
        "distance_km": None,
        "data_status": "unverified",
        "verification_status": "unverified",
    }
    try:
        recs = recommend_shelters(
            lat=z_lat,
            lon=z_lon,
            db=session,
            district=zone_detail["district"],
            limit=1,
            include_route=False,
            rain_7d=r7,
            rain_15d=r15,
            rain_30d=r30,
            simulated=bool(scenario_data),
        )
        rec_list = recs.get("recommended_shelters", [])
        if rec_list:
            top_sh = rec_list[0]
            nearest_shelter_info = {
                "id": top_sh.get("id"),
                "name": top_sh.get("name"),
                "distance_km": top_sh.get("distance_km"),
                "data_status": top_sh.get("data_status", "unverified"),
                "verification_status": top_sh.get("verification_status", "unverified"),
            }
    finally:
        session.close()

    scenario_used = None
    if scenario_data:
        scenario_used = {
            "scenario_label": scenario_data.get("scenario_label"),
            "assumed_rainfall_mm": scenario_data.get("assumed_rainfall_mm"),
            "data_status": "simulated",
        }

    context = {
        "zone_id": target_zid,
        "district": zone_detail["district"],
        "risk_score": zone_detail["risk_score"],
        "risk_level": zone_detail["risk_level"],
        "reliability_label": zone_detail.get("reliability_label", "Not available"),
        "reliability_basis": zone_detail.get("reliability_basis", "none"),
        "percentile_rank": zone_detail.get("percentile_rank"),
        "nearest_shelter": nearest_shelter_info,
        "scenario_used": scenario_used,
        "data_status": "simulated" if scenario_used else nearest_shelter_info["data_status"],
    }
    context["allowed_numbers"] = sorted(list(extract_numbers_from_obj(context)))

    return ToolResult(
        tool_name="get_alert_context",
        status="success",
        data_status=context["data_status"],
        data=context,
        data_source="model_service + recommend_shelters + SQLite shelters verification status",
        execution_ms=round((time.time() - start_time) * 1000, 2),
    )


def _build_english_alert_body(context: Dict[str, Any], channel: str) -> str:
    """Constructs a strictly factual English alert body using ONLY tool outputs."""
    zid = context["zone_id"]
    dist = context["district"]
    score = context["risk_score"]
    rel = context.get("reliability_label", "Not available")
    shelter = context.get("nearest_shelter") or {}
    sh_status = (shelter.get("data_status") or "unverified").lower()
    sh_name = shelter.get("name")
    is_sim = bool(context.get("scenario_used"))

    # Shorten district label only for 160-char SMS compactness when needed
    dist_short = "Kamrup Metro" if dist == "Kamrup Metropolitan" else dist
    score_str = f"{int(round(score))}" if float(score).is_integer() else f"{score}"

    if channel == "sms":
        prefix = "SIMULATED: " if is_sim else "Alert: "
        if sh_status == "verified" and sh_name:
            # Keep under 160 chars strictly
            sh_short = sh_name if len(sh_name) <= 32 else sh_name[:29].rstrip() + "..."
            msg = (
                f"{prefix}High risk score ({score_str}/100) in {zid}, {dist_short}. "
                f"Follow local authority instructions. Nearest verified shelter: {sh_short}."
            )
            if len(msg) > 160:
                msg = (
                    f"{prefix}Risk score {score_str}/100 in {zid}, {dist_short}. "
                    f"Follow authority instructions. Verified shelter: {sh_short}."
                )
        else:
            msg = (
                f"{prefix}High risk score ({score_str}/100) in {zid}, {dist_short}. "
                f"Follow local authority instructions. {UNVERIFIED_SHELTER_NOTICE}."
            )
        return msg[:160].rstrip()

    # App notification channel
    sim_line = ""
    if is_sim:
        rain = context["scenario_used"]["assumed_rainfall_mm"]
        sim_line = (
            f" Scenario: {context['scenario_used']['scenario_label']} "
            f"(assumed {rain['rain_7d_mm']}/{rain['rain_15d_mm']}/{rain['rain_30d_mm']} mm rain)."
        )

    if sh_status == "verified" and sh_name:
        shelter_line = (
            f" Nearest verified relief shelter: {sh_name} ({shelter.get('distance_km')} km away; "
            f"listed bed capacity is demo data)."
        )
    else:
        shelter_line = f" Nearby shelter status: {UNVERIFIED_SHELTER_NOTICE}."

    return (
        f"High flood susceptibility risk score in your area ({zid}, {dist}: {score_str}/100, "
        f"reliability: {rel}). Follow local authority instructions.{shelter_line}{sim_line}"
    )


def tool_translate_alert(
    text: str,
    target_lang: str,
    context: Dict[str, Any],
    channel: str = "sms",
) -> Dict[str, Any]:
    """
    Translates an English alert message body to Hindi ('hi') or Assamese ('as') via LLM ONLY.
    Returns 'translation unavailable (no LLM)' when no API key is configured or LLM fails.
    """
    lang = target_lang.lower().strip()
    if lang not in ("hi", "as"):
        raise ValueError(f"Unsupported translation target '{target_lang}'. Must be 'hi' or 'as'.")

    lang_name = "Hindi" if lang == "hi" else "Assamese"
    gemini_key = os.getenv("GEMINI_API_KEY")
    if not gemini_key:
        return {
            "language": lang,
            "channel": channel,
            "message_text": TRANSLATION_UNAVAILABLE_MSG,
            "full_text": TRANSLATION_UNAVAILABLE_MSG,
            "char_count": len(TRANSLATION_UNAVAILABLE_MSG),
            "translation_available": False,
            "status": "unavailable",
        }

    is_sim = bool(context.get("scenario_used"))
    shelter_status = ((context.get("nearest_shelter") or {}).get("data_status") or "unverified").lower()
    max_chars_rule = "Keep translation under 160 characters." if channel == "sms" else "Keep translation concise."

    prompt = (
        f"Translate the following public flood-risk advisory strictly into {lang_name} ({lang}). "
        f"Rules:\n"
        f"1. Keep ALL numeric values and zone IDs exact. Do not add any new numbers, phone numbers, water levels, or street names.\n"
        f"2. NEVER claim a place is safe or that flooding will happen.\n"
        f"3. {'Do not direct people to go to a shelter; translate that shelter details are awaiting verification.' if shelter_status != 'verified' else 'Keep shelter name accurate.'}\n"
        f"4. {max_chars_rule}\n"
        f"5. Return ONLY the translated text.\n\n"
        f"Text: {text}"
    )

    try:
        resp = httpx.post(
            f"https://generativelanguage.googleapis.com/v1beta/models/gemini-1.5-flash:generateContent?key={gemini_key}",
            json={"contents": [{"parts": [{"text": prompt}]}]},
            timeout=8.0,
        )
        if resp.status_code != 200:
            raise RuntimeError(f"HTTP {resp.status_code}")
        data = resp.json()
        translated = data["candidates"][0]["content"]["parts"][0]["text"].strip()
        if channel == "sms" and len(translated) > 160:
            translated = translated[:157].rstrip() + "..."

        parts = []
        if is_sim:
            parts.append(MANDATORY_SCENARIO_LABEL)
        parts.append(translated)
        parts.append(MANDATORY_REVIEW_LABEL)
        parts.append(MANDATORY_TRANSLATION_LABEL)
        full_text = "\n".join(parts)

        draft_obj = {
            "language": lang,
            "channel": channel,
            "message_text": translated,
            "full_text": full_text,
            "char_count": len(translated),
            "translation_available": True,
            "status": "drafted",
        }
        valid, errs = validate_alert_draft(draft_obj, context)
        if not valid:
            draft_obj["status"] = "rejected"
            draft_obj["validation_errors"] = errs
        return draft_obj
    except Exception as e:
        return {
            "language": lang,
            "channel": channel,
            "message_text": TRANSLATION_UNAVAILABLE_MSG,
            "full_text": TRANSLATION_UNAVAILABLE_MSG,
            "char_count": len(TRANSLATION_UNAVAILABLE_MSG),
            "translation_available": False,
            "status": "unavailable",
            "error": str(e),
        }


def tool_draft_alert(
    context: Dict[str, Any],
    language: str = "en",
    channel: str = "sms",
) -> ToolResult:
    """
    Drafts a citizen alert (copy-only, never auto-sent) in English or translated via LLM.
    Enforces 160-char SMS limit, unverified shelter guardrails, and mandatory review labels.
    """
    start_time = time.time()
    lang = (language or "en").lower().strip()
    ch = "app_notification" if (channel or "").lower().strip() in ("app", "app_notification", "notification") else "sms"
    is_sim = bool(context.get("scenario_used"))
    shelter = context.get("nearest_shelter") or {}
    sh_status = (shelter.get("data_status") or "unverified").lower()

    en_body = _build_english_alert_body(context, ch)
    if lang == "en":
        parts = []
        if is_sim:
            parts.append(MANDATORY_SCENARIO_LABEL)
        parts.append(en_body)
        parts.append(MANDATORY_REVIEW_LABEL)
        full_text = "\n".join(parts)

        draft_obj: Dict[str, Any] = {
            "language": "en",
            "channel": ch,
            "message_text": en_body,
            "full_text": full_text,
            "char_count": len(en_body),
            "sms_limit": 160 if ch == "sms" else None,
            "review_label": MANDATORY_REVIEW_LABEL,
            "scenario_label": MANDATORY_SCENARIO_LABEL if is_sim else None,
            "translation_label": None,
            "translation_available": True,
            "status": "drafted",
        }
        valid, errs = validate_alert_draft(draft_obj, context)
        if not valid:
            draft_obj["status"] = "rejected"
            draft_obj["validation_errors"] = errs
    else:
        draft_obj = tool_translate_alert(en_body, lang, context, channel=ch)

    warnings: List[str] = []
    if sh_status != "verified":
        warnings.append(
            f"SHELTER WARNING: Nearest shelter '{shelter.get('name') or 'N/A'}' has status '{sh_status}'. "
            "Draft omits shelter travel instructions and uses 'shelter details awaiting verification'."
        )
    if is_sim:
        warnings.append(MANDATORY_SCENARIO_LABEL)

    return ToolResult(
        tool_name="draft_alert",
        status="success" if draft_obj.get("status") != "rejected" else "error",
        data_status=context.get("data_status", "unverified"),
        data={
            "draft": draft_obj,
            "reviewer_warnings": warnings,
            "copy_only": True,
        },
        data_source="Alert template + guardrails validator",
        execution_ms=round((time.time() - start_time) * 1000, 2),
        warnings=warnings,
    )
