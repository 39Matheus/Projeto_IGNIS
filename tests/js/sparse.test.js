import {test} from 'node:test';
import assert from 'node:assert/strict';
import {simulate,sampleField} from '../../web/core/fire.js';
import {readFileSync} from 'node:fs';
import {demoFoci} from '../../web/core/scenarios.js';
const cfg={dt_s:2,horizon_s:30,limits:{cells:10000000,steps:100,field_values:500000},fire:{spread_per_s:.2,burn_s:10,danger_radius_m:25,residual:.15}};
test('autômato esparso reproduz estados e perigo do denso, célula por célula',()=>{
 const grid={rows:7,cols:8,cellSize:10,classes:Array.from({length:56},(_,i)=>i%5)};
 const seeds=[{cell:20,start:0,strength:.8},{cell:36,start:5},{cell:20,start:17}];
 const a=simulate(grid,cfg,seeds),b=simulate({...grid,storage:'sparse'},cfg,seeds);
 for(let k=0;k<=a.steps;k++)for(let c=0;c<a.n;c++){
  const x=sampleField(a,c,k*a.dt),y=sampleField(b,c,k*b.dt);
  assert.equal(x.state,y.state,`${c}/${k}`);assert.ok(Math.abs(x.hazard-y.hazard)<1e-6,`${c}/${k}: ${x.hazard} != ${y.hazard}`);
 }
});
test('grade municipal implícita aceita focos distantes sem matriz cidade × tempo',()=>{
 const grid={storage:'sparse',rows:2000,cols:2000,cellSize:10,classOverrides:{}};
 const f=simulate(grid,{...cfg,fire:{...cfg.fire,spread_per_s:0}},[{cell:0,start:0},{cell:3999999,start:0}]);
 assert.equal(f.n,4000000);assert.ok(f.storedValues<10000);
 assert.equal(sampleField(f,0,0).state,1);assert.equal(sampleField(f,3999999,0).state,1);
 assert.equal(sampleField(f,2000000,12).hazard,0);
});
test('orçamento esparso excedido falha explicitamente',()=>{
 assert.throws(()=>simulate({storage:'sparse',rows:1000,cols:1000,cellSize:10}, {...cfg,limits:{...cfg.limits,field_values:1}},[{cell:500,start:0}]),/interrompida/);
});

test('três horas com propagação e perigo residual não duplicam células estáveis',()=>{
 const load=n=>JSON.parse(readFileSync(new URL(`../../web/data/${n}.json`,import.meta.url)));
 const grid=load('grid'),config=load('config');config.horizon_s=10800;config.limits.steps=5400;
 const seeds=demoFoci(config,grid,'multiple'),long=simulate({...grid,storage:'sparse'},config,seeds);
 const short=simulate({...grid,storage:'sparse'},{...config,horizon_s:2400},seeds);
 assert.equal(long.storedValues,short.storedValues);assert.ok(long.packedBytes<2000000);assert.equal(long.horizon,10800);
 for(const cell of [0,100,2000])assert.deepEqual(sampleField(long,cell,10800),sampleField(short,cell,2400));
});
