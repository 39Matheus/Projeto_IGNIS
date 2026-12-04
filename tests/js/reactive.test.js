import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createNavigationContext,planSnapshot,navigateReactive,navigationAt,snapshotAt} from '../../web/core/reactive.js';
import {indexGraph} from '../../web/core/graph.js';
const grid={x0:0,y0:0,rows:6,cols:6,cellSize:10,crs:'test'};
const nodes=[['A',5,5],['B',45,5],['C',5,45],['D',45,45]].map(([id,x,y])=>({id,x,y}));
const node=id=>nodes.find(n=>n.id===id);
const edge=(u,v)=>({id:u+v,u,v,length:40,speedFactor:1,xy:[[node(u).x,node(u).y],[node(v).x,node(v).y]]});
const data={nodes,edges:[edge('A','B'),edge('B','A'),edge('A','C'),edge('C','D'),edge('D','B')]};
const cfg={dt_s:1,speed_mps:1,threshold:.8,limits:{nodes:100,edges:100,states:100,search_ms:1000},references:{time:100,distance:100,risk:100},weights:{time:1/3,distance:1/3,risk:1/3}};
const field=horizon=>({storage:'sparse',n:36,steps:horizon,horizon,dt:1,frames:Array.from({length:horizon+1},()=>({states:new Map(),hazard:new Map()}))});
const query={origin:'A',destination:'B',criterion:'distance',algorithm:'dijkstra',departureK:0};
const assoc={edges:{}};

test('busca no retrato atual ignora horizonte de execução e eventos futuros',()=>{
 const f=field(2),ctx=createNavigationContext(data,grid,assoc,cfg,query);
 const plan=planSnapshot(ctx,{nodeId:'A'},snapshotAt(f,0,new Set()),'astar');
 assert.equal(plan.cost,40);assert.equal(plan.time,40);assert.equal(plan.status,'ok');
 const r=navigateReactive(data,grid,assoc,f,cfg,{...query,blockEvents:[{time:1,edgeId:'AB',blocked:true}]});
 assert.equal(r.plans[0].cost,40);assert.equal(r.terminal,'horizon');assert.equal(r.travel[0].distance,1);
});
test('bloqueio durante travessia recalcula na posição exata e retorna apenas por reversa existente',()=>{
 for(const algorithm of ['dijkstra','astar']){
  const r=navigateReactive(data,grid,assoc,field(180),cfg,{...query,algorithm,blockEvents:[{time:4,edgeId:'AB',blocked:true}]});
  assert.equal(r.plans.length,2);assert.equal(r.plans[0].cost,40);assert.equal(r.plans[1].cost,124);
  assert.equal(r.plans[1].location.s,4);assert.equal(r.travel[4].edgeId,'BA');assert.equal(r.travel[4].s0,36);
  assert.equal(r.arrival,128);const view=navigationAt(r,180,indexGraph(data));
  assert.equal(view.distance,128);assert.equal(view.cost,128);assert.equal(view.plannedSum,164);assert.deepEqual(view.position,[45,5]);
 }
 const oneWay={...data,edges:data.edges.filter(e=>e.id!=='BA')};
 const r=navigateReactive(oneWay,grid,assoc,field(10),cfg,{...query,blockEvents:[{time:4,edgeId:'AB',blocked:true}]});
 assert.equal(r.plans[1].status,'no-path');assert.ok(r.travel.slice(4).every(t=>t.waiting));
});
test('futuros diferentes produzem o mesmo histórico até a primeira observação diferente',()=>{
 const a=field(60),b=field(60);for(let k=8;k<=60;k++)b.frames[k].hazard.set(3,.2);
 const x=navigateReactive(data,grid,assoc,a,cfg,query),y=navigateReactive(data,grid,assoc,b,cfg,query);
 assert.deepEqual(x.travel.filter(t=>t.end<=8),y.travel.filter(t=>t.end<=8));
 assert.deepEqual(x.plans[0].transitions,y.plans[0].transitions);assert.equal(y.plans[1].at,8);
 assert.equal(navigationAt(y,7,indexGraph(data)).plans.length,1);
});
test('custos Dijkstra/A* concordam para todos os objetivos e limites são distintos de ausência de caminho',()=>{
 const f=field(5);f.frames[0].hazard.set(2,.3);
 for(const criterion of ['distance','time','risk','combined']){
  const ctx=createNavigationContext(data,grid,assoc,cfg,{...query,criterion}),s=snapshotAt(f,0,new Set());
  const a=planSnapshot(ctx,{nodeId:'A'},s,'dijkstra'),b=planSnapshot(ctx,{nodeId:'A'},s,'astar');assert.ok(Math.abs(a.cost-b.cost)<1e-9);assert.ok(a.touched.includes('AB'));
 }
 for(const limits of [{states:1,search_ms:1000},{states:100,search_ms:Number.MIN_VALUE}]){
  const ctx=createNavigationContext(data,grid,assoc,{...cfg,limits:{...cfg.limits,...limits}},query);
  for(const algorithm of ['dijkstra','astar'])assert.equal(planSnapshot(ctx,{nodeId:'A'},snapshotAt(f,0,new Set()),algorithm).status,'limit');
 }
});
test('exposição e custo parciais respeitam cruzamento espacial durante um passo',()=>{
 const f=field(2);for(const frame of f.frames)frame.hazard.set(1,.5);
 const r=navigateReactive(data,grid,assoc,f,{...cfg,speed_mps:10},{...query,criterion:'risk'});
 // Exposição pura escolhe AC/CD/DB, que evita o perigo. Para testar AB usamos somente essa via.
 const only={...data,edges:[edge('A','B')]},q=navigateReactive(only,grid,assoc,f,{...cfg,speed_mps:10},{...query,criterion:'risk'});
 const view=navigationAt(q,.75,indexGraph(only));assert.equal(view.distance,7.5);assert.equal(view.risk,.125);assert.equal(view.cost,.125);
 assert.equal(r.plans[0].risk,0);
});

test('espera sem caminho acumula tempo e retoma quando a rede reabre; mudança fora da rota não recalcula',()=>{
 const r=navigateReactive(data,grid,assoc,field(60),cfg,{...query,criterion:'time',blockedEdges:['AB','AC'],blockEvents:[{time:5,edgeId:'AB',blocked:false}]});
 assert.equal(r.plans[0].status,'no-path');assert.equal(r.plans[1].at,5);assert.equal(r.arrival,45);
 const view=navigationAt(r,60,indexGraph(data));assert.equal(view.time,45);assert.equal(view.cost,45);assert.equal(view.plannedSum,40);
 const other=navigateReactive(data,grid,assoc,field(60),cfg,{...query,blockEvents:[{time:5,edgeId:'CD',blocked:true}]});assert.equal(other.plans.length,1);
});

test('retomada manual conserva planos e passos já executados, inclusive intervenção no instante zero',()=>{
 const f=field(180),previous=navigateReactive(data,grid,assoc,f,cfg,query);
 for(const time of [0,4]){
  const result=navigateReactive(data,grid,assoc,f,cfg,{...query,blockEvents:[{time,edgeId:'AB',blocked:true}],resume:{time,result:previous}});
  assert.equal(result.plans[0],previous.plans[0]);assert.equal(result.plans[1].at,time);assert.equal(result.plans[1].reason,'Intervenção manual');
  assert.deepEqual(result.travel.filter(t=>t.end<=time),previous.travel.filter(t=>t.end<=time));
  assert.equal(result.cost,40);assert.equal(result.arrival,time===0?120:128);
 }
});
