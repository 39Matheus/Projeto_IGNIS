import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {simulate} from '../../web/core/fire.js';
import {routeTemporal,evaluateTraversal,agentPosition} from '../../web/core/temporal.js';
import {indexGraph} from '../../web/core/graph.js';
import {demoFoci} from '../../web/core/scenarios.js';
const load=name=>JSON.parse(readFileSync(new URL(`../../web/data/${name}.json`,import.meta.url)));
test('fluxo completo com OSM real: campo -> busca -> travessias -> agente',()=>{
 const data=load('graph'),grid=load('grid'),associations=load('associations'),cfg=load('config');
 const graph=indexGraph(data),field=simulate(grid,cfg,[]);
 let expected;
 for(const algorithm of ['dijkstra','astar']) {
  const r=routeTemporal(data,grid,associations,field,cfg,{...data.demo,criterion:'distance',algorithm,departureK:0});
  assert.equal(r.status,'ok');assert.equal(r.risk,0);
  if(expected)assert.ok(Math.abs(expected.cost-r.cost)<1e-8);else expected=r;
  for(const t of r.transitions) {
   const edge=graph.edges.get(t.edgeId),check=evaluateTraversal(edge,associations.edges[edge.id],field,t.entryK,{speed:cfg.speed_mps,threshold:cfg.threshold});
   assert.ok(check.admissible);assert.equal(check.exit,t.exit);
   assert.deepEqual(agentPosition(r,graph,t.entry),edge.xy[0]);
  }
  const destination=graph.nodes.get(data.demo.destination);
  assert.deepEqual(agentPosition(r,graph,r.arrival),[destination.x,destination.y]);
 }
});
test('cenário de múltiplos focos demonstra alternativa com menor exposição',()=>{
 const data=load('graph'),grid=load('grid'),assoc=load('associations'),cfg=load('config');
 const field=simulate(grid,cfg,demoFoci(cfg,grid,'multiple'));
 const run=criterion=>routeTemporal(data,grid,assoc,field,cfg,{...data.demo,criterion,algorithm:'astar',departureK:0});
 const shortest=run('distance'),leastRisk=run('risk');
 assert.equal(shortest.status,'ok');assert.equal(leastRisk.status,'ok');
 assert.ok(leastRisk.risk<shortest.risk);assert.ok(leastRisk.distance>shortest.distance);
});
