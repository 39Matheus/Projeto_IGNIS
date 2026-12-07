![Visualização do IGNIS](images/incendio_image.png)

# I.G.N.I.S. - Integração Geoespacial para Navegação em Incêndios

Projeto final da disciplina DCA3702 - Algoritmos e Estruturas de Dados II, da Universidade Federal do Rio Grande do Norte (UFRN).

**Página interativa:** https://39matheus.github.io/Projeto_IGNIS/  
**Vídeo de apresentação:** [link]

O IGNIS compara implementações próprias dos algoritmos de Dijkstra e A* aplicadas a uma rede real de circulação de pedestres obtida do OpenStreetMap. A propagação do incêndio é simulada em uma grade independente da rede viária. Durante a navegação, o sistema considera as condições observadas do ambiente, acompanha mudanças no cenário e recalcula os caminhos a partir da posição atual do agente. A exposição ao incêndio é acumulada ao longo do percurso, sem que acontecimentos futuros sejam utilizados indevidamente no planejamento.

![Visualização do IGNIS](images/3D_camadas.png)

> **Aviso:** o IGNIS é uma simulação didática. Seus indicadores, coeficientes e limites são hipotéticos; os resultados não constituem previsão física nem orientação para evacuação real, e os destinos exibidos não são abrigos certificados.

## Equipe

| Integrante | Matrícula | Participação no trabalho |
|---|---|---|
| Bárbara Lima Cordeiro da Silva | 20220013738 | **Elaboração e Planejamento (ideias, métricas, parâmetros), Revisão de Código** |
| Mateus Vinicius Figueredo de Araújo | 20260000707 | **Elaboração e Planejamento (ideias, métricas, parâmetros), Edição do Github, Revisão de Código** |
| Matheus Bezeril Pinto | 20260000716 | **Elaboração e Planejamento (ideias, métricas, parâmetros), Edição do Github, Revisão de Código, Engenheiro de Prompt** |

## O problema

Em um cenário de incêndio que se propaga por uma área urbana, o IGNIS calcula inicialmente as melhores rotas utilizando implementações próprias dos algoritmos de Dijkstra e A*, aplicadas a uma rede real de circulação de pedestres. Durante o trajeto simulado, o sistema acompanha a propagação do incêndio e verifica se as mudanças nas condições do ambiente comprometem a rota planejada. Quando um trecho se torna inviável devido ao avanço das chamas, o IGNIS recalcula o caminho a partir da posição atual do agente, buscando uma alternativa viável para dar continuidade à navegação.

O projeto investiga três questões principais:

1. Como calcular e comparar rotas em uma rede de pedestres quando distância, tempo e exposição ao incêndio são critérios relevantes?
2. Como as implementações de Dijkstra e A* se comportam em diferentes cenários e objetivos de roteamento?
3. Como manter a navegação coerente com as mudanças observadas durante a simulação, preservando o trajeto percorrido e recalculando sua continuação quando necessário?

## O que a aplicação permite

| Recurso | O que o usuário pode fazer | Conteúdo da disciplina relacionado |
|---|---|---|
| Roteamento | Calcular rotas em um cenário sem incêndio e comparar os caminhos produzidos pelos algoritmos | Grafos, pesos, Dijkstra e A* |
| Simulação do incêndio | Selecionar um foco ou configurar múltiplos focos programados e observar a evolução do cenário | Modelagem e simulação em grade |
| Comparação de custos | Comparar distância e exposição, consultando métricas e a geometria dos percursos | Custo de caminho e análise de algoritmos |
| Navegação reativa | Adicionar focos ou bloquear segmentos durante a reprodução e recalcular a continuação do trajeto a partir da posição atual | Replanejamento e busca em grafos dinâmicos |
| Linha do tempo | Reproduzir a simulação ou arrastar o controle temporal; a velocidade de reprodução não altera a simulação | Evolução temporal do estado do ambiente |
| Ferramentas de mapa | Alterar origem e destino, adicionar focos e bloquear segmentos dirigidos | Interação com o grafo e restrições de percurso |
| Visualização 3D | Inspecionar separadamente camadas de uso do solo, edificações, grade, rede, combustão, perigo e rota | Representação espacial dos dados |
| Edição do grafo | Adicionar, dividir e conectar nós; ao excluir um nó, remover suas arestas incidentes preservando os nós vizinhos | Estruturas de grafos |
| Exportação | Exportar os resultados em JSON | Reprodutibilidade e análise dos resultados |

As cores da interface distinguem os planos iniciais dos percursos efetivamente realizados por cada algoritmo. As caixas de seleção permitem visualizar arestas examinadas. As tabelas distinguem custos previstos pelo plano, sua soma e o custo efetivamente percorrido. **Nós por busca**, **Tempo por busca** e **Duração da simulação** são controles independentes.

O botão **Exemplo Norte–Sul · ponte bloqueada** demonstra uma alternativa por Igapó com a ponte Newton Navarro bloqueada. Consulte também a documentação sobre [navegação reativa e critérios de validação](docs/NAVEGACAO_REATIVA.md).

Para visualizar a cobertura de todo o município, selecione **Natal inteira · grade municipal**. As camadas 3D distinguem as informações do simulador das edificações eventualmente desenhadas apenas pelo mapa de fundo. Alturas estimadas ou ausentes são identificadas na visualização.

Consulte [tratamento do OpenStreetMap, grade municipal, camadas 3D e edição](docs/CAMADAS_E_CIDADE.md) para conhecer as regras de preparação, a procedência das alturas e os comandos de aquisição.

## Resultados e validação

Os valores abaixo descrevem os dados e os procedimentos de validação preparados para o projeto. Os tempos de execução devem ser interpretados considerando a máquina e o ambiente registrados em cada relatório.

| Medida | Resultado |
|---|---:|
| Nós da rede municipal de pedestres | 27.301 |
| Arestas da rede municipal | 79.500 |
| Células da grade municipal, com resolução de 10 m | 4.255.370 |
| Feições de edificações usadas na visualização municipal | 13.022 |
| Células classificadas a partir de polígonos OSM na aquisição municipal concluída | 930.258 |
| Referências independentes para conferir algoritmos estáticos | 80 casos com NetworkX |
| Referências de expansão temporal | 40 casos |
| Buscas comparativas dos experimentos | 144 buscas, distribuídas em seis cenários e quatro objetivos |

![Visualização do IGNIS](images/2D.png)


Na classificação das superfícies municipais, as células sem correspondência disponível permanecem identificadas como desconhecidas. Os dados de edificações desenhados pelo mapa de fundo não são automaticamente considerados dados do simulador.

Os relatórios JSON registram o ambiente, as resoluções, os tempos, os custos e os estados observados. Na análise de sensibilidade, o recorte e os focos espaciais são mantidos enquanto os parâmetros de intervalo temporal (Δt) e tamanho da célula são alterados separadamente. A ordem dos algoritmos alterna entre repetições, e cada algoritmo utiliza uma memória de travessias nova.

![Visualização do IGNIS](images/3D.png)

Para os detalhes do modelo, das equações e dos resultados, consulte [modelo e equações](docs/MODELO.md), [validação e resultados](docs/VALIDACAO.md) e [roteiro de apresentação](docs/APRESENTACAO.md).

## Estrutura do repositório

```text
.
├── README.md
├── .github/workflows/
│   └── pages.yml                 # validação e publicação no GitHub Pages
├── artifacts/
│   └── acceptance.json           # relatório de aceite da verificação
├── config/
│   ├── demo.json                 # parâmetros do cenário de demonstração
│   └── city.json                 # configuração municipal
├── data/
│   └── source/                   # dados de origem, incluindo arquivos OSM
├── docs/
│   ├── MODELO.md                 # modelo e equações
│   ├── VALIDACAO.md              # validação e resultados
│   ├── APRESENTACAO.md           # roteiro de apresentação
│   ├── NAVEGACAO_REATIVA.md
│   └── CAMADAS_E_CIDADE.md
├── scripts/                      # aquisição, preparação e referências
├── tests/                        # testes automatizados
├── web/
│   ├── app.js                    # interface
│   ├── worker.js                 # execução em Web Worker
│   ├── core/                     # grafo, algoritmos, incêndio e relógio
│   ├── data/                     # dados preparados para a interface
│   └── vendor/                   # bibliotecas visuais e respectivas licenças
├── package.json
├── package-lock.json
├── pyproject.toml
└── uv.lock
```

## Como executar a aplicação

**Requisito:** Node.js 22 ou superior. Os dados preparados e as bibliotecas visuais necessárias já estão no repositório; não é necessário executar Python para utilizar a interface.

```powershell
npm ci
npm run serve
```

Depois, abra `http://127.0.0.1:4173` no navegador. O mapa de fundo e as fontes externas dependem de conexão com a internet; o grafo, os algoritmos, o simulador e a interface são executados localmente. Abrir `index.html` diretamente com `file://` não é suportado, pois a aplicação utiliza módulos, `fetch` e Web Worker.

Fluxo básico de utilização:

1. Calcule as rotas no cenário sem incêndio.
2. Selecione um foco ou múltiplos focos programados.
3. Compare distância e exposição, observando as métricas e a geometria dos percursos.
4. Use as ferramentas do mapa para alterar origem/destino, adicionar focos ou bloquear segmentos dirigidos.
5. Reproduza a simulação ou arraste a linha do tempo.
6. Exporte os resultados em JSON. Alterar o cenário invalida a rota anterior.

## Como reproduzir a validação

Para executar a verificação completa em sequência:

```powershell
uv sync --locked
npm run check
npm run test:browser
```

O ambiente `uv` provisiona Python 3.12. Consulte [as instruções de instalação do uv](https://docs.astral.sh/uv/getting-started/installation/). No Windows, os testes de navegador utilizam o Microsoft Edge instalado. No Linux, instale o Chromium do Playwright com:

```bash
npx playwright install --with-deps chromium
```

Também é possível executar a verificação completa em sequência com `node scripts/check.mjs --browser`. Para verificações rápidas, use `npm test` para os testes JavaScript e `uv run pytest -q` para os testes Python. O relatório de aceite é salvo em `artifacts/acceptance.json`; as capturas de navegador são locais e ignoradas pelo Git.

O verificador interrompe a execução na primeira falha, antes de avançar para o próximo módulo.

## Como preparar ou alterar os dados

Para gerar os dados de rede, a grade e as associações espaciais:

```powershell
uv run python scripts/prepare_data.py
uv run python -m scripts.prepare_grid
uv run python -m scripts.associate_grid
```

Para reutilizar a rede adquirida sem fazer uma nova consulta geográfica:

```powershell
uv run python scripts/prepare_data.py --graphml data/source/network.graphml --skip-surfaces
uv run python -m scripts.prepare_grid
uv run python -m scripts.associate_grid
```

Para aquisição e preparação das camadas municipais:

```powershell
uv run python -m scripts.acquire_city
uv run python -m scripts.prepare_city_layers
```

As associações viárias são geradas sob demanda no navegador. Os arquivos XML de origem ficam em `data/source/natal-*.osm`, e os dados publicados para a interface ficam em `web/data/city/`.

A configuração da cidade está em `config/city.json`; resolução, Δt, horizonte, velocidade, pesos e limites estão em `config/demo.json`. Ao alterar a resolução, regenere a grade e as associações. Ao alterar a região ou o sistema de referência de coordenadas (CRS), redefina também `demonstrations`, que contém posições espaciais dos focos de exemplo. Não reutilize associações de outra grade. O sistema não realiza truncamento silencioso: exceder o orçamento configurado gera um erro explícito.

Para regenerar as referências independentes:

```powershell
uv run python -m scripts.reference_static
uv run python -m scripts.reference_temporal
```

## Como reproduzir os experimentos

```powershell
npm run experiments
uv run python -m scripts.sensitivity
node scripts/sensitivity.mjs
```

Os relatórios em JSON registram as condições do ambiente, resoluções, tempos, custos e estados. Tempos de execução são observações da máquina registrada, não garantias de desempenho em outros dispositivos.

## Dados, bibliotecas e licenças

| Item | Origem ou finalidade | Licença / observação |
|---|---|---|
| Rede e dados geográficos | OpenStreetMap contributors | ODbL; atribuição preservada em [OpenStreetMap Copyright](https://www.openstreetmap.org/copyright) |
| Leaflet 1.9.4 | Mapa e interação cartográfica | BSD-2-Clause; licença preservada em `web/vendor/LICENSE` |
| Three.js 0.187.0 | Visualização 3D | MIT; licença preservada em `web/vendor/three/LICENSE` |
| Proj4js 2.23.0 | Conversão de coordenadas para apresentação | MIT; licença preservada em `web/vendor/proj4-LICENSE.md` |
| NetworkX | Armazenamento e referência independente para testes em Python | Os algoritmos interativos de Dijkstra e A* são implementações próprias do projeto |
| Playwright | Testes automatizados de navegador | Dependência de desenvolvimento |

As dependências são fixadas em `uv.lock` e `package-lock.json`.

## Limitações

- O simulador não inclui modelo térmico, fumaça, meteorologia, interação entre agentes ou congestionamento.
- A exposição é integrada ao longo do percurso, mas não há limite acumulado de exposição configurado como condição geral de segurança.
- Os agentes usados na comparação são independentes.
- Cada busca otimiza o cenário atual observado; a trajetória reativa completa não é necessariamente ótima quando considerada com conhecimento de eventos futuros.
- O sistema pode recalcular o percurso durante a travessia de uma aresta, sem teletransportar o agente.
- Custos de distância e tempo podem divergir devido ao arredondamento temporal, mesmo com velocidade-base uniforme.
- Para o objetivo de exposição, A* utiliza heurística `h = 0`.
- Alturas de edificações podem ser estimadas ou estar ausentes nos dados de origem.
- Os resultados são didáticos e não certificam acesso, segurança ou adequação de uma rota para evacuação real.

Consulte [navegação reativa e critérios de validação](docs/NAVEGACAO_REATIVA.md) e [tratamento OSM, grade municipal, 3D e edição](docs/CAMADAS_E_CIDADE.md) para conhecer detalhes e ressalvas adicionais.

## Declaração de uso de inteligência artificial

O ChatGPT (OpenAI) foi utilizado como ferramenta de apoio durante as etapas de desenvolvimento do IGNIS, incluindo, implementação, testes, análise dos resultados e documentação.

| Modelo | Etapa | Como foi usado | Como o resultado foi revisado |
|---|---|---|---|
| ChatGPT (OpenAI) | Planejamento e arquitetura | Apoio à definição da arquitetura, à organização dos módulos e à integração entre a rede viária, os algoritmos de busca e a simulação do incêndio. | Conferência da coerência da arquitetura com os requisitos e o funcionamento esperado do sistema. |
| ChatGPT (OpenAI) | Implementação | Auxílio no desenvolvimento e aperfeiçoamento dos algoritmos Dijkstra e A*, da propagação do incêndio e do roteamento temporal reativo. | Testes automatizados e comparação com referências independentes, conforme os procedimentos de validação implementados no projeto. |
| ChatGPT (OpenAI) | Interface e visualização | Apoio ao desenvolvimento da interface gráfica, das camadas geográficas e 3D, dos controles de simulação e da apresentação dos resultados. | Verificação do funcionamento dos recursos e da correspondência entre a interface e os dados processados. |
| ChatGPT (OpenAI) | Testes e análise dos resultados | Auxílio na elaboração de testes, na investigação de falhas e na interpretação dos resultados dos experimentos. | Execução dos testes disponíveis e análise dos relatórios gerados. |
| ChatGPT (OpenAI) | Documentação | Apoio à redação e à organização do README e dos documentos técnicos do projeto. | Revisão da consistência da documentação com a implementação e os resultados registrados. |

A equipe é responsável pelo código desenvolvido, pelas decisões técnicas e pela interpretação dos resultados. As verificações descritas devem corresponder aos procedimentos efetivamente executados durante o desenvolvimento do projeto.
