import {test} from 'node:test';
import assert from 'node:assert/strict';
import proj4 from 'proj4';
import {prepareOSM,exportOSM} from '../../web/core/osm.js';
const cfg={limits:{nodes:100,edges:200,cells:100000}};
const model={nodes:[{id:'1',lat:48.8566,lon:2.3522,tags:{}},{id:'2',lat:48.857,lon:2.353,tags:{}},{id:'3',lat:48.8572,lon:2.3525,tags:{}}],ways:[{id:'10',refs:['1','2','3'],tags:{highway:'footway','oneway:foot':'yes'}}],relations:[]};
test('OSM em outra localidade gera projeção métrica, grade independente e sentido pedestre',()=>{
 const b=prepareOSM(model,cfg,proj4);assert.equal(b.graph.nodes.length,3);assert.equal(b.graph.edges.length,2);assert.ok(b.graph.edges[0].length>50);
 const reverse=prepareOSM({...model,ways:[{...model.ways[0],tags:{highway:'footway','oneway:foot':'-1'}}]},cfg,proj4);assert.equal(reverse.graph.edges[0].u,'2');
 const both=prepareOSM({...model,ways:[{...model.ways[0],tags:{highway:'footway',oneway:'yes'}}]},cfg,proj4);assert.equal(both.graph.edges.length,4);
 assert.ok(b.grid.rows*b.grid.cols>0);assert.throws(()=>prepareOSM({...model,nodes:model.nodes.slice(0,2)},cfg,proj4),/ausente/);
});
test('edificação e multipolígono com vazio preservam altura e classificação',()=>{
 const nodes=[...model.nodes,...[[0,0],[.001,0],[.001,.001],[0,.001],[.0003,.0003],[.0007,.0003],[.0007,.0007],[.0003,.0007]].map(([x,y],i)=>({id:String(i+4),lon:2.35+x,lat:48.85+y,tags:{}}))];
 const ways=[...model.ways,{id:'20',refs:['4','5','6','7','4'],tags:{}},{id:'21',refs:['8','9','10','11','8'],tags:{}}];
 const b=prepareOSM({nodes,ways,relations:[{id:'30',tags:{type:'multipolygon',building:'yes',height:'20'},members:[{type:'way',ref:'20',role:'outer'},{type:'way',ref:'21',role:'inner'}]}]},cfg,proj4);
 assert.equal(b.buildings.features[0].properties.heightM,20);assert.equal(b.buildings.features[0].geometry.coordinates[0].length,2);
 assert.ok(Object.values(b.grid.classOverrides).includes(2));
 const xml=exportOSM(b.graph,{unproject:proj4(b.grid.crs,'EPSG:4326').forward,buildings:b.buildings});assert.ok(xml.includes('role="inner"'));assert.ok(xml.includes('oneway:foot'));
});
