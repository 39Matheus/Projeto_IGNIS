export const CRITERIA = ['distance', 'time', 'risk', 'combined'];
export function indexGraph(data) {
  const nodes = new Map(), edges = new Map(), outgoing = new Map();
  for (const n of data.nodes) {
    if (nodes.has(n.id) || !Number.isFinite(n.x) || !Number.isFinite(n.y)) throw new Error('Nó inválido');
    nodes.set(n.id, n); outgoing.set(n.id, []);
  }
  for (const e of data.edges) {
    if (edges.has(e.id) || !nodes.has(e.u) || !nodes.has(e.v) || !(e.length > 0) || !Number.isFinite(e.length) || !(e.speedFactor > 0) || !Number.isFinite(e.speedFactor)) throw new Error('Aresta inválida');
    const a = nodes.get(e.u), b = nodes.get(e.v);
    if (Math.hypot(a.x - b.x, a.y - b.y) > e.length + 1e-7) throw new Error('Comprimento incompatível com heurística');
    if (e.xy) {
      const measured=e.xy.slice(1).reduce((sum,p,i)=>sum+Math.hypot(p[0]-e.xy[i][0],p[1]-e.xy[i][1]),0);
      if(!Number.isFinite(measured)||Math.abs(measured-e.length)>1e-6) throw new Error('Comprimento incompatível com geometria');
      if(Math.hypot(e.xy[0][0]-a.x,e.xy[0][1]-a.y)>1e-6||Math.hypot(e.xy.at(-1)[0]-b.x,e.xy.at(-1)[1]-b.y)>1e-6)throw new Error('Geometria não orientada entre os extremos');
    }
    if(e.risk!==undefined&&(!Number.isFinite(e.risk)||e.risk<0))throw new Error('Exposição inválida');
    edges.set(e.id, e); outgoing.get(e.u).push(e);
  }
  return { nodes, edges, outgoing };
}

export function objective(criterion, references, weights) {
  if (!CRITERIA.includes(criterion)) throw new Error('Critério desconhecido');
  for (const key of ['distance', 'time', 'risk']) {
    if (!Number.isFinite(references[key]) || references[key] <= 0) throw new Error('Referência inválida');
    if (!Number.isFinite(weights[key]) || weights[key] < 0) throw new Error('Peso inválido');
  }
  if (Math.abs(Object.values(weights).reduce((a, b) => a + b, 0) - 1) > 1e-8) throw new Error('Pesos devem somar 1');
  return (m) => criterion === 'combined'
    ? weights.time * m.time / references.time + weights.distance * m.distance / references.distance + weights.risk * m.risk / references.risk
    : m[criterion];
}

export function spatialHeuristic(graph, goal, criterion, speedMax, references, weights) {
  const target = graph.nodes.get(goal);
  if (!target || !(speedMax > 0) || !Number.isFinite(speedMax)) throw new Error('Destino ou velocidade inválidos');
  return (nodeId) => {
    const n = graph.nodes.get(nodeId), d = Math.hypot(n.x - target.x, n.y - target.y);
    if (criterion === 'risk') return 0;
    if (criterion === 'distance') return d;
    if (criterion === 'time') return d / speedMax;
    return weights.time * d / (speedMax * references.time) + weights.distance * d / references.distance;
  };
}

export function staticProblem(data, { origin, destination, criterion = 'distance', speed = 1.4,
  references = { time: 600, distance: 1000, risk: 600 }, weights = { time: 1/3, distance: 1/3, risk: 1/3 } }) {
  const graph = indexGraph(data), cost = objective(criterion, references, weights);
  if (!graph.nodes.has(origin) || !graph.nodes.has(destination) || !(speed > 0) || !Number.isFinite(speed)) throw new Error('Origem/destino/velocidade inválidos');
  const speedMax = data.edges.reduce((maximum,e)=>Math.max(maximum,speed*e.speedFactor),speed);
  return { start: origin, isGoal: s => s === destination,
    heuristic: spatialHeuristic(graph, destination, criterion, speedMax, references, weights),
    successors: (id) => graph.outgoing.get(id).filter(e => e.accessible !== false && !e.blocked).map(e => {
      const metrics = { distance: e.length, time: e.length / (speed * e.speedFactor), risk: e.risk ?? 0 };
      return { to: e.v, edgeId: e.id, ...metrics, cost: cost(metrics) };
    }) };
}
