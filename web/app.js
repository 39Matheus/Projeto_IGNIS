import {indexGraph} from './core/graph.js';
import {agentPosition} from './core/temporal.js';
import {SimulationClock} from './core/clock.js';
import {demoFoci} from './core/scenarios.js';
import {sampleField,affectedCells} from './core/fire.js';
import {gridClass,gridCell,cellCorners} from './core/grid.js';
import {emptyAssociations,associateLine} from './core/spatial.js';
import {addNode,removeNodes,connectNodes,nearestOnLine} from './core/editor.js';

const $=id=>document.getElementById(id),number=id=>Number($(id).value);
const status=(message,error=false)=>{$('status').textContent=message;$('status').classList.toggle('error',error);};
const format=(value,digits=1)=>new Intl.NumberFormat('pt-BR',{maximumFractionDigits:digits}).format(value);
const stamp=t=>`${Math.floor(t/60).toString().padStart(2,'0')}:${Math.floor(t%60).toString().padStart(2,'0')}`;
let data,grid,associations,config,baseConfig,graph,map,field,clock,worker,job=0,pending=null;
let foci=[],blocked=new Set(),results=[],selected=0,origin,destination,mode='focus',busy=false,lastStep=-1;
let canvas,context,originMarker,destinationMarker,agentMarker,routeLayer,focusLayer,networkLayer;
const edgeLayers=new Map();
let viewer=null,viewMode='2d',buildings={features:[]},landuse={features:[]},boundary=null,projector,originalData,history=[],edits=[],editSequence=0,connectionStart=null,nodeLayer,boundaryLayer;
let edgeBounds=new Map(),visibleAssociations=new Map(),dataset='demo';
let roadCanvas,roadSvg;
const icon=(text,color)=>L.divIcon({className:'',html:`<div class="map-marker" style="background:${color}">${text}</div>`,iconSize:[30,30],iconAnchor:[15,15]});
const pointForCell=cell=>{
 return cellCorners(grid,cell).map(p=>projector.forward(p));
};
const cellCenter=cell=>{const p=pointForCell(cell);return [p.reduce((s,v)=>s+v[1],0)/4,p.reduce((s,v)=>s+v[0],0)/4];};

// Conversão apenas para apresentação; toda geometria de cálculo permanece métrica.
function xyToLatLng([x,y]) {
 const [lon,lat]=projector.forward([x,y]);return [lat,lon];
}
function cellAtLatLng(latlng) {
 const [x,y]=projector.inverse([latlng.lng,latlng.lat]);return gridCell(grid,x,y);
}
function closestNode(latlng,maxDistance=80) {
 let best=null,distance=Infinity;
 for(const n of data.nodes) {const d=latlng.distanceTo([n.lat,n.lon]);if(d<distance){distance=d;best=n;}}
 if(distance>maxDistance||!best)throw new Error(`Clique a até ${maxDistance} m de um nó da rede. O ponto será ajustado ao nó mostrado.`);
 return best.id;
}
function controlsBusy(value) {
 busy=value;document.querySelectorAll('.sidebar button,.sidebar input,.sidebar select').forEach(el=>el.disabled=value);
 $('calculate').disabled=value;$('apply').disabled=value;$('play').disabled=value||!field;
 $('calculate').textContent=value?'Calculando…':'Calcular rotas';
 $('undo-edit').disabled=value||!history.length;
}
function newWorker() {
 if(pending){pending.reject(new Error('Consulta substituída por uma edição do cenário'));pending=null;}
 worker?.terminate();worker=new Worker(new URL('./worker.js',import.meta.url),{type:'module'});
 worker.onmessage=({data:reply})=>{
  if(!pending||pending.id!==reply.id)return;
  const {resolve,reject}=pending;pending=null;
  if(reply.type==='error')reject(new Error(reply.message));else resolve(reply);
 };
 worker.onerror=event=>{pending?.reject(new Error(event.message));pending=null;};
}
function request(message) {
 return new Promise((resolve,reject)=>{const id=++job;pending={id,resolve,reject};worker.postMessage({...message,id});});
}
function clearRoute(message='Cenário alterado. Calcule uma nova rota.') {
 clock?.pause();if(clock)clock.seek(Math.min(config.horizon_s,Math.max(0,number('departure')||0)));
 results=[];selected=0;routeLayer?.clearLayers();agentMarker?.remove();agentMarker=null;
 $('results-body').innerHTML='<tr><td colspan="7" class="empty">Aguardando cálculo das rotas.</td></tr>';
 $('export').disabled=true;$('play').textContent='Reproduzir';$('agent-status').textContent='Calcule uma rota para acompanhar o agente.';
 if(message)status(message);lastStep=-1;render();
}
function readConfig() {
 const cfg=structuredClone(baseConfig);
 cfg.dt_s=number('dt');cfg.horizon_s=number('horizon');cfg.speed_mps=number('speed');cfg.threshold=number('threshold');
 cfg.fire.spread_per_s=number('spread');cfg.fire.burn_s=number('burn');cfg.fire.danger_radius_m=number('radius');
 const raw={time:number('weight-time'),distance:number('weight-distance'),risk:number('weight-risk')},sum=Object.values(raw).reduce((a,b)=>a+b,0);
 if(Object.values(raw).some(v=>!Number.isFinite(v)||v<0)||sum<=0)throw new Error('Pesos devem ser não negativos, com pelo menos um positivo.');
 cfg.weights=Object.fromEntries(Object.entries(raw).map(([k,v])=>[k,v/sum]));
 return cfg;
}
async function rebuild() {
 clearRoute(null);controlsBusy(true);status('Simulando a evolução completa do cenário…');
 try {
  config=readConfig();newWorker();
  const reply=await request({type:'simulate',graph:data,grid,associations,config,foci});
  field=reply.field;clock=new SimulationClock(config.horizon_s);clock.rate=number('rate');
  clock.seek(Math.min(config.horizon_s,Math.ceil(number('departure')/config.dt_s)*config.dt_s));
  $('timeline').max=config.horizon_s;$('horizon-label').textContent=`${config.horizon_s} s`;
  $('departure').step=config.dt_s;$('departure').max=config.horizon_s;$('focus-start').step=config.dt_s;$('focus-start').max=config.horizon_s;
  lastStep=-1;render();updateFoci();
  status(`Cenário pronto · ${foci.length} foco(s) · simulação em ${format(reply.simulationMs,0)} ms. Escolha os pontos e calcule as rotas.`);
  return true;
 }catch(error){field=null;status(error.message,true);return false;}
 finally{controlsBusy(false);}
}
async function calculate() {
 if(busy)return;
 if(!origin||!destination){status('Selecione origem e destino existentes após editar o grafo.',true);return;}
 if(!await rebuild())return;
 controlsBusy(true);status('Explorando estados de posição e tempo…');
 try {
  const departureK=Math.ceil(number('departure')/config.dt_s);
  $('departure').value=departureK*config.dt_s;clock.seek(departureK*config.dt_s);
  const query={origin,destination,departureK,criterion:$('criterion').value,algorithm:$('algorithm').value,blockedEdges:[...blocked]};
  const reply=await request({type:'route',query});results=reply.results;selected=Math.max(0,results.findIndex(r=>r.status==='ok'));
  renderResults();drawRoute();$('export').disabled=false;
  if(results.every(r=>r.status==='ok')) {
   const equivalent=results.length<2||Math.abs(results[0].cost-results[1].cost)<=1e-8*Math.max(1,Math.abs(results[0].cost),Math.abs(results[1].cost));
   status(equivalent?'Rota admissível no cenário simulado. Os algoritmos concordam no custo ótimo.':'Divergência entre algoritmos: exporte o resultado para investigação.',!equivalent);
  } else status(results.map(r=>`${r.algorithm==='astar'?'A*':'Dijkstra'}: ${statusName(r.status)}`).join(' · '),true);
  const notes=$('criterion').value==='risk'?'Para exposição, A* usa h = 0 e equivale a Dijkstra. ':'';
  $('result-note').textContent=notes+`Partida: ${departureK*config.dt_s} s. Exposição em indicador·s. Busca exclui preparação e simulação. Clique no algoritmo para visualizar sua rota.`;
  render();
 }catch(error){status(error.message,true);}finally{controlsBusy(false);}
}
function statusName(value){return {'ok':'admissível','no-path':'nenhuma rota admissível no horizonte','invalid-start':'origem inadmissível no instante de partida','limit':'busca interrompida pelo limite de estados'}[value]??value;}
function renderResults() {
 const body=$('results-body');body.replaceChildren();
 results.forEach((r,i)=>{
  const tr=document.createElement('tr'),first=document.createElement('td'),button=document.createElement('button');
  button.className='route-choice';button.textContent=r.algorithm==='astar'?'A*':'Dijkstra';button.setAttribute('aria-label',`Visualizar rota de ${button.textContent}`);
  button.onclick=()=>{selected=i;drawRoute();render();};first.append(button);tr.append(first);
  const values=r.status==='ok'?[format(r.cost,4),`${format(r.distance)} m`,`${format(r.time)} s`,format(r.risk,3),format(r.expanded,0),`${format(r.executionMs,2)} ms`]:[statusName(r.status),'—','—','—',format(r.expanded,0),`${format(r.executionMs,2)} ms`];
  for(const value of values){const td=document.createElement('td');td.textContent=value;tr.append(td);}body.append(tr);
 });
}
function updateEndpoints() {
 for(const [id,letter,marker,label] of [[origin,'A',originMarker,'origin-name'],[destination,'B',destinationMarker,'destination-name']]) {
  const n=graph.nodes.get(id);if(!n){marker.remove();$(label).textContent='Selecionar nó';continue;}if(!map.hasLayer(marker))marker.addTo(map);marker.setLatLng([n.lat,n.lon]);$(label).textContent=`Nó ${id}`;marker.bindTooltip(`${letter} · nó ${id}`);
 }
}
function updateFoci() {
 focusLayer.clearLayers();$('focus-list').replaceChildren();$('focus-count').textContent=foci.length?`${foci.length} foco(s)`:'Nenhum foco';
 foci.forEach((focus,i)=>{
  const adjusted=Math.ceil(focus.start/config.dt_s)*config.dt_s;
  L.marker(cellCenter(focus.cell),{icon:L.divIcon({className:'',html:`<div class="map-marker focus-marker"><span>${i+1}</span></div>`,iconSize:[23,23],iconAnchor:[11,11]})}).addTo(focusLayer).bindTooltip(`Foco ${i+1} · início ${adjusted} s`);
  const li=document.createElement('li'),text=document.createElement('span'),button=document.createElement('button');
  text.textContent=`Foco ${i+1} · ${adjusted} s · ${grid.classNames[gridClass(grid,focus.cell)]}`;
  button.textContent='×';button.setAttribute('aria-label',`Remover foco ${i+1}`);button.onclick=()=>{if(busy)return;foci.splice(i,1);rebuild();};
  li.append(text,button);$('focus-list').append(li);
 });
 $('clear-blocks').hidden=!blocked.size;$('clear-blocks').textContent=`Remover ${blocked.size} bloqueio(s)`;
}
function drawRoute() {
 routeLayer.clearLayers();agentMarker?.remove();agentMarker=null;
 const r=results[selected];if(r?.status!=='ok')return;
 for(const t of r.transitions) {
  const points=graph.edges.get(t.edgeId).xy.map(xyToLatLng);
  L.polyline(points,{pane:'routes',color:'#fff',weight:8,opacity:.9,interactive:false}).addTo(routeLayer);
  L.polyline(points,{pane:'routes',color:r.algorithm==='astar'?'#784daa':'#2269ac',weight:4.5,opacity:1,interactive:false}).addTo(routeLayer);
 }
 agentMarker=L.marker([0,0],{icon:L.divIcon({className:'',html:'<div class="agent-marker"></div>',iconSize:[17,17],iconAnchor:[8,8]}),zIndexOffset:200}).addTo(map);
}
function drawFire() {
 if(!map||!field||viewMode==='3d')return;
 const size=map.getSize(),ratio=window.devicePixelRatio||1;
 canvas.width=size.x*ratio;canvas.height=size.y*ratio;canvas.style.width=`${size.x}px`;canvas.style.height=`${size.y}px`;
 L.DomUtil.setPosition(canvas,map.containerPointToLayerPoint([0,0]));context.setTransform(ratio,0,0,ratio,0,0);context.clearRect(0,0,size.x,size.y);
 const k=Math.min(field.steps,Math.floor(clock.time/field.dt));
 for(const cell of affectedCells(field,k)) {
  const {state,hazard}=sampleField(field,cell,clock.time);if(!state&&hazard<.015)continue;
  const points=pointForCell(cell).map(p=>map.latLngToContainerPoint([p[1],p[0]]));
  context.fillStyle=state===1?'rgba(224,83,39,.64)':state===2?'rgba(79,90,91,.26)':`rgba(231,159,36,${.12+hazard*.45})`;
  context.beginPath();points.forEach((p,i)=>i?context.lineTo(p.x,p.y):context.moveTo(p.x,p.y));context.closePath();context.fill();
 }
 for(const [id,layer] of edgeLayers) {
  const e=graph.edges.get(id);if(!e)continue;
  if(!visibleAssociations.has(id))visibleAssociations.set(id,associations.edges[id]??associateLine(e.xy,grid));
  const association=visibleAssociations.get(id);let max=0,burning=false;
  if(field.storage!=='sparse'||field.frames[k].states.size||field.frames[k].hazard.size)for(const contact of [...association.spans,...association.events])for(const cell of contact.cells){const value=sampleField(field,cell,clock.time);max=Math.max(max,value.hazard);burning||=value.state===1;}
  const unavailable=blocked.has(id)||e.accessible===false||burning||max>config.threshold;
  layer.setStyle({color:unavailable?'#a63f32':max>.2?'#d89a29':'#7e9690',weight:unavailable?3:2,opacity:unavailable?.85:.55,dashArray:unavailable?'4 4':null});
 }
}
function render() {
 if(!clock)return;
 $('time-label').textContent=stamp(clock.time);$('timeline').value=clock.time;$('play').textContent=clock.playing?'Pausar':'Reproduzir';
 const k=Math.floor(clock.time/(field?.dt??config.dt_s));if(k!==lastStep){lastStep=k;drawFire();}
 const result=results[selected];
 if(viewer&&viewMode==='3d'&&field)viewer.setFrame(field,clock.time,foci,result,result?.status==='ok'?agentPosition(result,graph,clock.time):null,blocked);
 if(result?.status==='ok'&&agentMarker) {
  agentMarker.setLatLng(xyToLatLng(agentPosition(result,graph,clock.time)));
  $('agent-status').textContent=clock.time<result.departure?`Partida em ${format(result.departure)} s`:clock.time>=result.arrival?`Chegada em ${format(result.arrival)} s · ${result.algorithm==='astar'?'A*':'Dijkstra'}`:`Agente em deslocamento · ${result.algorithm==='astar'?'A*':'Dijkstra'}`;
 }
}
function preset(name) {
 try {foci=demoFoci(baseConfig,grid,name);rebuild();}catch(error){status(error.message,true);}
}

async function fetchData(prefix,name,optional=false){
 const response=await fetch(`${prefix}${name}`);if(!response.ok){if(optional)return {features:[]};throw new Error(`Dados não disponíveis: ${name}`);}return response.json();
}
async function loadData(name){
 const prefix=name==='city'?'./data/city/':'./data/';
 [data,grid,baseConfig,buildings,landuse]=await Promise.all(['graph.json','grid.json','config.json','buildings.json','landuse.json'].map(file=>fetchData(prefix,file,['buildings.json','landuse.json'].includes(file))));
 boundary=name==='city'?await fetchData(prefix,'boundary-xy.json'):null;
 associations=name==='demo'?await fetchData(prefix,'associations.json'):emptyAssociations(grid);
 proj4.defs('EPSG:32725','+proj=utm +zone=25 +south +datum=WGS84 +units=m +no_defs');projector=proj4(grid.crs,'EPSG:4326');
 dataset=name;originalData=data;history=[];edits=[];blocked=new Set();foci=[];connectionStart=null;
 config=structuredClone(baseConfig);graph=indexGraph(data);clock=new SimulationClock(config.horizon_s);origin=data.demo?.origin;destination=data.demo?.destination;
 indexBounds();visibleAssociations.clear();
 $('region').textContent=`${data.name} · ${name==='city'?'grade cobre todo o município; nenhum recorte de simulação ativo':'dados de demonstração'}`;
 $('network-stats').textContent=`${format(data.nodes.length,0)} nós · ${format(data.edges.length,0)} arestas`;
 $('grid-info').textContent=`${format(grid.rows*grid.cols,0)} células de ${grid.cellSize} m · ${grid.storage==='sparse'?'armazenamento temporal esparso':'armazenamento denso'}.`;
 $('source-status').textContent=`Superfícies: ${data.metadata.surfaceStatus}. Prédios OSM disponíveis nesta área: ${buildings.features.length}.`;
 const values={dt:config.dt_s,horizon:config.horizon_s,speed:config.speed_mps,spread:config.fire.spread_per_s,burn:config.fire.burn_s,radius:config.fire.danger_radius_m,threshold:config.threshold};
 for(const [id,value] of Object.entries(values))$(id).value=value;
}
function indexBounds(){
 edgeBounds=new Map();for(const e of data.edges){let x0=Infinity,y0=Infinity,x1=-Infinity,y1=-Infinity;for(const [x,y] of e.xy){x0=Math.min(x0,x);y0=Math.min(y0,y);x1=Math.max(x1,x);y1=Math.max(y1,y);}edgeBounds.set(e.id,[x0,y0,x1,y1]);}
}
function fitDataset(){
 if(boundaryLayer){boundaryLayer.remove();boundaryLayer=null;}
 if(boundary){
  const convert=coords=>typeof coords[0]==='number'?projector.forward(coords):coords.map(convert);
  boundaryLayer=L.geoJSON({type:'Feature',properties:{},geometry:{type:boundary.type,coordinates:convert(boundary.coordinates)}},{style:{color:'#3d7660',weight:2,fill:false},interactive:false}).addTo(map);
  map.fitBounds(boundaryLayer.getBounds(),{padding:[25,25]});
 }else{const bounds=L.latLngBounds(data.nodes.map(n=>[n.lat,n.lon]));map.fitBounds(bounds,{padding:[25,25]});}
}
function drawNetwork(){
 if(!networkLayer)return;networkLayer.clearLayers();edgeLayers.clear();visibleAssociations.clear();
 networkLayer.options.renderer=dataset==='city'?roadCanvas:roadSvg;
 const bounds=map.getBounds().pad(.15),a=projector.inverse([bounds.getWest(),bounds.getSouth()]),b=projector.inverse([bounds.getEast(),bounds.getNorth()]);
 const features=[];
 for(const e of data.edges){
  const box=edgeBounds.get(e.id);if(box[2]<a[0]||box[0]>b[0]||box[3]<a[1]||box[1]>b[1])continue;
  if(dataset==='city'&&map.getZoom()<14&&!/primary|secondary|tertiary/.test(e.tags?.highway??''))continue;
  features.push({type:'Feature',properties:{id:e.id},geometry:{type:'LineString',coordinates:e.xy.map(p=>projector.forward(p))}});
 }
 networkLayer.addData({type:'FeatureCollection',features});drawNodes();
}
function drawNodes(){
 if(!nodeLayer)return;nodeLayer.clearLayers();
 if(!['add-node','remove-node','connect','inspect'].includes(mode)||(dataset==='city'&&map.getZoom()<15))return;
 const bounds=map.getBounds();
 for(const node of data.nodes)if(bounds.contains([node.lat,node.lon])){
  const marker=L.circleMarker([node.lat,node.lon],{radius:4,color:'#21697a',weight:1,fillColor:'#f7fffa',fillOpacity:1}).addTo(nodeLayer);
  marker.on('click',event=>{L.DomEvent.stopPropagation(event);handlePoint(L.latLng(node.lat,node.lon),node.id);});
 }
}
function setMode(value){
 mode=value;connectionStart=null;document.querySelectorAll('[data-mode]').forEach(b=>b.classList.toggle('active',b.dataset.mode===mode));
 $('map-help').textContent={focus:'Clique em qualquer célula urbana para adicionar um foco.',origin:'Clique perto da rede para definir a origem A.',destination:'Clique perto da rede para definir o destino B.',block:'Clique sobre um segmento para alternar seu bloqueio dirigido.',inspect:'No 3D, clique em um prédio para consultar a origem de sua altura.','add-node':'Clique numa via para dividi-la, ou fora dela para criar um nó isolado.','remove-node':'Clique em um nó. Suas arestas incidentes serão removidas nos dois sentidos.',connect:'Clique em dois nós para criar uma ligação hipotética nos dois sentidos.'}[mode];
 drawNodes();if(viewer&&['remove-node','connect'].includes(mode)){viewer.layer('nodes',true);$('layer-nodes').checked=true;}
 if(['add-node','remove-node','connect'].includes(mode))(viewMode==='3d'?$('three-view'):$('map')).scrollIntoView({block:'center'});
}
function changeGraph(next,description){
 history.push({data,origin,destination,edits:[...edits],blocked:new Set(blocked)});if(history.length>20)history.shift();
 data=next;graph=indexGraph(data);if(!graph.nodes.has(origin))origin=null;if(!graph.nodes.has(destination))destination=null;
 const previousBlocked=blocked;blocked=new Set([...blocked].filter(id=>graph.edges.has(id)));
 for(const edge of data.edges)if(previousBlocked.has(edge.splitFrom))blocked.add(edge.id);
 edits.push({description,at:new Date().toISOString()});
 associations=emptyAssociations(grid);indexBounds();updateEndpoints();updateFoci();clearRoute(description);drawNetwork();drawFire();viewer?.setNetwork(data);
 $('network-stats').textContent=`${format(data.nodes.length,0)} nós · ${format(data.edges.length,0)} arestas`;$('edit-info').textContent=description+' · Edição local; o OpenStreetMap não é alterado.';$('undo-edit').disabled=false;
}
function undoEdit(){
 if(busy||!history.length)return;const previous=history.pop();({data,origin,destination,edits,blocked}=previous);graph=indexGraph(data);associations=emptyAssociations(grid);indexBounds();updateEndpoints();updateFoci();clearRoute('Última edição desfeita.');drawNetwork();drawFire();viewer?.setNetwork(data);$('undo-edit').disabled=!history.length;
 $('network-stats').textContent=`${format(data.nodes.length,0)} nós · ${format(data.edges.length,0)} arestas`;$('edit-info').textContent='Última edição desfeita; recalcule a rota.';
}
function handlePoint(latlng,nodeId=null){
 if(busy||mode==='block')return;
 try{
  const point=projector.inverse([latlng.lng,latlng.lat]);
  if(mode==='add-node'&&gridCell(grid,...point)===null)throw new Error('Adicione o nó dentro da grade do cenário.');
  if(mode==='focus'){
   const cell=gridCell(grid,...point);if(cell===null)throw new Error('Clique dentro da grade do cenário.');foci.push({cell,start:number('focus-start'),strength:number('focus-strength')});rebuild();
  }else if(mode==='origin'||mode==='destination'){
   const id=nodeId??closestNode(latlng);if(mode==='origin')origin=id;else destination=id;updateEndpoints();clearRoute();
  }else if(mode==='remove-node'){
   const id=nodeId??closestNode(latlng,20),r=removeNodes(data,[id]);changeGraph(r.data,`Nó ${id} removido, com ${r.removedEdges} aresta(s) incidente(s).`);
  }else if(mode==='add-node'){
   if(gridCell(grid,...point)===null)throw new Error('Novo nó deve estar dentro da grade.');
   let nearest=null;for(const e of data.edges){const box=edgeBounds.get(e.id);if(point[0]<box[0]-15||point[0]>box[2]+15||point[1]<box[1]-15||point[1]>box[3]+15)continue;const p=nearestOnLine(e.xy,point);if(p.distance<=15&&(!nearest||p.distance<nearest.distance))nearest={...p,id:e.id};}
   const id=`manual-${++editSequence}`,r=addNode(data,{id,x:point[0],y:point[1],lat:latlng.lat,lon:latlng.lng,custom:true},{splitEdgeId:nearest?.id,projectToWgs:p=>projector.forward(p)});
   changeGraph(r.data,`Nó ${id} adicionado${nearest?`; ${r.replacedEdges.length} aresta(s) dividida(s)`:' como nó isolado'}.`);
  }else if(mode==='connect'){
   const id=nodeId??closestNode(latlng,20);if(!connectionStart){connectionStart=id;status(`Nó ${id} selecionado. Clique no segundo nó.`);return;}
   const next=connectNodes(data,connectionStart,id,`manual-edge-${++editSequence}`);connectionStart=null;changeGraph(next,'Ligação hipotética bidirecional adicionada.');
  }else if(mode==='inspect'&&nodeId){$('selection-info').textContent=`Nó ${nodeId} · ${graph.outgoing.get(nodeId)?.length??0} aresta(s) de saída.`;}
 }catch(error){status(error.message,true);}
}
async function switchDataset(name){
 if(busy)return;clearRoute(null);field=null;controlsBusy(true);status('Carregando a cobertura geográfica e as camadas OSM…');
 try{await loadData(name);$('scenario').value='none';fitDataset();drawNetwork();updateEndpoints();viewer?.setData({graph:data,grid,buildings,landuse,boundary});await rebuild();}
 catch(error){status(error.message,true);}finally{controlsBusy(false);}
}
function setupViews(){
 const toolbar=document.createElement('div');toolbar.className='view-toolbar';toolbar.innerHTML='<div><button id="view-2d" class="active">Mapa 2D</button><button id="view-3d">Camadas 3D</button></div><span id="view-note">Mapa cartográfico e simulação temporal</span>';
 $('map').before(toolbar);
 const shell=document.createElement('div');shell.id='three-shell';shell.hidden=true;
 shell.innerHTML='<div id="three-view"></div><aside class="layer-controls"><h3>Camadas do projeto</h3><div id="layer-list"></div><label for="layer-gap">Separar camadas</label><input id="layer-gap" type="range" min="0" max="100" value="35"><label><input id="layer-plates" type="checkbox" checked> Mostrar placas</label><div class="two-cols"><button id="view-top">Vista de cima</button><button id="view-tilted">Vista inclinada</button></div><div class="two-cols"><button id="focus-experiment">Experimento</button><button id="focus-city">Área completa</button></div><p id="selection-info">Clique num prédio para consultar altura e fonte.</p><p class="hint">Rotacione arrastando; zoom com a roda. A separação é apenas visual: todas as camadas usam as mesmas coordenadas e o mesmo relógio.</p></aside>';
 $('map').after(shell);
 $('view-2d').onclick=()=>showView('2d');$('view-3d').onclick=()=>showView('3d');
}
async function showView(value){
 try{
  viewMode=value;$('map').hidden=value==='3d';$('three-shell').hidden=value!=='3d';$('view-2d').classList.toggle('active',value==='2d');$('view-3d').classList.toggle('active',value==='3d');
  if(value==='3d'&&!viewer){
   $('view-note').textContent='Preparando geometria 3D…';const {LayerViewer,LAYERS}=await import('./view3d.js');
   viewer=new LayerViewer($('three-view'),{onPick:hit=>handlePoint(L.latLng(xyToLatLng(hit.point)),hit.nodeId),onInfo:text=>$('selection-info').textContent=text});
   viewer.setData({graph:data,grid,buildings,landuse,boundary});
   for(const [key,label] of LAYERS){const row=document.createElement('label'),input=document.createElement('input');input.type='checkbox';input.id=`layer-${key}`;input.checked=key!=='nodes';input.onchange=()=>viewer.layer(key,input.checked);row.append(input,document.createTextNode(' '+label));$('layer-list').append(row);viewer.layer(key,input.checked);}
   $('layer-gap').oninput=()=>viewer.explode(number('layer-gap')/100);$('layer-plates').onchange=()=>viewer.showPlates($('layer-plates').checked);
   $('view-top').onclick=()=>viewer.view('top');$('view-tilted').onclick=()=>viewer.view('tilted');$('focus-experiment').onclick=()=>viewer.focus('experiment');$('focus-city').onclick=()=>viewer.focus('city');
   viewer.explode(number('layer-gap')/100);setMode('inspect');
  }
  if(viewer)viewer.visible=value==='3d';
  if(value==='2d'){map.invalidateSize();drawNetwork();drawFire();}else{viewer.resize();render();}
  $('view-note').textContent=value==='3d'?`${buildings.features.length} edifícios OSM · grade lógica ${grid.cellSize} m · alturas ausentes identificadas`:'Mapa cartográfico e simulação temporal';
 }catch(error){status(`Visualização 3D indisponível: ${error.message}`,true);}
}

async function init() {
 await loadData('demo');
 map=L.map('map',{zoomControl:false,preferCanvas:true});L.control.zoom({position:'topright'}).addTo(map);
 L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>'}).addTo(map);
 map.createPane('fire').style.zIndex=350;map.createPane('roads').style.zIndex=410;map.createPane('routes').style.zIndex=450;
 roadCanvas=L.canvas({pane:'roads'});roadSvg=L.svg({pane:'roads'});
 canvas=L.DomUtil.create('canvas','fire-canvas',map.getPane('fire'));context=canvas.getContext('2d');
 networkLayer=L.geoJSON(null,{pane:'roads',style:{color:'#7e9690',weight:2,opacity:.55},onEachFeature:(feature,layer)=>{
  const id=feature.properties.id;edgeLayers.set(id,layer);
  layer.on('click',event=>{if(mode==='block'&&!busy){L.DomEvent.stopPropagation(event);blocked.has(id)?blocked.delete(id):blocked.add(id);clearRoute();updateFoci();drawFire();}});
 }}).addTo(map);
 nodeLayer=L.layerGroup().addTo(map);fitDataset();drawNetwork();
 routeLayer=L.layerGroup().addTo(map);focusLayer=L.layerGroup().addTo(map);
 originMarker=L.marker([0,0],{icon:icon('A','#27725b')}).addTo(map);destinationMarker=L.marker([0,0],{icon:icon('B','#664793')}).addTo(map);updateEndpoints();
 originMarker.on('click',event=>{L.DomEvent.stopPropagation(event);if(origin)handlePoint(event.latlng,origin);});destinationMarker.on('click',event=>{L.DomEvent.stopPropagation(event);if(destination)handlePoint(event.latlng,destination);});
 map.on('move zoomend resize',drawFire);map.on('moveend zoomend',()=>{drawNetwork();drawFire();});
 map.on('click',event=>handlePoint(event.latlng));
 document.querySelectorAll('[data-mode]').forEach(button=>button.onclick=()=>setMode(button.dataset.mode));
 $('undo-edit').onclick=()=>undoEdit();$('restore-graph').onclick=()=>{if(busy)return;changeGraph(originalData,'Grafo original restaurado');};
 $('dataset').onchange=()=>switchDataset($('dataset').value);
 setupViews();
 $('calculate').onclick=calculate;$('apply').onclick=rebuild;
 $('scenario').onchange=()=>{if(!busy)preset($('scenario').value);};
 $('clear-foci').onclick=()=>{if(!busy){foci=[];rebuild();}};
 $('clear-blocks').onclick=()=>{blocked.clear();clearRoute();updateFoci();drawFire();};
 $('play').onclick=()=>{clock.playing?clock.pause():clock.play();render();};
 $('reset').onclick=()=>{clock.pause();clock.seek(results[selected]?.departure??0);render();};
 $('timeline').oninput=()=>{clock.pause();clock.seek(number('timeline'));render();};
 $('rate').onchange=()=>{clock.rate=number('rate');};
 for(const id of ['criterion','algorithm','departure','speed','dt','horizon','spread','burn','radius','threshold','weight-time','weight-distance','weight-risk']) $(id).onchange=()=>{
  $('weights').hidden=$('criterion').value!=='combined';clearRoute('Parâmetros alterados. Aplique ou calcule para usar a nova configuração.');$('play').disabled=true;
 };
 $('about').onclick=()=>$('model-dialog').showModal();$('close-dialog').onclick=()=>$('model-dialog').close();
 $('export').onclick=()=>{
  const originalNodes=new Set(originalData.nodes.map(n=>n.id)),originalEdges=new Set(originalData.edges.map(e=>e.id));
  const graphPatch={nodesAdded:data.nodes.filter(n=>!originalNodes.has(n.id)),nodesRemoved:originalData.nodes.filter(n=>!graph.nodes.has(n.id)).map(n=>n.id),edgesAdded:data.edges.filter(e=>!originalEdges.has(e.id)),edgesRemoved:originalData.edges.filter(e=>!graph.edges.has(e.id)).map(e=>e.id)};
  const snapshot={schemaVersion:2,exportedAt:new Date().toISOString(),source:data.metadata,dataset,graphEdits:edits,graphPatch,grid:{storage:grid.storage??'dense',cellSize:grid.cellSize,rows:grid.rows,cols:grid.cols,x0:grid.x0,y0:grid.y0,crs:grid.crs},config,foci,blockedEdges:[...blocked],origin,destination,criterion:$('criterion').value,results};
  const url=URL.createObjectURL(new Blob([JSON.stringify(snapshot,null,2)],{type:'application/json'})),a=document.createElement('a');a.href=url;a.download='ignis-resultados.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
 };
 await rebuild();
 function animate(wall){clock.tick(wall);render();requestAnimationFrame(animate);}requestAnimationFrame(animate);
}
init().catch(error=>status(`Não foi possível iniciar: ${error.message}`,true));
