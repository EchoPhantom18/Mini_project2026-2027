"""
backend/agents/coordinator.py - Emergency Coordinator Agent using LangGraph.

Orchestrates multi-agent execution, detects conflicting or missing information,
enforces guardrails, and compiles structured decision-support reports for human authority review.
"""
import os
import time
import concurrent.futures
from typing import Dict, Any, List, Optional, TypedDict
import httpx

from langgraph.graph import StateGraph, START, END

from backend.agents.schemas import (
    AgentQueryRequest,
    AgentQueryResponse,
    ToolTrace,
    RecommendedAction
)
from backend.agents.risk_analyst import FloodRiskAnalystAgent
from backend.agents.evacuation_planner import EvacuationPlannerAgent
from backend.agents.scenario_agent import ScenarioAgent
from backend.agents.alert_agent import AlertDraftingAgent
from backend.agents.guardrails import (
    sanitize_untrusted_text,
    check_banned_phrases,
    validate_alert_draft,
    MANDATORY_SCENARIO_LABEL,
)
from backend.agents.tools import tool_check_active_sos_queue


class CoordinatorState(TypedDict):
    """LangGraph shared state across agent nodes."""
    query: str
    district: str
    rain_7d: Optional[float]
    rain_15d: Optional[float]
    rain_30d: Optional[float]
    simulated: bool
    staging_lat: float
    staging_lon: float

    # Flow routing
    intents: List[str]
    agents_invoked: List[str]
    tool_traces: List[Dict[str, Any]]

    # Intermediate agent results
    scenario_data: Optional[Dict[str, Any]]
    scenario_cache: Dict[str, Any]
    risk_data: Optional[Dict[str, Any]]
    evac_data: Optional[Dict[str, Any]]
    sos_data: Optional[Dict[str, Any]]
    alert_data: Optional[Dict[str, Any]]
    agent_errors: List[str]

    # Synthesis & Validation
    conflicts_detected: List[str]
    limitations_warnings: List[str]
    recommendations: List[Dict[str, Any]]
    summary: str
    status: str


def _run_with_timeout(fn, timeout_sec: float = 25.0):
    """Runs an agent step with a per-agent timeout guard."""
    with concurrent.futures.ThreadPoolExecutor(max_workers=1) as executor:
        fut = executor.submit(fn)
        return fut.result(timeout=timeout_sec)


def node_intent_router(state: CoordinatorState) -> Dict[str, Any]:
    """Analyzes sanitized query keywords to determine which specialist agents to activate."""
    clean_q = sanitize_untrusted_text(state["query"]).lower()
    intents: List[str] = []

    # 1. Scenario / What-If intent
    scenario_keywords = [
        "scenario", "what-if", "what if", "simulate", "simulation",
        "surge", "cloudburst", "extreme basin", "1988", "baseline",
        "compare", "preset", "rainfall increase"
    ]
    if any(k in clean_q for k in scenario_keywords) or bool(state.get("simulated")):
        intents.append("scenario_analyst")

    # 2. Risk / Flood / Model intent
    risk_keywords = [
        "risk", "flood", "zone", "hazard", "predict", "model",
        "shap", "factor", "critical", "why", "highest-risk", "high-risk"
    ]
    if any(k in clean_q for k in risk_keywords):
        intents.append("risk_analyst")

    # 3. Evacuation / Shelter / Route intent
    evac_keywords = [
        "evacuat", "shelter", "route", "road", "corridor",
        "safe", "escape", "camp", "hospital"
    ]
    if any(k in clean_q for k in evac_keywords):
        intents.append("evacuation_planner")

    # 4. Citizen Alert Drafting intent (runs ONLY when explicitly asked)
    alert_keywords = [
        "draft", "sms", "alert", "notification", "push alert",
        "warning message", "citizen message", "translate", "hindi", "assamese"
    ]
    wants_alert = any(k in clean_q for k in alert_keywords)

    # Broad planning/overview queries include risk + evacuation (preserving scenario/alert if asked)
    if any(k in clean_q for k in ["report", "planning", "overview", "coordinat", "all", "sih", "brief"]):
        for req_agent in ("risk_analyst", "evacuation_planner"):
            if req_agent not in intents:
                intents.append(req_agent)

    if not intents and not wants_alert:
        intents = ["risk_analyst", "evacuation_planner"]

    if wants_alert:
        # Ensure alert inputs exist before AlertDraftingAgent runs
        if "risk_analyst" not in intents and "scenario_analyst" not in intents:
            intents.append("risk_analyst")
        intents.append("alert_drafter")

    # Detect staging location if specified (e.g., Jalukbari, Dispur, Paltan Bazaar)
    lat = 26.1812
    lon = 91.7510
    if "jalukbari" in clean_q:
        lat, lon = 26.1445, 91.6631
    elif "dispur" in clean_q:
        lat, lon = 26.1420, 91.7898
    elif "khanapara" in clean_q:
        lat, lon = 26.1240, 91.8260

    return {
        "intents": intents,
        "staging_lat": lat,
        "staging_lon": lon,
        "agents_invoked": ["Emergency Coordinator"],
    }


def node_scenario_analyst(state: CoordinatorState) -> Dict[str, Any]:
    """Executes the Scenario / What-If Agent with timeout & exception isolation."""
    if "scenario_analyst" not in state["intents"]:
        return {}

    agent = ScenarioAgent()
    invoked = list(state["agents_invoked"])
    existing_traces = list(state.get("tool_traces", []))
    errors = list(state.get("agent_errors", []))
    cache = dict(state.get("scenario_cache", {}))

    try:
        scen_output, traces = _run_with_timeout(
            lambda: agent.run(
                query=state["query"],
                district=state["district"],
                rain_7d_mm=state.get("rain_7d"),
                rain_15d_mm=state.get("rain_15d"),
                rain_30d_mm=state.get("rain_30d"),
                cache=cache,
            ),
            timeout_sec=25.0,
        )
        if agent.name not in invoked:
            invoked.append(agent.name)
        for t in traces:
            existing_traces.append(t.model_dump())

        updates: Dict[str, Any] = {
            "scenario_data": scen_output,
            "scenario_cache": cache,
            "agents_invoked": invoked,
            "tool_traces": existing_traces,
        }
        # Propagate simulated rainfall to downstream agents in combined queries
        rain = scen_output.get("assumed_rainfall_mm")
        if rain and scen_output.get("mode") != "list":
            updates["rain_7d"] = rain.get("rain_7d_mm")
            updates["rain_15d"] = rain.get("rain_15d_mm")
            updates["rain_30d"] = rain.get("rain_30d_mm")
            updates["simulated"] = True
        return updates
    except Exception as e:
        err_msg = f"{agent.name} failed: {str(e)}"
        errors.append(err_msg)
        existing_traces.append(
            ToolTrace(
                tool_name="run_scenario",
                agent=agent.name,
                status="error",
                data_status="simulated",
                input_params={"district": state["district"]},
                output_summary=err_msg,
                data_source="ScenarioAgent error handler",
                execution_time_ms=0.0,
            ).model_dump()
        )
        return {
            "agent_errors": errors,
            "tool_traces": existing_traces,
        }


def node_risk_analyst(state: CoordinatorState) -> Dict[str, Any]:
    """Executes the Flood Risk Analyst Agent with timeout & failure isolation."""
    if "risk_analyst" not in state["intents"]:
        return {}

    agent = FloodRiskAnalystAgent()
    invoked = list(state["agents_invoked"])
    existing_traces = list(state.get("tool_traces", []))
    errors = list(state.get("agent_errors", []))

    try:
        risk_output, traces = _run_with_timeout(
            lambda: agent.run(
                district=state["district"],
                rain_7d=state["rain_7d"],
                rain_15d=state["rain_15d"],
                rain_30d=state["rain_30d"],
                simulated=state["simulated"],
            ),
            timeout_sec=25.0,
        )
        if agent.name not in invoked:
            invoked.append(agent.name)
        for t in traces:
            existing_traces.append(t.model_dump())

        return {
            "risk_data": risk_output,
            "agents_invoked": invoked,
            "tool_traces": existing_traces,
        }
    except Exception as e:
        err_msg = f"{agent.name} failed: {str(e)}"
        errors.append(err_msg)
        existing_traces.append(
            ToolTrace(
                tool_name="tool_evaluate_district_flood_risk",
                agent=agent.name,
                status="error",
                data_status="simulated" if state["simulated"] else "unverified",
                input_params={"district": state["district"]},
                output_summary=err_msg,
                data_source="FloodRiskAnalystAgent error handler",
                execution_time_ms=0.0,
            ).model_dump()
        )
        return {
            "agent_errors": errors,
            "tool_traces": existing_traces,
        }


def node_evacuation_planner(state: CoordinatorState) -> Dict[str, Any]:
    """Executes the Evacuation & Shelter Planner Agent with timeout & failure isolation."""
    if "evacuation_planner" not in state["intents"]:
        return {}

    agent = EvacuationPlannerAgent()
    invoked = list(state["agents_invoked"])
    existing_traces = list(state.get("tool_traces", []))
    errors = list(state.get("agent_errors", []))

    try:
        def _exec_evac():
            evac_out, traces = agent.run(
                district=state["district"],
                staging_lat=state["staging_lat"],
                staging_lon=state["staging_lon"],
                rain_7d=state["rain_7d"],
            )
            sos_out = tool_check_active_sos_queue(district=state["district"])
            traces.append(
                ToolTrace(
                    tool_name="tool_check_active_sos_queue",
                    agent=agent.name,
                    status="success",
                    input_params={"district": state["district"]},
                    output_summary=f"Found {sos_out['pending_count']} pending rescue requests with {sos_out['people_at_risk']} people at risk",
                    data_source=sos_out["data_source"],
                    execution_time_ms=sos_out["execution_ms"],
                )
            )
            return evac_out, sos_out, traces

        evac_output, sos_output, traces = _run_with_timeout(_exec_evac, timeout_sec=25.0)
        if agent.name not in invoked:
            invoked.append(agent.name)
        for t in traces:
            existing_traces.append(t.model_dump())

        return {
            "evac_data": evac_output,
            "sos_data": sos_output,
            "agents_invoked": invoked,
            "tool_traces": existing_traces,
        }
    except Exception as e:
        err_msg = f"{agent.name} failed: {str(e)}"
        errors.append(err_msg)
        existing_traces.append(
            ToolTrace(
                tool_name="tool_compute_evacuation_corridors",
                agent=agent.name,
                status="error",
                input_params={"district": state["district"]},
                output_summary=err_msg,
                data_source="EvacuationPlannerAgent error handler",
                execution_time_ms=0.0,
            ).model_dump()
        )
        return {
            "agent_errors": errors,
            "tool_traces": existing_traces,
        }


def node_alert_drafter(state: CoordinatorState) -> Dict[str, Any]:
    """Executes Citizen Alert Drafting Agent ONLY when requested and after upstream inputs exist."""
    if "alert_drafter" not in state["intents"]:
        return {}

    agent = AlertDraftingAgent()
    invoked = list(state["agents_invoked"])
    existing_traces = list(state.get("tool_traces", []))
    errors = list(state.get("agent_errors", []))

    try:
        alert_output, traces = _run_with_timeout(
            lambda: agent.run(
                query=state["query"],
                district=state["district"],
                risk_data=state.get("risk_data"),
                evac_data=state.get("evac_data"),
                scenario_data=state.get("scenario_data"),
            ),
            timeout_sec=25.0,
        )
        if agent.name not in invoked:
            invoked.append(agent.name)
        for t in traces:
            existing_traces.append(t.model_dump())

        return {
            "alert_data": alert_output,
            "agents_invoked": invoked,
            "tool_traces": existing_traces,
        }
    except Exception as e:
        err_msg = f"{agent.name} failed: {str(e)}"
        errors.append(err_msg)
        existing_traces.append(
            ToolTrace(
                tool_name="draft_alert",
                agent=agent.name,
                status="error",
                input_params={"district": state["district"]},
                output_summary=err_msg,
                data_source="AlertDraftingAgent error handler",
                execution_time_ms=0.0,
            ).model_dump()
        )
        return {
            "agent_errors": errors,
            "tool_traces": existing_traces,
        }


def node_conflict_and_validation(state: CoordinatorState) -> Dict[str, Any]:
    """Cross-validates agent outputs to detect conflicts, bottlenecks, or guardrail breaches."""
    conflicts: List[str] = []
    warnings: List[str] = []

    scenario = state.get("scenario_data")
    risk = state.get("risk_data")
    evac = state.get("evac_data")
    sos = state.get("sos_data")
    alert = state.get("alert_data")
    agent_errors = state.get("agent_errors") or []

    for err in agent_errors:
        conflicts.append(f"AGENT EXECUTION ERROR: {err}")

    # Conflict 1: Shelters in or near elevated risk zones
    if risk and evac:
        shelters = evac.get("shelter_audit", {}).get("shelters_sample") or evac.get("shelter_audit", {}).get("verified_shelters", [])
        for sh in shelters:
            if sh.get("elevation_m", 100) < 52.0:
                conflicts.append(
                    f"POTENTIAL ELEVATION CONFLICT: Shelter '{sh['name']}' sits at elevation {sh['elevation_m']}m. "
                    "Cross-verify ground drainage before directing large-scale evacuees."
                )

    # Conflict 1b: Shelter verification status check
    if evac:
        v_counts = evac.get("shelter_audit", {}).get("verification_counts", {})
        u_count = v_counts.get("unverified", 0)
        s_count = v_counts.get("stale", 0)
        if u_count > 0 or s_count > 0:
            warnings.append(
                f"SHELTER VERIFICATION: Database contains {u_count} unverified and {s_count} stale shelter record(s). "
                "Verification confirms facility existence and location only; capacity and occupancy are DEMO DATA. "
                "Physical spotter confirmation required before sending citizens."
            )

    # Conflict 2: Shelter capacity vs active people at risk
    if evac and sos:
        avail_beds = evac.get("shelter_audit", {}).get("available_beds", 0)
        people_risk = sos.get("people_at_risk", 0)
        if people_risk > avail_beds:
            conflicts.append(
                f"CAPACITY DEFICIT: {people_risk} citizens reported at risk in SOS queue exceeds total remaining beds ({avail_beds}). "
                "Secondary emergency staging centers must be unlocked."
            )
        elif avail_beds < 1000:
            warnings.append(f"Shelter bed reserves are low ({avail_beds} available in district).")

    # Conflict 3: Evacuation route crossing high-risk zones
    if evac:
        rc = evac.get("corridor_evaluation", {})
        delta = rc.get("safety_delta", {})
        if delta.get("risk_reduction_pct", 0) > 15.0:
            warnings.append(
                f"ROUTING DIVERGENCE: Safest road route avoids high-risk riverfront roads with a {delta.get('risk_reduction_pct')}% risk reduction "
                f"over the direct path (+{delta.get('distance_overhead_km')} km detour)."
            )

    # Conflict 4: Scenario-specific checks
    if scenario and scenario.get("mode") != "list":
        scen_shelters = scenario.get("shelters_in_newly_high_risk_zones", [])
        if scen_shelters:
            names = ", ".join(s.get("name", "Shelter") for s in scen_shelters[:3])
            conflicts.append(
                f"SCENARIO SHELTER EXPOSURE: Under '{scenario.get('scenario_label')}', "
                f"{len(scen_shelters)} shelter(s) fall in newly high-risk zones ({names})."
            )
        rain = scenario.get("assumed_rainfall_mm")
        if not rain or any(k not in rain for k in ("rain_7d_mm", "rain_15d_mm", "rain_30d_mm")):
            conflicts.append("SCENARIO GUARDRAIL BREACH: Simulated scenario ran without stating assumed rainfall totals.")
        for w in scenario.get("warnings", []):
            if w and w not in warnings:
                warnings.append(w)

    # Conflict 5: Programmatic Alert Draft validation & cross-checks
    if alert:
        alert_ctx = alert.get("context", {})
        alert_shelter = alert_ctx.get("nearest_shelter") or {}
        sh_status = (alert_shelter.get("data_status") or "unverified").lower()
        sh_name = (alert_shelter.get("name") or "").strip()
        drafts = alert.get("drafts", {})

        for lang_code, draft_obj in drafts.items():
            if draft_obj.get("status") in ("unavailable", "not_requested"):
                continue
            valid, errs = validate_alert_draft(draft_obj, alert_ctx)
            if not valid:
                draft_obj["status"] = "rejected"
                draft_obj["validation_errors"] = errs
                conflicts.append(
                    f"ALERT VALIDATION REJECTION ({lang_code.upper()}): {'; '.join(errs)}"
                )
            # Check scenario citation consistency when scenario was used
            if scenario and scenario.get("mode") != "list":
                if MANDATORY_SCENARIO_LABEL not in (draft_obj.get("full_text") or ""):
                    conflicts.append(
                        f"SCENARIO DISCLOSURE MISSING IN ALERT ({lang_code.upper()}): "
                        "Draft omits mandatory simulated-scenario disclaimer."
                    )
            # Check unverified/stale shelter citation conflict
            if sh_status != "verified" and sh_name and sh_name.lower() in (draft_obj.get("message_text") or "").lower():
                conflicts.append(
                    f"UNVERIFIED SHELTER CITED IN ALERT ({lang_code.upper()}): "
                    f"Draft mentions '{sh_name}' whose verification status is '{sh_status}'."
                )

        if sh_status != "verified":
            warnings.append(
                f"ALERT SHELTER STATUS ({alert_ctx.get('zone_id')}): Nearest shelter record status is '{sh_status}'; "
                "alert draft omits shelter travel instructions until field verification is logged."
            )

    # General scientific & demo limitations
    warnings.append("DEMO DATA: Citizen SOS calls and shelter occupancy counts are simulated for system evaluation.")
    warnings.append("GUARDRAIL: Risk scores indicate susceptibility, NOT deterministic flood probability or water depth.")
    warnings.append("ROAD NETWORK: Follows mapped OSM roads; passability not verified. Ground obstructions require field spotters.")
    if state.get("district", "").lower() == "kamrup metropolitan":
        warnings.append(
            "URBAN WATERLOGGING LIMITATION: Kamrup Metropolitan shares Fold 4 with Barpeta "
            "(GroupKFold AUC: 0.6054, the weakest evaluation fold in GroupKFold cross-validation). "
            "Model measures natural floodplain and hydrological susceptibility; localized Guwahati urban drainage clogs are unmonitored."
        )

    return {
        "conflicts_detected": conflicts,
        "limitations_warnings": warnings,
    }


def node_report_synthesizer(state: CoordinatorState) -> Dict[str, Any]:
    """Compiles the final actionable decision-support report tailored to invoked agents."""
    scenario = state.get("scenario_data")
    risk = state.get("risk_data") or {}
    evac = state.get("evac_data") or {}
    sos = state.get("sos_data") or {}
    alert = state.get("alert_data")
    conflicts = state.get("conflicts_detected") or []
    agent_errors = state.get("agent_errors") or []

    recommendations = []
    act_idx = 1

    # Scenario action
    if scenario and scenario.get("mode") != "list":
        rain = scenario.get("assumed_rainfall_mm", {})
        recommendations.append(
            RecommendedAction(
                id=f"ACT-0{act_idx}",
                priority="High",
                action=(
                    f"Review simulated '{scenario.get('scenario_label')}' scenario impact "
                    f"(assumed {rain.get('rain_7d_mm')}/{rain.get('rain_15d_mm')}/{rain.get('rain_30d_mm')} mm rain) "
                    "for preparedness staging only."
                ),
                rationale=(
                    f"Re-scored {scenario.get('zones_rescored', 0)} zones; "
                    f"High/Critical zone count delta: {scenario.get('high_risk_zone_delta', 0):+d}."
                ),
                requires_human_signoff=True,
            ).model_dump()
        )
        act_idx += 1

    # Risk action
    crit_count = risk.get("risk_metrics", {}).get("critical_count", 0)
    high_count = risk.get("risk_metrics", {}).get("high_count", 0)
    if risk and (crit_count > 0 or high_count > 0):
        recommendations.append(
            RecommendedAction(
                id=f"ACT-0{act_idx}",
                priority="Urgent" if crit_count > 0 else "High",
                action=f"Deploy flood monitoring patrols to top {min(4, crit_count + high_count)} vulnerable riverfront zones.",
                rationale="SHAP analysis identifies extreme susceptibility driven by low minimum elevation (<53m) and saturated 30-day precipitation.",
                requires_human_signoff=True,
            ).model_dump()
        )
        act_idx += 1

    # Evacuation & SOS actions (only if EvacuationPlannerAgent ran)
    if evac:
        pending = sos.get("pending_count", 0)
        if pending > 0:
            recommendations.append(
                RecommendedAction(
                    id=f"ACT-0{act_idx}",
                    priority="Urgent",
                    action=f"Assign standby rescue units (SDRF/NDRF) to {pending} pending citizen rescue requests.",
                    rationale=f"{sos.get('people_at_risk', 0)} citizens trapped, including {sos.get('medical_emergencies', 0)} reported medical emergencies.",
                    requires_human_signoff=True,
                ).model_dump()
            )
            act_idx += 1

        shelter_audit = evac.get("shelter_audit", {})
        dest = evac.get("corridor_evaluation", {}).get("destination_shelter", "designated shelter")
        recommendations.append(
            RecommendedAction(
                id=f"ACT-0{act_idx}",
                priority="High",
                action=f"Pre-position relief rations and medical staff at designated primary shelter: {dest}.",
                rationale=f"Primary verified safe route converges on {dest}; current demo occupancy is {shelter_audit.get('utilization_pct', 0)}%.",
                requires_human_signoff=True,
            ).model_dump()
        )
        act_idx += 1

    # Alert review action
    if alert:
        recommendations.append(
            RecommendedAction(
                id=f"ACT-0{act_idx}",
                priority="Urgent",
                action=(
                    f"Human authority review and sign-off required for copy-only {alert.get('channel', 'sms').upper()} "
                    f"alert draft targeting {alert.get('zone_id')}."
                ),
                rationale="System is copy-only (no auto-send); operator must record review and verify local advisories before manual broadcast.",
                requires_human_signoff=True,
            ).model_dump()
        )

    # Local deterministic synthesis builder (used directly or as guardrail fallback)
    sections: List[str] = [f"**Executive Briefing for {state['district']} Disaster Management Authority:**"]

    if scenario:
        sections.append(f"**Simulated What-If Scenario:** {scenario.get('template_summary', '')}")
    if risk:
        sections.append(
            f"**Flood Susceptibility Status:** {risk.get('severity_summary', 'Baseline evaluated.')} "
            "Scores reflect relative susceptibility, not deterministic water depth or flood probability."
        )
    if evac:
        shelter_audit = evac.get("shelter_audit", {})
        dest = evac.get("corridor_evaluation", {}).get("destination_shelter", "primary shelter")
        sections.append(
            f"**Evacuation Readiness & Logistics:** {shelter_audit.get('total_shelters', 0)} relief centers audited "
            f"with {shelter_audit.get('available_beds', 0):,} demo beds available; primary corridor connects to {dest}."
        )
    if alert:
        primary = alert.get("primary_draft", {})
        sh = (alert.get("context", {}).get("nearest_shelter") or {})
        sections.append(
            f"**Citizen Alert Draft (Copy-Only):** Prepared {alert.get('channel', 'sms').upper()} draft for "
            f"{alert.get('zone_id')} (status={primary.get('status', 'drafted')}, shelter verification={sh.get('data_status', 'unverified')}). "
            "Requires human review and manual dispatch; auto-send is disabled."
        )
    if conflicts:
        sections.append(f"**Validation & Conflicts:** {conflicts[0]}")
    else:
        sections.append("**Validation:** No guardrail or shelter-routing conflicts detected.")

    local_summary = "\n\n".join(sections)
    narrative_summary = None

    gemini_key = os.getenv("GEMINI_API_KEY")
    if gemini_key:
        try:
            prompt = (
                f"You are the Emergency Coordinator AI for JALDHRISHTI in {state['district']}. "
                f"Summarize these verified/simulated tool findings concisely for district authorities:\n"
                f"Scenario: {scenario.get('template_summary') if scenario else 'Not run'}\n"
                f"Risk: {risk.get('severity_summary') if risk else 'Not run'}\n"
                f"Alert zone: {alert.get('zone_id') if alert else 'Not run'}\n"
                f"Conflicts: {'; '.join(conflicts) if conflicts else 'None'}\n"
                f"Strict rules: Never say 'will flood', 'flood probability', 'is safe', or 'guaranteed'. "
                f"If simulated scenario ran, state assumed rainfall and mark simulated."
            )
            resp = httpx.post(
                f"https://generativelanguage.googleapis.com/v1beta/models/gemini-1.5-flash:generateContent?key={gemini_key}",
                json={"contents": [{"parts": [{"text": prompt}]}]},
                timeout=6.0,
            )
            if resp.status_code == 200:
                candidate = resp.json()["candidates"][0]["content"]["parts"][0]["text"].strip()
                if not check_banned_phrases(candidate, alert_mode=False):
                    narrative_summary = candidate
        except Exception:
            pass

    if not narrative_summary:
        narrative_summary = local_summary

    invoked_count = len([a for a in (state.get("agents_invoked") or []) if a != "Emergency Coordinator"])
    if agent_errors and invoked_count == 0:
        final_status = "failed"
    elif agent_errors:
        final_status = "partial"
    else:
        final_status = "completed"

    return {
        "summary": narrative_summary,
        "recommendations": recommendations,
        "status": final_status,
    }


def build_coordinator_graph() -> StateGraph:
    """Constructs the LangGraph StateGraph pipeline: Scenario -> Risk -> Evacuation -> Alert -> Validate -> Synthesize."""
    builder = StateGraph(CoordinatorState)

    builder.add_node("intent_router", node_intent_router)
    builder.add_node("scenario_analyst", node_scenario_analyst)
    builder.add_node("risk_analyst", node_risk_analyst)
    builder.add_node("evacuation_planner", node_evacuation_planner)
    builder.add_node("alert_drafter", node_alert_drafter)
    builder.add_node("conflict_validator", node_conflict_and_validation)
    builder.add_node("report_synthesizer", node_report_synthesizer)

    builder.add_edge(START, "intent_router")
    builder.add_edge("intent_router", "scenario_analyst")
    builder.add_edge("scenario_analyst", "risk_analyst")
    builder.add_edge("risk_analyst", "evacuation_planner")
    builder.add_edge("evacuation_planner", "alert_drafter")
    builder.add_edge("alert_drafter", "conflict_validator")
    builder.add_edge("conflict_validator", "report_synthesizer")
    builder.add_edge("report_synthesizer", END)

    return builder.compile()


# Global compiled workflow instance
_COORDINATOR_GRAPH = None


def get_coordinator_graph():
    global _COORDINATOR_GRAPH
    if _COORDINATOR_GRAPH is None:
        _COORDINATOR_GRAPH = build_coordinator_graph()
    return _COORDINATOR_GRAPH


def run_emergency_coordinator(req: AgentQueryRequest) -> AgentQueryResponse:
    """
    Main invocation point for the multi-agent decision-support pipeline.
    """
    start_time = time.time()
    graph = get_coordinator_graph()

    initial_state: CoordinatorState = {
        "query": req.query,
        "district": req.district or "Kamrup Metropolitan",
        "rain_7d": req.rain_7d_mm,
        "rain_15d": req.rain_15d_mm,
        "rain_30d": req.rain_30d_mm,
        "simulated": req.simulated or False,
        "staging_lat": 26.1812,
        "staging_lon": 91.7510,
        "intents": [],
        "agents_invoked": [],
        "tool_traces": [],
        "scenario_data": None,
        "scenario_cache": {},
        "risk_data": None,
        "evac_data": None,
        "sos_data": None,
        "alert_data": None,
        "agent_errors": [],
        "conflicts_detected": [],
        "limitations_warnings": [],
        "recommendations": [],
        "summary": "",
        "status": "in_progress",
    }

    result = graph.invoke(initial_state)
    duration = round(time.time() - start_time, 2)

    return AgentQueryResponse(
        query=req.query,
        district=result["district"],
        status=result.get("status", "completed"),
        agents_invoked=result.get("agents_invoked", []),
        tool_traces=[ToolTrace(**t) for t in result.get("tool_traces", [])],
        summary=result.get("summary", ""),
        risk_analysis=result.get("risk_data"),
        evacuation_plan=result.get("evac_data"),
        scenario_analysis=result.get("scenario_data"),
        alert_drafts=result.get("alert_data"),
        conflicts_detected=result.get("conflicts_detected", []),
        limitations_and_warnings=result.get("limitations_warnings", []),
        recommended_actions=[RecommendedAction(**a) for a in result.get("recommendations", [])],
        execution_duration_sec=duration,
    )
