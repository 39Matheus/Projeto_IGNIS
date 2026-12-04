import { MinHeap } from './heap.js';
import { checkTransition, finish } from './search-common.js';

/** Implementação própria: prioridade f=g+h, reabrindo estados se necessário. */
export function astar({ start, isGoal, successors, heuristic, maxStates = 400000, maxMs = Infinity }) {
  const begun = performance.now(), queue = new MinHeap();
  const best = new Map([[start, 0]]), parents = new Map();
  let expanded = 0;
  queue.push({ state: start, g: 0 }, heuristic(start));
  while (queue.size) {
    if(performance.now()-begun>=maxMs)return {...finish('limit',null,best,parents,expanded,begun),limitReason:'time'};
    const { state, g } = queue.pop();
    if (g !== best.get(state)) continue;
    expanded++;
    if (isGoal(state)) return finish('ok', state, best, parents, expanded, begun);
    for (const transition of successors(state)) {
      if(performance.now()-begun>=maxMs)return {...finish('limit',null,best,parents,expanded,begun),limitReason:'time'};
      checkTransition(transition);
      const candidate = g + transition.cost;
      if (candidate >= (best.get(transition.to) ?? Infinity)) continue;
      if (!best.has(transition.to) && best.size >= maxStates) return {...finish('limit', null, best, parents, expanded, begun),limitReason:'states'};
      best.set(transition.to, candidate);
      parents.set(transition.to, { from: state, transition });
      const h = heuristic(transition.to);
      if (!Number.isFinite(h) || h < 0) throw new Error('Heurística inválida');
      queue.push({ state: transition.to, g: candidate }, candidate + h);
    }
  }
  return finish('no-path', null, best, parents, expanded, begun);
}
