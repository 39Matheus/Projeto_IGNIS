"""Variantes locais, sem sobrescrever os dados da aplicação."""
import json
from scripts.prepare_data import ROOT,write_json
from scripts.prepare_grid import make_grid
from scripts.associate_grid import associate_line,cells_at


def main():
    graph=json.loads((ROOT/"web/data/graph.json").read_text(encoding="utf-8"))
    base=json.loads((ROOT/"web/data/grid.json").read_text(encoding="utf-8"))
    cfg=json.loads((ROOT/"web/data/config.json").read_text(encoding="utf-8"))
    surface=json.loads((ROOT/"web/data/surfaces.geojson").read_text(encoding="utf-8"))
    bounds=[base["x0"],base["y0"],base["x0"]+base["cols"]*base["cellSize"],base["y0"]+base["rows"]*base["cellSize"]]
    grid=make_grid(bounds,5,0,cfg["limits"]["cells"],base["crs"],surface["features"])
    assoc=dict(grid={k:grid[k] for k in ("x0","y0","rows","cols","cellSize","crs")},
               nodes={n["id"]:cells_at([n["x"],n["y"]],grid) for n in graph["nodes"]},
               edges={e["id"]:associate_line(e["xy"],grid) for e in graph["edges"]})
    write_json(ROOT/"artifacts/local/fine-grid.json",grid)
    write_json(ROOT/"artifacts/local/fine-associations.json",assoc)
    print(f"Variante espacial: {len(grid['classes'])} células")


if __name__=="__main__":main()
