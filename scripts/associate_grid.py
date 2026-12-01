"""Módulo 4: varredura de todos os cruzamentos da polilinha com a grade."""
import json
import math
from scripts.prepare_data import ROOT, write_json

EPS = 1e-7  # metros; apenas tolerância geométrica, não amostragem espacial


def cells_at(point, grid):
    def axis(value, origin, size, count):
        q=(value-origin)/size
        if q < -EPS/size or q > count+EPS/size:
            raise ValueError("Geometria fora da grade")
        rounded=round(q)
        choices=[rounded-1,rounded] if abs(q-rounded)*size <= EPS else [math.floor(q)]
        return [i for i in choices if 0 <= i < count]
    cols=axis(point[0],grid["x0"],grid["cellSize"],grid["cols"])
    rows=axis(point[1],grid["y0"],grid["cellSize"],grid["rows"])
    return sorted(r*grid["cols"]+c for r in rows for c in cols)


def associate_line(coords, grid):
    if len(coords)<2: raise ValueError("Polilinha inválida")
    spans, events, offset = [], [], 0.0
    for a,b in zip(coords,coords[1:]):
        cells_at(a,grid); cells_at(b,grid)
        length=math.dist(a,b)
        if length==0: continue
        cuts=[0.0,1.0]
        for axis,origin in ((0,grid["x0"]),(1,grid["y0"])):
            delta=b[axis]-a[axis]
            if delta==0: continue
            lo,hi=sorted([(a[axis]-origin)/grid["cellSize"],(b[axis]-origin)/grid["cellSize"]])
            for line in range(math.ceil(lo),math.floor(hi)+1):
                t=(origin+line*grid["cellSize"]-a[axis])/delta
                if 1e-12<t<1-1e-12: cuts.append(t)
        cuts=sorted(set(cuts))
        clean=[cuts[0]]
        for t in cuts[1:]:
            if (t-clean[-1])*length>EPS: clean.append(t)
            elif t==1: clean[-1]=1.0
        for t in clean:
            p=[a[d]+t*(b[d]-a[d]) for d in (0,1)]
            event=dict(s=offset+t*length,cells=cells_at(p,grid))
            if events and abs(events[-1]["s"]-event["s"])<=EPS:
                events[-1]["cells"]=sorted(set(events[-1]["cells"]+event["cells"]))
            else: events.append(event)
        for left,right in zip(clean,clean[1:]):
            t=(left+right)/2
            cells=cells_at([a[d]+t*(b[d]-a[d]) for d in (0,1)],grid)
            span=dict(s0=offset+left*length,s1=offset+right*length,cells=cells)
            if spans and spans[-1]["cells"]==cells:
                spans[-1]["s1"]=span["s1"]
            else: spans.append(span)
        offset+=length
    if offset<=0 or not spans: raise ValueError("Geometria sem comprimento")
    assert abs(sum(s["s1"]-s["s0"] for s in spans)-offset)<EPS
    assert abs(spans[0]["s0"])<EPS and abs(spans[-1]["s1"]-offset)<EPS
    for a,b in zip(spans,spans[1:]): assert abs(a["s1"]-b["s0"])<EPS
    return dict(length=offset,spans=spans,events=events)


def main():
    graph=json.loads((ROOT / "web/data/graph.json").read_text(encoding="utf-8"))
    grid=json.loads((ROOT / "web/data/grid.json").read_text(encoding="utf-8"))
    by_edge={e["id"]:associate_line(e["xy"],grid) for e in graph["edges"]}
    nodes={n["id"]:cells_at([n["x"],n["y"]],grid) for n in graph["nodes"]}
    for edge in graph["edges"]: assert math.isclose(by_edge[edge["id"]]["length"],edge["length"],rel_tol=1e-10)
    signature={k:grid[k] for k in ("x0","y0","rows","cols","cellSize","crs")}
    write_json(ROOT / "web/data/associations.json",dict(schemaVersion=1,grid=signature,edges=by_edge,nodes=nodes))
    print(json.dumps(dict(edges=len(by_edge),spans=sum(len(v["spans"]) for v in by_edge.values()),events=sum(len(v["events"]) for v in by_edge.values()))))


if __name__=="__main__":main()
