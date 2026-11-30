"""
backend/agents/evacuation_planner.py - Evacuation & Shelter Planner Specialist Agent.

Responsibilities:
- Inspects designated relief shelter capacity, availability, and elevation safety.
- Evaluates evacuation corridors comparing risk-penalized safe routes vs shortest paths.
- Flags unverified roads, capacity bottlenecks, and unmonitored links.
- Enforces strict safety guardrails: NEVER invent unverified routes.
"""
from typing import Dict, Any, List, Optional, Tuple
from backend.agents.tools import (
    tool_query_shelters_capacity,
    tool_evaluate_evacuation_corridors
)
from backend.agents.schemas import ToolTrace


class EvacuationPlannerAgent:
    """Specialist agent planning safe shelter allocations and risk-aware evacuation corridors."""

    def __init__(self):
        self.name = "Evacuation & Shelter Planner"
        self.role = "Shelter Capacity Auditor & Risk-Aware Route Corridor Specialist"

    def run(
        self,
        district: str = "Kamrup Metropolitan",
        staging_lat: float = 26.1812,
        staging_lon: float = 91.7510,
        rain_7d: Optional[float] = None
    ) -> Tuple[Dict[str, Any], List[ToolTrace]]:
        traces: List[ToolTrace] = []

        # 1. Audit designated relief shelter capacities
        shelter_data = tool_query_shelters_capacity(district=district)
        v_counts = shelter_data.get("verification_counts", {})
        v_summary_str = f"{v_counts.get('verified', 0)} verified, {v_counts.get('stale', 0)} stale, {v_counts.get('unverified', 0)} unverified"
        traces.append(ToolTrace(
            tool_name="tool_query_shelters_capacity",
            agent=self.name,
            status="success",
            input_params={"district": district},
            output_summary=f"Audited {shelter_data['total_shelters']} shelters ({v_summary_str}): {shelter_data['total_available_beds']} beds free ({shelter_data['overall_occupancy_pct']}% utilized)",
            data_source=shelter_data["data_source"],
            execution_time_ms=shelter_data["execution_ms"]
        ))

        # 2. Evaluate candidate evacuation corridors from staging origin
        corridor_data = tool_evaluate_evacuation_corridors(
            origin_lat=staging_lat,
            origin_lon=staging_lon,
            district=district,
            rain_7d=rain_7d
        )
        route_comp = corridor_data.get("route_comparison")
        route_summary = "Evaluated primary evacuation corridor to " + (route_comp.get("destination_shelter", "shelter") if route_comp else "nearest shelter")
        traces.append(ToolTrace(
            tool_name="tool_evaluate_evacuation_corridors",
            agent=self.name,
            status="success",
            input_params={"origin_lat": staging_lat, "origin_lon": staging_lon, "district": district},
            output_summary=route_summary,
            data_source=corridor_data["data_source"],
            execution_time_ms=corridor_data["execution_ms"]
        ))

        # 3. Assemble findings & verification warnings
        bottlenecks = shelter_data.get("bottlenecks", [])
        total_avail = shelter_data["total_available_beds"]

        unverified_flags = [
            "Minor rural alleyways and unpaved riverbank tracks are not verified for heavy vehicle access.",
            "Real-time road surface water depths and fallen tree obstructions require field spotters."
        ]
        if v_counts.get("unverified", 0) > 0 or v_counts.get("stale", 0) > 0:
            unverified_flags.append(
                f"SHELTER VERIFICATION ALERT: {v_counts.get('unverified', 0)} shelter(s) are unverified and {v_counts.get('stale', 0)} shelter(s) have stale verification (> {v_counts.get('stale_threshold_days', 7)} days). Ground confirmation of facility readiness is mandatory."
            )

        planner_output = {
            "agent": self.name,
            "district": district,
            "staging_origin": {"lat": staging_lat, "lon": staging_lon},
            "shelter_audit": {
                "total_shelters": shelter_data["total_shelters"],
                "total_capacity_beds": shelter_data["total_capacity_beds"],
                "occupied_beds": shelter_data["total_occupied_beds"],
                "available_beds": total_avail,
                "utilization_pct": shelter_data["overall_occupancy_pct"],
                "bottlenecks": bottlenecks,
                "verification_counts": v_counts,
                "shelters_sample": [
                    {
                        "name": s["name"],
                        "data_status": s.get("data_status", "unverified"),
                        "available_beds": s["available_beds"],
                        "occupancy_pct": s["occupancy_pct"],
                        "elevation_m": s["elevation_m"],
                        "status": s["status"],
                        "verified_by": s.get("verified_by"),
                        "verified_at": s.get("verified_at")
                    }
                    for s in shelter_data.get("shelters", [])[:5]
                ]
            },
            "corridor_evaluation": route_comp,
            "verification_status": {
                "road_network": "Mapped OpenStreetMap road segments; passability and water depth not verified.",
                "shelter_data": f"DB status: {v_counts.get('verified', 0)} verified fresh, {v_counts.get('stale', 0)} stale, {v_counts.get('unverified', 0)} unverified.",
                "verification_disclaimer": "Shelter verification confirms facility location/existence only; bed capacity and current occupancy are DEMO DATA."
            },
            "unverified_flags": unverified_flags,
            "strict_routing_guardrail": (
                "ROUTING SAFETY DIRECTIVE: Evacuation corridors strictly follow mapped OSM roads; "
                "passability not verified. No paths are extrapolated across unmapped terrain or unverified waterways."
            )
        }

        return planner_output, traces
