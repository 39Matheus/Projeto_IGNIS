"""Camadas OSM separadas, alturas com proveniência e grade municipal implícita."""
import json
import math
import re
from collections import Counter
import numpy as np
import shapely
from shapely.geometry import shape,mapping
from shapely.ops import transform
from pyproj import Transformer
from scripts.prepare_data import ROOT,write_json


def meters(value):
    if value is None:return None
    text=str(value).strip().lower().replace(",", ".")
    match=re.fullmatch(r"(\d+(?:\.\d+)?)\s*(m|metres?|meters?|ft|feet|')?",text)
    if not match:return None
    result=float(match[1])*(0.3048 if match[2] in ("ft","feet","'") else 1)
    return result if math.isfinite(result) and result>0 else None


def building_height(tags,default=9,floor_height=3):
    explicit=meters(tags.get("height"));levels=meters(tags.get("building:levels"))
    if explicit is not None:height,source=explicit,"height OSM"
    elif levels is not None:height,source=levels*floor_height+(meters(tags.get("roof:height")) or 0),"estimada por building:levels"
    else:height,source=default,"padrão visual; altura ausente/inválida"
    base=meters(tags.get("min_height")) or (meters(tags.get("building:min_level")) or 0)*floor_height
    if base>=height:base=0
    return dict(heightM=height,minHeightM=base,heightSource=source,rawHeight=tags.get("height"),rawLevels=tags.get("building:levels"))


def surface_class(tags):
    if tags.get("building") not in (None,"no") or tags.get("building:part") not in (None,"no"):return 2
    if tags.get("natural")=="water" or tags.get("landuse")=="reservoir":return 4
    if tags.get("landuse")=="parking":return 3
    if tags.get("natural") in ("wood","scrub","grassland","heath") or tags.get("landuse") in ("forest","grass","meadow","orchard","recreation_ground") or tags.get("leisure") in ("park","garden"):return 1
    return 0


def rasterize(features,grid):
    values,scores={},{}  # valores e prioridade/área para resolver sobreposição explicitamente
    size=grid["cellSize"];priority={0:0,1:1,3:2,4:3,2:4}
    for index,feature in enumerate(features):
        kind=feature["properties"]["surfaceClass"]
        if not kind:continue
        geom=shape(feature["geometry"])
        if not geom.is_valid:geom=shapely.make_valid(geom)
        minx,miny,maxx,maxy=geom.bounds
        c0=max(0,math.floor((minx-grid["x0"])/size));c1=min(grid["cols"],math.ceil((maxx-grid["x0"])/size))
        r0=max(0,math.floor((miny-grid["y0"])/size));r1=min(grid["rows"],math.ceil((maxy-grid["y0"])/size))
        for row_start in range(r0,r1,32):
            rr,cc=np.meshgrid(np.arange(row_start,min(r1,row_start+32)),np.arange(c0,c1),indexing="ij")
            rows,cols=rr.ravel(),cc.ravel()
            x=grid["x0"]+cols*size;y=grid["y0"]+rows*size
            areas=shapely.area(shapely.intersection(shapely.box(x,y,x+size,y+size),geom))
            for r,c,area in zip(rows[areas>=size*size/2],cols[areas>=size*size/2],areas[areas>=size*size/2]):
                cell=int(r)*grid["cols"]+int(c);score=(priority[kind],float(area))
                if score>scores.get(cell,(-1,0)):scores[cell]=score;values[cell]=kind
    return values


def main():
    city=ROOT/"web/data/city"
    config=json.loads((ROOT/"config/city.json").read_text(encoding="utf-8"))
    write_json(city/"config.json",config)
    boundary=json.loads((city/"boundary-xy.json").read_text(encoding="utf-8"))
    graph=json.loads((city/"graph.json").read_text(encoding="utf-8"))
    source=json.loads((city/"features.geojson").read_text(encoding="utf-8"))
    project=Transformer.from_crs(4326,graph["crs"],always_xy=True).transform
    features=[];buildings=[];counts=Counter()
    for feature in source["features"]:
        props=feature["properties"];geom=transform(project,shape(feature["geometry"]))
        if not geom.is_valid:geom=shapely.make_valid(geom)
        if geom.geom_type not in ("Polygon","MultiPolygon"):continue
        info={**props,"surfaceClass":surface_class(props)}
        item=dict(type="Feature",properties=info,geometry=mapping(geom))
        features.append(item)
        if info["surfaceClass"]==2:
            info.update(building_height(props));buildings.append(item);counts[info["heightSource"]]+=1
    size=config["cell_size_m"];pad=config["padding_m"]
    b=shape(boundary).bounds
    points=np.array([p for e in graph["edges"] for p in e["xy"]])
    low=np.minimum(points.min(axis=0),b[:2])-pad;high=np.maximum(points.max(axis=0),b[2:])+pad
    x0,y0=np.floor(low/size)*size;cols,rows=np.ceil((high-[x0,y0])/size).astype(int)
    grid=dict(schemaVersion=2,storage="sparse",x0=float(x0),y0=float(y0),cols=int(cols),rows=int(rows),cellSize=size,crs=graph["crs"],
              classNames=["desconhecida","vegetação","edificação","pavimentada","não propagante"],
              metadata=dict(coverage="Retângulo que contém todo o limite municipal OSM de Natal e as geometrias completas das vias; inclui margem externa",surfaceRule="Cobertura >= 50%; edificação > água > pavimentada > vegetação; sem dados = desconhecida"))
    if rows*cols>config["limits"]["cells"]:raise ValueError("Limite de células excedido")
    print(f"Grade municipal: {rows} x {cols} = {rows*cols} células; rasterizando feições...",flush=True)
    grid["classOverrides"]=rasterize(features,grid)
    write_json(city/"grid.json",grid)
    write_json(city/"buildings.json",dict(type="FeatureCollection",crs=graph["crs"],features=buildings))
    write_json(city/"landuse.json",dict(type="FeatureCollection",crs=graph["crs"],features=[f for f in features if f["properties"]["surfaceClass"]!=2]))
    report=dict(nodes=len(graph["nodes"]),edges=len(graph["edges"]),cells=int(rows*cols),classifiedCells=len(grid["classOverrides"]),buildings=len(buildings),heights=dict(counts),boundarySource="OpenStreetMap relation 301091")
    graph["metadata"]["surfaceStatus"]=f"{len(features)} polígonos OSM; cobertura parcial, restante desconhecido"
    write_json(city/"graph.json",graph);write_json(city/"report.json",report)
    # Disponibiliza prédios reais no demonstrador pequeno sem substituir seu modelo validado.
    demo=json.loads((ROOT/"web/data/grid.json").read_text(encoding="utf-8"))
    window=shapely.box(demo["x0"],demo["y0"],demo["x0"]+demo["cols"]*demo["cellSize"],demo["y0"]+demo["rows"]*demo["cellSize"])
    for name,items in [("buildings",buildings),("landuse",[f for f in features if f["properties"]["surfaceClass"]!=2])]:
        write_json(ROOT/f"web/data/{name}.json",dict(type="FeatureCollection",crs=graph["crs"],features=[f for f in items if shape(f["geometry"]).intersects(window)]))
    print(json.dumps(report,ensure_ascii=False),flush=True)


if __name__=="__main__":main()
