# Navegação reativa — 04/12/2026

## Informação disponível e decisões

A interface agora usa navegação reativa. O planejador recebe um retrato imutável das condições **do instante atual**: perigo e combustão das células, acesso e bloqueios das arestas. Ele não recebe a programação de focos, os campos futuros nem os futuros bloqueios. Assume essas condições constantes para estimar um caminho até o destino.

O simulador conserva o cenário completo para produzir os acontecimentos e permitir a linha do tempo. A reprodução dos dois agentes é calculada antecipadamente em ordem causal: observar, planejar se necessário, mover um passo e observar novamente. Isso permite buscar instantes passados e comparar algoritmos sem dar conhecimento futuro ao planejador. A interface só mostra recálculos e arestas examinadas até o instante exibido. A exportação contém a reprodução completa para auditoria.

O agente acompanha as condições de todas as células do caminho restante. A cada Δt, uma mudança de estado, perigosidade ou disponibilidade de uma aresta desse caminho provoca um novo plano. Alterações fora do caminho não provocam uma busca enquanto o plano continua disponível. Sem caminho, o agente espera e tenta novamente quando as condições observadas mudam. Ele possui informação global atual; alcance de sensores, atrasos de comunicação e percepção apenas local não estão modelados.

Cada algoritmo executa seu próprio agente. Seus planos são ótimos para o retrato recebido, segundo o critério escolhido. Isso **não implica** que a trajetória reativa final seja a melhor trajetória que alguém com conhecimento do futuro poderia escolher. Empates podem produzir trajetórias distintas; depois de divergirem espacialmente, os dois agentes podem ter consultas diferentes e custos diferentes sem erro algorítmico.

## Recálculo no meio de uma aresta

A posição é um nó ou uma distância acumulada ao longo da geometria de uma aresta dirigida. Um recálculo cria uma origem virtual nessa posição. A ligação à frente contém somente a geometria restante; uma opção de retorno existe apenas quando há uma aresta reversa real, geometricamente coincidente. Não são criadas conexões com ruas que apenas cruzam o desenho, e o agente não é transportado até uma interseção.

Toda a geometria de cada opção é consultada no campo atual, incluindo contatos de borda e canto. Se a posição atual estiver em combustão ou acima do limiar, não existe uma transição admissível nesta regra estrita: o agente permanece no local. Tempo e exposição continuam sendo contabilizados durante essa imobilização. A navegação sem previsão pode, portanto, terminar presa pelo incêndio.

Bloqueios manuais durante a reprodução recebem o próximo instante alinhado em Δt. São guardados como eventos; os planos e movimentos anteriores são conservados literalmente, e uma nova execução começa da posição atual. Assim, variações de tempo de processamento não reescrevem o passado. Mesmo uma intervenção no instante zero conserva o primeiro plano na comparação. Adicionar um foco durante o percurso também respeita esse instante mínimo. Uma intervenção manual solicita um novo plano; a detecção automática de mudanças continua limitada ao caminho restante. Buscar um tempo anterior e editar cria uma nova continuação, descartando bloqueios manuais posteriores ao instante editado. Remover focos existentes, editar a topologia ou alterar parâmetros gerais reinicia o experimento, pois pode invalidar o passado. A exclusão de nós mantém a semântica em cascata anterior.

## Custos e garantias

Para um trecho de comprimento L e velocidade-base u multiplicada pelo fator da aresta, a duração prevista é `ceil(L / (u · fator · Δt)) · Δt`. Essa duração define uma velocidade efetiva uniforme ao longo da polilinha. Um recálculo no meio da aresta pode produzir novo arredondamento no trecho restante.

A exposição prevista é a integral do perigo **atual** ao longo da geometria. A exposição realizada integra o perigo observado durante cada intervalo realmente percorrido. A execução é dividida nas fronteiras temporais e espaciais; a consulta parcial pela linha do tempo também respeita essas fronteiras. Paradas somam tempo e exposição, mas não distância.

Dijkstra e A* próprios continuam sendo usados. Para cada retrato estático, o estado da busca é o nó, acrescido da origem virtual quando necessária. As heurísticas permanecem `d`, `d/u_max`, `0` para exposição e a combinação ponderada dos limites de distância e tempo. São limites inferiores consistentes porque comprimentos geométricos e durações arredondadas nunca ficam abaixo dessas distâncias e tempos mínimos. Custos são não negativos.

O módulo anterior de expansão `(v,k)` continua no código e nos testes como referência experimental de planejamento com cenário futuro conhecido. Ele não é o modo usado pela interface. A evolução temporal permanece na simulação, na posição do agente e nas observações que disparam sucessivas buscas estáticas.

## Leitura da interface

- Azul claro tracejado: plano inicial de Dijkstra; azul escuro: percurso realizado.
- Lilás tracejado: plano inicial de A*; roxo: percurso realizado.
- Pontilhado: último plano de cada agente, a partir da posição em que foi calculado.
- Checkboxes de arestas examinadas: conjunto acumulado das tentativas de expansão já realizadas por cada algoritmo, incluindo arestas rejeitadas por restrição. A contagem é de identificadores de aresta dirigida distintos, não de relaxamentos bem-sucedidos.

As opções funcionam no mapa 2D e na camada de rotas 3D. Caminhos coincidentes se sobrepõem; os controles individuais permitem inspecioná-los separadamente.

A primeira tabela mostra o último plano calculado e o esforço daquela busca. A tabela acumulada distingue **custo inicial**, **soma dos custos previstos de todos os planos** e **custo efetivamente percorrido**. A soma de planos contabiliza repetidamente trechos compartilhados, portanto não é o custo do deslocamento. O histórico registra cada cálculo, instante, motivo, custo previsto e custo executado sob aquele plano até a próxima decisão ou até o instante exibido. Esses custos executados particionam a trajetória sem dupla contagem.

## Limites independentes

| Controle | Função | Padrão / faixa na interface |
|---|---|---|
| Duração da simulação | Até quando fogo e agentes são reproduzidos | 600 s; até 86.400 s |
| Nós por busca | Máximo de estados descobertos em cada cálculo | 400.000; 1 a 2.000.000 |
| Tempo por busca | Orçamento de processamento de cada cálculo | 10.000 ms; 1 a 120.000 ms |

Um plano pode ser calculado mesmo quando sua duração ultrapassa o horizonte de reprodução. Nesse caso, ele aparece no mapa e a execução termina parcialmente no horizonte, com mensagem própria. Aumentar o horizonte e recalcular permite reproduzir a caminhada inteira. Não é preciso expandir todos os estados nó × tempo para encontrar um trajeto longo.

Limite de estados, limite de tempo, ausência de caminho atual, posição em perigo e horizonte encerrado têm mensagens distintas. Os limites não autorizam retornar uma rota parcial como se fosse ótima. As arestas examinadas antes da interrupção permanecem disponíveis. O botão de cancelamento encerra o worker durante cálculos demorados. O orçamento temporal é verificado entre expansões/avaliações; uma avaliação geométrica em andamento não é preemptada internamente.

Aumentar o horizonte também aumenta o custo do histórico do incêndio. O histórico esparso passou a ser utilizado nos dois conjuntos da interface; o orçamento de registros continua definido na configuração. Passos e resolução não são alterados automaticamente para fazer um cenário caber. Tempos de busca medem o processamento do algoritmo e suas avaliações; carregamento, preparação do índice e reprodução têm custos adicionais.

## Correção da conectividade Norte–Sul

O filtro municipal anterior excluía `trunk` e `trunk_link` indiscriminadamente, retirando a Ponte Presidente Costa e Silva (Igapó). O [filtro de caminhada do OSMnx](https://github.com/gboeing/osmnx/blob/main/osmnx/_overpass.py) não exclui essas classes por si só. Foi adquirido um suplemento OSM, mantendo exclusões explícitas `foot=no`, `access=no/private` e `motorroad=yes`, e a rede foi reconstruída por identificadores OSM, sem inventar conexões.

A rede corrigida possui **27.301 nós e 79.500 arestas dirigidas**. As novas geometrias cabem na grade municipal existente. O XML suplementar está em `data/source/natal-walk-trunk.osm`; `scripts/acquire_city.py` o combina com o XML anterior de forma reproduzível. A ausência de uma proibição estruturada no OSM não certifica as condições reais atuais de uma ponte.

O botão **Exemplo Norte–Sul · ponte bloqueada** configura partida no nó 2057748230, destino 526591631, as 56 arestas identificadas com Newton Navarro bloqueadas e horizonte de três horas. Sem incêndio, ambos os algoritmos encontraram **10.629,836 m**, **7.766 s**, usando Igapó. Dijkstra expandiu 11.595 nós e A* 2.989 nessa execução; tempos variam por máquina. Resultados reproduzíveis em `artifacts/reactive-city-validation.json`.

## Aceite

Testes isolados verificam causalidade entre futuros diferentes, plano mais longo que o horizonte, mudança durante travessia, retorno permitido/proibido, espera e retomada, mudança fora da rota, exposição parcial, limites e equivalência nos quatro custos. O teste municipal exige passar por Igapó com Newton Navarro bloqueada. Testes de navegador verificam preservação do passado após bloqueio manual, histórico sem decisões futuras, custos, controles, camadas 3D, limites e chegada no exemplo Norte–Sul.

Executar `node scripts/check.mjs --browser`: os módulos são verificados sequencialmente e uma falha interrompe a integração seguinte.
