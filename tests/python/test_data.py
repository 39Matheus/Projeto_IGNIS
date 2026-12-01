import copy
import networkx as nx
import pytest
import json
from pathlib import Path
from scripts.prepare_data import export_graph, validate_graph


def fixture():
    g = nx.MultiDiGraph(crs="EPSG:4326")
    g.add_node(1, x=-35.20, y=-5.79)
    g.add_node(2, x=-35.199, y=-5.79)
    for u, v, key in [(1, 2, 0), (1, 2, 1), (2, 1, 0)]:
        g.add_edge(u, v, key=key, length=111, highway="footway")
    cfg = dict(name="teste", center=[-5.79, -35.2], radius_m=250, limits=dict(nodes=10, edges=10))
    return export_graph(g, cfg), cfg


def test_projected_export_preserves_parallel_and_directed_edges():
    (data, geo), cfg = fixture()
    assert validate_graph(data, cfg["limits"]) == dict(nodes=2, edges=3)
    assert len(geo["features"]) == 3
    assert data["edges"][0]["length"] > 100
    assert data["edges"][2]["xy"][0] == data["edges"][0]["xy"][-1]


@pytest.mark.parametrize("damage", ["duplicate", "missing", "negative", "nan", "limit"])
def test_invalid_graph_rejected(damage):
    (data, _), cfg = fixture()
    data = copy.deepcopy(data)
    if damage == "duplicate": data["nodes"].append(data["nodes"][0])
    if damage == "missing": data["edges"][0]["v"] = "absent"
    if damage == "negative": data["edges"][0]["length"] = -1
    if damage == "nan": data["nodes"][0]["x"] = float("nan")
    if damage == "limit": cfg["limits"]["nodes"] = 1
    with pytest.raises(AssertionError): validate_graph(data, cfg["limits"])


def test_real_export_if_present():
    root = Path(__file__).resolve().parents[2]
    path = root / "web/data/graph.json"
    if not path.exists(): pytest.skip("Executar aquisição para validar recorte real")
    data = json.loads(path.read_text(encoding="utf-8"))
    cfg = json.loads((root / "config/demo.json").read_text(encoding="utf-8"))
    geo = json.loads((root / "web/data/network.geojson").read_text(encoding="utf-8"))
    validate_graph(data, cfg["limits"])
    assert {e["id"] for e in data["edges"]} == {f["properties"]["id"] for f in geo["features"]}
    assert data["metadata"]["license"] == "ODbL-1.0"
    for feature, edge in zip(geo["features"], data["edges"]):
        assert len(feature["geometry"]["coordinates"]) == len(edge["xy"])
        assert all(-180 <= p[0] <= 180 and -90 <= p[1] <= 90 for p in feature["geometry"]["coordinates"])
