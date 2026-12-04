import { MinHeap } from './heap.js';
import { checkTransition, finish } from './search-common.js';

/** Implementação própria: relaxamento por menor custo acumulado g. */
export function dijkstra({ start, isGoal, successors, maxStates = 400000, maxMs = Infinity }) {
  const begun = performance.now(), queue = new MinHeap();
  const best = new Map([[start, 0]]), parents = new Map();
  let expanded = 0;
  queue.push({ state: start, g: 0 }, 0);
  while (queue.size) {
    if(performance.now()-begun>=maxMs)return {...finish('limit',null,best,parents,expanded,begun),limitReason:'time'};
    const { state, g } = queue.pop();
    if (g !== best.get(state)) continue; // Entrada antiga após relaxamento.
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
      queue.push({ state: transition.to, g: candidate }, candidate);
    }
  }
  return finish('no-path', null, best, parents, expanded, begun);
}
