/** Autômato espacial puro: este módulo não importa ou recebe o grafo viário. */
export const SURFACE_FACTORS = [0.65, 1, 0.45, 0.12, 0];
export function validateSimulation(grid, cfg) {
  const n=grid.rows*grid.cols, steps=cfg.horizon_s/cfg.dt_s;
  for(const name of ['cells','steps','field_values']) if(!Number.isInteger(cfg.limits[name])||cfg.limits[name]<1)throw new Error('Limite de recursos inválido');
  if (!Number.isInteger(grid.rows)||!Number.isInteger(grid.cols)||grid.rows<=0||grid.cols<=0||!(grid.cellSize>0)||!Number.isFinite(grid.cellSize)||grid.classes.length!==n) throw new Error('Grade inválida');
  if (!Number.isFinite(cfg.dt_s)||cfg.dt_s<=0||!Number.isInteger(steps)||steps<1) throw new Error('Horizonte deve ser múltiplo positivo de Δt');
  if (n>cfg.limits.cells || steps>cfg.limits.steps || n*(steps+1)>cfg.limits.field_values) throw new Error('Limite configurável da simulação excedido');
  for(const value of grid.classes) if(!Number.isInteger(value)||value<0||value>=SURFACE_FACTORS.length) throw new Error('Classe de superfície inválida');
  const f=cfg.fire;
  if (![f.spread_per_s,f.burn_s,f.danger_radius_m,f.residual].every(Number.isFinite)||f.spread_per_s<0||f.burn_s<=0||f.danger_radius_m<0||f.residual<0||f.residual>1) throw new Error('Parâmetros de incêndio inválidos');
  return {n,steps};
}

export function simulate(grid, cfg, foci=[]) {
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
  return {state:field.states[k*field.n+cell],hazard:field.hazard[k*field.n+cell]};
}
