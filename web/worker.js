import {simulate} from './core/fire.js';
import {routeTemporal} from './core/temporal.js';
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
   const results=algorithms.map(algorithm=>routeTemporal(state.graph,state.grid,state.associations,state.field,state.config,{...data.query,algorithm}));
   self.postMessage({type:'routed',id:data.id,results});
  }
 }catch(error){self.postMessage({type:'error',id:data.id,message:error.message});}
};
