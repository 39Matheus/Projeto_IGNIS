import {test} from 'node:test';
import assert from 'node:assert/strict';
import {evaluateTraversal,routeTemporal,temporalProblem,agentPosition} from '../../web/core/temporal.js';
import {indexGraph} from '../../web/core/graph.js';
import {readFileSync} from 'node:fs';

const grid={x0:0,y0:0,cellSize:10,rows:1,cols:3,crs:'local',classes:[0,0,0]};
const edge={id:'e',u:'a',v:'b',length:10,speedFactor:1,xy:[[0,5],[10,5]]};
const mapping={length:10,spans:[{s0:0,s1:5,cells:[0]},{s0:5,s1:10,cells:[1]}],events:[{s:0,cells:[0]},{s:5,cells:[0,1]},{s:10,cells:[1]}]};
const cfg={speed_mps:1,threshold:0.9,limits:{nodes:100,edges:100,states:1000},references:{time:20,distance:20,risk:20},weights:{time:1/3,distance:1/3,risk:1/3}};
function field(){return {dt:2,n:3,steps:20,horizon:40,states:new Uint8Array(63),hazard:new Float32Array(63)}}
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-6,`${a} != ${b}`);

test('exposição integra toda a geometria e mudanças dentro da travessia',()=>{
 const f=field();f.hazard.fill(0.2);
 close(evaluateTraversal(edge,mapping,f,0,{speed:1,threshold:1}).risk,2);
 for(let k=2;k<=20;k++) f.hazard[k*3]=0.6;
 // Célula 0: 0..4 a .2, 4..5 a .6; célula 1: 5..10 a .2.
 close(evaluateTraversal(edge,mapping,f,0,{speed:1,threshold:1}).risk,2.4);
});
test('ignição intermediária e no instante exato da chegada bloqueiam',()=>{
 const f=field();f.states[3*3+1]=1;
 assert.equal(evaluateTraversal(edge,mapping,f,0,{speed:1,threshold:1}).admissible,false);
 f.states.fill(0);f.states[5*3+1]=1;
 assert.equal(evaluateTraversal(edge,mapping,f,0,{speed:1,threshold:1}).admissible,false);
});
test('contato de canto com duração zero bloqueia, sem duplicar exposição',()=>{
 const f=field(),m=structuredClone(mapping);m.events[1].cells.push(2);f.states[2*3+2]=1;
 assert.equal(evaluateTraversal(edge,m,f,0,{speed:1,threshold:1}).admissible,false);
});
test('arredondamento de duração, horizonte e bloqueios temporais',()=>{
 const f=field();assert.equal(evaluateTraversal(edge,mapping,f,0,{speed:3,threshold:1}).time,4);
 assert.equal(evaluateTraversal(edge,mapping,f,19,{speed:1,threshold:1}).reason,'horizonte');
 assert.equal(evaluateTraversal({...edge,blockedIntervals:[[5,9]]},mapping,f,0,{speed:1,threshold:1}).admissible,false);
});

function routingFixture() {
 const data={nodes:[{id:'a',x:0,y:0},{id:'b',x:2,y:0},{id:'c',x:1,y:1},{id:'d',x:4,y:0}],edges:[
  {id:'ab',u:'a',v:'b',length:2,speedFactor:1,xy:[[0,0],[2,0]]},
  {id:'ac',u:'a',v:'c',length:Math.SQRT2,speedFactor:1,xy:[[0,0],[1,1]]},
  {id:'cb',u:'c',v:'b',length:Math.SQRT2,speedFactor:1,xy:[[1,1],[2,0]]},
  {id:'bd',u:'b',v:'d',length:2,speedFactor:1,xy:[[2,0],[4,0]]}]};
 const assoc={grid, nodes:{a:[0],b:[0],c:[0],d:[0]},edges:{}};
 for(const e of data.edges) assoc.edges[e.id]={length:e.length,spans:[{s0:0,s1:e.length,cells:[e.id==='bd'?1:0]}],events:[{s:0,cells:[0]},{s:e.length,cells:[0]}]};
 const f=field();f.states[1*3+1]=1; // bd indisponível em [2,4); chegada posterior a b é necessária.
 return {data,assoc,f};
}

for(const criterion of ['distance','time','risk','combined']) test(`estado (v,k), consistência e equivalência: ${criterion}`,()=>{
 const {data,assoc,f}=routingFixture(),q={origin:'a',destination:'d',departureK:0,criterion};
 const d=routeTemporal(data,grid,assoc,f,cfg,{...q,algorithm:'dijkstra'});
 const a=routeTemporal(data,grid,assoc,f,cfg,{...q,algorithm:'astar'});
 assert.equal(d.status,'ok');close(a.cost,d.cost);
 assert.deepEqual(d.transitions.map(t=>t.edgeId),['ac','cb','bd']);assert.equal(d.time,6);
 const p=temporalProblem(data,grid,assoc,f,cfg,q);
 for(let k=0;k<f.steps;k++) for(const n of data.nodes) {
  const s=`${n.id}@${k}`;for(const t of p.successors(s)) assert.ok(p.heuristic(s)<=t.cost+p.heuristic(t.to)+1e-9);
 }
 assert.deepEqual(agentPosition(d,indexGraph(data),3),[0.5+1,0.5]);
});
test('origem em combustão e rota indisponível são distintas',()=>{
 const {data,assoc,f}=routingFixture(),q={origin:'a',destination:'d',departureK:0,criterion:'distance',algorithm:'astar'};
 assert.equal(routeTemporal(data,grid,assoc,f,cfg,{...q,blockedEdges:['bd']}).status,'no-path');
 f.states[0]=1;assert.equal(routeTemporal(data,grid,assoc,f,cfg,q).status,'invalid-start');
});

test('busca sob demanda coincide com 40 expansões completas independentes',()=>{
 const cases=JSON.parse(readFileSync(new URL('../fixtures/temporal-reference.json',import.meta.url)));
 for(const c of cases) for(const [criterion,expected] of Object.entries(c.expected)) for(const algorithm of ['dijkstra','astar']) {
  const r=routeTemporal(c.data,c.grid,c.associations,c.field,c.config,{origin:'0',destination:'3',departureK:0,criterion,algorithm});
  if(expected===null) assert.equal(r.status,'no-path');
  else {assert.equal(r.status,'ok');assert.ok(Math.abs(r.cost-expected)<=1e-8*Math.max(1,expected));}
 }
});
