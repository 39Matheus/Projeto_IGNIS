"""Oráculo temporal independente: expansão completa somente em casos pequenos."""
import math
import random
import networkx as nx
from scripts.associate_grid import associate_line, cells_at
from scripts.prepare_data import ROOT, write_json


def main():
    rng=random.Random(3702)
    grid=dict(x0=0,y0=0,cellSize=10,rows=3,cols=3,crs="local",classes=[0]*9)
    nodes=[dict(id=str(i),x=p[0],y=p[1]) for i,p in enumerate([(1,1),(19,1),(1,19),(19,19)])]
    edges=[]
    for u,v in [(0,1),(1,3),(0,2),(2,3),(1,2),(2,1),(1,0),(2,0)]:
        xy=[[nodes[u]["x"],nodes[u]["y"]],[nodes[v]["x"],nodes[v]["y"]]]
        edges.append(dict(id=f"{u}-{v}",u=str(u),v=str(v),length=math.dist(*xy),xy=xy,speedFactor=1,accessible=True))
    assoc=dict(grid=grid,nodes={n["id"]:cells_at([n["x"],n["y"]],grid) for n in nodes},edges={e["id"]:associate_line(e["xy"],grid) for e in edges})
    cfg=dict(speed_mps=5,threshold=0.8,limits=dict(nodes=100,edges=100,states=10000),references=dict(time=20,distance=100,risk=20),weights=dict(time=1/3,distance=1/3,risk=1/3))
    cases=[]
    for scenario in range(10):
        field=dict(dt=1,n=9,steps=16,horizon=16,states=[0]*153,hazard=[0.0]*153)
        if scenario:
            field["hazard"]=[rng.choice([0,0,0.25,0.5,0.75]) for _ in range(153)]
            for _ in range(scenario):
                cell=rng.randrange(9); start=rng.randrange(3,14)
                for k in range(start,min(start+3,17)): field["states"][k*9+cell]=1
        expected={}
        for criterion in ("distance","time","risk","combined"):
            expanded=nx.DiGraph()
            expanded.add_nodes_from((n["id"],k) for n in nodes for k in range(17))
            for edge in edges:
                duration=math.ceil(edge["length"]/5)
                spatial=assoc["edges"][edge["id"]]
                for departure in range(17-duration):
                    arrival=departure+duration
                    def allowed(cells,t):
                        index=int(math.floor(t))*9
                        return all(field["states"][index+c]!=1 and field["hazard"][index+c]<=0.8 for c in cells)
                    if any(not allowed(event["cells"],min(arrival,departure+event["s"]/edge["length"]*duration)) for event in spatial["events"]):continue
                    exposure=0;valid=True
                    for span in spatial["spans"]:
                        a=departure+span["s0"]/edge["length"]*duration
                        b=departure+span["s1"]/edge["length"]*duration
                        for k in range(departure,arrival):
                            overlap=max(0,min(b,k+1)-max(a,k))
                            if overlap:
                                valid &= allowed(span["cells"],k)
                                exposure+=overlap*max(field["hazard"][k*9+c] for c in span["cells"])
                    if not valid:continue
                    metrics=dict(distance=edge["length"],time=duration,risk=exposure)
                    cost=sum(metrics[key]/cfg["references"][key]/3 for key in metrics) if criterion=="combined" else metrics[criterion]
                    expanded.add_edge((edge["u"],departure),(edge["v"],arrival),weight=cost)
            for k in range(17):expanded.add_edge(("3",k),"goal",weight=0)
            try:expected[criterion]=nx.dijkstra_path_length(expanded,("0",0),"goal")
            except nx.NetworkXNoPath:expected[criterion]=None
        cases.append(dict(data=dict(nodes=nodes,edges=edges),grid=grid,associations=assoc,field=field,config=cfg,expected=expected))
    write_json(ROOT/"tests/fixtures/temporal-reference.json",cases)
    print("40 referências com expansão temporal completa geradas")


if __name__=="__main__":main()
