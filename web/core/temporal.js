import {sampleField} from './fire.js';
import {indexGraph, objective, spatialHeuristic} from './graph.js';
import {dijkstra} from './dijkstra.js';
import {astar} from './astar.js';
import {associateLine,cellsAt} from './spatial.js';

export function condition(field,cells,time,threshold) {
  let hazard=0,burning=false;
  if(!cells?.length) throw new Error('Associação espacial ausente');
  for(const cell of cells) {
    const value=sampleField(field,cell,time);
    hazard=Math.max(hazard,value.hazard); burning ||= value.state===1;
  }
  return {hazard,admissible:!burning&&hazard<=threshold,reason:burning?'combustão':'limiar de perigo'};
}

/** Integração de todos os intervalos espaço-temporais, incluindo contatos. */
export function evaluateTraversal(edge,association,field,entryK,{speed,threshold,blocked=false}) {
  if(!(speed>0)||!Number.isFinite(speed)||!Number.isFinite(threshold)||threshold<0||threshold>1||!Number.isInteger(entryK)||entryK<0) throw new Error('Parâmetros de travessia inválidos');
  if(!association||Math.abs(association.length-edge.length)>1e-6) throw new Error('Associação incompatível com aresta');
  const steps=Math.ceil(edge.length/(speed*edge.speedFactor*field.dt));
  const exitK=entryK+steps,entry=entryK*field.dt,time=steps*field.dt,exit=exitK*field.dt;
  const base={edgeId:edge.id,from:edge.u,toNode:edge.v,entryK,exitK,entry,exit,time,distance:edge.length,risk:0,maxHazard:0};
  const reject=reason=>({...base,admissible:false,reason});
  if(exitK>field.steps) return reject('horizonte');
  if(blocked||edge.blocked||edge.accessible===false) return reject('bloqueio ou acesso');
  for(const [a,b] of edge.blockedIntervals??[]) if(entry<b&&exit>=a) return reject('bloqueio temporal');
  const at=s=>Math.min(exit,Math.max(entry,entry+s/edge.length*time));
  for(const event of association.events) {
    const c=condition(field,event.cells,at(event.s),threshold);
    if(!c.admissible) return reject(c.reason);
    base.maxHazard=Math.max(base.maxHazard,c.hazard);
  }
  for(const span of association.spans) {
    let t=at(span.s0); const end=at(span.s1);
    while(t<end) {
      const k=Math.floor(t/field.dt),stop=Math.min(end,(k+1)*field.dt);
      if(stop<=t) throw new Error('Intervalo temporal sem avanço');
      const c=condition(field,span.cells,t,threshold);
      if(!c.admissible) return reject(c.reason);
      base.risk+=c.hazard*(stop-t);
      base.maxHazard=Math.max(base.maxHazard,c.hazard);
      t=stop;
    }
  }
  return {...base,admissible:true};
}

export const encodeState=(id,k)=>`${id}@${k}`;
export function decodeState(state) {
  const p=state.lastIndexOf('@');return {id:state.slice(0,p),k:Number(state.slice(p+1))};
}

export function temporalProblem(data,grid,associations,field,cfg,query) {
  const graph=indexGraph(data);
  for(const key of ['x0','y0','rows','cols','cellSize','crs']) if(associations.grid[key]!==grid[key]) throw new Error('Grade e associação não correspondem');
  if(data.nodes.length>cfg.limits.nodes||data.edges.length>cfg.limits.edges) throw new Error('Limite de rede excedido');
  const {origin,destination,criterion,departureK=0}=query;
  if(!graph.nodes.has(origin)||!graph.nodes.has(destination)||!Number.isInteger(departureK)||departureK<0||departureK>field.steps) throw new Error('Consulta temporal inválida');
  if(!(cfg.speed_mps>0)||!Number.isFinite(cfg.speed_mps)||!Number.isFinite(cfg.threshold)||cfg.threshold<0||cfg.threshold>1||!Number.isInteger(cfg.limits.states)||cfg.limits.states<1) throw new Error('Configuração de busca inválida');
  const cost=objective(criterion,cfg.references,cfg.weights);
  const maxSpeed=data.edges.reduce((maximum,e)=>Math.max(maximum,cfg.speed_mps*e.speedFactor),cfg.speed_mps);
  const heuristic=spatialHeuristic(graph,destination,criterion,maxSpeed,cfg.references,cfg.weights);
  const blocked=new Set(query.blockedEdges??[]), cache=new Map(),spatialCache=new Map();
  const evaluate=(edge,k)=>{
    const key=encodeState(edge.id,k);
    if(!spatialCache.has(edge.id))spatialCache.set(edge.id,associations.edges[edge.id]??associateLine(edge.xy,grid));
    if(!cache.has(key)) cache.set(key,evaluateTraversal(edge,spatialCache.get(edge.id),field,k,{speed:cfg.speed_mps,threshold:cfg.threshold,blocked:blocked.has(edge.id)}));
    return cache.get(key);
  };
  const start=encodeState(origin,departureK);
  const startNode=graph.nodes.get(origin);
  const startValid=condition(field,associations.nodes[origin]??cellsAt([startNode.x,startNode.y],grid),departureK*field.dt,cfg.threshold).admissible;
  return {start,startValid,graph,evaluate,cache,
    maxStates:cfg.limits.states,
    isGoal:s=>decodeState(s).id===destination,
    heuristic:s=>heuristic(decodeState(s).id),
    successors:(s)=>{
      const {id,k}=decodeState(s),next=[];
      for(const edge of graph.outgoing.get(id)) {
        const t=evaluate(edge,k);
        if(t.admissible) next.push({...t,to:encodeState(edge.v,t.exitK),cost:cost(t)});
      }
      return next;
    }
  };
}

export function routeTemporal(data,grid,associations,field,cfg,query) {
  const started=performance.now();
  const problem=temporalProblem(data,grid,associations,field,cfg,query);
  const empty={states:[],transitions:[],cost:null,distance:0,time:0,risk:0,expanded:0,discovered:0,executionMs:0};
  if(!problem.startValid) return {...empty,status:'invalid-start',algorithm:query.algorithm};
  if(!['dijkstra','astar'].includes(query.algorithm)) throw new Error('Algoritmo desconhecido');
  const result=(query.algorithm==='astar'?astar:dijkstra)(problem);
  const uniqueNodes=new Set(result.states.map(s=>decodeState(s).id));
  return {...result,algorithm:query.algorithm,departure:query.departureK*field.dt||0,
    arrival:result.status==='ok'?(query.departureK??0)*field.dt+result.time:null,
    routeNodes:uniqueNodes.size,traversalsEvaluated:problem.cache.size,totalMs:performance.now()-started};
}

export function positionOnGeometry(xy,distance) {
  if(distance<=0) return [...xy[0]];
  for(let i=1;i<xy.length;i++) {
    const a=xy[i-1],b=xy[i],length=Math.hypot(b[0]-a[0],b[1]-a[1]);
    if(length>0&&distance<=length) return [a[0]+(b[0]-a[0])*distance/length,a[1]+(b[1]-a[1])*distance/length];
    distance-=length;
  }
  return [...xy.at(-1)];
}

export function agentPosition(result,graph,time) {
  if(result.status!=='ok'||!result.states.length) return null;
  for(const t of result.transitions) if(time<t.exit) {
    const progress=Math.max(0,Math.min(1,(time-t.entry)/t.time));
    return positionOnGeometry(graph.edges.get(t.edgeId).xy,progress*t.distance);
  }
  const node=graph.nodes.get(decodeState(result.states.at(-1)).id);return [node.x,node.y];
}
