import {simulate} from './core/fire.js';
import {routeTemporal} from './core/temporal.js';
import {navigateReactive} from './core/reactive.js';
let state;
self.onmessage=({data})=>{
 try {
  if(data.type==='simulate') {
   const start=performance.now();
   const field=simulate(data.grid,data.config,data.foci);
   state={...data,field};
   self.postMessage({type:'simulated',id:data.id,field,simulationMs:performance.now()-start});
  } else if(data.type==='route') {
   if(!state)throw new Error('Simule o cenário antes de calcular rotas');
   const algorithms=data.query.algorithm==='compare'?['dijkstra','astar']:[data.query.algorithm];
   const route=data.query.mode==='forecast'?routeTemporal:navigateReactive;
   const results=algorithms.map(algorithm=>{
    const previous=data.query.resumeResults?.find(r=>r.algorithm===algorithm);
    return route(state.graph,state.grid,state.associations,state.field,state.config,{...data.query,algorithm,...(previous?{resume:{time:data.query.resumeTime,result:previous}}:{})});
   });
   self.postMessage({type:'routed',id:data.id,results});
  }
 }catch(error){self.postMessage({type:'error',id:data.id,message:error.message});}
};
