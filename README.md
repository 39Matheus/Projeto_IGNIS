![Texto Alternativo da Imagem](images/incendio_image.png)

# **I.G.N.I.S - Integração Geoespacial para Navegação em Incêndios**

Projeto da Unidade 3 da disciplina DCA3702 - Algoritmos e Estruturas de Dados II. 

O IGNIS compara implementações próprias dos algoritmos de Dijkstra e A* aplicadas a uma rede real de circulação de pedestres, obtida do OpenStreetMap. A propagação do incêndio é simulada em uma grade independente dessa rede. O sistema de navegação considera as condições atuais do ambiente, acompanha as alterações nas rotas e recalcula os caminhos a partir da posição atual do agente. A exposição ao incêndio é acumulada ao longo do percurso, sem que eventos futuros sejam considerados durante o planejamento.

## Integrantes

- Bárbara Lima Cordeiro da Silva ; 20220013738
- Mateus Vinicius Figueredo de Araújo; 20260000707
- Matheus Bezeril Pinto ; 20260000716

## Executar a aplicação

Requisito: Node.js 22 ou superior. Os dados preparados e as bibliotecas visuais já estão no repositório; não é necessário executar Python para usar a interface.

```powershell
npm ci
npm run serve
```

Abrir http://127.0.0.1:4173. O mapa de fundo e as fontes externas usam internet; o grafo, os algoritmos, o simulador e a interface são locais. Abrir index.html diretamente via file:// não é suportado, pois a aplicação usa módulos, fetch e Web Worker.

1. Calcule as rotas no cenário sem incêndio.
2. Selecione um foco ou múltiplos focos programados.
3. Compare distância e exposição, observando as métricas e a geometria.
4. Use as ferramentas do mapa para trocar origem/destino, adicionar focos ou bloquear segmentos dirigidos.
5. Reproduza ou arraste a linha do tempo. A velocidade de reprodução não altera a simulação.
6. Exporte os resultados em JSON. Alterar o cenário invalida a rota anterior.

Na navegação reativa, bloquear uma via ou adicionar um foco durante a reprodução preserva o percurso anterior e recalcula sua continuação. As cores distinguem planos iniciais e percursos reais de cada algoritmo; checkboxes mostram arestas examinadas. As tabelas separam custos previstos por plano, sua soma e o custo efetivamente percorrido. **Nós por busca**, **Tempo por busca** e **Duração da simulação** são controles independentes. O botão **Exemplo Norte–Sul · ponte bloqueada** demonstra a alternativa por Igapó com a Newton Navarro bloqueada. Ver [navegação reativa e critérios de validação](docs/NAVEGACAO_REATIVA.md).

Para a cobertura municipal, selecione **Natal inteira · grade municipal**: 27.301 nós, 79.500 arestas e 4.255.370 células de 10 m. O histórico do incêndio é esparso, sem restringir a simulação a um recorte local. **Camadas 3D** mostra separadamente uso do solo, 13.022 feições de edificações, grade, rede, combustão, perigo e rota. Alturas estimadas ou ausentes são identificadas. O editor adiciona/divide/conecta nós e remove todas as arestas incidentes ao excluir um nó, preservando os vizinhos.

Ver [tratamento OSM, grade municipal, 3D e edição](docs/CAMADAS_E_CIDADE.md) para regras, limites, procedência das alturas e comandos de aquisição.

## Módulos e validação

| Ordem | Módulo | Implementação | Critério principal |
|---|---|---|---|
| 1 | Dados geográficos | scripts/prepare_data.py | Exportação métrica, sentidos, paralelas e dados reais válidos |
| 2 | Grafo e algoritmos | web/core/{graph,dijkstra,astar,heap}.js | Soluções manuais e 80 referências NetworkX |
| 3 | Simulação espacial | scripts/prepare_grid.py; web/core/fire.js | Grade independente, múltiplos focos, transições síncronas |
| 4 | Associação espacial | scripts/associate_grid.py | Cobertura de toda a polilinha, bordas, cantos e curvas |
| 5 | Roteamento temporal | web/core/temporal.js | Integração completa e 40 referências de expansão temporal |
| 6 | Interface | web/app.js; web/worker.js; web/core/clock.js | Fluxo real, relógio, controles, exportação e layout móvel |

O verificador interrompe na primeira falha antes de avançar ao módulo seguinte:

```powershell
uv sync --locked
npm run check
npm run test:browser
```

`uv` provisiona Python 3.12; instalar uv conforme https://docs.astral.sh/uv/getting-started/installation/. No Windows os testes de navegador usam Microsoft Edge instalado. No Linux, executar `npx playwright install --with-deps chromium`. Verificação completa em sequência: `node scripts/check.mjs --browser`.

Testes rápidos JavaScript: `npm test`. Python: `uv run pytest -q`. O relatório de aceite fica em `artifacts/acceptance.json`; capturas de navegador são locais e ignoradas pelo Git.

## Preparar ou alterar dados

```powershell
uv run python scripts/prepare_data.py
uv run python -m scripts.prepare_grid
uv run python -m scripts.associate_grid
```

Para reutilizar a rede adquirida sem nova consulta geográfica:

```powershell
uv run python scripts/prepare_data.py --graphml data/source/network.graphml --skip-surfaces
uv run python -m scripts.prepare_grid
uv run python -m scripts.associate_grid
```

A consulta inicial de superfícies do demonstrador não retornou a tempo: suas células continuam **desconhecidas** para preservar os experimentos anteriores. A aquisição municipal posterior foi concluída e classifica 930.258 células por polígonos OSM; as demais permanecem desconhecidas. Edificações desenhadas pelo mapa de fundo não são automaticamente dados do simulador. Os dois conjuntos são identificados na interface.

Aquisição e preparação municipais: `uv run python -m scripts.acquire_city` e `uv run python -m scripts.prepare_city_layers`. A configuração é `config/city.json`; associações viárias são geradas sob demanda no navegador. XML de origem está em `data/source/natal-*.osm`, e os dados publicados em `web/data/city/`.

Resolução, Δt, horizonte, velocidade, pesos e limites estão em `config/demo.json`. Ao mudar a resolução, refaça grade e associações. Ao mudar região ou CRS, redefina também `demonstrations`, que contém posições espaciais dos focos de exemplo. Não reutilize associações de outra grade. Não há truncamento silencioso: exceder orçamento gera erro explícito.

Regerar as referências independentes: `uv run python -m scripts.reference_static` e `uv run python -m scripts.reference_temporal`.

## Experimentos e resultados

```powershell
npm run experiments
uv run python -m scripts.sensitivity
node scripts/sensitivity.mjs
```

Os relatórios JSON registram o ambiente, resoluções, tempos, custos e estados. Tempos de execução são observações da máquina registrada, não garantias em outros dispositivos. Há 144 buscas comparativas em seis cenários e quatro objetivos; cada algoritmo utiliza memória de travessias nova. A ordem dos algoritmos alterna entre repetições. A análise de sensibilidade mantém o recorte e os focos espaciais, mudando separadamente Δt e célula.

Ver [modelo e equações](docs/MODELO.md), [validação e resultados](docs/VALIDACAO.md) e [roteiro de apresentação](docs/APRESENTACAO.md).

## Publicação no GitHub Pages

O workflow `.github/workflows/pages.yml` valida os módulos e a interface antes de publicar somente `web/`, sem servidor Python.

No repositório, selecionar **Settings → Pages → Source: GitHub Actions**. Depois de enviar as alterações para main, acompanhar o workflow **Validar e publicar IGNIS**. Endereço esperado: https://39matheus.github.io/Projeto_IGNIS/ — a configuração do workflow, por si só, não confirma uma publicação.

## Entrega acadêmica

- Integrantes e matrículas: **a preencher pela equipe**.
- Página publicada: **pendente de envio e ativação no GitHub Pages**.
- Vídeo de até 15 minutos: **pendente de gravação pela equipe**; roteiro preparado.
- Repositório: https://github.com/39Matheus/Projeto_IGNIS.

**Declaração de uso de IA:** ferramentas de inteligência artificial foram utilizadas para apoiar a arquitetura, a implementação, a elaboração de testes, a interface e a documentação. As garantias e limitações são documentadas e acompanhadas por verificações reproduzíveis. Cabe à equipe revisar, compreender e explicar as decisões antes da apresentação; não se declara revisão humana já realizada.

## Limitações e atribuição

Sem modelo térmico, fumaça, meteorologia, interação entre agentes, congestionamento ou limite acumulado de exposição. Os dois agentes comparativos são independentes. Cada busca é ótima para o retrato atual observado; a trajetória reativa completa não é necessariamente ótima com conhecimento futuro. Há replanejamento no meio de arestas, sem teletransporte. Custos de distância e tempo podem divergir pelo arredondamento temporal mesmo com velocidade-base uniforme. Para exposição, A* usa h=0. Os resultados não certificam acesso ou segurança real.

Dados © OpenStreetMap contributors, [ODbL](https://www.openstreetmap.org/copyright). Leaflet 1.9.4, licença BSD-2-Clause preservada em web/vendor/LICENSE. Three.js 0.187.0 (MIT) desenha o 3D; Proj4js 2.23.0 (MIT) converte coordenadas para apresentação. Licenças preservadas em web/vendor/three/LICENSE e web/vendor/proj4-LICENSE.md. NetworkX serve como armazenamento e oráculo Python; Dijkstra e A* interativos são próprios. Playwright é dependência de desenvolvimento para testes de navegador. Dependências fixadas em uv.lock e package-lock.json.

