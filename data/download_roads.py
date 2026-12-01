"""
data/download_roads.py - Download Guwahati arterial, primary, secondary, tertiary, and residential road network.
Saves simplified OSMnx NetworkX graph with real street geometries and attributes to:
data/processed/guwahati_roads.graphml
"""
import time
import urllib.request
from pathlib import Path
import osmnx as ox

OUT_PATH = Path(r"c:\mini_project\data\processed\guwahati_roads.graphml")
XML_TMP_PATH = Path(r"c:\mini_project\data\processed\guwahati_roads.osm.xml")


def download():
    if OUT_PATH.exists() and OUT_PATH.stat().st_size > 50000:
        print(f"Graph already exists at {OUT_PATH}. Skipping download.")
        return

    # Guwahati urban bounding box covering all 8 shelters and landmarks:
    # bottom=26.08, left=91.60, top=26.22, right=91.85
    overpass_query = """[out:xml][timeout:45];
(
  way["highway"~"motorway|trunk|primary|secondary|tertiary|motorway_link|trunk_link|primary_link|secondary_link|tertiary_link"](26.08, 91.60, 26.22, 91.85);
);
(._;>;);
out body;"""

    endpoints = [
        "https://maps.mail.ru/osm/tools/overpass/api/interpreter",
        "https://overpass-api.de/api/interpreter",
        "https://overpass.kumi.systems/api/interpreter",
    ]

    for ep in endpoints:
        print(f"Attempting OSM XML download via {ep}...", flush=True)
        t0 = time.time()
        try:
            req = urllib.request.Request(
                ep,
                data=overpass_query.encode("utf-8"),
                headers={"User-Agent": "JaldhrishtiRouter/1.0"}
            )
            with urllib.request.urlopen(req, timeout=45) as resp:
                xml_bytes = resp.read()
            print(f"Downloaded {len(xml_bytes) / (1024 * 1024):.2f} MB XML in {time.time() - t0:.1f}s", flush=True)

            OUT_PATH.parent.mkdir(parents=True, exist_ok=True)
            XML_TMP_PATH.write_bytes(xml_bytes)

            print("Parsing and simplifying OSMnx road graph...", flush=True)
            G = ox.graph.graph_from_xml(XML_TMP_PATH, simplify=True, retain_all=False)
            print(f"Built graph: {len(G.nodes)} nodes, {len(G.edges)} edges", flush=True)

            ox.save_graphml(G, OUT_PATH)
            XML_TMP_PATH.unlink(missing_ok=True)
            print(f"Successfully saved road graph to {OUT_PATH} ({OUT_PATH.stat().st_size / (1024 * 1024):.2f} MB)", flush=True)
            return
        except Exception as e:
            print(f"Failed on {ep}: {e}", flush=True)
            XML_TMP_PATH.unlink(missing_ok=True)

    raise RuntimeError("Could not download Guwahati OSM road graph from any Overpass mirror.")


if __name__ == "__main__":
    download()
