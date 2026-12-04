# Modelo consolidado — IGNIS

Entrega acadêmica: 09/12/2026. Simulador didático; não prevê incêndios reais nem recomenda evacuação operacional.

**Atualização de 04/12:** a interface passou a usar [navegação reativa](NAVEGACAO_REATIVA.md), com retratos atuais, recálculo na posição real e custos efetivamente realizados. As equações do incêndio, associação espacial e heurísticas abaixo continuam válidas. As seções sobre busca única `(v,k)` com cenário conhecido descrevem o módulo anterior, preservado como referência experimental, e não o comportamento atual da interface. Os adiamentos de replanejamento citados no plano inicial foram superados por essa atualização.

## 1. Independência espacial

A grade cobre um retângulo urbano no sistema métrico do grafo, com margem configurável. Ela inclui ruas, vegetação, edificações e células de cobertura desconhecida. O simulador recebe apenas grade, focos e parâmetros: não recebe nós nem arestas. O fogo não segue o grafo. A ligação com a rede ocorre depois, pela interseção das geometrias com as células. Alterar ou remover a rede não altera a evolução do incêndio.

Focos podem ocupar qualquer célula. A ignição explícita pode ativar uma superfície de baixa propagação; sua transferência para as vizinhas depende dos coeficientes hipotéticos. Classes derivadas do OSM são descrições cartográficas, não medições de combustível. Dados ausentes permanecem classificados como desconhecidos. Limites da grade não recebem fogo de fora: ampliar a margem integra os testes de sensibilidade.

## 2. Associação espacial

Cada aresta dirigida preserva sua polilinha completa, orientada de u para v. Para cada trecho linear entre vértices, calculam-se todas as interseções com linhas verticais e horizontais da grade. As distâncias acumuladas ordenam os eventos; cada intervalo registra s0, s1 (metros desde u) e a(s) célula(s) ocupada(s). Um segmento sobre uma fronteira pertence a ambas as células adjacentes, usando o maior perigo e qualquer combustão como impeditivo. Vértices/cantos também são eventos de contato, inclusive de duração zero: não acrescentam exposição, mas podem impedir a travessia. Isso evita perder curvas, ruas longas, reentradas na mesma célula e contatos de fronteira.

A cobertura deve ser completa, sem lacunas ou dupla contagem da duração. Geometrias fora da grade são erros, não áreas implicitamente livres de perigo. Focos e células independem dessa associação.

## 3. Tempo único

Tempo físico hipotético da simulação: t, em segundos desde a origem do cenário. Passo k = floor(t / dt). Campo e estado de combustão são constantes em [k*dt, (k+1)*dt). Há também o estado final em K*dt para verificar chegadas. Focos programados são ativados em ceil(início/dt)*dt; a interface mostra esse ajuste.

Para L > 0 e velocidade u > 0, m = ceil((L/u)/dt). A travessia ocupa m*dt segundos. Não existe espera escondida no final da aresta: o agente progride uniformemente em comprimento ao longo de sua geometria durante toda essa duração. O relógio da animação consulta exatamente essa mesma trajetória. Uma velocidade de reprodução de 10x altera apenas a relação entre tempo real e tempo simulado, nunca custos, fogo ou exposição. Pausar congela t; reiniciar restaura o instante de partida; buscar na linha do tempo apenas consulta os estados já simulados.

Os eventos espaciais de uma aresta são convertidos em instantes por t(s) = partida + (s/L)*m*dt. Sua união com os limites dos passos temporais divide toda a travessia em intervalos constantes. R = soma(H_i * duração_i). Partida, chegada e contatos de duração zero são verificados para admissibilidade; sua medida nula não acrescenta exposição. Nas fronteiras temporais vale o estado à direita, e o intervalo anterior é avaliado separadamente.

## 4. Roteamento

Estado (v,k), cenário imutável por consulta, horizonte finito e transições geradas sob demanda. Cada estado mantém seu menor custo e predecessor com identificador da aresta (arestas paralelas não são colapsadas). Chegadas em instantes diferentes não dominam umas às outras. Não há espera explícita; ciclos geográficos são possíveis, pois o tempo sempre avança.

Uma transição é excluída por bloqueio, restrição explícita de acesso, combustão em qualquer contato ou H acima do limiar local. Os objetivos são distância, tempo discretizado, exposição ou combinação normalizada. Referências são positivas e fixas, pesos não negativos somam 1. Não há restrição acumulada de exposição nesta versão.

Com d euclidiana no mesmo CRS dos comprimentos, as heurísticas são d, d/u_max, zero, ou a soma ponderada dos limites de tempo e distância. Validar L >= distância entre extremos e duração >= distância/u_max garante consistência pela desigualdade triangular. Otimalidade é do modelo discreto, não do mundo real. Para exposição pura, A* equivale a Dijkstra. Caminhos empatados podem ter métricas secundárias diferentes.

## 5. Resolução e orçamento

Limites e parâmetros estão em config/demo.json e config/city.json. Valores iniciais: célula 10 m, dt 2 s e horizonte 600 s. A grade municipal cobre todo o limite de Natal e mantém células implícitas e histórico esparso, conforme [camadas e cidade](CAMADAS_E_CIDADE.md). Esses valores são hipóteses de demonstração, não calibração física. Uma célula deve ser pequena o bastante para separar corredores relevantes, mas não cria precisão inexistente nos dados OSM.

Reduzir o lado da célula pela metade quadruplica aproximadamente o número de células; reduzir dt pela metade duplica o número de instantes e o espaço potencial de estados temporais, sem aumentar automaticamente os limites configurados. Armazenar o campo denso custa O(células * passos). No municipal esparso, o histórico custa O(soma_k(células com estado alterado ou perigo em k)), mais as classes e a fronteira de propagação; no pior caso volta ao custo denso. A expansão temporal custa no pior caso O(nós * passos) em estados e O(arestas * passos) em transições. A avaliação espacial é proporcional aos cruzamentos efetivamente atravessados, e não ao número de pontos arbitrariamente amostrados.

Para escolher resolução: executar cenário-base; repetir dt 2 -> 1 s e célula 10 -> 5 m separadamente; medir custo, exposição, admissibilidade, rota, tempo e memória. Alterar resolução espacial também altera um autômato de vizinhança local: não declarar convergência física. Documentar mudanças como sensibilidade do modelo. O erro de duração pelo arredondamento é menor que n*dt numa rota de n arestas; não implica erro de exposição limitado na mesma proporção.

Limites de nós, arestas, células, passos, valores de campo e estados são configuráveis. Ultrapassá-los produz erro explícito ou busca interrompida, nunca truncamento silencioso ou alegação de ausência de rota. Na cobertura municipal, ajustar horizonte, resolução ou orçamento explicitamente; não recortar a área de simulação nem remover verificações de travessia para acelerar.

## 6. Escopo e entrega

Python: OSMnx, NetworkX, GeoPandas/Shapely, exportação e oráculos pequenos. JavaScript: núcleo interativo único, sem backend. Não duplicar aplicação em Python. Edição do cenário invalida a rota e reinicia o agente; replanejamento no meio de uma aresta fica adiado. Destino é ponto de chegada, não abrigo certificado. Sem agentes múltiplos, fumaça, meteorologia, orçamento acumulado, download de região no navegador ou prognóstico físico.

Ordem obrigatória: dados -> algoritmos estáticos -> simulador -> associação espacial -> roteamento temporal -> interface. Cada módulo exige testes próprios aprovados antes do seguinte. Integrações não substituem testes unitários.

Plano: 02/12 dados; 03/12 algoritmos; 04/12 simulador; 05/12 associação e tempo; 06/12 MVP integrado; 07/12 experimentos; 08/12 congelamento/documentação/vídeo; 09/12 conferência e entrega. Produção assistida por IA pode antecipar etapas, mas não dispensa seus critérios de aceite.

## 7. Equações da implementação

Para uma célula i ainda disponível: a_i(k+1) = a_i(k) + dt * p * s_i * soma_j(w_ij * b_j(k) * intensidade_j). A vizinhança é de Moore; w vale 1 nos vizinhos ortogonais e 1/sqrt(2) nos diagonais. p é a taxa hipotética global. Os fatores s são 0,65 (desconhecida), 1 (vegetação), 0,45 (edificação), 0,12 (pavimentada) e 0 (não propagante). O acúmulo não decai: trata-se de influência abstrata, não temperatura. Ao alcançar 1, a célula acende no passo seguinte. A duração usa ceil(burn_s/dt) passos. Foco explícito pode reacender uma célula; propagação espontânea não reacende células anteriormente afetadas.

O kernel de perigo usa a distância entre centros: h_ij = intensidade_j * max(0,1-distância_ij/raio), com contribuição local igual à intensidade quando a distância é zero. H_i = 1 - (1-residual_i) * produto_j(1-h_ij), considerando células ativas uma vez cada. O residual é 0,15 por padrão em células anteriormente afetadas. Não é probabilidade. Estado de combustão é restrição separada, mesmo quando a intensidade é baixa. Focos coincidentes combinam a intensidade máxima e a maior data de término, evitando duplicar uma célula.

Custo combinado: C = α T/Tref + β D/Dref + γ R/Rref. Referências padrão: 600 s, 1.000 m e 600 indicador·s; pesos iniciais iguais são uma preferência experimental, não uma recomendação de segurança. A interface normaliza os pesos fornecidos para soma 1 e exporta os valores efetivamente usados. Referências permanecem fixas durante buscas e comparações.

Heurísticas: h_D=d, h_T=d/u_max, h_R=0 e h_C=αd/(u_max*Tref)+βd/Dref. Como L_e >= d(u,v), duração_e >= d(u,v)/u_max, R_e >= 0 e d satisfaz a desigualdade triangular, h(s) <= custo(s,s')+h(s'). O objetivo tem h=0. Remover transições inadmissíveis preserva essa propriedade. Dijkstra usa fila por g; A* por g+h; ambos descartam entradas obsoletas e só aceitam o objetivo ao retirá-lo validamente da fila.
