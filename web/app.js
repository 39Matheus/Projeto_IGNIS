import {indexGraph} from './core/graph.js';
import {agentPosition,positionOnGeometry} from './core/temporal.js';
import {SimulationClock} from './core/clock.js';
import {demoFoci} from './core/scenarios.js';

const $=id=>document.getElementById(id),number=id=>Number($(id).value);
const status=(message,error=false)=>{$('status').textContent=message;$('status').classList.toggle('error',error);};
const format=(value,digits=1)=>new Intl.NumberFormat('pt-BR',{maximumFractionDigits:digits}).format(value);
const stamp=t=>`${Math.floor(t/60).toString().padStart(2,'0')}:${Math.floor(t%60).toString().padStart(2,'0')}`;
let data,grid,associations,network,config,baseConfig,graph,map,field,clock,worker,job=0,pending=null;
let foci=[],blocked=new Set(),results=[],selected=0,origin,destination,mode='focus',busy=false,lastStep=-1;
let canvas,context,originMarker,destinationMarker,agentMarker,routeLayer,focusLayer,networkLayer;
const edgeLayers=new Map();
const icon=(text,color)=>L.divIcon({className:'',html:`<div class="map-marker" style="background:${color}">${text}</div>`,iconSize:[30,30],iconAnchor:[15,15]});
const pointForCell=cell=>{
 const r=Math.floor(cell/grid.cols),c=cell%grid.cols,indices=[r*(grid.cols+1)+c,r*(grid.cols+1)+c+1,(r+1)*(grid.cols+1)+c+1,(r+1)*(grid.cols+1)+c];
 return indices.map(i=>grid.vertices[i]);
};
const cellCenter=cell=>{const p=pointForCell(cell);return [p.reduce((s,v)=>s+v[1],0)/4,p.reduce((s,v)=>s+v[0],0)/4];};

// Apenas apresentação: interpolação dos vértices WGS84 pré-projetados.
function xyToLatLng([x,y]) {
 const u=(x-grid.x0)/grid.cellSize,v=(y-grid.y0)/grid.cellSize;
 const c=Math.max(0,Math.min(grid.cols-1,Math.floor(u))),r=Math.max(0,Math.min(grid.rows-1,Math.floor(v)));
 const a=u-c,b=v-r,p=pointForCell(r*grid.cols+c);
 const xy=[0,1].map(d=>(1-a)*(1-b)*p[0][d]+a*(1-b)*p[1][d]+a*b*p[2][d]+(1-a)*b*p[3][d]);
 return [xy[1],xy[0]];
}
function cellAtLatLng(latlng) {
 for(let cell=0;cell<grid.rows*grid.cols;cell++) {
  const polygon=pointForCell(cell);let inside=false;
  for(let i=0,j=3;i<4;j=i++) {
   const [xi,yi]=polygon[i],[xj,yj]=polygon[j];
   if((yi>latlng.lat)!==(yj>latlng.lat)&&latlng.lng<(xj-xi)*(latlng.lat-yi)/(yj-yi)+xi)inside=!inside;
  }
  if(inside)return cell;
 } return null;
}
function closestNode(latlng) {
 let best=null,distance=Infinity;
 for(const n of data.nodes) {const d=latlng.distanceTo([n.lat,n.lon]);if(d<distance){distance=d;best=n;}}
 if(distance>80)throw new Error('Clique a até 80 m de um nó da rede. O ponto será ajustado ao nó mostrado.');
 return best.id;
}
function controlsBusy(value) {
 busy=value;document.querySelectorAll('.sidebar button,.sidebar input,.sidebar select').forEach(el=>el.disabled=value);
 $('calculate').disabled=value;$('apply').disabled=value;$('play').disabled=value||!field;
 $('calculate').textContent=value?'Calculando…':'Calcular rotas';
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
  const n=graph.nodes.get(id);marker.setLatLng([n.lat,n.lon]);$(label).textContent=`Nó ${id}`;marker.bindTooltip(`${letter} · nó ${id}`);
 }
}
function updateFoci() {
 focusLayer.clearLayers();$('focus-list').replaceChildren();$('focus-count').textContent=foci.length?`${foci.length} foco(s)`:'Nenhum foco';
 foci.forEach((focus,i)=>{
  const adjusted=Math.ceil(focus.start/config.dt_s)*config.dt_s;
  L.marker(cellCenter(focus.cell),{icon:L.divIcon({className:'',html:`<div class="map-marker focus-marker"><span>${i+1}</span></div>`,iconSize:[23,23],iconAnchor:[11,11]})}).addTo(focusLayer).bindTooltip(`Foco ${i+1} · início ${adjusted} s`);
  const li=document.createElement('li'),text=document.createElement('span'),button=document.createElement('button');
  text.textContent=`Foco ${i+1} · ${adjusted} s · ${grid.classNames[grid.classes[focus.cell]]}`;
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
 if(!map||!field)return;
 const size=map.getSize(),ratio=window.devicePixelRatio||1;
 canvas.width=size.x*ratio;canvas.height=size.y*ratio;canvas.style.width=`${size.x}px`;canvas.style.height=`${size.y}px`;
 L.DomUtil.setPosition(canvas,map.containerPointToLayerPoint([0,0]));context.setTransform(ratio,0,0,ratio,0,0);context.clearRect(0,0,size.x,size.y);
 const k=Math.min(field.steps,Math.floor(clock.time/field.dt)),base=k*field.n;
 for(let cell=0;cell<field.n;cell++) {
  const state=field.states[base+cell],hazard=field.hazard[base+cell];if(!state&&hazard<.015)continue;
  const points=pointForCell(cell).map(p=>map.latLngToContainerPoint([p[1],p[0]]));
  context.fillStyle=state===1?'rgba(224,83,39,.64)':state===2?'rgba(79,90,91,.26)':`rgba(231,159,36,${.12+hazard*.45})`;
  context.beginPath();points.forEach((p,i)=>i?context.lineTo(p.x,p.y):context.moveTo(p.x,p.y));context.closePath();context.fill();
 }
 for(const [id,layer] of edgeLayers) {
  const e=graph.edges.get(id),association=associations.edges[id];let max=0,burning=false;
  for(const contact of [...association.spans,...association.events]) for(const cell of contact.cells){max=Math.max(max,field.hazard[base+cell]);burning||=field.states[base+cell]===1;}
  const unavailable=blocked.has(id)||e.accessible===false||burning||max>config.threshold;
  layer.setStyle({color:unavailable?'#a63f32':max>.2?'#d89a29':'#7e9690',weight:unavailable?3:2,opacity:unavailable?.85:.55,dashArray:unavailable?'4 4':null});
 }
}
function render() {
 if(!clock)return;
 $('time-label').textContent=stamp(clock.time);$('timeline').value=clock.time;$('play').textContent=clock.playing?'Pausar':'Reproduzir';
 const k=Math.floor(clock.time/(field?.dt??config.dt_s));if(k!==lastStep){lastStep=k;drawFire();}
 const result=results[selected];
 if(result?.status==='ok'&&agentMarker) {
  agentMarker.setLatLng(xyToLatLng(agentPosition(result,graph,clock.time)));
  $('agent-status').textContent=clock.time<result.departure?`Partida em ${format(result.departure)} s`:clock.time>=result.arrival?`Chegada em ${format(result.arrival)} s · ${result.algorithm==='astar'?'A*':'Dijkstra'}`:`Agente em deslocamento · ${result.algorithm==='astar'?'A*':'Dijkstra'}`;
 }
}
function preset(name) {
 try {foci=demoFoci(baseConfig,grid,name);rebuild();}catch(error){status(error.message,true);}
}
async function init() {
 [data,network,grid,associations,baseConfig]=await Promise.all(['graph.json','network.geojson','grid.json','associations.json','config.json'].map(async name=>{const r=await fetch(`./data/${name}`);if(!r.ok)throw new Error(`Falha ao carregar ${name}`);return r.json();}));
 config=structuredClone(baseConfig);graph=indexGraph(data);clock=new SimulationClock(config.horizon_s);
 origin=data.demo.origin;destination=data.demo.destination;
 $('region').textContent=`${data.name} · recorte preparado previamente`;
 $('network-stats').textContent=`${data.nodes.length} nós · ${data.edges.length} arestas`;
 $('grid-info').textContent=`${grid.rows} × ${grid.cols} células de ${grid.cellSize} m. Grade independente da rede.`;
 $('source-status').textContent=`Superfícies: ${data.metadata.surfaceStatus}. Ausências permanecem desconhecidas; os parâmetros são hipotéticos.`;
 const values={dt:config.dt_s,horizon:config.horizon_s,speed:config.speed_mps,spread:config.fire.spread_per_s,burn:config.fire.burn_s,radius:config.fire.danger_radius_m,threshold:config.threshold};
 for(const [id,value] of Object.entries(values))$(id).value=value;
 map=L.map('map',{zoomControl:false});L.control.zoom({position:'topright'}).addTo(map);
 L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>'}).addTo(map);
 map.createPane('fire').style.zIndex=350;map.createPane('roads').style.zIndex=410;map.createPane('routes').style.zIndex=450;
 canvas=L.DomUtil.create('canvas','fire-canvas',map.getPane('fire'));context=canvas.getContext('2d');
 networkLayer=L.geoJSON(network,{pane:'roads',style:{color:'#7e9690',weight:2,opacity:.55},onEachFeature:(feature,layer)=>{
  const id=feature.properties.id;edgeLayers.set(id,layer);
  layer.on('click',event=>{if(mode==='block'&&!busy){L.DomEvent.stopPropagation(event);blocked.has(id)?blocked.delete(id):blocked.add(id);clearRoute();updateFoci();drawFire();}});
 }}).addTo(map);
 map.fitBounds(networkLayer.getBounds(),{padding:[22,22]});
 routeLayer=L.layerGroup().addTo(map);focusLayer=L.layerGroup().addTo(map);
 originMarker=L.marker([0,0],{icon:icon('A','#27725b')}).addTo(map);destinationMarker=L.marker([0,0],{icon:icon('B','#664793')}).addTo(map);updateEndpoints();
 map.on('move zoomend resize',drawFire);
 map.on('click',event=>{
  if(busy||mode==='block')return;
  try {
   if(mode==='focus') {
    const cell=cellAtLatLng(event.latlng);if(cell===null)throw new Error('Clique dentro da grade do recorte.');
    foci.push({cell,start:number('focus-start'),strength:number('focus-strength')});rebuild();
   } else {const id=closestNode(event.latlng);if(mode==='origin')origin=id;else destination=id;updateEndpoints();clearRoute();}
  }catch(error){status(error.message,true);}
 });
 document.querySelectorAll('[data-mode]').forEach(button=>button.onclick=()=>{
  mode=button.dataset.mode;document.querySelectorAll('[data-mode]').forEach(b=>b.classList.toggle('active',b===button));
  $('map-help').textContent={focus:'Clique em qualquer célula urbana para adicionar um foco.',origin:'Clique perto da rede para definir a origem A.',destination:'Clique perto da rede para definir o destino B.',block:'Clique sobre um segmento para alternar seu bloqueio dirigido.'}[mode];
 });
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
  const snapshot={schemaVersion:1,exportedAt:new Date().toISOString(),source:data.metadata,grid:{cellSize:grid.cellSize,rows:grid.rows,cols:grid.cols},config,foci,blockedEdges:[...blocked],origin,destination,criterion:$('criterion').value,results};
  const url=URL.createObjectURL(new Blob([JSON.stringify(snapshot,null,2)],{type:'application/json'})),a=document.createElement('a');a.href=url;a.download='ignis-resultados.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
 };
 await rebuild();
 function animate(wall){clock.tick(wall);render();requestAnimationFrame(animate);}requestAnimationFrame(animate);
}
init().catch(error=>status(`Não foi possível iniciar: ${error.message}`,true));
