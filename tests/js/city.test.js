import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {simulate} from '../../web/core/fire.js';
import {demoFoci} from '../../web/core/scenarios.js';
import {routeTemporal} from '../../web/core/temporal.js';
import {emptyAssociations} from '../../web/core/spatial.js';
import {gridCell} from '../../web/core/grid.js';
const load=name=>JSON.parse(readFileSync(new URL(`../../web/data/city/${name}.json`,import.meta.url)));

test('Natal: cobertura municipal e equivalência temporal nos quatro objetivos',()=>{
 const data=load('graph'),grid=load('grid'),cfg=load('config'),boundary=load('boundary-xy');
 const rings=boundary.type==='Polygon'?boundary.coordinates:boundary.coordinates.flat();
 for(const ring of rings)for(const p of ring)assert.notEqual(gridCell(grid,...p),null,'limite municipal dentro da grade');
 for(const edge of data.edges)for(const p of edge.xy)assert.notEqual(gridCell(grid,...p),null,'geometria completa dentro da grade');
 assert.equal(grid.rows*grid.cols,4255370);
 const started=performance.now(),field=simulate(grid,cfg,demoFoci(cfg,grid,'multiple')),simulationMs=performance.now()-started;
 assert.equal(field.storage,'sparse');assert.ok(field.storedValues<cfg.limits.field_values);
 const comparisons=[];
 for(const criterion of ['distance','time','risk','combined']){
  const results=['dijkstra','astar'].map(algorithm=>routeTemporal(data,grid,emptyAssociations(grid),field,cfg,{...data.demo,criterion,algorithm,departureK:0}));
  assert.equal(results[0].status,'ok');assert.equal(results[1].status,'ok');
  assert.ok(Math.abs(results[0].cost-results[1].cost)<=1e-8*Math.max(1,results[0].cost));
  comparisons.push({criterion,results:results.map(({algorithm,cost,distance,time,risk,expanded,totalMs})=>({algorithm,cost,distance,time,risk,expanded,totalMs}))});
 }
 writeFileSync(new URL('../../artifacts/city-validation.json',import.meta.url),JSON.stringify({generatedAt:new Date().toISOString(),node:process.version,logicalCells:field.n,steps:field.steps,storedValues:field.storedValues,denseEquivalentBytes:field.n*(field.steps+1)*5,simulationMs,comparisons},null,2));
});
