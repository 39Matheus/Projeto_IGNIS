"""Módulo 3: grade retangular urbana, independente da topologia viária."""
import argparse
import json
import math
from pyproj import Transformer
from shapely.geometry import box, shape
from shapely.ops import transform
from shapely.strtree import STRtree
from scripts.prepare_data import ROOT, write_json


def make_grid(bounds, size, padding, max_cells, crs, features=None):
    if not math.isfinite(size) or size <= 0 or padding < 0:
        raise ValueError("Resolução e margem inválidas")
    x0 = math.floor((bounds[0]-padding)/size)*size
    y0 = math.floor((bounds[1]-padding)/size)*size
    cols = math.ceil((bounds[2]+padding-x0)/size)
    rows = math.ceil((bounds[3]+padding-y0)/size)
    if rows*cols <= 0 or rows*cols > max_cells:
        raise ValueError("Limite configurável de células excedido")
    to_wgs = Transformer.from_crs(crs, 4326, always_xy=True)
    project = Transformer.from_crs(4326, crs, always_xy=True).transform
    polygons, kinds = [], []
    for feature in features or []:
        geom = transform(project, shape(feature["geometry"]))
        if not geom.is_valid: geom = geom.buffer(0)
        props = feature["properties"]
        kind = 2 if props.get("building") not in (None, "no") else 1
        polygons.append(geom); kinds.append(kind)
    tree = STRtree(polygons) if polygons else None
    classes = []
    for r in range(rows):
        for c in range(cols):
            cell = box(x0+c*size,y0+r*size,x0+(c+1)*size,y0+(r+1)*size)
            chosen, area = 0, 0
            for idx in tree.query(cell) if tree else []:
                overlap = polygons[idx].intersection(cell).area
                if overlap > area: chosen, area = kinds[idx], overlap
            classes.append(chosen if area >= size*size/2 else 0)
    vertices = [list(to_wgs.transform(x0+c*size,y0+r*size)) for r in range(rows+1) for c in range(cols+1)]
    return dict(schemaVersion=1,x0=x0,y0=y0,cellSize=size,rows=rows,cols=cols,crs=crs,
                classes=classes,vertices=vertices,classNames=["desconhecida","vegetação","edificação","pavimentada","não propagante"],
                metadata=dict(surfaceRule="Maior interseção cobrindo >= 50% da célula; restante desconhecido",boundary="Sem ignição exterior à grade"))


def main():
    parser=argparse.ArgumentParser()
    parser.add_argument("--config",type=str,default=str(ROOT / "config/demo.json"))
    args=parser.parse_args()
    from pathlib import Path
    cfg=json.loads(Path(args.config).read_text(encoding="utf-8"))
    graph=json.loads((ROOT / "web/data/graph.json").read_text(encoding="utf-8"))
    surfaces=json.loads((ROOT / "web/data/surfaces.geojson").read_text(encoding="utf-8"))
    points=[p for e in graph["edges"] for p in e["xy"]]
    bounds=[min(p[0] for p in points),min(p[1] for p in points),max(p[0] for p in points),max(p[1] for p in points)]
    grid=make_grid(bounds,cfg["cell_size_m"],cfg["padding_m"],cfg["limits"]["cells"],graph["crs"],surfaces["features"])
    write_json(ROOT / "web/data/grid.json",grid)
    write_json(ROOT / "web/data/config.json",cfg)
    print(json.dumps(dict(rows=grid["rows"],cols=grid["cols"],cells=len(grid["classes"]))))


if __name__ == "__main__": main()
