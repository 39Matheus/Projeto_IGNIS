/** Navegação causal: o planejador recebe apenas um retrato do instante observado. */
import {indexGraph,objective,spatialHeuristic} from './graph.js';
import {dijkstra} from './dijkstra.js';
import {astar} from './astar.js';
import {associateLine,cellsAt} from './spatial.js';
import {positionOnGeometry} from './temporal.js';
import {sampleField,affectedCells,changedCells} from './fire.js';

const EPS=1e-7,VIRTUAL='@agent-position';
export function sliceGeometry(xy,from,to){
 const points=[positionOnGeometry(xy,from)];let s=0;
 for(let i=1;i<xy.length;i++){s+=Math.hypot(xy[i][0]-xy[i-1][0],xy[i][1]-xy[i-1][1]);if(s>from+EPS&&s<to-EPS)points.push(xy[i]);}
 points.push(positionOnGeometry(xy,to));return points;
}
export function blockedAt(initial,events,time){
 const blocked=new Set(initial??[]);
 for(const event of events??[])if(event.time<=time){event.blocked?blocked.add(event.edgeId):blocked.delete(event.edgeId);}
 return blocked;
}
export function createNavigationContext(data,grid,associations,cfg,query){
 const graph=indexGraph(data),spatial=new Map();
 if(associations.grid)for(const key of ['x0','y0','rows','cols','cellSize','crs'])if(associations.grid[key]!==grid[key])throw new Error('Grade e associação não correspondem');
 if(!graph.nodes.has(query.origin)||!graph.nodes.has(query.destination))throw new Error('Origem/destino ausente');
 if(data.nodes.length>cfg.limits.nodes||data.edges.length>cfg.limits.edges)throw new Error('Limite de rede excedido');
 if(!(cfg.speed_mps>0)||!Number.isFinite(cfg.speed_mps)||!(cfg.threshold>=0&&cfg.threshold<=1)||!Number.isInteger(cfg.limits.states)||cfg.limits.states<1||!(cfg.limits.search_ms>0)||!Number.isFinite(cfg.limits.search_ms))throw new Error('Limites de busca ou parâmetros inválidos');
 const cost=objective(query.criterion,cfg.references,cfg.weights);
 const maxSpeed=data.edges.reduce((m,e)=>Math.max(m,cfg.speed_mps*e.speedFactor),cfg.speed_mps);
 const h=spatialHeuristic(graph,query.destination,query.criterion,maxSpeed,cfg.references,cfg.weights);
 return {data,grid,graph,cfg,query,cost,h,maxSpeed,scheduledEdges:data.edges.filter(e=>e.blockedIntervals?.length),association(edge){if(!spatial.has(edge.id))spatial.set(edge.id,associations.edges[edge.id]??associateLine(edge.xy,grid));return spatial.get(edge.id);}};
}
export function snapshotAt(field,time,blocked){return {time,blocked,sample:cell=>sampleField(field,cell,time)};}
const restricted=(edge,snapshot)=>edge.blocked||edge.accessible===false||snapshot.blocked.has(edge.id)||(edge.blockedIntervals??[]).some(([a,b])=>snapshot.time>=a&&snapshot.time<b);
function cellCondition(snapshot,cells,threshold){
 let hazard=0,admissible=true;
 for(const cell of cells){const value=snapshot.sample(cell);hazard=Math.max(hazard,value.hazard);admissible&&=value.state!==1&&value.hazard<=threshold;}
 return {hazard,admissible};
}
/** Intersecta toda a geometria, mas consulta somente o campo de AGORA. */
export function evaluateSnapshot(ctx,edge,s0,s1,snapshot){
 const distance=s1-s0,time=Math.ceil(distance/(ctx.cfg.speed_mps*edge.speedFactor*ctx.cfg.dt_s))*ctx.cfg.dt_s;
 const result={edgeId:edge.id,to:edge.v,toNode:edge.v,s0,s1,distance,time,risk:0,admissible:!restricted(edge,snapshot)};
 const association=ctx.association(edge);
 for(const event of association.events)if(event.s>=s0-EPS&&event.s<=s1+EPS)result.admissible&&=cellCondition(snapshot,event.cells,ctx.cfg.threshold).admissible;
 for(const span of association.spans){
  const length=Math.min(s1,span.s1)-Math.max(s0,span.s0);if(length<=0)continue;
  const c=cellCondition(snapshot,span.cells,ctx.cfg.threshold);result.admissible&&=c.admissible;result.risk+=c.hazard*length/distance*time;
 }
 result.cost=ctx.cost(result);return result;
}
export function locationXY(ctx,location){const n=ctx.graph.nodes.get(location.nodeId);return n?[n.x,n.y]:positionOnGeometry(ctx.graph.edges.get(location.edgeId).xy,location.s);}
function connectors(ctx,location){
 if(location.nodeId)return [];
 const edge=ctx.graph.edges.get(location.edgeId),out=[{edge,s0:location.s}];
 // Retorno só por uma aresta dirigida existente e geometricamente reversa.
 for(const reverse of ctx.graph.outgoing.get(edge.v))if(reverse.v===edge.u&&reverse.xy.length===edge.xy.length&&reverse.xy.every((p,i)=>Math.hypot(p[0]-edge.xy.at(-1-i)[0],p[1]-edge.xy.at(-1-i)[1])<EPS))out.push({edge:reverse,s0:reverse.length-location.s});
 return out.filter(c=>c.edge.length-c.s0>EPS);
}
export function planSnapshot(ctx,location,snapshot,algorithm){
 if(!['dijkstra','astar'].includes(algorithm))throw new Error('Algoritmo desconhecido');
 const touched=new Set(),start=location.nodeId??VIRTUAL,point=locationXY(ctx,location),target=ctx.graph.nodes.get(ctx.query.destination);
 const d=Math.hypot(point[0]-target.x,point[1]-target.y),refs=ctx.cfg.references,w=ctx.cfg.weights;
 const virtualH=ctx.query.criterion==='risk'?0:ctx.query.criterion==='time'?d/ctx.maxSpeed:ctx.query.criterion==='distance'?d:w.time*d/(ctx.maxSpeed*refs.time)+w.distance*d/refs.distance;
 let timedOut=false;const deadline=performance.now()+ctx.cfg.limits.search_ms;
 const problem={start,isGoal:id=>id===ctx.query.destination,maxStates:ctx.cfg.limits.states,maxMs:ctx.cfg.limits.search_ms,heuristic:id=>id===VIRTUAL?virtualH:ctx.h(id),
  *successors(id){
   const candidates=id===VIRTUAL?connectors(ctx,location):ctx.graph.outgoing.get(id).map(edge=>({edge,s0:0}));
   for(const {edge,s0} of candidates){if(performance.now()>=deadline){timedOut=true;return;}touched.add(edge.id);const transition=evaluateSnapshot(ctx,edge,s0,edge.length,snapshot);if(transition.admissible)yield transition;}
  }};
 const current=cellCondition(snapshot,cellsAt(point,ctx.grid),ctx.cfg.threshold);
 const result=current.admissible?(algorithm==='astar'?astar:dijkstra)(problem):{status:'invalid-start',cost:null,states:[],transitions:[],distance:0,time:0,risk:0,expanded:0,discovered:0,executionMs:0};
 return {...result,...(timedOut?{status:'limit',limitReason:'time',cost:null,states:[],transitions:[],distance:0,time:0,risk:0}:{}),algorithm,touched:[...touched]};
}
function pathChanged(ctx,remaining,location,before,now){
 for(let i=0;i<remaining.length;i++){
  const t=remaining[i],edge=ctx.graph.edges.get(t.edgeId),s0=i===0&&!location.nodeId?location.s:t.s0;
  if(restricted(edge,before)!==restricted(edge,now))return true;
  const association=ctx.association(edge),cells=new Set();
  for(const span of association.spans)if(span.s1>=s0-EPS&&span.s0<=t.s1+EPS)for(const c of span.cells)cells.add(c);
  for(const event of association.events)if(event.s>=s0-EPS&&event.s<=t.s1+EPS)for(const c of event.cells)cells.add(c);
  for(const cell of cells){const a=before.sample(cell),b=now.sample(cell);if(a.state!==b.state||a.hazard!==b.hazard)return true;}
 }
 return false;
}
function worldChanged(ctx,field,before,now){
 if(before.blocked.size!==now.blocked.size||[...before.blocked].some(id=>!now.blocked.has(id)))return true;
 for(const edge of ctx.scheduledEdges)if(restricted(edge,before)!==restricted(edge,now))return true;
 if(field.encoding==='changes')return changedCells(field,Math.floor(now.time/field.dt)).length>0;
 const cells=new Set([...affectedCells(field,Math.floor(before.time/field.dt)),...affectedCells(field,Math.floor(now.time/field.dt))]);
 for(const c of cells){const a=before.sample(c),b=now.sample(c);if(a.state!==b.state||a.hazard!==b.hazard)return true;}
 return false;
}
/** Replay causal determinístico. Pré-calcular a reprodução não dá acesso futuro ao planejador. */
export function navigateReactive(data,grid,associations,field,cfg,query){
 const ctx=createNavigationContext(data,grid,associations,cfg,query),departure=(query.departureK??0)*field.dt;
 if(cfg.dt_s!==field.dt||!Number.isInteger(query.departureK??0)||!Number.isFinite(departure)||departure<0||departure>field.horizon)throw new Error('Partida ou passo temporal incompatível com a simulação');
 const resume=query.resume,begin=resume?.time??departure;
 if(begin<departure||begin>field.horizon||!Number.isInteger(begin/field.dt))throw new Error('Instante de retomada inválido');
 if(resume?.result.arrival!==null&&resume?.result.arrival!==undefined&&resume.result.arrival<=begin)return resume.result;
 const plans=resume?resume.result.plans.filter(p=>p.at<=begin):[],travel=resume?resume.result.travel.filter(t=>t.end<=begin):[],touchedAt=new Map(resume?resume.result.touchedAt.filter(([,at])=>at<=begin):[]);
 let location={nodeId:query.origin},remaining=[],before=null,currentPlan=null,arrival=null,terminal='horizon';
 const last=travel.at(-1);
 if(last?.edgeId){const edge=ctx.graph.edges.get(last.edgeId);location=last.s1>=edge.length-EPS?{nodeId:edge.v}:{edgeId:edge.id,s:last.s1};}
 else if(last?.location)location={...last.location};
 for(let time=begin;time<=field.horizon+EPS;time+=field.dt){
  const snapshot=snapshotAt(field,time,blockedAt(query.blockedEdges,query.blockEvents,time));
  const changed=before&&worldChanged(ctx,field,before,snapshot)&&(remaining.length?pathChanged(ctx,remaining,location,before,snapshot):true);
  if(!currentPlan||changed){
   const plan=planSnapshot(ctx,location,snapshot,query.algorithm);
   for(const id of plan.touched)if(!touchedAt.has(id))touchedAt.set(id,time);
   const {touched,...saved}=plan;
   currentPlan={...saved,at:time,reason:resume&&time===begin?'Intervenção manual':plans.length?'Condições observadas mudaram':'Plano inicial',location:{...location},touchedCount:touched.length};plans.push(currentPlan);
   remaining=plan.transitions.map(t=>({...t}));
   if(!location.nodeId&&remaining.length)location={edgeId:remaining[0].edgeId,s:remaining[0].s0};
   if(plan.status==='limit'){terminal='limit';break;}
  }
  if(location.nodeId===query.destination){arrival=time;terminal='arrived';break;}
  if(time>=field.horizon-EPS)break;
  const end=Math.min(time+field.dt,field.horizon),duration=end-time;
  if(remaining.length){
   const t=remaining[0],edge=ctx.graph.edges.get(t.edgeId),s0=location.nodeId?t.s0:location.s;
   const s1=Math.min(t.s1,s0+t.distance/t.time*duration),distance=s1-s0;
   let risk=0;const riskSpans=[];
   for(const span of ctx.association(edge).spans){const left=Math.max(s0,span.s0),right=Math.min(s1,span.s1);if(right>left){const rate=cellCondition(snapshot,span.cells,cfg.threshold).hazard,a=time+(left-s0)/distance*duration,b=time+(right-s0)/distance*duration;risk+=rate*(b-a);riskSpans.push({start:a,end:b,rate});}}
   const step={start:time,end,edgeId:edge.id,s0,s1,distance,time:duration,risk,riskSpans,plan:plans.length-1};step.cost=ctx.cost(step);travel.push(step);
   if(s1>=t.s1-EPS){location={nodeId:t.toNode};remaining.shift();}else location={edgeId:edge.id,s:s1};
  }else{
   const point=locationXY(ctx,location),c=cellCondition(snapshot,cellsAt(point,grid),cfg.threshold),step={start:time,end,point,location:{...location},distance:0,time:duration,risk:c.hazard*duration,plan:plans.length-1,waiting:true,unsafe:!c.admissible};step.cost=ctx.cost(step);travel.push(step);
  }
  before=snapshot;
 }
 const first=plans[0];
 return {...first,mode:'reactive',departure,arrival,terminal,plans,travel,touchedAt:[...touchedAt],originXY:locationXY(ctx,{nodeId:query.origin}),finalLocation:location,criterion:query.criterion,riskWeight:query.criterion==='risk'?1:query.criterion==='combined'?cfg.weights.risk/cfg.references.risk:0};
}
/** Consulta a reprodução sem revelar decisões que ainda não aconteceram. */
export function navigationAt(result,time,graph){
 const plans=result.plans.filter(p=>p.at<=time+EPS),plan=plans.at(-1),segments=[];
 let distance=0,duration=0,risk=0,cost=0,position=result.originXY;
 for(const step of result.travel){
  if(step.start>=time)break;const ratio=Math.min(1,(time-step.start)/(step.end-step.start));
  let partialRisk=step.risk*ratio;
  // Exposição parcial usa os intervalos espaciais armazenados abaixo, quando disponíveis.
  if(step.riskSpans)partialRisk=step.riskSpans.reduce((sum,s)=>sum+s.rate*Math.max(0,Math.min(time,s.end)-s.start),0);
  distance+=step.distance*ratio;duration+=step.time*ratio;risk+=partialRisk;
  cost+=step.cost*ratio+result.riskWeight*(partialRisk-step.risk*ratio);
  if(step.edgeId){const s1=step.s0+(step.s1-step.s0)*ratio;segments.push({...step,s1});position=positionOnGeometry(graph.edges.get(step.edgeId).xy,s1);}else position=step.point;
  if(ratio<1)break;
 }
 return {plans,plan,segments,position,distance,time:duration,risk,cost,plannedSum:plans.reduce((s,p)=>s+(p.cost??0),0),arrived:result.arrival!==null&&time>=result.arrival,touched:result.touchedAt.filter(([,at])=>at<=time).map(([id])=>id)};
}
