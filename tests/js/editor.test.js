import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {removeNodes,addNode,connectNodes} from '../../web/core/editor.js';
import {associateLine} from '../../web/core/spatial.js';
const data={nodes:[{id:'a',x:0,y:0,lat:0,lon:0},{id:'b',x:10,y:0,lat:0,lon:10},{id:'z',x:30,y:0,lat:0,lon:30}],
 edges:[{id:'ab',u:'a',v:'b',xy:[[0,0],[5,5],[10,0]],length:2*Math.sqrt(50),speedFactor:1},{id:'ba',u:'b',v:'a',xy:[[10,0],[5,5],[0,0]],length:2*Math.sqrt(50),speedFactor:1},{id:'parallel',u:'a',v:'b',xy:[[0,0],[5,5],[10,0]],length:2*Math.sqrt(50),speedFactor:1}]};
test('remoção em cascata elimina incidentes, reversas e paralelas e preserva outros nós',()=>{
 const r=removeNodes(data,['a']);assert.equal(r.removedEdges,3);assert.deepEqual(r.data.nodes.map(n=>n.id),['b','z']);assert.equal(data.edges.length,3);
 assert.equal(removeNodes(data,['a','b']).data.edges.length,0);
});
test('adicionar nó sobre curva divide reversas e preserva comprimento e topologia',()=>{
 const r=addNode(data,{id:'c',x:5,y:4,lat:4,lon:5},{splitEdgeId:'ab',projectToWgs:p=>p});
 assert.equal(r.replacedEdges.length,3);assert.equal(r.createdEdges.length,6);
 assert.ok(Math.abs(r.data.edges.reduce((s,e)=>s+e.length,0)-data.edges.reduce((s,e)=>s+e.length,0))<1e-8);
 assert.equal(removeNodes(r.data,['c']).data.edges.length,0);
});
test('nó isolado pode ser conectado e ligação hipotética é identificada',()=>{
 const r=addNode(data,{id:'c',x:20,y:5,lat:5,lon:20});assert.equal(r.data.edges.length,3);
 const connected=connectNodes(r.data,'c','z','new');assert.equal(connected.edges.length,5);assert.ok(connected.edges.at(-1).custom);
});
test('associação JavaScript coincide com Python nas 358 geometrias reais',()=>{
 const load=n=>JSON.parse(readFileSync(new URL(`../../web/data/${n}.json`,import.meta.url)));
 const g=load('graph'),grid=load('grid'),assoc=load('associations');
 for(const edge of g.edges){
  const a=associateLine(edge.xy,grid),b=assoc.edges[edge.id];
  assert.ok(Math.abs(a.length-b.length)<1e-7);assert.equal(a.spans.length,b.spans.length);
  a.spans.forEach((s,i)=>{assert.deepEqual(s.cells,b.spans[i].cells);assert.ok(Math.abs(s.s0-b.spans[i].s0)<1e-7);assert.ok(Math.abs(s.s1-b.spans[i].s1)<1e-7);});
  assert.equal(a.events.length,b.events.length);a.events.forEach((e,i)=>assert.deepEqual(e.cells,b.events[i].cells));
 }
});
