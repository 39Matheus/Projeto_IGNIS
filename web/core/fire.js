/** Autômato espacial puro: este módulo não importa ou recebe o grafo viário. */
import {gridClass} from './grid.js';
export const SURFACE_FACTORS = [0.65, 1, 0.45, 0.12, 0];
export function validateSimulation(grid, cfg) {
  const n=grid.rows*grid.cols, steps=cfg.horizon_s/cfg.dt_s;
  for(const name of ['cells','steps','field_values']) if(!Number.isInteger(cfg.limits[name])||cfg.limits[name]<1)throw new Error('Limite de recursos inválido');
  if (!Number.isInteger(grid.rows)||!Number.isInteger(grid.cols)||grid.rows<=0||grid.cols<=0||!(grid.cellSize>0)||!Number.isFinite(grid.cellSize)||(grid.storage!=='sparse'&&grid.classes?.length!==n)) throw new Error('Grade inválida');
  if (!Number.isFinite(cfg.dt_s)||cfg.dt_s<=0||!Number.isInteger(steps)||steps<1) throw new Error('Horizonte deve ser múltiplo positivo de Δt');
  if (n>cfg.limits.cells || steps>cfg.limits.steps || (grid.storage!=='sparse'&&n*(steps+1)>cfg.limits.field_values)) throw new Error('Limite configurável da simulação excedido');
  for(const value of grid.classes??Object.values(grid.classOverrides??{})) if(!Number.isInteger(value)||value<0||value>=SURFACE_FACTORS.length) throw new Error('Classe de superfície inválida');
  const f=cfg.fire;
  if (![f.spread_per_s,f.burn_s,f.danger_radius_m,f.residual].every(Number.isFinite)||f.spread_per_s<0||f.burn_s<=0||f.danger_radius_m<0||f.residual<0||f.residual>1) throw new Error('Parâmetros de incêndio inválidos');
  return {n,steps};
}

export function simulate(grid, cfg, foci=[]) {
  if(grid.storage==='sparse')return simulateSparse(grid,cfg,foci);
  const {n,steps}=validateSimulation(grid,cfg), dt=cfg.dt_s;
  const events=new Map();
  for(const f of foci) {
    const strength=f.strength??1, burn=f.burn_s??cfg.fire.burn_s;
    if(!Number.isInteger(f.cell)||f.cell<0||f.cell>=n||!Number.isFinite(f.start)||f.start<0||f.start>cfg.horizon_s||!Number.isFinite(strength)||strength<=0||strength>1||!Number.isFinite(burn)||burn<=0) throw new Error('Foco inválido');
    const k=Math.ceil(f.start/dt);
    if(!events.has(k)) events.set(k,[]);
    events.get(k).push({...f,strength,burn});
  }
  const states=new Uint8Array(n*(steps+1)), hazard=new Float32Array(n*(steps+1));
  let current=new Uint8Array(n), heat=new Float64Array(n);
  const ends=new Int32Array(n), intensity=new Float64Array(n);
  // Vizinhança de Moore; propagação síncrona com pesos diagonais menores.
  const neighbors=Array.from({length:n},(_,i)=>{
    const r=Math.floor(i/grid.cols),c=i%grid.cols,out=[];
    for(let dr=-1;dr<=1;dr++) for(let dc=-1;dc<=1;dc++) {
      if(!dr&&!dc) continue;
      if(r+dr>=0&&r+dr<grid.rows&&c+dc>=0&&c+dc<grid.cols) out.push([(r+dr)*grid.cols+c+dc,1/Math.hypot(dr,dc)]);
    } return out;
  });
  const reach=Math.ceil(cfg.fire.danger_radius_m/grid.cellSize), kernel=[];
  for(let dr=-reach;dr<=reach;dr++) for(let dc=-reach;dc<=reach;dc++) {
    const distance=Math.hypot(dr,dc)*grid.cellSize;
    if(distance<=cfg.fire.danger_radius_m) kernel.push([dr,dc,distance===0?1:Math.max(0,1-distance/cfg.fire.danger_radius_m)]);
  }
  for(let k=0;k<=steps;k++) {
    for(let i=0;i<n;i++) if(current[i]===1&&k>=ends[i]) current[i]=2;
    // Vários focos coincidentes usam máximos, não duplicam a célula ativa.
    for(const f of events.get(k)??[]) {
      if(current[f.cell]!==1) intensity[f.cell]=0;
      current[f.cell]=1; intensity[f.cell]=Math.max(intensity[f.cell],f.strength);
      ends[f.cell]=Math.max(ends[f.cell],k+Math.ceil(f.burn/dt));
    }
    const base=k*n;
    states.set(current,base);
    for(let i=0;i<n;i++) if(current[i]===2) hazard[base+i]=cfg.fire.residual;
    for(let i=0;i<n;i++) if(current[i]===1) {
      const r=Math.floor(i/grid.cols),c=i%grid.cols;
      for(const [dr,dc,falloff] of kernel) {
        const rr=r+dr,cc=c+dc;
        if(rr<0||rr>=grid.rows||cc<0||cc>=grid.cols) continue;
        const j=base+rr*grid.cols+cc, contribution=falloff*intensity[i];
        hazard[j]=1-(1-hazard[j])*(1-contribution);
      }
    }
    if(k===steps) break;
    const next=current.slice();
    for(let i=0;i<n;i++) if(current[i]===0) {
      let influence=0;
      for(const [j,w] of neighbors[i]) if(current[j]===1) influence+=w*intensity[j];
      heat[i]+=dt*cfg.fire.spread_per_s*SURFACE_FACTORS[grid.classes[i]]*influence;
      if(heat[i]>=1) { next[i]=1; intensity[i]=1; ends[i]=k+1+Math.ceil(cfg.fire.burn_s/dt); }
    }
    current=next;
  }
  return {states,hazard,n,steps,dt,horizon:cfg.horizon_s};
}

export function sampleField(field,cell,time) {
  if(!Number.isInteger(cell)||cell<0||cell>=field.n||!Number.isFinite(time)||time<0||time>field.horizon) throw new Error('Consulta fora do campo espaço-temporal');
  const k=Math.min(field.steps,Math.floor(time/field.dt));
  if(field.encoding==='changes'){
    const history=field.histories.get(cell);if(!history)return {state:0,hazard:0};
    let lo=0,hi=history.steps.length;while(lo<hi){const mid=(lo+hi)>>>1;if(history.steps[mid]<=k)lo=mid+1;else hi=mid;}
    return lo?{state:history.states[lo-1],hazard:history.hazards[lo-1]}:{state:0,hazard:0};
  }
  if(field.storage==='sparse')return {state:field.frames[k].states.get(cell)??0,hazard:field.frames[k].hazard.get(cell)??0};
  return {state:field.states[k*field.n+cell],hazard:field.hazard[k*field.n+cell]};
}

export function affectedCells(field,k){
 if(field.encoding==='changes')return (function*(){for(const [cell,h] of field.histories)if(h.steps[0]<=k){const value=sampleField(field,cell,k*field.dt);if(value.state||value.hazard)yield cell;}})();
 if(field.storage==='sparse')return field.frames[k].hazard.keys();
 const cells=[];for(let c=0;c<field.n;c++)if(field.hazard[k*field.n+c]||field.states[k*field.n+c])cells.push(c);return cells;
}

export function changedCells(field,k){return field.encoding==='changes'?(field.changes[k]??[]):null;}

/** Mesmas regras do autômato denso, mas apenas a fronteira influenciada é visitada. */
export function simulateSparse(grid,cfg,foci=[]){
 const {n,steps}=validateSimulation({...grid,storage:'sparse'},cfg),dt=cfg.dt_s,events=new Map();
 for(const f of foci){
  const strength=f.strength??1,burn=f.burn_s??cfg.fire.burn_s;
  if(!Number.isInteger(f.cell)||f.cell<0||f.cell>=n||!Number.isFinite(f.start)||f.start<0||f.start>cfg.horizon_s||!Number.isFinite(strength)||strength<=0||strength>1||!Number.isFinite(burn)||burn<=0)throw new Error('Foco inválido');
  const k=Math.ceil(f.start/dt);if(!events.has(k))events.set(k,[]);events.get(k).push({...f,strength,burn});
 }
 const states=new Map(),heat=new Map(),burning=new Map(),histories=new Map(),changes=[];
 let previousHazard=new Map(),previousStates=new Map();
 const reach=Math.ceil(cfg.fire.danger_radius_m/grid.cellSize),kernel=[];
 for(let dr=-Math.min(reach,grid.rows-1);dr<=Math.min(reach,grid.rows-1);dr++)for(let dc=-Math.min(reach,grid.cols-1);dc<=Math.min(reach,grid.cols-1);dc++){
  const d=Math.hypot(dr,dc)*grid.cellSize;
  if(d<=cfg.fire.danger_radius_m)kernel.push([dr,dc,d===0?1:Math.max(0,1-d/cfg.fire.danger_radius_m)]);
 }
 const neighbor=(cell,dr,dc)=>{
  const r=Math.floor(cell/grid.cols)+dr,c=cell%grid.cols+dc;
  return r>=0&&c>=0&&r<grid.rows&&c<grid.cols?r*grid.cols+c:null;
 };
 let stored=0;
 for(let k=0;k<=steps;k++){
  for(const [cell,b] of burning)if(k>=b.end){burning.delete(cell);states.set(cell,2);}
  for(const f of events.get(k)??[]){const previous=burning.get(f.cell);burning.set(f.cell,{end:Math.max(previous?.end??0,k+Math.ceil(f.burn/dt)),strength:Math.max(previous?.strength??0,f.strength)});states.set(f.cell,1);}
  const hazard=new Map();
  for(const [cell,s] of states)if(s===2)hazard.set(cell,Math.fround(cfg.fire.residual));
  // Ordem crescente reproduz a ordem numérica da implementação densa.
  const active=[...burning.keys()].sort((a,b)=>a-b);
  for(const cell of active)for(const [dr,dc,falloff] of kernel){
   const j=neighbor(cell,dr,dc);if(j===null)continue;
   const value=Math.fround(1-(1-(hazard.get(j)??0))*(1-falloff*burning.get(cell).strength));
   if(value>0||states.has(j))hazard.set(j,value);
  }
  const modified=[];
  for(const cell of new Set([...hazard.keys(),...previousHazard.keys(),...states.keys()])){
   const state=states.get(cell)??0,value=hazard.get(cell)??0;
   if(state===(previousStates.get(cell)??0)&&value===(previousHazard.get(cell)??0))continue;
   if(!histories.has(cell))histories.set(cell,[]);histories.get(cell).push(k,state,value);modified.push(cell);stored++;
  }
  // Orçamento conservador durante a construção; inclui índices e buffers temporários.
  const estimatedBytes=stored*40+histories.size*160;
  if(stored>cfg.limits.field_values||estimatedBytes>(cfg.limits.field_bytes??512*1024*1024))throw new Error(`Memória do histórico do incêndio excedida (${Math.ceil(estimatedBytes/1048576)} MB estimados, ${stored} mudanças). Simulação interrompida sem truncamento. Em Configurações, aumente Memória do incêndio ou reduza a duração; para grandes áreas, importe uma grade mais grossa.`);
  changes[k]=Uint32Array.from(modified);previousHazard=hazard;previousStates=new Map(states);
  if(k===steps)break;
  // Sem células acesas o estado fica constante até o próximo foco, sem cópias repetidas.
  if(!burning.size){const next=[...events.keys()].filter(t=>t>k).sort((a,b)=>a-b)[0];if(next===undefined)break;k=next-1;continue;}
  const frontier=new Set();
  for(const cell of active)for(let dr=-1;dr<=1;dr++)for(let dc=-1;dc<=1;dc++){
   if(!dr&&!dc)continue;const j=neighbor(cell,dr,dc);if(j!==null&&!states.has(j))frontier.add(j);
  }
  const ignitions=[];
  for(const cell of frontier){
   let influence=0;
   for(let dr=-1;dr<=1;dr++)for(let dc=-1;dc<=1;dc++){
    if(!dr&&!dc)continue;const j=neighbor(cell,dr,dc),b=burning.get(j);if(b)influence+=(1/Math.hypot(dr,dc))*b.strength;
   }
   const value=(heat.get(cell)??0)+dt*cfg.fire.spread_per_s*SURFACE_FACTORS[gridClass(grid,cell)]*influence;
   heat.set(cell,value);if(value>=1)ignitions.push(cell);
  }
  for(const cell of ignitions){states.set(cell,1);burning.set(cell,{end:k+1+Math.ceil(cfg.fire.burn_s/dt),strength:1});}
 }
 for(const [cell,values] of histories){const count=values.length/3,h={steps:new Uint32Array(count),states:new Uint8Array(count),hazards:new Float32Array(count)};for(let i=0;i<count;i++){h.steps[i]=values[i*3];h.states[i]=values[i*3+1];h.hazards[i]=values[i*3+2];}histories.set(cell,h);}
 return {storage:'sparse',encoding:'changes',histories,changes,n,steps,dt,horizon:cfg.horizon_s,storedValues:stored,packedBytes:stored*13,estimatedPeakBytes:stored*40+histories.size*160};
}
