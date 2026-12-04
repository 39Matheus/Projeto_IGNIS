import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {createNavigationContext,planSnapshot} from '../../web/core/reactive.js';
const load=name=>JSON.parse(readFileSync(new URL(`../../web/data/city/${name}.json`,import.meta.url)));
test('rede municipal preserva Igapó e resolve Norte–Sul apesar do horizonte curto',()=>{
 const data=load('graph'),grid=load('grid'),cfg=load('config');cfg.limits.search_ms=10000;
 const query={origin:'2057748230',destination:'526591631',criterion:'distance'};
 const blocked=new Set(data.edges.filter(e=>/Navarro/.test(e.tags?.name??'')).map(e=>e.id));assert.ok(blocked.size>0);
 const results=[];
 for(const algorithm of ['dijkstra','astar']){
  const ctx=createNavigationContext(data,grid,{edges:{}},cfg,query);
  const result=planSnapshot(ctx,{nodeId:query.origin},{time:0,blocked,sample:()=>({state:0,hazard:0})},algorithm);
  assert.equal(result.status,'ok');assert.ok(result.time>cfg.horizon_s);assert.ok(result.distance>10000);
  assert.ok(result.transitions.every(t=>!blocked.has(t.edgeId)));
  assert.ok(result.transitions.some(t=>/Ponte Presidente Costa e Silva/.test(ctx.graph.edges.get(t.edgeId).tags?.name??'')));
  const {transitions,states,touched,...summary}=result;results.push({...summary,touched:touched.length});
 }
 assert.ok(Math.abs(results[0].cost-results[1].cost)<1e-8);
 writeFileSync(new URL('../../artifacts/reactive-city-validation.json',import.meta.url),JSON.stringify({generatedAt:new Date().toISOString(),query,blockedEdges:blocked.size,results},null,2));
});
