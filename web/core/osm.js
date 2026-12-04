import {indexGraph} from './graph.js';
import {geometryLength,validateTags} from './editor.js';
const yes=v=>['yes','1','true'].includes(v);
const escape=value=>String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&apos;');
const tagXml=tags=>Object.entries(tags??{}).filter(([,v])=>v!==null&&v!==undefined).map(([k,v])=>`<tag k="${escape(k)}" v="${escape(v)}"/>`).join('');

export function parseOSM(text,Parser=globalThis.DOMParser){
 if(/<!DOCTYPE|<!ENTITY/i.test(text))throw new Error('OSM XML com DTD/entidades não é aceito');
 const xml=new Parser().parseFromString(text,'application/xml');
 if(xml.querySelector('parsererror')||xml.documentElement.tagName!=='osm')throw new Error('Arquivo inválido: use OSM XML 0.6 (.osm ou .xml), não PBF/osmChange');
 const model={nodes:[],ways:[],relations:[],scenario:null};const seen=new Set();
 for(const el of xml.documentElement.children){
  if(el.tagName==='note'&&el.textContent.startsWith('IGNIS_SCENARIO_V1:')){try{model.scenario=JSON.parse(el.textContent.slice(18));}catch{throw new Error('Metadados IGNIS inválidos');}continue;}
  if(!['node','way','relation'].includes(el.tagName)||el.getAttribute('action')==='delete')continue;
  const attrs=Object.fromEntries([...el.attributes].map(a=>[a.name,a.value])),id=attrs.id;
  if(!id||seen.has(`${el.tagName}/${id}`))throw new Error('ID OSM ausente ou duplicado');seen.add(`${el.tagName}/${id}`);
  const tags=Object.fromEntries([...el.children].filter(c=>c.tagName==='tag').map(c=>[c.getAttribute('k'),c.getAttribute('v')]));
  if(el.tagName==='node'){
   const lat=Number(attrs.lat),lon=Number(attrs.lon);if(attrs.lat===undefined||attrs.lon===undefined||!Number.isFinite(lat)||!Number.isFinite(lon)||Math.abs(lat)>90||Math.abs(lon)>180)throw new Error(`Coordenadas inválidas no nó ${id}`);
   model.nodes.push({id,lat,lon,tags,attrs});
  }else if(el.tagName==='way')model.ways.push({id,tags,attrs,refs:[...el.children].filter(c=>c.tagName==='nd').map(c=>c.getAttribute('ref'))});
  else model.relations.push({id,tags,attrs,members:[...el.children].filter(c=>c.tagName==='member').map(c=>({type:c.getAttribute('type'),ref:c.getAttribute('ref'),role:c.getAttribute('role')}))});
 }
 return model;
}
export function walkAllowed(tags){return tags.foot!=='no'&&(!['no','private'].includes(tags.access)||['yes','designated','permissive'].includes(tags.foot))&&tags.motorroad!=='yes';}
export function surfaceClass(tags){
 if(tags.building&&tags.building!=='no'||tags['building:part']&&tags['building:part']!=='no')return 2;
 if(tags.natural==='water'||tags.landuse==='reservoir')return 4;
 if(tags.amenity==='parking'||tags.landuse==='parking')return 3;
 if(['wood','scrub','grassland','heath'].includes(tags.natural)||['forest','grass','meadow','orchard','recreation_ground'].includes(tags.landuse)||['park','garden'].includes(tags.leisure))return 1;return 0;
}
export function heightProperties(tags){
 const meters=value=>{const m=/^(\d+(?:[.,]\d+)?)\s*(m|ft|feet|')?$/.exec(String(value??'').trim());return m?Number(m[1].replace(',','.'))*(m[2]&&m[2]!=='m'?.3048:1):0;};
 const explicit=meters(tags.height),levels=Number(tags['building:levels']),heightM=explicit>0?explicit:levels>0&&Number.isFinite(levels)?levels*3+meters(tags['roof:height']):9;
 const base=meters(tags.min_height)||(Number(tags['building:min_level'])||0)*3;
 return {heightM,minHeightM:base>=0&&base<heightM?base:0,heightSource:explicit>0?'height OSM':levels>0?'estimada por building:levels':'padrão visual; altura ausente/inválida'};
}
function inside(point,ring){let value=false;for(let i=0,j=ring.length-1;i<ring.length;j=i++){const a=ring[i],b=ring[j];if((a[1]>point[1])!==(b[1]>point[1])&&point[0]<(b[0]-a[0])*(point[1]-a[1])/(b[1]-a[1])+a[0])value=!value;}return value;}
function ringsFromMembers(parts){
 const remaining=parts.map(p=>[...p]),rings=[];
 while(remaining.length){const ring=remaining.pop();while(ring.at(-1)!==ring[0]){const index=remaining.findIndex(p=>p[0]===ring.at(-1)||p.at(-1)===ring.at(-1));if(index<0)throw new Error('Multipolígono incompleto: anel não fecha');const piece=remaining.splice(index,1)[0];if(piece.at(-1)===ring.at(-1))piece.reverse();ring.push(...piece.slice(1));}rings.push(ring);}return rings;
}

export function prepareOSM(model,baseConfig,proj4,{name='Mapa importado',cellSize=10,onProgress=()=>{}}={}){
 if(!Number.isFinite(cellSize)||cellSize<1||cellSize>1000)throw new Error('Resolução deve estar entre 1 e 1000 m');
 if(!model.nodes.length)throw new Error('O arquivo não contém nós');
 const lat=model.nodes.reduce((s,n)=>s+n.lat,0)/model.nodes.length,first=model.nodes[0].lon;
 let lon=model.nodes.reduce((s,n)=>s+first+((n.lon-first+540)%360-180),0)/model.nodes.length;lon=((lon+540)%360)-180;
 const crs=`+proj=aeqd +lat_0=${lat} +lon_0=${lon} +datum=WGS84 +units=m +no_defs`,projection=proj4('EPSG:4326',crs);
 const rawNodes=new Map(model.nodes.map(n=>[n.id,n])),ways=new Map(model.ways.map(w=>[w.id,w])),projected=new Map();
 for(const n of model.nodes){const p=projection.forward([n.lon,n.lat]);if(!p.every(Number.isFinite))throw new Error('Área não pode ser projetada; importe um recorte local');projected.set(n.id,p);}
 const points=refs=>refs.map(id=>{if(!projected.has(id))throw new Error(`Nó OSM ${id} referenciado mas ausente. Exporte também os nós das vias.`);return projected.get(id);});
 const graphNodes=new Map(),edges=[],features=[],memberAreas=new Set();
 const addNode=id=>{const n=rawNodes.get(id),logical=n.tags['ignis:node_id']??id;if(!graphNodes.has(logical))graphNodes.set(logical,{id:logical,osmId:n.tags['ignis:source_node']??id,osmAttrs:n.attrs,lat:n.lat,lon:n.lon,x:projected.get(id)[0],y:projected.get(id)[1],tags:{...n.tags}});return logical;};
 for(const way of model.ways){
  if(!way.tags['ignis:edge_id']&&(!way.tags.highway||way.tags.area==='yes'||/^(motorway|motorway_link|construction|proposed|raceway)$/.test(way.tags.highway)))continue;
  const xy=points(way.refs);if(xy.length<2)throw new Error(`Via ${way.id} sem dois vértices`);
  const profile=way.tags['ignis:edge_id'],segments=profile?[[0,xy.length-1]]:xy.slice(1).map((_,i)=>[i,i+1]);
  for(const [a,b] of segments){
   const geometry=xy.slice(a,b+1).map(p=>[...p]),length=geometryLength(geometry);if(length<=1e-8)continue;
   const u=addNode(way.refs[a]),v=addNode(way.refs[b]),id=profile??`osm:${way.id}:${a}`,speedFactor=Number(way.tags['ignis:speed_factor']??1);
   const edge={id,u,v,key:way.tags['ignis:key']??profile??`${way.id}/${a}`,osmWayId:way.tags['ignis:source_way']??way.id,osmAttrs:way.attrs,length,xy:geometry,speedFactor,accessible:walkAllowed(way.tags)&&way.tags['ignis:accessible']!=='false',blocked:yes(way.tags['ignis:blocked']),tags:{...way.tags}};
   if(way.tags['ignis:blocked_intervals']){try{edge.blockedIntervals=JSON.parse(way.tags['ignis:blocked_intervals']);}catch{throw new Error('Intervalos OSM inválidos');}if(!Array.isArray(edge.blockedIntervals)||edge.blockedIntervals.some(p=>!Array.isArray(p)||p.length!==2||!p.every(Number.isFinite)||p[0]<0||p[1]<=p[0]))throw new Error('Intervalos OSM inválidos');}
   const direction=way.tags['oneway:foot'];
   if(direction==='-1')edges.push({...edge,u:v,v:u,xy:[...geometry].reverse()});else edges.push(edge);
   if(direction!=='-1'&&!yes(direction))edges.push({...edge,id:`${id}:reverse`,u:v,v:u,xy:[...geometry].reverse()});
  }
 }
 for(const n of model.nodes)if(n.tags['ignis:node_id']&&!n.tags['ignis:geometry'])addNode(n.id);
 for(const relation of model.relations){
  if(relation.tags.type!=='multipolygon')continue;
  const members=relation.members.filter(m=>m.type==='way'),refs=role=>members.filter(m=>(m.role||'outer')===role).map(m=>{const w=ways.get(m.ref);if(!w)throw new Error(`Multipolígono ${relation.id}: via ${m.ref} ausente`);return w.refs;});
  const outers=ringsFromMembers(refs('outer')).map(points),inners=ringsFromMembers(refs('inner')).map(points);
  const polygons=outers.map(r=>[r,...inners.filter(h=>inside(h[0],r))]);if(!polygons.length)continue;
  for(const m of members)memberAreas.add(m.ref);
  features.push({type:'Feature',properties:{...relation.tags,osm_id:relation.id,osm_type:'relation',surfaceClass:surfaceClass(relation.tags)},geometry:{type:'MultiPolygon',coordinates:polygons}});
 }
 for(const w of model.ways)if(!memberAreas.has(w.id)&&w.refs.length>=4&&w.refs[0]===w.refs.at(-1)&&['building','building:part','landuse','natural','leisure','amenity'].some(k=>w.tags[k]))features.push({type:'Feature',properties:{...w.tags,osm_id:w.id,osm_type:'way',surfaceClass:surfaceClass(w.tags)},geometry:{type:'Polygon',coordinates:[points(w.refs)]}});
 if(!graphNodes.size)throw new Error('Nenhuma rede viária ou vértice IGNIS encontrado no arquivo');
 if(graphNodes.size>baseConfig.limits.nodes||edges.length>baseConfig.limits.edges)throw new Error('Arquivo excede os limites da rede. Importe um recorte menor.');
 const graph={schemaVersion:2,name,crs,nodes:[...graphNodes.values()],edges,metadata:{source:'OpenStreetMap XML importado pelo usuário',surfaceStatus:'Classificação pelo centro das células; cobertura OSM parcial',networkType:'walk',unsupportedRelations:model.relations.filter(r=>r.tags.type!=='multipolygon').length}};indexGraph(graph);
 graph.demo={origin:graph.nodes[0].id,destination:graph.nodes.at(-1).id};
 let minx=Infinity,miny=Infinity,maxx=-Infinity,maxy=-Infinity;for(const p of projected.values()){minx=Math.min(minx,p[0]);miny=Math.min(miny,p[1]);maxx=Math.max(maxx,p[0]);maxy=Math.max(maxy,p[1]);}
 const pad=Math.max(40,cellSize*2),x0=Math.floor((minx-pad)/cellSize)*cellSize,y0=Math.floor((miny-pad)/cellSize)*cellSize;
 const grid={schemaVersion:2,storage:'sparse',crs,x0,y0,cellSize,cols:Math.ceil((maxx+pad-x0)/cellSize),rows:Math.ceil((maxy+pad-y0)/cellSize),classNames:['desconhecida','vegetação','edificação','pavimentada','não propagante'],classOverrides:{},metadata:{surfaceRule:'Centro da célula dentro do polígono; edificação > água > pavimentada > vegetação'}};
 if(grid.rows*grid.cols>baseConfig.limits.cells)throw new Error(`Área requer ${grid.rows*grid.cols} células. Aumente a resolução em metros em Configurações e importe novamente.`);
 onProgress('Classificando a grade e preparando edificações…');
 const priority={0:0,1:1,3:2,4:3,2:4};let rasterWork=0;
 for(const feature of features){
  const kind=feature.properties.surfaceClass;if(kind===2)Object.assign(feature.properties,heightProperties(feature.properties));if(!kind)continue;
  const polygons=feature.geometry.type==='Polygon'?[feature.geometry.coordinates]:feature.geometry.coordinates;
  for(const rings of polygons){
   let a=Infinity,b=Infinity,c=-Infinity,d=-Infinity;for(const p of rings[0]){a=Math.min(a,p[0]);b=Math.min(b,p[1]);c=Math.max(c,p[0]);d=Math.max(d,p[1]);}
   const c0=Math.max(0,Math.floor((a-x0)/cellSize)),c1=Math.min(grid.cols-1,Math.floor((c-x0)/cellSize)),r0=Math.max(0,Math.floor((b-y0)/cellSize)),r1=Math.min(grid.rows-1,Math.floor((d-y0)/cellSize));
   rasterWork+=(c1-c0+1)*(r1-r0+1);if(rasterWork>50000000)throw new Error('Classificação excedeu 50 milhões de consultas. Aumente a célula ou importe um recorte menor.');
   for(let r=r0;r<=r1;r++)for(let col=c0;col<=c1;col++){const id=r*grid.cols+col,point=[x0+(col+.5)*cellSize,y0+(r+.5)*cellSize];if(priority[kind]>priority[grid.classOverrides[id]??0]&&inside(point,rings[0])&&!rings.slice(1).some(h=>inside(point,h)))grid.classOverrides[id]=kind;}
  }
 }
 const config=structuredClone(baseConfig);config.name=name;config.cell_size_m=cellSize;config.demonstrations={one:[],multiple:[]};
 return {graph,grid,config,buildings:{features:features.filter(f=>f.properties.surfaceClass===2)},landuse:{features:features.filter(f=>f.properties.surfaceClass!==2)},boundary:null,scenario:model.scenario};
}

/** OSM local: IDs negativos para objetos gerados; IDs internos preservados em tags IGNIS. */
export function exportOSM(data,{unproject,buildings={features:[]},landuse={features:[]},scenario=null}={}){
 let next=-1;const lines=['<?xml version="1.0" encoding="UTF-8"?>','<osm version="0.6" generator="IGNIS local editor">'],ids=new Map();
 const add=(point,tags={})=>{const id=next--,[lon,lat]=unproject(point);lines.push(`<node id="${id}" lat="${lat}" lon="${lon}" version="1">${tagXml(tags)}</node>`);return String(id);};
 for(const n of data.nodes)ids.set(n.id,add([n.x,n.y],{...n.tags,'ignis:node_id':n.id,'ignis:source_node':n.osmId??n.id}));
 const ways=[];
 for(const e of data.edges){const refs=[ids.get(e.u),...e.xy.slice(1,-1).map(p=>add(p,{'ignis:geometry':'yes'})),ids.get(e.v)];ways.push(`<way id="${next--}" version="1">${refs.map(ref=>`<nd ref="${ref}"/>`).join('')}${tagXml({...e.tags,highway:e.tags?.highway??'footway','oneway:foot':'yes','ignis:edge_id':e.id,'ignis:key':e.key??e.id,'ignis:source_way':e.osmWayId??e.id,'ignis:speed_factor':e.speedFactor,'ignis:accessible':e.accessible!==false,'ignis:blocked':!!e.blocked,'ignis:blocked_intervals':JSON.stringify(e.blockedIntervals??[])})}</way>`);}
 for(const f of [...buildings.features,...landuse.features]){
  const tags={};for(const [k,v] of Object.entries(f.properties??{}))if(typeof v==='string'&&!['heightSource','osm_type'].includes(k))tags[k]=v;
  const polygons=f.geometry.type==='Polygon'?[f.geometry.coordinates]:f.geometry.coordinates;
  for(const rings of polygons){const members=[];for(const [index,ring] of rings.entries()){
   const refs=ring.slice(0,-1).map(p=>add(p));if(refs.length<3)continue;refs.push(refs[0]);const id=next--;ways.push(`<way id="${id}" version="1">${refs.map(ref=>`<nd ref="${ref}"/>`).join('')}${rings.length===1?tagXml(tags):''}</way>`);members.push({id,role:index?'inner':'outer'});
  }if(rings.length>1)ways.push(`<relation id="${next--}" version="1">${members.map(m=>`<member type="way" ref="${m.id}" role="${m.role}"/>`).join('')}${tagXml({...tags,type:'multipolygon'})}</relation>`);}
 }
 if(scenario)lines.push(`<note>${escape('IGNIS_SCENARIO_V1:'+JSON.stringify(scenario))}</note>`);
 return [...lines,...ways,'</osm>'].join('\n');
}

export function elementFromOSM(model,kind,current,{project}={}){
 if(kind==='node'){
  if(model.nodes.length!==1)throw new Error('O código do vértice deve conter exatamente um node');
  const n=model.nodes[0];return {patch:{...current,osmId:n.tags['ignis:source_node']??n.id,lat:n.lat,lon:n.lon,tags:n.tags},direction:'keep'};
 }
 if(model.ways.length!==1)throw new Error('O código da aresta deve conter exatamente uma way');
 const w=model.ways[0],nodes=new Map(model.nodes.map(n=>[n.id,n]));
 const path=w.refs.map(id=>{const n=nodes.get(id);if(!n)throw new Error(`Inclua a definição do nó ${id} no XML`);return n;});
 if(path.length<2)throw new Error('Via sem extremos');
 const tags={...w.tags};validateTags(tags);
 return {patch:{...current,u:path[0].tags['ignis:node_id']??path[0].id,v:path.at(-1).tags['ignis:node_id']??path.at(-1).id,osmWayId:tags['ignis:source_way']??w.id,xy:path.map(n=>project([n.lon,n.lat])),tags,speedFactor:Number(tags['ignis:speed_factor']??current.speedFactor),accessible:walkAllowed(tags)&&tags['ignis:accessible']!=='false',blocked:yes(tags['ignis:blocked']),blockedIntervals:JSON.parse(tags['ignis:blocked_intervals']??'[]')},direction:tags['oneway:foot']==='-1'?'reverse':yes(tags['oneway:foot'])?'forward':'both'};
}
