/** Interseções exatas com linhas da grade; equivalente ao preparador Python. */
const EPS=1e-7;
export function cellsAt(point,grid){
 const axis=(v,origin,count)=>{
  const q=(v-origin)/grid.cellSize,round=Math.round(q);
  if(q< -EPS/grid.cellSize||q>count+EPS/grid.cellSize)throw new Error('Geometria fora da grade');
  return (Math.abs(q-round)*grid.cellSize<=EPS?[round-1,round]:[Math.floor(q)]).filter(i=>i>=0&&i<count);
 };
 const cols=axis(point[0],grid.x0,grid.cols),rows=axis(point[1],grid.y0,grid.rows);
 return rows.flatMap(r=>cols.map(c=>r*grid.cols+c)).sort((a,b)=>a-b);
}
export function associateLine(coords,grid){
 const spans=[],events=[];let offset=0;
 for(let i=1;i<coords.length;i++){
  const a=coords[i-1],b=coords[i];cellsAt(a,grid);cellsAt(b,grid);
  const length=Math.hypot(b[0]-a[0],b[1]-a[1]);if(!length)continue;
  const cuts=[0,1];
  for(let axis=0;axis<2;axis++){
   const origin=axis===0?grid.x0:grid.y0,delta=b[axis]-a[axis];if(!delta)continue;
   const lo=Math.min(a[axis],b[axis]),hi=Math.max(a[axis],b[axis]);
   for(let line=Math.ceil((lo-origin)/grid.cellSize);line<=Math.floor((hi-origin)/grid.cellSize);line++){
    const t=(origin+line*grid.cellSize-a[axis])/delta;if(t>1e-12&&t<1-1e-12)cuts.push(t);
   }
  }
  cuts.sort((x,y)=>x-y);const clean=[cuts[0]];
  for(const t of cuts.slice(1)){if((t-clean.at(-1))*length>EPS)clean.push(t);else if(t===1)clean[clean.length-1]=1;}
  for(const t of clean){
   const event={s:offset+t*length,cells:cellsAt([a[0]+t*(b[0]-a[0]),a[1]+t*(b[1]-a[1])],grid)};
   if(events.length&&Math.abs(events.at(-1).s-event.s)<=EPS)events.at(-1).cells=[...new Set([...events.at(-1).cells,...event.cells])].sort((x,y)=>x-y);
   else events.push(event);
  }
  for(let j=1;j<clean.length;j++){
   const left=clean[j-1],right=clean[j],t=(left+right)/2,cells=cellsAt([a[0]+t*(b[0]-a[0]),a[1]+t*(b[1]-a[1])],grid);
   const span={s0:offset+left*length,s1:offset+right*length,cells};
   if(spans.length&&JSON.stringify(spans.at(-1).cells)===JSON.stringify(cells))spans.at(-1).s1=span.s1;else spans.push(span);
  }
  offset+=length;
 }
 if(offset<=0)throw new Error('Geometria sem comprimento');
 return {length:offset,spans,events};
}
export function emptyAssociations(grid){return {grid:Object.fromEntries(['x0','y0','rows','cols','cellSize','crs'].map(k=>[k,grid[k]])),nodes:{},edges:{}};}
