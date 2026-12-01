/** Experimentos reproduzíveis, sem renderização, com cache novo por algoritmo. */
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import os from 'node:os';
import assert from 'node:assert/strict';
import {simulate} from '../web/core/fire.js';
import {routeTemporal} from '../web/core/temporal.js';
import {demoFoci} from '../web/core/scenarios.js';
const load=async name=>JSON.parse(await readFile(new URL(`../web/data/${name}.json`,import.meta.url),'utf8'));
const [data,grid,associations,config]=await Promise.all(['graph','grid','associations','config'].map(load));
const one=demoFoci(config,grid,'one'),multiple=demoFoci(config,grid,'multiple');
const blank=simulate(grid,config,[]);
const baseline=routeTemporal(data,grid,associations,blank,config,{...data.demo,departureK:0,criterion:'distance',algorithm:'dijkstra'});
assert.equal(baseline.status,'ok');
const blocked=baseline.transitions[Math.floor(baseline.transitions.length/2)].edgeId;
const scenarios=[{name:'sem-incendio',foci:[]},{name:'um-foco',foci:one},{name:'multiplos-focos',foci:multiple},
 {name:'partida-120s',foci:multiple,departureK:60},{name:'segmento-bloqueado',foci:[],blockedEdges:[blocked]},
 {name:'sentido-inverso',foci:one,origin:data.demo.destination,destination:data.demo.origin}];
const measurements=[],repeats=3;
for(const scenario of scenarios) {
 const begun=performance.now(),field=simulate(grid,config,scenario.foci),simulationMs=performance.now()-begun;
 for(const criterion of ['distance','time','risk','combined']) {
  let expected=null;
  for(let repeat=0;repeat<repeats;repeat++) {
   const order=repeat%2?['astar','dijkstra']:['dijkstra','astar'];
   for(const algorithm of order) {
    const result=routeTemporal(data,grid,associations,field,config,{...data.demo,departureK:0,...scenario,criterion,algorithm});
    if(expected===null)expected=result;
    assert.equal(result.status,expected.status,`${scenario.name}/${criterion}`);
    if(result.status==='ok')assert.ok(Math.abs(result.cost-expected.cost)<=1e-8*Math.max(1,result.cost,expected.cost));
    const {states,transitions,...metrics}=result;
    measurements.push({scenario:scenario.name,criterion,repeat,simulationMs,...metrics});
   }
  }
 }
 console.log(`Validado: ${scenario.name}`);
}
const times=measurements.map(x=>x.executionMs).sort((a,b)=>a-b),p95=times[Math.ceil(times.length*.95)-1];
const report={generatedAt:new Date().toISOString(),environment:{node:process.version,platform:process.platform,cpu:os.cpus()[0]?.model},
 network:{nodes:data.nodes.length,edges:data.edges.length},grid:{cells:fieldCount(grid),cellSize:grid.cellSize,dt:config.dt_s,steps:config.horizon_s/config.dt_s},
 repetitions:repeats,queries:measurements.length,p95SearchMs:p95,withinTwoSeconds:p95<=2000,measurements};
await mkdir(new URL('../artifacts/',import.meta.url),{recursive:true});
await writeFile(new URL('../artifacts/experiments.json',import.meta.url),JSON.stringify(report,null,2));
console.log(JSON.stringify({queries:report.queries,p95SearchMs:p95,withinTwoSeconds:report.withinTwoSeconds}));
function fieldCount(g){return g.rows*g.cols;}
