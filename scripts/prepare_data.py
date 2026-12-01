"""Módulo 1: OSMnx -> grafo métrico e GeoJSON. Não simula incêndios."""
import argparse
import json
from datetime import datetime, timezone
from pathlib import Path
import math
import subprocess
import sys

import networkx as nx
import osmnx as ox
from pyproj import Transformer
from shapely.geometry import LineString, mapping

ROOT = Path(__file__).resolve().parents[1]


def write_json(path, value):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(value, ensure_ascii=False, allow_nan=False, separators=(",", ":")), encoding="utf-8")


def validate_graph(data, limits):
    nodes = {n["id"]: n for n in data["nodes"]}
    assert nodes and len(nodes) == len(data["nodes"]), "Nós vazios ou duplicados"
    assert len(nodes) <= limits["nodes"], "Limite de nós: reduza o recorte ou ajuste a configuração"
    assert 0 < len(data["edges"]) <= limits["edges"], "Quantidade inválida de arestas"
    assert len({e["id"] for e in data["edges"]}) == len(data["edges"]), "Arestas duplicadas"
    for n in nodes.values():
        assert all(math.isfinite(n[p]) for p in ("x", "y", "lat", "lon"))
    for e in data["edges"]:
        assert e["u"] in nodes and e["v"] in nodes
        assert math.isfinite(e["length"]) and e["length"] > 0
        assert math.isfinite(e["speedFactor"]) and e["speedFactor"] > 0
        assert all(math.isfinite(v) for p in e["xy"] for v in p)
        line = LineString(e["xy"])
        assert math.isclose(line.length, e["length"], rel_tol=1e-10)
        for p, node_id in ((e["xy"][0], e["u"]), (e["xy"][-1], e["v"])):
            n = nodes[node_id]
            assert math.dist(p, [n["x"], n["y"]]) < 0.01, "Geometria com sentido incorreto"
        chord = math.dist(e["xy"][0], e["xy"][-1])
        assert e["length"] + 1e-8 >= chord
    return {"nodes": len(nodes), "edges": len(data["edges"])}


def export_graph(graph, config):
    """Preserva u/v/key; comprimentos e heurística usam a mesma projeção."""
    graph = ox.project_graph(graph)
    to_wgs = Transformer.from_crs(graph.graph["crs"], 4326, always_xy=True)
    nodes = []
    for node_id, attrs in graph.nodes(data=True):
        lon, lat = to_wgs.transform(attrs["x"], attrs["y"])
        nodes.append(dict(id=str(node_id), x=attrs["x"], y=attrs["y"], lat=lat, lon=lon))
    edges, features = [], []
    for u, v, key, attrs in graph.edges(keys=True, data=True):
        start = (graph.nodes[u]["x"], graph.nodes[u]["y"])
        end = (graph.nodes[v]["x"], graph.nodes[v]["y"])
        coords = list(attrs.get("geometry", LineString([start, end])).coords)
        if math.dist(coords[-1], start) < math.dist(coords[0], start):
            coords.reverse()
        coords[0], coords[-1] = start, end
        line = LineString(coords)
        if line.length <= 0:
            raise ValueError(f"Aresta sem comprimento: {u}/{v}/{key}")
        edge_id = f"{u}:{v}:{key}"
        tags = {k: str(attrs[k]) for k in ("name", "highway", "access", "foot", "surface", "wheelchair") if k in attrs}
        allowed = tags.get("foot") != "no" and (tags.get("access") not in ("no", "private") or tags.get("foot") in ("yes", "designated", "permissive"))
        edge = dict(id=edge_id, u=str(u), v=str(v), key=str(key), length=line.length,
                    xy=[list(p) for p in coords], speedFactor=1, accessible=allowed, tags=tags)
        edges.append(edge)
        features.append(dict(type="Feature", properties=dict(id=edge_id, **tags),
                             geometry=dict(type="LineString", coordinates=[list(to_wgs.transform(*p)) for p in coords])))
    result = dict(schemaVersion=1, name=config["name"], crs=str(graph.graph["crs"]), nodes=nodes, edges=edges,
                  metadata=dict(source="OpenStreetMap / OSMnx", attribution="© OpenStreetMap contributors", license="ODbL-1.0",
                                acquiredAt=datetime.now(timezone.utc).isoformat(), center=config["center"], radiusM=config["radius_m"],
                                osmnxVersion=ox.__version__, networkType="walk", accessibility="Somente restrições explícitas disponíveis; não certifica acessibilidade"))
    # O exemplo inicial deixa margem temporal para arredondamentos e desvios.
    reachable = nx.MultiDiGraph()
    reachable.add_nodes_from(n["id"] for n in nodes)
    for edge in edges:
        if edge["accessible"]: reachable.add_edge(edge["u"],edge["v"],weight=edge["length"])
    origin=min(nodes,key=lambda n:n["x"]+n["y"])["id"]
    distances=nx.single_source_dijkstra_path_length(reachable,origin)
    budget=config.get("horizon_s",600)*config.get("speed_mps",1.4)*0.65
    options=[(distance,node) for node,distance in distances.items() if 0<distance<=budget]
    if options:
        distance,destination=max(options)
        result["demo"]=dict(origin=origin,destination=destination,staticDistance=distance)
    validate_graph(result, config["limits"])
    return result, dict(type="FeatureCollection", features=features)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--config", type=Path, default=ROOT / "config/demo.json")
    parser.add_argument("--graphml", type=Path, help="Reutilizar aquisição OSM local")
    parser.add_argument("--skip-surfaces", action="store_true", help="Exportar superfícies desconhecidas sem consulta complementar")
    parser.add_argument("--surfaces-only", action="store_true", help=argparse.SUPPRESS)
    args = parser.parse_args()
    config = json.loads(args.config.read_text(encoding="utf-8"))
    ox.settings.use_cache = True
    ox.settings.cache_folder = str(ROOT / "cache/osm")
    ox.settings.requests_timeout = 90
    ox.settings.useful_tags_way = list(set(ox.settings.useful_tags_way + ["foot", "access", "surface", "wheelchair"]))
    if args.surfaces_only:
        acquire_surfaces()
        return
    graph = ox.load_graphml(args.graphml) if args.graphml else ox.graph_from_point(tuple(config["center"]), dist=config["radius_m"], network_type="walk", retain_all=False)
    raw_path = ROOT / "data/source/network.graphml"
    raw_path.parent.mkdir(parents=True, exist_ok=True)
    ox.save_graphml(graph, raw_path)
    data, geojson = export_graph(graph, config)
    write_json(ROOT / "web/data/graph.json", data)
    write_json(ROOT / "web/data/network.geojson", geojson)
    try:
        if args.skip_surfaces:
            raise RuntimeError("consulta omitida explicitamente")
        subprocess.run([sys.executable, str(Path(__file__).resolve()), "--surfaces-only"], check=True, timeout=120, capture_output=True, text=True)
        surfaces = json.loads((ROOT / "web/data/surfaces.geojson").read_text(encoding="utf-8"))
        data["metadata"]["surfaceStatus"] = "obtidas; ausências permanecem desconhecidas"
    except Exception as exc:
        surfaces = dict(type="FeatureCollection", features=[])
        data["metadata"]["surfaceStatus"] = f"indisponíveis: {type(exc).__name__}; usar classe desconhecida"
    write_json(ROOT / "web/data/surfaces.geojson", surfaces)
    write_json(ROOT / "web/data/graph.json", data)
    write_json(ROOT / "web/data/config.json", config)
    report = validate_graph(data, config["limits"])
    report["surfaceFeatures"] = len(surfaces["features"])
    report["weakComponents"] = nx.number_weakly_connected_components(graph)
    write_json(ROOT / "artifacts/module1.json", report)
    print(json.dumps(report))


def acquire_surfaces():
    """Consulta opcional isolada: o processo pai aplica limite de 120 segundos."""
    data = json.loads((ROOT / "web/data/graph.json").read_text(encoding="utf-8"))
    from shapely.geometry import MultiPoint
    polygon = MultiPoint([(n["lon"], n["lat"]) for n in data["nodes"]]).convex_hull.buffer(0.0005)
    features = ox.features_from_polygon(polygon, tags={"building": True, "landuse": ["forest", "grass", "recreation_ground"], "natural": ["wood", "scrub", "grassland"], "leisure": ["park", "garden"]})
    keep = [c for c in ("building", "landuse", "natural", "leisure", "geometry") if c in features]
    features = features[keep].reset_index(drop=True)
    features = features[features.geometry.geom_type.isin(["Polygon", "MultiPolygon"])]
    write_json(ROOT / "web/data/surfaces.geojson", json.loads(features.to_json(drop_id=True)))


if __name__ == "__main__":
    main()
