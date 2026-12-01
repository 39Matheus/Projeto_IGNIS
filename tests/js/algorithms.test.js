import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dijkstra } from '../../web/core/dijkstra.js';
import { astar } from '../../web/core/astar.js';
import { staticProblem, indexGraph } from '../../web/core/graph.js';
import { MinHeap } from '../../web/core/heap.js';
import { readFileSync } from 'node:fs';

const graph = { nodes: [{id:'a',x:0,y:0},{id:'b',x:1,y:0},{id:'c',x:0,y:1},{id:'d',x:2,y:0},{id:'z',x:10,y:10}],
 edges: [ ['ab','a','b',1,1,4],['bd','b','d',1,1,4],['ac','a','c',2,2,0],['cd','c','d',3,3,0],['parallel','a','b',5,1,9] ]
 .map(([id,u,v,length,speedFactor,risk])=>({id,u,v,length,speedFactor,risk})) };

test('fila mantém ordem crescente e estabilidade', () => {
  const q = new MinHeap(); [5,1,7,1,0,10].forEach((v,i)=>q.push({i},v));
  assert.deepEqual(Array.from({length:6},()=>q.pop().i), [4,1,3,0,2,5]);
});

for (const criterion of ['distance','time','risk','combined']) {
 test(`caminhos manuais e consistência: ${criterion}`, () => {
  const p = staticProblem(graph, {origin:'a',destination:'d',criterion,speed:1});
  const a = astar(p), d = dijkstra(p);
  assert.equal(a.status,'ok'); assert.ok(Math.abs(a.cost-d.cost)<1e-12);
  if (criterion==='distance') { assert.equal(d.cost,2); assert.deepEqual(d.transitions.map(t=>t.edgeId),['ab','bd']); }
  if (criterion==='risk') { assert.equal(d.cost,0); assert.deepEqual(d.transitions.map(t=>t.edgeId),['ac','cd']); assert.equal(a.expanded,d.expanded); }
  if (criterion==='time') assert.equal(d.cost,2);
  for (const n of graph.nodes) for (const t of p.successors(n.id)) assert.ok(p.heuristic(n.id)<=t.cost+p.heuristic(t.to)+1e-12);
 });
}
test('desconexão, origem=destino e limite não são confundidos',()=>{
 for(const run of [dijkstra,astar]) {
  assert.equal(run(staticProblem(graph,{origin:'a',destination:'z'})).status,'no-path');
  assert.equal(run(staticProblem(graph,{origin:'a',destination:'a'})).cost,0);
  assert.equal(run({...staticProblem(graph,{origin:'a',destination:'d'}),maxStates:1}).status,'limit');
 }
});
test('bloqueios e alterações de pesos mudam caminhos',()=>{
 const g=structuredClone(graph); g.edges[0].blocked=true;
 assert.equal(dijkstra(staticProblem(g,{origin:'a',destination:'d'})).distance,5);
 g.edges[0].blocked=false; g.edges[0].length=9;
 assert.equal(astar(staticProblem(g,{origin:'a',destination:'d'})).distance,5);
});
test('custo negativo e comprimento incompatível são rejeitados',()=>{
 assert.throws(()=>dijkstra({start:'a',isGoal:()=>false,successors:()=>[{to:'b',cost:-1}]}),/negativo/);
 const g=structuredClone(graph); g.edges[0].length=0.1;
 assert.throws(()=>indexGraph(g),/heurística/);
});

test('80 problemas independentes gerados pelo NetworkX',()=>{
 const cases=JSON.parse(readFileSync(new URL('../fixtures/static-reference.json',import.meta.url)));
 for(const {graph,expected} of cases) for(const criterion of Object.keys(expected)) {
  const problem=staticProblem(graph,{origin:'0',destination:'6',criterion,speed:1});
  for(const run of [dijkstra,astar]) {
   const result=run(problem), target=expected[criterion];
   if(target===null) assert.equal(result.status,'no-path');
   else {assert.equal(result.status,'ok'); assert.ok(Math.abs(result.cost-target)<=1e-8*Math.max(1,target));}
  }
 }
});
