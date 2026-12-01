"""Oráculo independente NetworkX; não faz parte da aplicação web."""
import json
import random
import networkx as nx
from scripts.prepare_data import ROOT, write_json


def main():
    rng = random.Random(3702)
    cases = []
    for _ in range(20):
        nodes = [dict(id=str(i), x=i, y=0) for i in range(7)]
        edges = []
        for u in range(7):
            for v in range(7):
                if u != v and rng.random() < 0.3:
                    edges.append(dict(id=f"{u}-{v}", u=str(u), v=str(v), length=abs(u-v)+rng.randint(0,5), speedFactor=rng.choice([0.5,1,2]), risk=rng.randint(0,10)))
        expected = {}
        for criterion in ("distance", "time", "risk", "combined"):
            g = nx.DiGraph()
            g.add_nodes_from(n["id"] for n in nodes)
            for e in edges:
                m = dict(distance=e["length"], time=e["length"]/e["speedFactor"], risk=e["risk"])
                cost = (m["time"]/600+m["distance"]/1000+m["risk"]/600)/3 if criterion == "combined" else m[criterion]
                g.add_edge(e["u"], e["v"], weight=cost)
            try: expected[criterion] = nx.shortest_path_length(g, "0", "6", weight="weight")
            except nx.NetworkXNoPath: expected[criterion] = None
        cases.append(dict(graph=dict(nodes=nodes, edges=edges), expected=expected))
    write_json(ROOT / "tests/fixtures/static-reference.json", cases)
    print(f"Referências NetworkX: {len(cases)*4} problemas")


if __name__ == "__main__": main()
