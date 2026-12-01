/** Focos de demonstração são posições no espaço urbano, independentes de nós. */
export function demoFoci(config,grid,name) {
  if(name==='none')return [];
  if(config.demonstrations.crs!==grid.crs)throw new Error('Reconfigure os exemplos para o CRS da nova região');
  return (config.demonstrations[name]??[]).map(f=>{
    const col=Math.floor((f.x-grid.x0)/grid.cellSize),row=Math.floor((f.y-grid.y0)/grid.cellSize);
    if(col<0||row<0||col>=grid.cols||row>=grid.rows)throw new Error('Foco de exemplo fora da nova região; ajuste demonstrations na configuração');
    return {cell:row*grid.cols+col,start:f.start,strength:f.strength};
  });
}
