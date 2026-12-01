import {test} from 'node:test';
import assert from 'node:assert/strict';
import {simulate,sampleField} from '../../web/core/fire.js';
const grid={rows:3,cols:3,cellSize:10,classes:Array(9).fill(1)};
const config={dt_s:2,horizon_s:20,limits:{cells:100,steps:100,field_values:10000},fire:{spread_per_s:0.25,burn_s:4,danger_radius_m:25,residual:0.1}};
test('sem foco não há fogo nem perigo',()=>{
 const f=simulate(grid,config,[]);assert.ok(f.states.every(x=>x===0));assert.ok(f.hazard.every(x=>x===0));
});
test('ignição programada, duração, influência e propagação síncrona',()=>{
 const f=simulate(grid,config,[{cell:4,start:3}]);
 assert.equal(sampleField(f,4,3.99).state,0);assert.equal(sampleField(f,4,4).state,1);
 assert.equal(sampleField(f,4,8).state,2);
 assert.equal(sampleField(f,1,6).state,0);assert.equal(sampleField(f,1,8).state,1);
 assert.ok(sampleField(f,1,4).hazard>0);
 assert.ok(f.hazard.every(x=>Number.isFinite(x)&&x>=0&&x<=1));
});
test('múltiplos focos independem da ordem e coincidências não duplicam perigo',()=>{
 const cfg=structuredClone(config);cfg.fire.spread_per_s=0;
 const seeds=[{cell:0,start:0},{cell:8,start:2}];
 const a=simulate(grid,cfg,seeds),b=simulate(grid,cfg,[...seeds].reverse());
 assert.deepEqual(a,b);
 assert.deepEqual(simulate(grid,cfg,[seeds[0],seeds[0]]),simulate(grid,cfg,[seeds[0]]));
 assert.ok(sampleField(a,4,2).hazard>sampleField(simulate(grid,cfg,[seeds[0]]),4,2).hazard);
});
test('superfícies alteram propagação sem qualquer grafo',()=>{
 const cfg=structuredClone(config);cfg.fire.burn_s=20;
 const vegetation=simulate(grid,cfg,[{cell:4,start:0}]);
 const paved=simulate({...grid,classes:Array(9).fill(3)},cfg,[{cell:4,start:0}]);
 assert.equal(sampleField(vegetation,1,4).state,1);assert.equal(sampleField(paved,1,4).state,0);
});
test('limites, foco fora da grade e tempos inválidos falham explicitamente',()=>{
 assert.throws(()=>simulate(grid,{...config,dt_s:0}),/Horizonte/);
 assert.throws(()=>simulate(grid,{...config,limits:{...config.limits,cells:1}}),/Limite/);
 assert.throws(()=>simulate(grid,config,[{cell:9,start:0}]),/Foco/);
 assert.throws(()=>sampleField(simulate(grid,config),0,21),/fora/);
});
test('célula não propagante não acende por vizinhança, mas aceita foco explícito',()=>{
 const g={...grid,classes:Array(9).fill(4)},cfg=structuredClone(config);cfg.fire.burn_s=20;
 const f=simulate(g,cfg,[{cell:4,start:0}]);
 assert.equal(sampleField(f,4,0).state,1);
 for(let k=0;k<=f.steps;k++)for(let c=0;c<9;c++)if(c!==4)assert.equal(f.states[k*9+c],0);
});
