"""
backend/agents/scenario_agent.py - Specialist Scenario / What-If Simulation Agent.

Thin orchestrator over existing simulator tools (`list_scenarios`, `run_scenario`,
`compare_scenarios`) with per-request caching, strict guardrail compliance, and
deterministic no-LLM template summaries.
"""

import re
from typing import Dict, Any, List, Optional, Tuple

from backend.agents.schemas import ToolTrace, ToolResult
from backend.agents.guardrails import sanitize_untrusted_text, check_banned_phrases
from backend.agents.tools import (
    tool_list_scenarios,
    tool_run_scenario,
    tool_compare_scenarios,
)
from backend.simulation.simulator import SIMULATION_PRESETS


class ScenarioAgent:
    """
    Agent 4: Scenario / What-If Agent.
    Evaluates hypothetical rainfall assumptions via the existing simulation engine.
    Always marks output data_status='simulated' and reports risk-score changes only.
    """

    name = "Scenario / What-If Agent"

    @staticmethod
    def _match_presets_in_query(query_lower: str) -> List[str]:
        """Finds all scenario preset IDs mentioned in the query, in order of appearance."""
        matches: List[Tuple[int, str]] = []
        for p in SIMULATION_PRESETS:
            pid = p["id"].lower()
            pname = p["name"].lower()
            idx_name = query_lower.find(pname)
            idx_id = query_lower.find(pid)
            idx = idx_name if idx_name != -1 else idx_id
            # Also match key distinct words if exact full phrase isn't typed
            if idx == -1:
                if pid == "heavy_monsoon_surge" and ("heavy monsoon" in query_lower or "monsoon surge" in query_lower or "downpour" in query_lower):
                    idx = max(query_lower.find("heavy monsoon"), query_lower.find("monsoon surge"), query_lower.find("downpour"))
                elif pid == "extreme_cloudburst" and ("cloudburst" in query_lower or "foothills" in query_lower):
                    idx = max(query_lower.find("cloudburst"), query_lower.find("foothills"))
                elif pid == "catastrophic_century_flood" and ("catastrophic" in query_lower or "100-year" in query_lower or "overflow" in query_lower):
                    idx = max(query_lower.find("catastrophic"), query_lower.find("100-year"), query_lower.find("overflow"))
                elif pid == "monsoon_baseline" and "baseline" in query_lower:
                    idx = query_lower.find("baseline")
            if idx != -1:
                matches.append((idx, p["id"]))
        matches.sort(key=lambda x: x[0])
        seen: List[str] = []
        for _, pid in matches:
            if pid not in seen:
                seen.append(pid)
        return seen

    @staticmethod
    def _trace_from_result(agent_name: str, input_params: Dict[str, Any], res: ToolResult, summary: str) -> ToolTrace:
        return ToolTrace(
            tool_name=res.tool_name,
            agent=agent_name,
            status=res.status,
            data_status=res.data_status,
            input_params=input_params,
            output_summary=summary,
            data_source=res.data_source,
            execution_time_ms=res.execution_ms,
        )

    def run(
        self,
        query: str,
        district: str = "Kamrup Metropolitan",
        rain_7d_mm: Optional[float] = None,
        rain_15d_mm: Optional[float] = None,
        rain_30d_mm: Optional[float] = None,
        cache: Optional[Dict[str, Any]] = None,
    ) -> Tuple[Dict[str, Any], List[ToolTrace]]:
        traces: List[ToolTrace] = []
        clean_query = sanitize_untrusted_text(query)
        q_low = clean_query.lower()

        if cache is None:
            cache = {}

        # Always allow discovering presets cheaply
        list_res = tool_list_scenarios()
        presets_info = list_res.data
        preset_items = presets_info.get("presets", [])
        traces.append(
            self._trace_from_result(
                self.name,
                {"district": district},
                list_res,
                f"Loaded {len(preset_items)} hand-authored demo scenario presets.",
            )
        )

        # Check explicit compare intent
        is_compare = any(k in q_low for k in ["compare", "versus", " vs ", "difference between"])
        matched_presets = self._match_presets_in_query(q_low)

        # Extract numeric rainfall override from query if user didn't pass request fields
        inferred_r7 = rain_7d_mm
        if inferred_r7 is None and not matched_presets:
            m = re.search(r"(\d+(?:\.\d+)?)\s*mm\b", q_low)
            if m:
                inferred_r7 = float(m.group(1))

        list_only = (
            any(k in q_low for k in ["list scenario", "available scenario", "what scenario", "which preset", "list preset"])
            and not is_compare
            and not matched_presets
            and inferred_r7 is None
            and rain_15d_mm is None
            and rain_30d_mm is None
        )

        if list_only:
            lines = [
                f"- {p['label']} (preset id: {p['id']}): assumed "
                f"{p['assumed_rainfall_mm']['rain_7d']} / {p['assumed_rainfall_mm']['rain_15d']} / {p['assumed_rainfall_mm']['rain_30d']} mm (7d/15d/30d)"
                for p in preset_items
            ]
            disclaimer = presets_info.get("preset_disclaimer", "")
            template_summary = (
                "Available hand-authored demo rainfall scenarios (data_status: simulated):\n"
                + "\n".join(lines)
                + f"\nNote: {disclaimer}"
            )
            return {
                "mode": "list",
                "data_status": "simulated",
                "district": district,
                "presets": preset_items,
                "preset_note": disclaimer,
                "template_summary": template_summary,
                "warnings": [disclaimer],
            }, traces

        comparison_data: Optional[Dict[str, Any]] = None
        if is_compare:
            scen_a = matched_presets[0] if len(matched_presets) >= 1 else "monsoon_baseline"
            scen_b = matched_presets[1] if len(matched_presets) >= 2 else "heavy_monsoon_surge"
            cmp_res = tool_compare_scenarios(
                scenario_a=scen_a,
                scenario_b=scen_b,
                district=district,
                cache=cache,
            )
            comparison_data = cmp_res.data
            traces.append(
                self._trace_from_result(
                    self.name,
                    {"scenario_a": scen_a, "scenario_b": scen_b, "district": district},
                    cmp_res,
                    (
                        f"Compared '{comparison_data['scenario_a']['label']}' vs "
                        f"'{comparison_data['scenario_b']['label']}': high/critical zone count delta = "
                        f"{comparison_data['high_risk_zone_count_diff']:+d}."
                    ),
                )
            )
            # Populate primary scenario view using scenario_b (cached, no double run)
            primary_res = tool_run_scenario(preset=scen_b, district=district, cache=cache)
        else:
            chosen_preset = matched_presets[0] if matched_presets else (
                None if (inferred_r7 is not None or rain_15d_mm is not None or rain_30d_mm is not None) else "heavy_monsoon_surge"
            )
            primary_res = tool_run_scenario(
                preset=chosen_preset,
                rain_7d_mm=inferred_r7,
                rain_15d_mm=rain_15d_mm,
                rain_30d_mm=rain_30d_mm,
                district=district,
                cache=cache,
            )

        scen_data = primary_res.data
        traces.append(
            self._trace_from_result(
                self.name,
                {
                    "preset": scen_data.get("preset_id"),
                    "district": district,
                    "rain_7d_mm": scen_data["assumed_rainfall_mm"]["rain_7d_mm"],
                    "rain_15d_mm": scen_data["assumed_rainfall_mm"]["rain_15d_mm"],
                    "rain_30d_mm": scen_data["assumed_rainfall_mm"]["rain_30d_mm"],
                },
                primary_res,
                (
                    f"Simulated '{scen_data['scenario_label']}' in {district}: "
                    f"{scen_data['zones_rescored']} zones re-scored, high/critical delta "
                    f"{scen_data['high_risk_zone_delta']:+d}."
                ),
            )
        )

        rain = scen_data["assumed_rainfall_mm"]
        top_zones = scen_data.get("top_changed_zones", [])
        top_zone_str = ", ".join(
            f"{z['zone_id']} ({z['baseline_score']} -> {z['simulated_score']}, delta {z['score_delta']:+.1f})"
            for z in top_zones[:3]
        ) or "none"
        shelters_new = scen_data.get("shelters_in_newly_high_risk_zones", [])
        shelters_str = ", ".join(
            f"{s['name']} ({s['zone_id']})" for s in shelters_new[:5]
        ) or "none"

        template_summary = (
            f"[SIMULATED SCENARIO - {scen_data['scenario_label']}] "
            f"Assumed rainfall: {rain['rain_7d_mm']} mm (7d), {rain['rain_15d_mm']} mm (15d), "
            f"{rain['rain_30d_mm']} mm (30d) for {district}. "
            f"{scen_data['zones_rescored']} zones were re-scored; High/Critical zone count changed by "
            f"{scen_data['high_risk_zone_delta']:+d} "
            f"(from {scen_data['baseline_high_or_critical_count']} to {scen_data['simulated_high_or_critical_count']}), "
            f"mean score change {scen_data['mean_risk_score_change']:+.1f}. "
            f"Largest zone risk-score changes: {top_zone_str}. "
            f"Shelters in newly high-risk zones: {shelters_str}. "
            f"Note: {scen_data['preset_note']} Reports modelled risk-score shifts only."
        )

        if comparison_data:
            template_summary += (
                f" Comparison ({comparison_data['scenario_a']['label']} vs "
                f"{comparison_data['scenario_b']['label']}): high/critical zone count difference = "
                f"{comparison_data['high_risk_zone_count_diff']:+d}, elevated shelter count difference = "
                f"{comparison_data['elevated_shelter_count_diff']:+d}."
            )

        # Self-check template against banned phrases
        banned = check_banned_phrases(template_summary, alert_mode=False)
        if banned:
            raise ValueError(f"Scenario summary violated guardrails: {banned}")

        # Keep frontend/coordinator payload compact by stripping heavy raw zone lists if present
        output_payload = {
            "mode": "compare" if comparison_data else "run",
            "data_status": "simulated",
            "preset_id": scen_data.get("preset_id"),
            "scenario_label": scen_data.get("scenario_label"),
            "district": district,
            "assumed_rainfall_mm": rain,
            "baseline_rainfall_mm": scen_data.get("baseline_rainfall_mm"),
            "zones_rescored": scen_data.get("zones_rescored"),
            "baseline_high_or_critical_count": scen_data.get("baseline_high_or_critical_count"),
            "simulated_high_or_critical_count": scen_data.get("simulated_high_or_critical_count"),
            "high_risk_zone_delta": scen_data.get("high_risk_zone_delta"),
            "newly_critical_zones_count": scen_data.get("newly_critical_zones_count"),
            "newly_high_risk_zones_count": scen_data.get("newly_high_risk_zones_count"),
            "mean_risk_score_change": scen_data.get("mean_risk_score_change"),
            "max_risk_score_change": scen_data.get("max_risk_score_change"),
            "top_changed_zones": top_zones,
            "shelters_in_newly_high_risk_zones": shelters_new,
            "all_elevated_risk_shelters": scen_data.get("all_elevated_risk_shelters", []),
            "baseline_summary": scen_data.get("baseline_summary"),
            "simulated_summary": scen_data.get("simulated_summary"),
            "preset_note": scen_data.get("preset_note"),
            "comparison": comparison_data,
            "cache_hit": scen_data.get("cache_hit", False),
            "template_summary": template_summary,
            "warnings": [
                scen_data.get("preset_note", ""),
                "Simulated risk-score changes only; does not predict flood probability, water depth, extent, or timing.",
            ],
        }
        return output_payload, traces
