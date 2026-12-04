import {indexGraph} from './graph.js';
import {gridCell} from './grid.js';
const distance=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
export const geometryLength=xy=>xy.slice(1).reduce((s,p,i)=>s+distance(p,xy[i]),0);

export function nearestOnLine(xy,point){
 let best={distance:Infinity},offset=0;
 for(let i=1;i<xy.length;i++){
  const a=xy[i-1],b=xy[i],dx=b[0]-a[0],dy=b[1]-a[1],length=Math.hypot(dx,dy);if(!length)continue;
  const fraction=Math.max(0,Math.min(1,((point[0]-a[0])*dx+(point[1]-a[1])*dy)/(length*length)));
  const projected=[a[0]+fraction*dx,a[1]+fraction*dy],d=distance(point,projected);
  if(d<best.distance)best={distance:d,point:projected,segment:i,fraction,s:offset+fraction*length};offset+=length;
 }return best;
}

export function removeNodes(data,ids){
 const removed=new Set(ids),nodes=data.nodes.filter(n=>!removed.has(n.id)),edges=data.edges.filter(e=>!removed.has(e.u)&&!removed.has(e.v));
 return {data:{...data,nodes,edges},removedNodes:data.nodes.length-nodes.length,removedEdges:data.edges.length-edges.length};
}

export function addNode(data,node,{splitEdgeId=null,projectToWgs=null}={}){
 if(data.nodes.some(n=>n.id===node.id)||![node.x,node.y,node.lat,node.lon].every(Number.isFinite))throw new Error('Nó novo inválido ou duplicado');
 let added={...node},replaced=[],created=[];
 if(splitEdgeId){
  const edge=data.edges.find(e=>e.id===splitEdgeId);if(!edge)throw new Error('Aresta não encontrada');
  const snap=nearestOnLine(edge.xy,[node.x,node.y]);
  if(snap.s<1e-5||edge.length-snap.s<1e-5)throw new Error('Já existe um nó nesse extremo');
  if(!projectToWgs)throw new Error('Transformação geográfica necessária para dividir aresta');
  const [lon,lat]=projectToWgs(snap.point);added={...node,x:snap.point[0],y:snap.point[1],lon,lat};
  // Divide também reversas e paralelas coincidentes; cruzamentos não coincidentes não são conectados.
  for(const candidate of data.edges){
   if(!((candidate.u===edge.u&&candidate.v===edge.v)||(candidate.u===edge.v&&candidate.v===edge.u)))continue;
   const p=nearestOnLine(candidate.xy,snap.point);
   if(p.distance>1e-5||p.s<1e-5||candidate.length-p.s<1e-5)continue;
   const first=[...candidate.xy.slice(0,p.segment),p.point],last=[p.point,...candidate.xy.slice(p.segment)];
   const clean=xy=>xy.filter((point,i)=>i===0||distance(point,xy[i-1])>1e-8);
   const a=clean(first),b=clean(last);
   replaced.push(candidate.id);
   created.push({...candidate,id:`${candidate.id}|${node.id}|a`,v:node.id,xy:a,length:geometryLength(a),splitFrom:candidate.id},
    {...candidate,id:`${candidate.id}|${node.id}|b`,u:node.id,xy:b,length:geometryLength(b),splitFrom:candidate.id});
  }
 }
 const removal=new Set(replaced),result={...data,nodes:[...data.nodes,added],edges:[...data.edges.filter(e=>!removal.has(e.id)),...created]};
 indexGraph(result);return {data:result,node:added,replacedEdges:replaced,createdEdges:created.map(e=>e.id)};
}

export function connectNodes(data,u,v,id,{bidirectional=true}={}){
 if(u===v)throw new Error('Escolha dois nós distintos');
 const a=data.nodes.find(n=>n.id===u),b=data.nodes.find(n=>n.id===v);
 if(!a||!b)throw new Error('Nó não encontrado');
 if(data.edges.some(e=>e.id===id||e.id===`${id}:reverse`))throw new Error('Identificador de aresta duplicado');
 const xy=[[a.x,a.y],[b.x,b.y]],length=geometryLength(xy);
 if(length<=0)throw new Error('Nós coincidentes não formam um segmento de deslocamento');
 const edge={id,u,v,key:id,length,xy,speedFactor:1,accessible:true,tags:{name:'Ligação hipotética editada'},custom:true};
 const edges=[...data.edges,edge];if(bidirectional)edges.push({...edge,id:`${id}:reverse`,u:v,v:u,xy:[...xy].reverse()});
 const result={...data,edges};indexGraph(result);return result;
}

export function updateNode(data,id,patch,{project,grid}={}){
 const current=data.nodes.find(n=>n.id===id);if(!current)throw new Error('Vértice inexistente');
 const node={...current,...patch,id:String(patch.id??id)};
 if(!node.id.trim()||data.nodes.some(n=>n.id===node.id&&n.id!==id))throw new Error('Identificador de vértice vazio ou duplicado');
 if(!Number.isFinite(node.lat)||!Number.isFinite(node.lon)||Math.abs(node.lat)>90||Math.abs(node.lon)>180)throw new Error('Latitude/longitude inválidas');
 [node.x,node.y]=project([node.lon,node.lat]);
 if(!Number.isFinite(node.x)||!Number.isFinite(node.y)||grid&&gridCell(grid,node.x,node.y)===null)throw new Error('Vértice fora da grade; amplie a área importada antes de mover para fora dela');
 validateTags(node.tags??{});
 const edges=data.edges.map(e=>{
  if(e.u!==id&&e.v!==id)return e;
  const xy=e.xy.map(p=>[...p]);if(e.u===id)xy[0]=[node.x,node.y];if(e.v===id)xy[xy.length-1]=[node.x,node.y];
  return {...e,u:e.u===id?node.id:e.u,v:e.v===id?node.id:e.v,xy,length:geometryLength(xy)};
 });
 const result={...data,nodes:data.nodes.map(n=>n.id===id?node:n),edges,demo:{...data.demo,origin:data.demo?.origin===id?node.id:data.demo?.origin,destination:data.demo?.destination===id?node.id:data.demo?.destination}};
 indexGraph(result);return result;
}
export function validateTags(tags){if(!tags||Array.isArray(tags)||typeof tags!=='object'||Object.values(tags).some(v=>typeof v!=='string'))throw new Error('Tags OSM devem ser um objeto de textos');}
export function reverseOf(data,edge){return data.edges.find(e=>e.id!==edge.id&&e.u===edge.v&&e.v===edge.u&&(edge.osmWayId===undefined||e.osmWayId===edge.osmWayId)&&(edge.key===undefined||e.key===edge.key)&&e.xy.length===edge.xy.length&&e.xy.every((p,i)=>distance(p,edge.xy.at(-1-i))<1e-6));}
export function updateEdge(data,id,patch,{direction='keep'}={}){
 const previous=data.edges.find(e=>e.id===id);if(!previous)throw new Error('Aresta inexistente');
 if(!['keep','forward','reverse','both'].includes(direction))throw new Error('Direção inválida');
 const edge={...previous,...patch,id:previous.id,u:String(patch.u??previous.u),v:String(patch.v??previous.v)};
 const a=data.nodes.find(n=>n.id===edge.u),b=data.nodes.find(n=>n.id===edge.v);if(!a||!b)throw new Error('Os extremos devem ser vértices existentes');
 validateTags(edge.tags??{});
 if(typeof edge.accessible!=='boolean'||edge.blocked!==undefined&&typeof edge.blocked!=='boolean')throw new Error('Acesso/bloqueio devem ser booleanos');
 if((edge.blockedIntervals??[]).some(pair=>!Array.isArray(pair)||pair.length!==2||!pair.every(Number.isFinite)||pair[0]<0||pair[1]<=pair[0]))throw new Error('Intervalos de bloqueio inválidos');
 if(!Array.isArray(edge.xy)||edge.xy.length<2||edge.xy.some(p=>!Array.isArray(p)||p.length!==2||!p.every(Number.isFinite)))throw new Error('Geometria deve conter pares de coordenadas métricas');
 edge.xy=edge.xy.map(p=>[...p]);edge.xy[0]=[a.x,a.y];edge.xy[edge.xy.length-1]=[b.x,b.y];
 if(direction==='reverse'){[edge.u,edge.v]=[edge.v,edge.u];edge.xy.reverse();}
 edge.length=geometryLength(edge.xy);
 if(direction!=='keep')edge.tags={...edge.tags,'oneway:foot':direction==='both'?'no':'yes'};
 const reverse=direction==='keep'?null:reverseOf(data,previous);
 const edges=data.edges.filter(e=>e.id!==id&&e.id!==reverse?.id);edges.push(edge);
 if(direction==='both'){
  let reverseId=reverse?.id??`${id}:reverse`;while(edges.some(e=>e.id===reverseId))reverseId+=':r';
  edges.push({...edge,id:reverseId,u:edge.v,v:edge.u,xy:[...edge.xy].reverse(),tags:{...edge.tags}});
 }
 const result={...data,edges};indexGraph(result);return result;
}
