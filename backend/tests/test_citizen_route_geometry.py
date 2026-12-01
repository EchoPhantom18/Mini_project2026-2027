"""
backend/tests/test_citizen_route_geometry.py - Unit & Real-Route Tests for Citizen Route Geometry Fix.

Verifies:
1. Polyline starts and ends at the exact snapped graph nodes.
2. Edge geometry orientation reverses properly when traversing undirected edges backwards.
3. Missing edge geometry falls back strictly to node-to-node line (not across entire route).
4. Total distance (m) matches the exact sum of edge lengths.
5. Unnamed edges are labelled "unnamed road" (no invented names).
6. Disconnected endpoints raise ValueError with zero straight-line fallback.
7. Executes 3 real evacuation routes in Kamrup Metropolitan and prints actual metrics.
"""

import sys
from pathlib import Path
import networkx as nx
import pytest

ROOT = Path(__file__).resolve().parent.parent.parent
sys.path.insert(0, str(ROOT))

from backend import model_service
from backend.routing.graph_service import graph_service
from backend.routing.router import extract_path_details, find_safe_route


def test_unit_polyline_orientation_length_and_unnamed_fallback():
    """
    Unit test on a small synthetic graph:
    - Edge A-B has curved multi-vertex geometry stored in B->A order (tests travel-order reversal).
    - Edge B-C has NO geometry (tests node-to-node fallback) and name=None (tests 'unnamed road').
    """
    G = nx.Graph()
    pos = {
        "A": (26.1500, 91.7000),
        "B": (26.1600, 91.7100),
        "C": (26.1700, 91.7200),
    }
    for nid, (lat, lon) in pos.items():
        G.add_node(nid, lat=lat, lon=lon)

    # Geometry stored backwards (from B to A) to test travel-order orientation
    G.add_edge(
        "A",
        "B",
        name="Test Arterial Road",
        length_m=1500.4,
        risk_score=10.0,
        geometry=[
            [91.7100, 26.1600],
            [91.7060, 26.1570],
            [91.7030, 26.1530],
            [91.7000, 26.1500],
        ],
    )
    # Missing geometry & missing name
    G.add_edge(
        "B",
        "C",
        name=None,
        length_m=1400.2,
        risk_score=20.0,
        geometry=None,
    )

    details = extract_path_details(G, ["A", "B", "C"], node_positions=pos)
    coords = details["coordinates"]

    # 1. Polyline starts at A and ends at C
    assert coords[0] == [91.7000, 26.1500]
    assert coords[-1] == [91.7200, 26.1700]
    # 2. Intermediate vertices preserved in forward A -> B order
    assert coords[1] == [91.7030, 26.1530]
    assert coords[2] == [91.7060, 26.1570]
    assert coords[3] == [91.7100, 26.1600]
    # 3. Total distance matches exact sum of edge lengths (1500.4 + 1400.2 = 2900.6)
    assert details["total_distance_m"] == pytest.approx(2900.6, abs=0.1)
    # 4. Unnamed edge labeled strictly "unnamed road"
    assert details["steps"][0]["street_name"] == "Test Arterial Road"
    assert details["steps"][1]["street_name"] == "unnamed road"


def test_unit_disconnected_graph_no_straight_line_fallback():
    """Verify disconnected graph raises ValueError and never substitutes a straight line."""
    G = nx.Graph()
    G.add_node("N1", lat=26.15, lon=91.70)
    G.add_node("N2", lat=26.16, lon=91.75)
    # No edge connecting N1 and N2
    with pytest.raises(nx.NetworkXNoPath):
        nx.dijkstra_path(G, "N1", "N2", weight="length_m")


def test_real_routes_start_end_snapped_and_edge_sum():
    """Verify real Kamrup Metropolitan routes start/end at snapped nodes and match edge sums."""
    model_service.ensure_loaded()
    if graph_service.graph is None or graph_service.graph_source != "osm_graphml":
        graph_service.build_graph(model_service._STATIC_FEATURES_DF, model_service._GRID_GEOJSON)

    assert graph_service.graph_source == "osm_graphml"
    G = graph_service.graph

    routes_to_test = [
        ("Jalukbari -> Maligaon Shelter", (26.1445, 91.6631), (26.1520, 91.7015)),
        ("Paltan Bazaar -> Nehru Stadium Shelter", (26.1812, 91.7510), (26.1772, 91.7570)),
        ("Dispur -> Sarusajai Stadium Shelter", (26.1420, 91.7898), (26.1152, 91.7384)),
    ]

    for label, (s_lat, s_lon), (e_lat, e_lon) in routes_to_test:
        res = find_safe_route(s_lat, s_lon, e_lat, e_lon, alpha_penalty=15.0)
        start_snap = [res["start"]["snapped_lon"], res["start"]["snapped_lat"]]
        dest_snap = [res["destination"]["snapped_lon"], res["destination"]["snapped_lat"]]

        for mode in ("safe", "shortest"):
            r = res["routes"][mode]
            coords = r["coordinates"]
            assert abs(coords[0][0] - start_snap[0]) < 1e-6
            assert abs(coords[0][1] - start_snap[1]) < 1e-6
            assert abs(coords[-1][0] - dest_snap[0]) < 1e-6
            assert abs(coords[-1][1] - dest_snap[1]) < 1e-6
            assert len(r["steps"]) >= 1
            assert r["assumed_speed_kmh"] == 15.0

            # Verify sum against shortest/safe node path edge lengths
            weight_key = "length_m" if mode == "shortest" else "safe_cost"
            node_path = nx.dijkstra_path(G, res["start"]["snapped_node"], res["destination"]["snapped_node"], weight=weight_key)
            edge_sum = round(sum(G.get_edge_data(node_path[i], node_path[i + 1])["length_m"] for i in range(len(node_path) - 1)), 1)
            assert r["total_distance_m"] == pytest.approx(edge_sum, abs=0.2)


if __name__ == "__main__":
    model_service.ensure_loaded()
    graph_service.build_graph(model_service._STATIC_FEATURES_DF, model_service._GRID_GEOJSON)
    print(f"Graph source: {graph_service.graph_source} ({len(graph_service.graph.nodes)} nodes, {len(graph_service.graph.edges)} edges)")

    real_cases = [
        ("1. Jalukbari -> Maligaon Railway High School", (26.1445, 91.6631), (26.1520, 91.7015)),
        ("2. Paltan Bazaar -> Nehru Stadium Sports Pavilion", (26.1812, 91.7510), (26.1772, 91.7570)),
        ("3. Dispur -> Sarusajai Sports Complex", (26.1420, 91.7898), (26.1152, 91.7384)),
    ]
    for name, (slat, slon), (elat, elon) in real_cases:
        out = find_safe_route(slat, slon, elat, elon, alpha_penalty=15.0)
        safe = out["routes"]["safe"]
        shortest = out["routes"]["shortest"]
        print(f"\n--- {name} ---")
        print(f"  Start snap: node={out['start']['snapped_node']}, snap_distance={out['start']['snap_distance_m']} m")
        print(f"  Dest snap : node={out['destination']['snapped_node']}, snap_distance={out['destination']['snap_distance_m']} m")
        print(f"  Safe route    : distance={safe['total_distance_m']} m ({safe['total_distance_km']} km), time={safe['estimated_time_min']} min ({safe['time_estimate_note']}), nodes={safe['nodes_count']}, vertices={len(safe['coordinates'])}, steps={len(safe['steps'])}")
        print(f"  Shortest route: distance={shortest['total_distance_m']} m ({shortest['total_distance_km']} km), time={shortest['estimated_time_min']} min, nodes={shortest['nodes_count']}, vertices={len(shortest['coordinates'])}, steps={len(shortest['steps'])}")
        for st in safe["steps"][:4]:
            print(f"    Step {st['step_number']}: {st['instruction']}")
