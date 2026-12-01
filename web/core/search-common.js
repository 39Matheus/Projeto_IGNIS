export function checkTransition(t) {
  if (typeof t.to !== 'string' || !Number.isFinite(t.cost) || t.cost < 0) throw new Error('Transição com custo negativo ou inválido');
}

export function finish(status, state, best, parents, expanded, started) {
  const transitions = [], states = [];
  if (status === 'ok') {
    states.push(state);
    while (parents.has(state)) {
      const { from, transition } = parents.get(state);
      transitions.push(transition); state = from; states.push(state);
    }
    transitions.reverse(); states.reverse();
  }
  return { status, states, transitions, cost: status === 'ok' ? best.get(states.at(-1)) : null,
    distance: transitions.reduce((s, t) => s + (t.distance ?? 0), 0),
    time: transitions.reduce((s, t) => s + (t.time ?? 0), 0),
    risk: transitions.reduce((s, t) => s + (t.risk ?? 0), 0),
    expanded, discovered: best.size, executionMs: performance.now() - started };
}
