import {test} from 'node:test';
import assert from 'node:assert/strict';
import {updateNode,updateEdge} from '../../web/core/editor.js';
const nodes=[{id:'a',x:5,y:5,lon:5,lat:5},{id:'b',x:15,y:5,lon:15,lat:5}];
const edge={id:'ab',u:'a',v:'b',length:10,xy:[[5,5],[10,7],[15,5]],speedFactor:1,accessible:true,tags:{highway:'footway'}};
edge.length=2*Math.hypot(5,2);
const data={nodes,edges:[edge,{...edge,id:'ba',u:'b',v:'a',xy:[...edge.xy].reverse()}]};
const options={project:p=>p,grid:{x0:0,y0:0,cellSize:10,rows:4,cols:4}};
test('mover/renomear vértice atualiza todas as incidências, curvas e comprimentos sem mutar original',()=>{
 const changed=updateNode(data,'a',{id:'c',lat:15,lon:5},options);
 assert.equal(changed.edges[0].u,'c');assert.deepEqual(changed.edges[0].xy[0],[5,15]);assert.deepEqual(changed.edges[0].xy[1],[10,7]);
 assert.deepEqual(changed.edges[1].xy.at(-1),[5,15]);assert.equal(data.nodes[0].id,'a');assert.ok(changed.edges[0].length>edge.length);
 assert.throws(()=>updateNode(data,'a',{lat:90,lon:90},options),/fora da grade/);
});
test('edição de sentidos remove a reversa, inverte geometria e recria par sem alterar paralelas',()=>{
 let changed=updateEdge(data,'ab',{speedFactor:.5},{direction:'forward'});assert.equal(changed.edges.length,1);
 changed=updateEdge(changed,'ab',{}, {direction:'reverse'});assert.equal(changed.edges[0].u,'b');assert.deepEqual(changed.edges[0].xy[0],[15,5]);
 changed=updateEdge(changed,'ab',{}, {direction:'both'});assert.equal(changed.edges.length,2);
 assert.throws(()=>updateEdge(data,'ab',{speedFactor:-1}),/inválida/);
 assert.throws(()=>updateEdge(data,'ab',{u:'missing'}),/existentes/);
});
