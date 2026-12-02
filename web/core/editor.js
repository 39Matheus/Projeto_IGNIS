import {indexGraph} from './graph.js';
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
