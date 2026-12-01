# Apresentação — até 15 minutos

Roteiro recomendado: 12–14 minutos. Não há vídeo gravado automaticamente.

| Tempo | Demonstração e explicação |
|---|---|
| 0:00–1:00 | Problema, integrantes e caráter didático |
| 1:00–2:30 | Dados OSM, grafo dirigido, grade independente e dados desconhecidos |
| 2:30–4:00 | Dijkstra, relaxamento e fila de prioridade; A*, admissibilidade e consistência |
| 4:00–5:00 | Cenário sem incêndio; custos iguais, diferença de exploração |
| 5:00–7:00 | Um foco e múltiplos focos; reprodução temporal e adição fora das ruas |
| 7:00–9:00 | Distância versus exposição; explicar integral, estados (v,k) e restrições |
| 9:00–10:00 | Bloquear um segmento; recálculo ou ausência de rota no horizonte |
| 10:00–11:30 | Testes manuais, oráculo NetworkX, testes de interface e experimentos |
| 11:30–13:00 | Sensibilidade a Δt e célula; limitações e uso de IA |
| 13:00–14:00 | Repositório, reprodução e conclusão da equipe |

Antes de gravar, preencher integrantes/matrículas, confirmar a URL pública, conferir as métricas atuais e executar os testes. Não prometer superioridade do A* em todos os critérios: para exposição, h=0 e o comportamento equivale ao Dijkstra. Não chamar o destino de abrigo seguro.

Uma falha demonstrável da abordagem estática: usar o pequeno caso de tests/js/temporal.test.js, no qual b é alcançado em dois instantes e a travessia seguinte só está disponível na chegada posterior. Não apresentar o resultado temporal como atualização operacional baseada em sensores reais.
