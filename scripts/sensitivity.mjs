import {readFile,writeFile} from 'node:fs/promises';
import {simulate} from '../web/core/fire.js';
import {routeTemporal} from '../web/core/temporal.js';
import {demoFoci} from '../web/core/scenarios.js';
const load=async path=>JSON.parse(await readFile(new URL(`../${path}`,import.meta.url),'utf8'));
const [data,grid,assoc,cfg,fine,fineAssoc]=await Promise.all(['web/data/graph.json','web/data/grid.json','web/data/associations.json','web/data/config.json','artifacts/local/fine-grid.json','artifacts/local/fine-associations.json'].map(load));
const variants=[{name:'base',grid,assoc,dt:2},{name:'dt-1s',grid,assoc,dt:1},{name:'celula-5m',grid:fine,assoc:fineAssoc,dt:2}];
const report=[];
for(const variant of variants) {
 const c=structuredClone(cfg);c.dt_s=variant.dt;
 const g=variant.grid;
 const start=performance.now(),field=simulate(g,c,demoFoci(c,g,'one')),simulationMs=performance.now()-start;
 const r=routeTemporal(data,g,variant.assoc,field,c,{...data.demo,algorithm:'astar',criterion:'combined',departureK:0});
 report.push({variant:variant.name,cellSize:g.cellSize,dt:c.dt_s,cells:field.n,fieldBytes:field.states.byteLength+field.hazard.byteLength,simulationMs,
  status:r.status,cost:r.cost,distance:r.distance,time:r.time,risk:r.risk,searchMs:r.executionMs,edgeIds:r.transitions.map(t=>t.edgeId)});
 console.log(JSON.stringify(report.at(-1)));
}
await writeFile(new URL('../artifacts/sensitivity.json',import.meta.url),JSON.stringify({note:'Sensibilidade do modelo discreto; não demonstra convergência ou precisão física.',measurements:report},null,2));
