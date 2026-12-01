"""
backend/routing/router.py - A* and Dijkstra Evacuation Route Engine.

Optimizes evacuation paths by weighting mapped road lengths with modelled flood-risk scores.
Computes both:
1. Standard shortest distance path along mapped roads (ignoring flood risk)
2. Lower-risk evacuation path (penalizing and detouring around high modelled-risk zones)

Cost Function:
  Cost_safe = Length_m * (1.0 + alpha * (Risk / 100)^beta)
  If Risk >= 75 (Critical), Cost_safe = Length_m * 1000.0
"""

import math
from typing import Dict, Any, List, Tuple, Optional
import networkx as nx
import numpy as np

from backend.routing.graph_service import graph_service, haversine_distance, normalize_edge_name
from backend import model_service


DEFAULT_ALPHA_PENALTY = 15.0  # Weight penalty multiplier for flood risk
DEFAULT_BETA_EXPONENT = 2.0   # Non-linear quadratic penalty for severe flood zones
ASSUMED_EVACUATION_SPEED_KMH = 15.0  # Stated assumed cautious urban evacuation speed


def _get_node_pos(G: nx.Graph, node_id: str, node_positions: Optional[Dict[str, Tuple[float, float]]] = None) -> Tuple[float, float]:
    """Resolves (lat, lon) for a graph node from provided map, graph attributes, or global service."""
    if node_positions and node_id in node_positions:
        return node_positions[node_id]
    if node_id in G.nodes and "lat" in G.nodes[node_id] and "lon" in G.nodes[node_id]:
        return float(G.nodes[node_id]["lat"]), float(G.nodes[node_id]["lon"])
    if node_id in G.nodes and "y" in G.nodes[node_id] and "x" in G.nodes[node_id]:
        return float(G.nodes[node_id]["y"]), float(G.nodes[node_id]["x"])
    return graph_service.node_positions[node_id]


def _bearing_deg(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    """Computes forward azimuth bearing in degrees [0, 360) from point 1 to point 2."""
    phi1 = math.radians(lat1)
    phi2 = math.radians(lat2)
    dlam = math.radians(lon2 - lon1)
    y = math.sin(dlam) * math.cos(phi2)
    x = math.cos(phi1) * math.sin(phi2) - math.sin(phi1) * math.cos(phi2) * math.cos(dlam)
    brng = math.degrees(math.atan2(y, x))
    return (brng + 360.0) % 360.0


def _cardinal_direction(bearing: float) -> str:
    """Maps bearing degrees to plain-language cardinal direction."""
    dirs = ["north", "northeast", "east", "southeast", "south", "southwest", "west", "northwest"]
    idx = int((bearing + 22.5) // 45) % 8
    return dirs[idx]


def _classify_turn(prev_bearing: float, next_bearing: float) -> str:
    """Classifies turn maneuver in plain language from entry and exit bearings."""
    delta = (next_bearing - prev_bearing + 540.0) % 360.0 - 180.0
    abs_d = abs(delta)
    if abs_d < 25.0:
        return "Continue straight"
    if delta > 0:
        if delta < 60.0:
            return "Bear right"
        if delta <= 135.0:
            return "Turn right"
        return "Sharp right"
    else:
        if abs_d < 60.0:
            return "Bear left"
        if abs_d <= 135.0:
            return "Turn left"
        return "Sharp left"


def _format_step_distance(distance_m: float) -> str:
    """Formats step distance for plain-language instructions."""
    if distance_m >= 1000.0:
        return f"{distance_m / 1000.0:.2f} km"
    return f"{int(round(distance_m))} m"


def build_oriented_edge_coords(
    edge_data: Dict[str, Any],
    u_lat: float,
    u_lon: float,
    v_lat: float,
    v_lon: float,
) -> List[List[float]]:
    """
    Returns [lon, lat] coordinates for edge (u -> v) using edge geometry when present,
    oriented strictly in travel order from u to v. Falls back to node-to-node line only if absent.
    """
    raw_geom = edge_data.get("geometry")
    if raw_geom and len(raw_geom) >= 2:
        pts = [[float(p[0]), float(p[1])] for p in raw_geom]
        # Orient travel order u -> v based on distance to u
        d_first_u = haversine_distance(u_lat, u_lon, pts[0][1], pts[0][0])
        d_last_u = haversine_distance(u_lat, u_lon, pts[-1][1], pts[-1][0])
        if d_last_u < d_first_u:
            pts.reverse()
        # Ensure exact alignment with snapped start/end node endpoints
        if haversine_distance(u_lat, u_lon, pts[0][1], pts[0][0]) > 0.5:
            pts.insert(0, [round(u_lon, 7), round(u_lat, 7)])
        else:
            pts[0] = [round(u_lon, 7), round(u_lat, 7)]
        if haversine_distance(v_lat, v_lon, pts[-1][1], pts[-1][0]) > 0.5:
            pts.append([round(v_lon, 7), round(v_lat, 7)])
        else:
            pts[-1] = [round(v_lon, 7), round(v_lat, 7)]
        return pts

    return [[round(u_lon, 7), round(u_lat, 7)], [round(v_lon, 7), round(v_lat, 7)]]


def get_node_zone_risk(node_id: str, zone_scores: Dict[str, float]) -> float:
    """Returns the modelled flood risk score (0-100) for a given graph node."""
    if node_id.startswith("ZONE_"):
        zid = node_id.replace("ZONE_", "")
        return zone_scores.get(zid, 10.0)
    zid = graph_service.zone_lookup.get(node_id)
    if zid:
        return zone_scores.get(zid, 10.0)
    return 15.0


def assign_risk_weights(
    G: nx.Graph,
    zone_scores: Dict[str, float],
    alpha: float = DEFAULT_ALPHA_PENALTY,
    beta: float = DEFAULT_BETA_EXPONENT
):
    """Assigns distance and flood-risk-weighted traversal costs to every edge in the graph."""
    for u, v, data in G.edges(data=True):
        length_m = float(data.get("length_m", 1000.0))

        r_u = get_node_zone_risk(u, zone_scores)
        r_v = get_node_zone_risk(v, zone_scores)
        edge_risk = max(r_u, r_v)
        data["risk_score"] = round(edge_risk, 1)

        r_norm = edge_risk / 100.0
        if edge_risk >= 75.0:
            safe_cost = length_m * 1000.0
        else:
            safe_cost = length_m * (1.0 + alpha * (r_norm ** beta))

        data["safe_cost"] = safe_cost
        data["travel_time_min"] = (length_m / 1000.0) / ASSUMED_EVACUATION_SPEED_KMH * 60.0


def extract_path_details(
    G: nx.Graph,
    node_path: List[str],
    node_positions: Optional[Dict[str, Tuple[float, float]]] = None
) -> Dict[str, Any]:
    """
    Compiles oriented GeoJSON geometry, edge-summed length, estimated travel time,
    and turn-by-turn plain-language steps for a graph path.
    """
    if len(node_path) < 2:
        raise ValueError("Route path must contain at least 2 nodes.")

    total_distance_m = 0.0
    weighted_risk_sum = 0.0
    risk_samples = []
    high_risk_distance_m = 0.0
    coordinates: List[List[float]] = []
    raw_steps: List[Dict[str, Any]] = []
    prev_exit_bearing: Optional[float] = None

    for i in range(len(node_path) - 1):
        u = node_path[i]
        v = node_path[i + 1]
        edge_data = G.get_edge_data(u, v)
        if edge_data is None:
            raise ValueError(f"Missing edge data between {u} and {v}")

        u_lat, u_lon = _get_node_pos(G, u, node_positions)
        v_lat, v_lon = _get_node_pos(G, v, node_positions)

        dist = float(edge_data.get("length_m", haversine_distance(u_lat, u_lon, v_lat, v_lon)))
        risk = float(edge_data.get("risk_score", 10.0))
        street_name = normalize_edge_name(edge_data.get("name"))

        total_distance_m += dist
        weighted_risk_sum += risk * dist
        risk_samples.append(risk)
        if risk >= 50.0:
            high_risk_distance_m += dist

        seg_coords = build_oriented_edge_coords(edge_data, u_lat, u_lon, v_lat, v_lon)

        # Merge segment into continuous LineString coordinates
        if not coordinates:
            coordinates.extend(seg_coords)
        else:
            last = coordinates[-1]
            first = seg_coords[0]
            if abs(last[0] - first[0]) < 1e-6 and abs(last[1] - first[1]) < 1e-6:
                coordinates.extend(seg_coords[1:])
            else:
                coordinates.extend(seg_coords)

        # Compute entry and exit bearings for turn direction
        entry_bearing = _bearing_deg(seg_coords[0][1], seg_coords[0][0], seg_coords[1][1], seg_coords[1][0])
        exit_bearing = _bearing_deg(seg_coords[-2][1], seg_coords[-2][0], seg_coords[-1][1], seg_coords[-1][0])

        if i == 0 or prev_exit_bearing is None:
            turn_dir = f"Head {_cardinal_direction(entry_bearing)}"
        else:
            turn_dir = _classify_turn(prev_exit_bearing, entry_bearing)

        prev_exit_bearing = exit_bearing

        # Merge consecutive straight segments on the exact same named street
        if (
            raw_steps
            and turn_dir == "Continue straight"
            and raw_steps[-1]["street_name"] == street_name
        ):
            raw_steps[-1]["distance_m"] += dist
        else:
            raw_steps.append({
                "street_name": street_name,
                "distance_m": dist,
                "turn_direction": turn_dir
            })

    # Format final turn-by-turn steps
    steps: List[Dict[str, Any]] = []
    for idx, st in enumerate(raw_steps, start=1):
        d_m = round(st["distance_m"], 1)
        t_min = round((st["distance_m"] / 1000.0) / ASSUMED_EVACUATION_SPEED_KMH * 60.0, 1)
        s_name = st["street_name"]
        t_dir = st["turn_direction"]

        if idx == 1:
            instr = f"{t_dir} on {s_name} ({_format_step_distance(d_m)})"
        elif t_dir == "Continue straight":
            instr = f"Continue straight on {s_name} ({_format_step_distance(d_m)})"
        else:
            instr = f"{t_dir} onto {s_name} ({_format_step_distance(d_m)})"

        steps.append({
            "step_number": idx,
            "street_name": s_name,
            "distance_m": d_m,
            "estimated_time_min": t_min,
            "turn_direction": t_dir,
            "instruction": instr
        })

    estimated_time_min = round((total_distance_m / 1000.0) / ASSUMED_EVACUATION_SPEED_KMH * 60.0, 1)
    avg_risk = (weighted_risk_sum / total_distance_m) if total_distance_m > 0 else (float(np.mean(risk_samples)) if risk_samples else 0.0)
    max_risk = float(np.max(risk_samples)) if risk_samples else 0.0
    flood_exposed_pct = round((high_risk_distance_m / max(total_distance_m, 1.0)) * 100.0, 1)

    if max_risk < 25.0:
        safety_status = "Lower Modelled Susceptibility"
    elif max_risk < 50.0:
        safety_status = "Moderate Caution Advised"
    elif max_risk < 75.0:
        safety_status = "Warning: High Modelled Flood Zone Traversed"
    else:
        safety_status = "Hazard: Critical Modelled Risk Zone Encountered"

    return {
        "nodes_count": len(node_path),
        "coordinates": coordinates,
        "total_distance_km": round(total_distance_m / 1000.0, 2),
        "total_distance_m": round(total_distance_m, 1),
        "estimated_time_min": estimated_time_min,
        "assumed_speed_kmh": ASSUMED_EVACUATION_SPEED_KMH,
        "time_estimate_note": f"Estimate assuming {ASSUMED_EVACUATION_SPEED_KMH:.0f} km/h evacuation travel speed",
        "average_risk_score": round(avg_risk, 1),
        "max_risk_score": round(max_risk, 1),
        "flood_exposed_km": round(high_risk_distance_m / 1000.0, 2),
        "flood_exposed_pct": flood_exposed_pct,
        "safety_status": safety_status,
        "steps": steps,
        "geojson": {
            "type": "Feature",
            "geometry": {
                "type": "LineString",
                "coordinates": coordinates
            },
            "properties": {
                "distance_km": round(total_distance_m / 1000.0, 2),
                "distance_m": round(total_distance_m, 1),
                "avg_risk": round(avg_risk, 1),
                "max_risk": round(max_risk, 1),
                "safety_status": safety_status
            }
        }
    }


def find_safe_route(
    start_lat: float,
    start_lon: float,
    end_lat: float,
    end_lon: float,
    alpha_penalty: float = DEFAULT_ALPHA_PENALTY,
    district: str = "Kamrup Metropolitan",
    rain_7d: Optional[float] = None,
    rain_15d: Optional[float] = None,
    rain_30d: Optional[float] = None,
    simulated: bool = False
) -> Dict[str, Any]:
    """
    Computes both shortest path and lower-risk evacuation path between two GPS points.
    Returns snap connectors, oriented road geometries, edge-summed lengths, and turn steps.
    Raises ValueError if no connected road path exists (never draws a straight line substitute).
    """
    if graph_service.graph is None:
        model_service.ensure_loaded()
        graph_service.build_graph(
            model_service._STATIC_FEATURES_DF,
            model_service._GRID_GEOJSON
        )

    G = graph_service.graph

    zones_geojson = model_service.get_zones_with_risk(
        district=district,
        rain_7d=rain_7d,
        rain_15d=rain_15d,
        rain_30d=rain_30d,
        simulated=simulated
    )
    zone_scores = {
        f["properties"]["zone_id"]: f["properties"]["risk_score"]
        for f in zones_geojson.get("features", [])
    }

    assign_risk_weights(G, zone_scores, alpha=alpha_penalty)

    start_node, start_snap_m = graph_service.find_nearest_node(start_lat, start_lon)
    end_node, end_snap_m = graph_service.find_nearest_node(end_lat, end_lon)

    if start_node == end_node:
        raise ValueError("Start and end locations snap to the same graph node. Choose farther points.")

    start_snap_lat, start_snap_lon = graph_service.node_positions[start_node]
    end_snap_lat, end_snap_lon = graph_service.node_positions[end_node]

    try:
        shortest_nodes = nx.dijkstra_path(G, start_node, end_node, weight="length_m")
        shortest_route = extract_path_details(G, shortest_nodes)
    except nx.NetworkXNoPath:
        raise ValueError(
            f"No mapped road route found between ({start_lat:.4f}, {start_lon:.4f}) and ({end_lat:.4f}, {end_lon:.4f})."
        )

    try:
        safe_nodes = nx.dijkstra_path(G, start_node, end_node, weight="safe_cost")
        safe_route = extract_path_details(G, safe_nodes)
    except nx.NetworkXNoPath:
        raise ValueError(
            f"No traversable lower-risk road route found between ({start_lat:.4f}, {start_lon:.4f}) and ({end_lat:.4f}, {end_lon:.4f})."
        )

    risk_reduction_pct = round(
        max(0.0, (shortest_route["average_risk_score"] - safe_route["average_risk_score"]) / max(shortest_route["average_risk_score"], 0.1) * 100.0),
        1
    )
    distance_overhead_km = round(safe_route["total_distance_km"] - shortest_route["total_distance_km"], 2)

    start_conn_coords = [[round(start_lon, 7), round(start_lat, 7)], [round(start_snap_lon, 7), round(start_snap_lat, 7)]]
    end_conn_coords = [[round(end_snap_lon, 7), round(end_snap_lat, 7)], [round(end_lon, 7), round(end_lat, 7)]]

    return {
        "status": "success",
        "graph_source": graph_service.graph_source,
        "start": {
            "lat": start_lat,
            "lon": start_lon,
            "snapped_node": start_node,
            "snapped_lat": round(start_snap_lat, 7),
            "snapped_lon": round(start_snap_lon, 7),
            "snap_distance_m": round(start_snap_m, 1),
            "connector_coordinates": start_conn_coords,
            "connector_geojson": {
                "type": "Feature",
                "geometry": {"type": "LineString", "coordinates": start_conn_coords},
                "properties": {"kind": "start_connector", "snap_distance_m": round(start_snap_m, 1)}
            }
        },
        "destination": {
            "lat": end_lat,
            "lon": end_lon,
            "snapped_node": end_node,
            "snapped_lat": round(end_snap_lat, 7),
            "snapped_lon": round(end_snap_lon, 7),
            "snap_distance_m": round(end_snap_m, 1),
            "connector_coordinates": end_conn_coords,
            "connector_geojson": {
                "type": "Feature",
                "geometry": {"type": "LineString", "coordinates": end_conn_coords},
                "properties": {"kind": "destination_connector", "snap_distance_m": round(end_snap_m, 1)}
            }
        },
        "safety_comparison": {
            "risk_reduction_pct": risk_reduction_pct,
            "distance_overhead_km": distance_overhead_km,
            "shortest_path_max_risk": shortest_route["max_risk_score"],
            "safe_path_max_risk": safe_route["max_risk_score"],
            "recommendation": (
                "Lower modelled risk route detours around higher-susceptibility zones"
                if safe_route["max_risk_score"] < shortest_route["max_risk_score"] or safe_route["average_risk_score"] < shortest_route["average_risk_score"]
                else "Both routes follow the same lowest-risk mapped corridor"
            )
        },
        "routes": {
            "shortest": shortest_route,
            "safe": safe_route
        },
        "simulated": simulated
    }
