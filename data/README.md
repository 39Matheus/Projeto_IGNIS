# Dados

`source/network.graphml`: aquisição real do OpenStreetMap via OSMnx, preservada para reprodução sem consultar novamente a rede.

`web/data/graph.json`: grafo dirigido com arestas paralelas, comprimentos em metros no CRS projetado registrado no arquivo, geometria orientada e atributos disponíveis.

`web/data/network.geojson`: as mesmas arestas em WGS84 para visualização. `surfaces.geojson`: polígonos cartográficos disponíveis no recorte, sem inferência de propriedades físicas.

Fonte: © OpenStreetMap contributors, https://www.openstreetmap.org/copyright — ODbL 1.0. Data de aquisição, recorte, versão do OSMnx e limitações constam em `graph.json.metadata`. Feições ausentes não significam terreno vazio. Vias mostradas não certificam acesso público ou acessibilidade no mundo real.

Aquisição: `uv run python scripts/prepare_data.py`. Reexportação da rede salva: `uv run python scripts/prepare_data.py --graphml data/source/network.graphml` (consulta feições de superfície, usando cache local quando disponível).
