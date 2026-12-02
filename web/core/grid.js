/** Coordenadas implícitas: não é preciso materializar milhões de vértices. */
export function gridClass(grid,cell){return grid.classes?.[cell]??grid.classOverrides?.[cell]??0;}
export function cellCorners(grid,cell){
 const row=Math.floor(cell/grid.cols),col=cell%grid.cols,x=grid.x0+col*grid.cellSize,y=grid.y0+row*grid.cellSize,d=grid.cellSize;
 return [[x,y],[x+d,y],[x+d,y+d],[x,y+d]];
}
export function gridCell(grid,x,y){
 const c=Math.floor((x-grid.x0)/grid.cellSize),r=Math.floor((y-grid.y0)/grid.cellSize);
 return c>=0&&c<grid.cols&&r>=0&&r<grid.rows?r*grid.cols+c:null;
}
