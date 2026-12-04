# OSM, grade municipal, camadas 3D e edição

Implementação e validação: 02/12/2026. Selecionar **Natal inteira · grade municipal** na interface. O demonstrador compacto continua disponível para reproduzir os experimentos anteriores.

**Atualização de 04/12:** a rede foi corrigida para incluir vias `trunk` pedestres omitidas, incluindo Igapó. A interface agora usa [navegação reativa](NAVEGACAO_REATIVA.md), histórico esparso nos dois conjuntos, recálculos durante a travessia e limites de busca ajustáveis. As descrições abaixo de planejamento futuro `(v,k)` e reinício após toda edição referem-se à versão anterior; bloqueios manuais e novos focos durante o percurso agora preservam o passado.

## Duas estruturas independentes

O OpenStreetMap fornece dados vetoriais: limite municipal, geometrias das vias, edificações e polígonos de uso do solo. As imagens do mapa de fundo são apenas apresentação: um prédio desenhado no mapa não é automaticamente uma célula classificada nem um obstáculo do grafo.

O pipeline municipal consulta o limite OSM de Natal (relação 301091), adquire vias por Overpass e importa o XML com OSMnx. Filtra vias incompatíveis com caminhada e restrições explícitas de acesso, mantém componentes desconectadas e simplifica sequências de nós sem perder a polilinha. A rede pedestre é bidirecional nesta versão; não modela todas as restrições pedestres condicionais do OSM. Cruzamentos geométricos não criam conexões automaticamente. Os comprimentos são calculados em metros no CRS EPSG:32725.

O conjunto adquirido contém **27.301 nós e 79.500 arestas direcionadas**. Uma via em dois sentidos normalmente aparece como duas arestas; não são 79.500 ruas diferentes. A rede cobre os dados disponíveis no OSM, não garante um inventário completo das passagens existentes fisicamente.

A grade é gerada pelo projeto e não vem do OSM. Ela cobre o retângulo que contém **todo o limite municipal**, todas as geometrias viárias exportadas e uma margem de 40 m. Portanto, também inclui áreas externas ao município. São **2.590 linhas × 1.643 colunas = 4.255.370 células de 10 × 10 m**. Não há recorte ativo em torno da rota ou dos focos. O fogo pode nascer e propagar-se em qualquer célula desse domínio, independentemente de haver uma rua ali.

As coordenadas de uma célula são calculadas por seu índice: `id = linha * colunas + coluna`. Não armazenamos milhões de polígonos quadrados ou vértices redundantes. As classes vêm da interseção dos polígonos OSM com os quadrados: cobertura de pelo menos 50%, com prioridade edificação > água > pavimentada > vegetação. O restante permanece desconhecido, não automaticamente seguro ou incombustível. Polígonos menores que meia célula podem desaparecer nessa classificação, embora continuem visíveis no 3D.

Nesta aquisição, **930.258 células** têm classe cartográfica conhecida; as demais usam o fator explícito de superfície desconhecida. Remover nós ou ruas não modifica essas classes nem a propagação. A classificação é uma hipótese didática de combustível, não uma medição física. A altura dos prédios não altera o incêndio: o modelo físico permanece bidimensional, inclusive para pontes e passagens em níveis diferentes.

## Memória, associação e tempo

O histórico municipal usa mapas esparsos por passo: apenas células com estado alterado ou perigo precisam de registros. Uma célula ausente tem estado inicial e perigo zero naquele instante; ela continua pertencendo ao domínio e pode receber ignição depois. A propagação examina a vizinhança das células acesas, mantendo acúmulo de influência, focos futuros e perigo residual. Testes comparam essa implementação com a densa, célula por célula e instante por instante.

Com Δt = 2 s e horizonte de 600 s há 301 amostras. Arrays densos de estado e perigo exigiriam aproximadamente **6,40 GB**, antes das demais estruturas e cópias do navegador. O exemplo municipal de dois focos produziu **175.866 registros esparsos** somados no tempo. Registros de `Map` possuem sobrecarga; esse número não é uma estimativa em bytes. Muitos focos ou horizontes maiores podem atingir o limite configurado e interromper explicitamente a simulação.

Na rede municipal, cada aresta recebe sua associação com a grade **quando a busca a examina**, com cache dentro da consulta. A polilinha é cortada em todas as fronteiras de célula; cada trecho conserva as distâncias acumuladas e os contatos de borda/canto. Isso inclui curvas e arestas longas. Não se verifica apenas o centro, as pontas ou uma amostragem espaçada. No demonstrador, as associações previamente exportadas continuam válidas; após editar o grafo, são recalculadas sob demanda.

Os estados temporais `(v,k)` também são gerados sob demanda. A avaliação de travessia cruza os intervalos espaciais com os intervalos temporais e integra a exposição durante todo o percurso. Dijkstra e A* recebem as mesmas transições e custos. As heurísticas continuam sendo distância, distância/velocidade máxima, zero para exposição e combinação dos limites inferiores. Nenhuma aproximação visual participa da busca.

## Visualização 3D

**Camadas 3D** oferece base/limite municipal, uso do solo, edificações, grade, vias, nós, combustão/histórico, perigo e rota/focos/agente. Cada camada pode ser ocultada. O controle de separação desloca os grupos verticalmente apenas na apresentação; valor zero recompõe as camadas. Placas opcionais, rotação, zoom e vistas de cima/inclinada permitem examinar cada estrutura.

**Experimento** e **Área completa** mudam somente a câmera. A primeira vista corta visualmente elementos distantes; nunca recorta a simulação. Na visão municipal, a grade desenha linhas com espaçamento maior para manter legibilidade: a célula lógica continua tendo 10 m. As vias 2D também reduzem detalhes em zoom distante, mantendo a rede completa nas buscas. O mesmo relógio alimenta 2D, 3D, incêndio e agente; a reprodução não recalcula ou altera a dinâmica.

Há **13.022 feições de edificação**, incluindo partes mapeadas, com contornos e vazios preservados. Não é uma contagem cadastral de imóveis. As alturas seguem esta ordem:

| Informação disponível | Tratamento | Feições |
|---|---|---:|
| `height` válido | Altura informada, convertida para metros | 81 |
| `building:levels`, sem altura válida | Pavimentos × 3 m + `roof:height` se disponível | 2.262 |
| Ausente ou inválida | Bloco visual padrão de 9 m | 10.679 |

`min_height` e `building:min_level` definem a base quando coerentes. Valores ambíguos não são tratados como medidas. Clicar no prédio informa a origem da altura. A conversão dos pavimentos é uma estimativa declarada, não informação de altura fornecida pelo OSM. Referências: [height](https://wiki.openstreetmap.org/wiki/Key:height), [building:levels](https://wiki.openstreetmap.org/wiki/Key:building:levels).

O demonstrador ganhou 87 feições de edificações para visualização, mas sua grade histórica permanece desconhecida para preservar a comparabilidade dos experimentos anteriores. A **grade municipal** é o conjunto novo que utiliza a classificação adquirida. Esses dois conjuntos não devem ser confundidos ao comparar resultados.

## Edição e exclusão em cascata

- Adicionar sobre uma via divide a geometria, incluindo reversas/paralelas coincidentes entre os mesmos extremos. Preserva o comprimento total, atributos e bloqueios; uma subdivisão pode alterar o tempo total por causa do arredondamento por aresta em Δt.
- Adicionar fora das vias cria um nó isolado dentro da grade. **Conectar nós** cria uma ligação reta, bidirecional e identificada como hipotética.
- Remover um nó elimina **todas as arestas incidentes**, inclusive reversas e paralelas. Não exige remover os dois extremos: uma aresta sem um dos extremos já é inválida. Os demais nós permanecem, mesmo que fiquem isolados. A cascata alcança as dependências do nó, não percorre e apaga o componente inteiro.
- Cada edição invalida rotas e associações anteriores. Se a origem ou o destino foi removido, é preciso selecionar um nó existente. **Desfazer** conserva até 20 operações; **Restaurar grafo** recupera a rede de origem.
- Edições são locais à sessão e não são enviadas ao OpenStreetMap. A exportação registra o histórico e o patch de nós/arestas para auditoria. Recarregar a página descarta a edição; importação do patch pela interface não faz parte desta versão.

## Reproduzir e ajustar

```powershell
uv run python -m scripts.acquire_city
uv run python -m scripts.prepare_city_layers
node scripts/check.mjs --browser
```

As consultas externas possuem timeout e número limitado de endpoints. XML bruto e dados preparados estão preservados; caches evitam repetir downloads. Limites e resolução municipais ficam em `config/city.json`; o preparador copia essa configuração para a aplicação. Alterar célula, margem ou CRS exige regenerar as camadas. O preparador municipal usa o CRS do grafo adquirido, EPSG:32725. Δt, horizonte e parâmetros de propagação também podem ser ajustados na interface.

Limites iniciais: 200.000 nós, 600.000 arestas, 10.000.000 células, 1.200 passos, 400.000 estados de busca e 12.000.000 registros esparsos. São tetos de proteção, não metas de desempenho. Cobertura municipal não significa que qualquer caminhada cabe no horizonte inicial de dez minutos: consultas longas precisam de horizonte maior e podem atingir o orçamento de busca.

O carregamento municipal baixa aproximadamente 53 MB de JSON antes de eventual compressão HTTP. A geometria 3D é agrupada para reduzir chamadas de desenho, mas ainda carrega o conjunto disponível em memória. Download progressivo de prédios por região, terreno, física 3D, fumaça e persistência de edições ficam adiados. A visualização requer WebGL; a interface 2D continua disponível separadamente.

Os testes e suas métricas estão em `artifacts/acceptance.json` e `artifacts/city-validation.json`. Os quatro objetivos concordaram entre Dijkstra e A* no cenário municipal de dois focos. Isso complementa os testes com oráculos independentes e os casos adversariais de travessia; não os substitui.
