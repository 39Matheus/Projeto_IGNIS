"""Aquisição limitada e com cache de Natal inteira. Sem laços de repetição infinitos."""
import argparse
import json
from pathlib import Path
from datetime import datetime, timezone
import requests
import xml.etree.ElementTree as ET
import math
import osmnx as ox
from shapely.geometry import shape, mapping
from shapely.ops import transform
from pyproj import Transformer
from scripts.prepare_data import ROOT, write_json, export_graph

ENDPOINTS=["https://ovp.dresel.systems/api-sa/interpreter","https://maps.vk.com/osm/tools/overpass/api/interpreter","https://overpass.private.coffee/api/interpreter"]


def download(query,path,timeout=210):
    if path.exists():
        print(f"Cache: {path.name}",flush=True);return
    errors=[]
    for endpoint in ENDPOINTS:
        try:
            print(f"Consultando {endpoint}: {path.name}",flush=True)
            r=requests.post(endpoint,data={"data":query},timeout=timeout,headers={"User-Agent":"IGNIS-UFRN-academic/0.2"})
            r.raise_for_status()
            if "<osm" not in r.text or "<remark>" in r.text: raise ValueError("Resposta OSM incompleta")
            path.parent.mkdir(parents=True,exist_ok=True);path.write_bytes(r.content)
            print(f"Obtidos {len(r.content)} bytes",flush=True);return
        except Exception as exc:
            errors.append(f"{endpoint}: {type(exc).__name__}: {str(exc)[:100]}")
    raise RuntimeError("; ".join(errors))


def download_feature_tiles(geo,path):
    if path.exists():return
    west,south,east,north=shape(geo).bounds
    size=.05;tiles=[]
    for row in range(math.ceil((north-south)/size)):
        for col in range(math.ceil((east-west)/size)):
            s=south+row*size;w=west+col*size;n=min(north,s+size);e=min(east,w+size)
            from shapely.geometry import box
            if not shape(geo).intersects(box(w,s,e,n)):continue
            tiles.append((s,w,n,e))
    elements={}
    for i,(s,w,n,e) in enumerate(tiles):
        target=ROOT/f"cache/city-features/tile-{i}.osm"
        parts=''.join(f'{kind}({s},{w},{n},{e})["{tag}"];' for tag in ["building","building:part","landuse","natural","leisure"] for kind in ["way","relation"])
        query=f'[out:xml][timeout:45];({parts});(._;>;);out body;'
        print(f"Feições: bloco {i+1}/{len(tiles)}",flush=True)
        download(query,target,timeout=70)
        for item in ET.parse(target).getroot():
            if item.tag in ("node","way","relation"):elements[(item.tag,item.attrib["id"])]=item
    root=ET.Element("osm",version="0.6",generator="IGNIS tiled Overpass acquisition")
    for item in elements.values():root.append(item)
    ET.ElementTree(root).write(path,encoding="utf-8",xml_declaration=True)


def supplement_walk_network(base,area_id):
    """Corrige o cache legado que excluía trunk/trunk_link indiscriminadamente.

    O filtro walk do OSMnx não exclui essas classes por si só. Restrições
    explícitas continuam respeitadas; não se inventam ligações entre extremos.
    """
    extra=ROOT/"data/source/natal-walk-trunk.osm"
    query=f'[out:xml][timeout:90];area({area_id})->.a;way(area.a)["highway"~"^(trunk|trunk_link)$"]["foot"!="no"]["access"!~"^(private|no)$"]["motorroad"!="yes"];(._;>;);out body;'
    download(query,extra,timeout=110)
    elements={}
    for path in [base,extra]:
        for item in ET.parse(path).getroot():
            if item.tag in ("node","way","relation"):elements[(item.tag,item.attrib["id"])]=item
    root=ET.Element("osm",version="0.6",generator="IGNIS walk network with trunk correction")
    for item in elements.values():root.append(item)
    merged=ROOT/"cache/natal-walk-merged.osm";merged.parent.mkdir(parents=True,exist_ok=True)
    ET.ElementTree(root).write(merged,encoding="utf-8",xml_declaration=True)
    return merged


def main():
    p=argparse.ArgumentParser();p.add_argument("--only",choices=["network","features","all"],default="all");args=p.parse_args()
    cached=ROOT/"cache/natal-boundary.json"
    if not cached.exists():
        r=requests.get("https://nominatim.openstreetmap.org/search",params={"q":"Natal, Rio Grande do Norte, Brazil","format":"jsonv2","polygon_geojson":1,"limit":1},headers={"User-Agent":"IGNIS-UFRN-academic/0.2"},timeout=30);r.raise_for_status();write_json(cached,r.json())
    boundary=json.loads(cached.read_text(encoding="utf-8"))[0]
    if boundary["osm_type"]!="relation":raise ValueError("Limite municipal não é uma relação OSM")
    area_id=3600000000+int(boundary["osm_id"])
    city=ROOT/"web/data/city";city.mkdir(parents=True,exist_ok=True)
    geo=boundary["geojson"];project=Transformer.from_crs(4326,32725,always_xy=True).transform
    write_json(city/"boundary.geojson",dict(type="FeatureCollection",features=[dict(type="Feature",properties=dict(name="Natal",osmRelation=boundary["osm_id"],source="OpenStreetMap / Nominatim"),geometry=geo)]))
    write_json(city/"boundary-xy.json",mapping(transform(project,shape(geo))))
    config=json.loads((ROOT/"config/city.json").read_text(encoding="utf-8"))
    write_json(city/"config.json",config)
    if args.only in ("network","all"):
        path=ROOT/"data/source/natal-network.osm"
        # Rede pedestre: não acrescenta conexões entre vias que apenas se cruzam.
        query=f'[out:xml][timeout:180];area({area_id})->.a;way(area.a)["highway"]["highway"!~"^(motorway|motorway_link|trunk|trunk_link|construction|proposed|raceway)$"]["foot"!="no"]["access"!~"^(private|no)$"];(._;>;);out body;'
        download(query,path)
        ox.settings.useful_tags_way=list(set(ox.settings.useful_tags_way+["foot","access","surface","wheelchair"]))
        graph=ox.graph_from_xml(supplement_walk_network(path,area_id),bidirectional=True,simplify=True,retain_all=True)
        result,network=export_graph(graph,config)
        result["metadata"].update(area="Limite municipal OSM de Natal",boundaryRelation=int(boundary["osm_id"]),surfaceStatus="Consultar relatório de feições",acquiredAt=datetime.now(timezone.utc).isoformat())
        result["metadata"]["walkFilterCorrection"]="trunk/trunk_link incluídas quando não há proibição explícita; fonte suplementar natal-walk-trunk.osm"
        if (city/"graph.json").exists():result["metadata"]["surfaceStatus"]=json.loads((city/"graph.json").read_text(encoding="utf-8"))["metadata"].get("surfaceStatus","Consultar relatório de feições")
        # Preserva os pontos demonstrativos quando disponíveis na rede municipal.
        demo=json.loads((ROOT/"web/data/graph.json").read_text(encoding="utf-8"))["demo"]
        ids={n["id"] for n in result["nodes"]}
        if demo["origin"] in ids and demo["destination"] in ids:result["demo"]=demo
        write_json(city/"graph.json",result);write_json(city/"network.geojson",network)
        if (city/"report.json").exists():
            report=json.loads((city/"report.json").read_text(encoding="utf-8"));report.update(nodes=len(result["nodes"]),edges=len(result["edges"]));write_json(city/"report.json",report)
        print(f"Rede municipal: {len(result['nodes'])} nós / {len(result['edges'])} arestas",flush=True)
    if args.only in ("features","all"):
        path=ROOT/"data/source/natal-features.osm"
        download_feature_tiles(geo,path)
        features=ox.features_from_xml(path,tags={"building":True,"building:part":True,"landuse":True,"natural":True,"leisure":True})
        features=features[features.geometry.geom_type.isin(["Polygon","MultiPolygon"])]
        keep=[k for k in ["name","building","building:part","height","min_height","building:levels","building:min_level","roof:height","landuse","natural","leisure","geometry"] if k in features]
        features=features[keep].reset_index(names=["osm_type","osm_id"])
        write_json(city/"features.geojson",json.loads(features.to_json(drop_id=True)))
        print(f"Feições municipais: {len(features)} polígonos",flush=True)


if __name__=="__main__":main()
