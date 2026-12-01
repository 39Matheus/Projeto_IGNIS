# Validação do MVP

Executada em 01/12/2026, respeitando a sequência dos módulos. `node scripts/check.mjs --browser` interrompe na primeira falha; `artifacts/acceptance.json` registra o resultado mais recente.

## Critérios atendidos

- Dados: 133 nós, 358 arestas dirigidas, uma componente fraca; geometrias e arestas paralelas preservadas, comprimentos métricos conferidos e exportação GeoJSON coerente.
- Algoritmos estáticos: exemplos manuais e 80 problemas independentes gerados com NetworkX; custos negativos e geometrias inconsistentes rejeitados.
- Grade: 58 × 58 células de 10 m, cobrindo inclusive áreas fora da rede. Simulação pura sem dependência do grafo. Ignição programada, múltiplos focos, superfícies, transições síncronas e duração verificados.
- Associação: 2.086 intervalos e 2.872 eventos de contato nas 358 arestas. Testes com ruas longas, curvas, reentrada, reversão, bordas e cantos. Interseções conferidas independentemente com Shapely.
- Temporal: integral manual em campo constante e variável; bloqueio no meio da travessia e na chegada; canto de duração zero; distinção de chegadas ao mesmo nó. Custos coincidem com 40 expansões completas em Python/NetworkX.
- Interface: controles, relógio, animação real, comparação, exportação, focos, layout móvel e mensagens de erro testados em navegador. O helper de prévia do aplicativo não iniciou; a verificação foi feita por Playwright com Microsoft Edge em contexto isolado.

## Experimentos

`artifacts/experiments.json` contém 144 buscas: seis cenários × quatro objetivos × dois algoritmos × três repetições. A ordem dos algoritmos alterna. Todas as comparações concordaram no estado de solução e no custo ótimo, usando tolerância relativa/absoluta 1e-8. Cada busca inicia com cache de travessias vazio. Simulação é medida separadamente.

Ambiente observado: Windows, Node v26.13.1, Intel Core i7-14700KF. P95 de busca observado: aproximadamente **102 ms**, abaixo da meta de 2 s nessa máquina. Três repetições por configuração dão uma caracterização inicial; não constituem um estudo estatístico abrangente nem garantem tempos em outros dispositivos.

| Cenário / objetivo | Distância | Duração | Exposição relativa acumulada |
|---|---:|---:|---:|
| Sem incêndio / distância | 545,96 m | 402 s | 0 |
| Um foco / distância | 545,96 m | 402 s | 22,46 |
| Um foco / exposição | 547,41 m | 402 s | 13,06 |
| Múltiplos focos / distância | 545,96 m | 402 s | 38,93 |
| Múltiplos focos / exposição | 605,85 m | 446 s | 13,06 |
| Bloqueio / distância | 600,71 m | 442 s | 0 |

Com múltiplos focos e partida em 120 s, não houve caminho admissível dentro do horizonte de 600 s. Os zeros nas métricas de um resultado sem caminho representam uma trajetória vazia, não uma evacuação sem exposição. A mensagem da interface diferencia ausência de rota, origem inadmissível e interrupção por limite.

No exemplo sem incêndio/menor distância, A* expandiu 86 estados temporais; Dijkstra, 994. Não generalizar esse ganho: para exposição pura, a heurística é zero, e os dois algoritmos se comportam de forma equivalente com os mesmos desempates.

## Resolução

`artifacts/sensitivity.json`: mesmo recorte, foco espacial e objetivo combinado, mudando um parâmetro de cada vez.

| Variante | Células | Campo de estados + perigo | Duração da rota | Exposição |
|---|---:|---:|---:|---:|
| 10 m / 2 s | 3.364 | 5.062.820 bytes | 400 s | 13,056 |
| 10 m / 1 s | 3.364 | 10.108.820 bytes | 395 s | 12,932 |
| 5 m / 2 s | 13.456 | 20.251.280 bytes | 400 s | 12,832 |

Nesse caso, a sequência de arestas permaneceu igual. Isso sustenta usar 10 m / 2 s como ponto inicial demonstrável, mas não prova convergência em todos os cenários. Mudar células altera a discretização e a vizinhança de um autômato hipotético; não há calibração física. A tabela contabiliza arrays do campo, não toda a memória do navegador (que também conserva uma cópia no worker e outra na interface).

## Pendências da entrega acadêmica

Publicação remota ainda depende do envio dos arquivos e da ativação do GitHub Pages. Preencher integrantes/matrículas, gravar vídeo e registrar o endereço efetivamente publicado. A consulta complementar de superfícies OSM não concluiu; o demonstrador identifica suas células como desconhecidas. Esses limites não invalidam os testes de propagação em diferentes superfícies nos cenários controlados.
