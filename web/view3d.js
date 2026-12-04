import * as THREE from 'three';
import {OrbitControls} from './vendor/three/OrbitControls.js';
import {mergeGeometries} from './vendor/three/BufferGeometryUtils.js';
import {affectedCells,sampleField} from './core/fire.js';
import {cellCorners} from './core/grid.js';

export const LAYERS=[['base','Base e limite municipal'],['landuse','Uso do solo OSM'],['buildings','Edificações OSM'],['grid','Grade de simulação'],['roads','Grafo viário'],['nodes','Nós do grafo'],['combustion','Combustão e histórico'],['hazard','Campo de perigo'],['route','Rota, focos e agente']];
const palette={0:0xd9dfda,1:0x86ad78,2:0xa8acad,3:0xb5afa4,4:0x8fb8cb};
function clear(group){for(const child of [...group.children]){group.remove(child);child.geometry?.dispose();if(Array.isArray(child.material))child.material.forEach(m=>m.dispose());else child.material?.dispose();}}

export class LayerViewer {
 constructor(container,{onPick=()=>{},onInfo=()=>{}}={}){
  this.container=container;this.onPick=onPick;this.onInfo=onInfo;this.groups={};this.plates={};this.gap=0;this.visible=true;this.lastStep=-1;this.lastField=null;
  this.scene=new THREE.Scene();this.scene.background=new THREE.Color(0xa3afa7);
  this.camera=new THREE.OrthographicCamera(-1,1,1,-1,.1,1000000);
  this.renderer=new THREE.WebGLRenderer({antialias:true,alpha:false});this.renderer.setPixelRatio(Math.min(devicePixelRatio,2));
  this.renderer.outputColorSpace=THREE.SRGBColorSpace;this.renderer.toneMapping=THREE.ACESFilmicToneMapping;this.renderer.toneMappingExposure=1;this.renderer.setClearColor(0xa3afa7);container.append(this.renderer.domElement);
  this.renderer.domElement.setAttribute('aria-label','Visualização 3D das camadas do IGNIS');
  this.controls=new OrbitControls(this.camera,this.renderer.domElement);this.controls.enableDamping=true;this.controls.maxPolarAngle=Math.PI*.49;
  this.scene.add(new THREE.HemisphereLight(0xffffff,0x65786a,2.6));const sun=new THREE.DirectionalLight(0xfff8e6,2.4);sun.position.set(-1000,3000,1800);this.scene.add(sun);
  for(const [key] of LAYERS){const group=new THREE.Group();this.groups[key]=group;this.scene.add(group);}
  this.dynamicCombustion=new THREE.Group();this.groups.combustion.add(this.dynamicCombustion);
  this.dynamicHazard=new THREE.Group();this.groups.hazard.add(this.dynamicHazard);
  this.pathGroup=new THREE.Group();this.focusGroup=new THREE.Group();this.groups.route.add(this.pathGroup,this.focusGroup);
  this.navigationGroup=new THREE.Group();this.groups.route.add(this.navigationGroup);
  this.agent=new THREE.Mesh(new THREE.SphereGeometry(4,12,8),new THREE.MeshStandardMaterial({color:0x145bb1}));this.agent.visible=false;this.groups.route.add(this.agent);
  this.raycaster=new THREE.Raycaster();this.pointer=new THREE.Vector2();
  let down=null;this.renderer.domElement.addEventListener('pointerdown',e=>{down=[e.clientX,e.clientY];});
  this.renderer.domElement.addEventListener('pointerup',e=>{if(down&&Math.hypot(e.clientX-down[0],e.clientY-down[1])<4)this.pick(e);down=null;});
  this.observer=new ResizeObserver(()=>this.resize());this.observer.observe(container);
  this.renderer.setAnimationLoop(()=>{if(this.visible){this.controls.update();this.renderer.render(this.scene,this.camera);}});
 }
 xy(p,y=0){return [p[0]-this.cx,y,-(p[1]-this.cy)];}
 shapes(geometry){
  const polys=geometry.type==='Polygon'?[geometry.coordinates]:geometry.coordinates;
  return polys.map(rings=>{
   const convert=ring=>ring.map(p=>new THREE.Vector2(p[0]-this.cx,p[1]-this.cy));
   const shape=new THREE.Shape(convert(rings[0]));for(const hole of rings.slice(1))shape.holes.push(new THREE.Path(convert(hole)));return shape;
  });
 }
 setData({graph,grid,buildings,landuse,boundary}){
  this.grid=grid;this.data=graph;this.cx=grid.x0+grid.cols*grid.cellSize/2;this.cy=grid.y0+grid.rows*grid.cellSize/2;
  this.width=grid.cols*grid.cellSize;this.depth=grid.rows*grid.cellSize;this.citySpan=Math.max(this.width,this.depth);this.buildingFeatures=buildings?.features??[];
  for(const key of ['base','landuse','buildings','grid','roads','nodes'])clear(this.groups[key]);
  for(const plate of Object.values(this.plates)){plate.parent?.remove(plate);plate.geometry.dispose();plate.material.dispose();}this.plates={};
  for(const [key] of LAYERS){
   const colors={base:0xd5d0b8,landuse:0xdce7d4,buildings:0xd5dcdf,grid:0xe3e7e2,roads:0xd8dddf,nodes:0xd8dddf,combustion:0xf0d4c6,hazard:0xf3e3ba,route:0xd9e5ee};
   const plate=new THREE.Mesh(new THREE.PlaneGeometry(this.width,this.depth),new THREE.MeshStandardMaterial({color:colors[key],transparent:true,opacity:key==='base'?1:.94,side:THREE.DoubleSide,depthWrite:true}));
   plate.rotation.x=-Math.PI/2;plate.position.y=-.2;plate.userData={kind:'plate',layer:key};this.groups[key].add(plate);this.plates[key]=plate;
  }
  if(boundary){
   const coords=boundary.type==='Polygon'?[boundary.coordinates]:boundary.coordinates,points=[];
   for(const polygon of coords)for(const ring of polygon)for(let i=1;i<ring.length;i++)points.push(...this.xy(ring[i-1],.6),...this.xy(ring[i],.6));
   this.groups.base.add(this.lines(points,0x4b7361));
  }
  this.makePolygons(landuse?.features??[],this.groups.landuse,false);this.makePolygons(this.buildingFeatures,this.groups.buildings,true);
  this.setNetwork(graph);
  const origin=graph.nodes.find(n=>n.id===graph.demo?.origin),destination=graph.nodes.find(n=>n.id===graph.demo?.destination);
  this.experiment=origin&&destination?{x:(origin.x+destination.x)/2-this.cx,z:-(origin.y+destination.y)/2+this.cy,span:Math.max(600,Math.hypot(origin.x-destination.x,origin.y-destination.y)*1.8)}:{x:0,z:0,span:this.citySpan};
  this.focus('experiment');this.lastStep=-1;this.lastField=null;this.lastFoci=null;
 }
 lines(points,color){const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.Float32BufferAttribute(points,3));return new THREE.LineSegments(geometry,new THREE.LineBasicMaterial({color,transparent:true,opacity:.9}));}
 makePolygons(features,group,extrude){
  const geometries=[],ranges=[];let triangles=0;
  for(const feature of features){
   const p=feature.properties;
   for(const shape of this.shapes(feature.geometry)){
    let geometry=extrude?new THREE.ExtrudeGeometry(shape,{depth:Math.max(.1,p.heightM-p.minHeightM),bevelEnabled:false,steps:1}):new THREE.ShapeGeometry(shape);
    geometry.rotateX(-Math.PI/2);geometry.translate(0,extrude?p.minHeightM:.5,0);
    if(geometry.index){const original=geometry;geometry=geometry.toNonIndexed();original.dispose();}
    if(!extrude){const c=new THREE.Color(palette[p.surfaceClass]??palette[0]),colors=new Float32Array(geometry.attributes.position.count*3);for(let i=0;i<colors.length;i+=3){colors[i]=c.r;colors[i+1]=c.g;colors[i+2]=c.b;}geometry.setAttribute('color',new THREE.BufferAttribute(colors,3));}
    const count=geometry.attributes.position.count/3;ranges.push({start:triangles,end:triangles+count,feature});triangles+=count;geometries.push(geometry);
   }
  }
  if(!geometries.length)return;
  const merged=mergeGeometries(geometries,false);geometries.forEach(g=>g.dispose());
  const mesh=new THREE.Mesh(merged,new THREE.MeshStandardMaterial({color:extrude?0x8b9697:0xffffff,vertexColors:!extrude,roughness:.9,side:THREE.DoubleSide}));
  mesh.userData={kind:extrude?'building':'landuse',ranges};group.add(mesh);
 }
 setNetwork(graph){
  this.data=graph;
  for(const key of ['roads','nodes']){
   const group=this.groups[key],keep=[this.plates[key],this.labels?.[key]].filter(Boolean);
   keep.forEach(child=>group.remove(child));clear(group);keep.forEach(child=>group.add(child));
  }
  const lines=[];for(const e of graph.edges)for(let i=1;i<e.xy.length;i++)lines.push(...this.xy(e.xy[i-1],1),...this.xy(e.xy[i],1));
  this.groups.roads.add(this.lines(lines,0x3c4c50));
  const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.Float32BufferAttribute(graph.nodes.flatMap(n=>this.xy([n.x,n.y],2)),3));
  const points=new THREE.Points(geometry,new THREE.PointsMaterial({color:0x266f81,size:3,sizeAttenuation:true}));points.userData.kind='nodes';this.groups.nodes.add(points);this.nodePoints=points;
  this.blockedLine=null;this.lastBlocked=null;this.lastRoute=null;this.explode(this.explosion??0);
 }
 makeGrid(){
  const group=this.groups.grid;
  for(const child of [...group.children])if(child!==this.plates.grid&&child!==this.labels?.grid){group.remove(child);child.geometry?.dispose();child.material?.dispose();}
  // Nível de detalhe visual; tamanho lógico das células não é alterado.
  const spacing=this.grid.cellSize*Math.max(1,Math.ceil(this.focusArea.span/(this.grid.cellSize*90)));
  const half=this.focusArea.span*.7,xlo=Math.max(-this.width/2,this.focusArea.x-half),xhi=Math.min(this.width/2,this.focusArea.x+half),zlo=Math.max(-this.depth/2,this.focusArea.z-half),zhi=Math.min(this.depth/2,this.focusArea.z+half);
  const points=[];for(let x=Math.ceil((xlo+this.width/2)/spacing)*spacing-this.width/2;x<=xhi;x+=spacing)points.push(x,.8,zlo,x,.8,zhi);
  for(let z=Math.ceil((zlo+this.depth/2)/spacing)*spacing-this.depth/2;z<=zhi;z+=spacing)points.push(xlo,.8,z,xhi,.8,z);
  group.add(this.lines(points,0x749688));this.container.dataset.gridDisplaySpacing=spacing;
 }
 focus(name){
  this.focusArea=name==='city'?{x:0,z:0,span:this.citySpan*1.12}:this.experiment;
  const {x,z,span}=this.focusArea,half=span*.65;
  this.renderer.clippingPlanes=[new THREE.Plane(new THREE.Vector3(1,0,0),-x+half),new THREE.Plane(new THREE.Vector3(-1,0,0),x+half),new THREE.Plane(new THREE.Vector3(0,0,1),-z+half),new THREE.Plane(new THREE.Vector3(0,0,-1),z+half)];
  for(const plate of Object.values(this.plates)){plate.geometry.dispose();plate.geometry=new THREE.PlaneGeometry(span*1.3,span*1.3);plate.position.set(x,-.2,z);}
  for(const label of Object.values(this.labels??{})){label.parent?.remove(label);label.material.map.dispose();label.material.dispose();}this.labels={};
  for(const [key,text] of LAYERS){
   const canvas=document.createElement('canvas');canvas.width=640;canvas.height=80;const ctx=canvas.getContext('2d');ctx.font='bold 30px sans-serif';ctx.textBaseline='middle';ctx.fillStyle='#173e32';ctx.fillText(text,8,40);
   const texture=new THREE.CanvasTexture(canvas),sprite=new THREE.Sprite(new THREE.SpriteMaterial({map:texture,transparent:true,depthTest:false}));sprite.scale.set(span*.55,span*.06875,1);sprite.position.set(x-half*.4,4,z+half*.88);this.groups[key].add(sprite);this.labels[key]=sprite;
  }
  this.makeGrid();this.explode(this.explosion??0);this.view(this.viewMode??'tilted');
 }
 explode(value){
  this.explosion=value;this.gap=value*(this.focusArea?.span??600)*.24;
  LAYERS.forEach(([key],i)=>{this.groups[key].position.y=this.gap*i;});
  for(const label of Object.values(this.labels??{}))label.visible=this.gap>0;
  this.showPlates(this.plateVisibility??true);
  if(this.focusArea)this.view(this.viewMode??'tilted');
 }
 showPlates(value){this.plateVisibility=value;for(const [key,plate] of Object.entries(this.plates))plate.visible=key==='base'||(value&&this.gap>0);}
 layer(key,value){this.groups[key].visible=value;}
 view(mode){
  if(!this.focusArea)return;this.viewMode=mode;const {x,z,span}=this.focusArea,mid=this.gap*4;
  this.controls.target.set(x+span*.12,mid,z);const scale=Math.max(span,span+this.gap*3);
  if(mode==='top'){this.camera.position.set(x,mid+scale*12,z+scale*.001);this.camera.up.set(0,0,-1);}
  else{this.camera.up.set(0,1,0);this.camera.position.set(x+span,mid+span*(this.gap>0?2.5:8),z+span*12);}
  const aspect=this.container.clientWidth/Math.max(1,this.container.clientHeight),height=Math.max(span*(mode==='top'?1.5:.65)+this.gap*8,span*1.95/aspect);
  this.camera.left=-height*aspect/2;this.camera.right=height*aspect/2;this.camera.top=height/2;this.camera.bottom=-height/2;this.camera.zoom=1;
  this.camera.near=Math.max(.1,span/10000);this.camera.far=Math.max(100000,span*50);this.camera.updateProjectionMatrix();this.controls.update();
 }
 instances(cells,field,time,target,mode){
  clear(target);if(!cells.length)return;
  const size=this.grid.cellSize,geometry=new THREE.BoxGeometry(size*.96,mode==='combustion'?1.8:.25,size*.96);
  const mesh=new THREE.InstancedMesh(geometry,new THREE.MeshStandardMaterial({color:0xffffff,transparent:true,opacity:mode==='combustion'?.82:.58,roughness:1}),cells.length);
  const dummy=new THREE.Object3D(),color=new THREE.Color();
  cells.forEach((cell,i)=>{
   const corners=cellCorners(this.grid,cell),value=sampleField(field,cell,time);
   dummy.position.set(...this.xy([(corners[0][0]+corners[2][0])/2,(corners[0][1]+corners[2][1])/2],2));dummy.updateMatrix();mesh.setMatrixAt(i,dummy.matrix);
   color.set(mode==='combustion'?(value.state===1?0xe66335:0x6b7474):0xf3bd45);if(mode==='hazard')color.lerp(new THREE.Color(0xe7522e),value.hazard);mesh.setColorAt(i,color);
  });mesh.instanceMatrix.needsUpdate=true;target.add(mesh);
 }
 setFrame(field,time,foci,route,agent,blocked){
  if(!this.grid||!field)return;const k=Math.min(field.steps,Math.floor(time/field.dt));
  if(k!==this.lastStep||field!==this.lastField){
   const cells=[...affectedCells(field,k)];this.instances(cells.filter(c=>sampleField(field,c,time).state>0),field,time,this.dynamicCombustion,'combustion');
   this.instances(cells.filter(c=>sampleField(field,c,time).hazard>0),field,time,this.dynamicHazard,'hazard');this.lastStep=k;this.lastField=field;
  }
  if(route!==this.lastRoute){
   clear(this.pathGroup);const edges=new Map(this.data.edges.map(e=>[e.id,e])),points=[];
   for(const t of route?.transitions??[]){const edge=edges.get(t.edgeId);if(edge)for(let i=1;i<edge.xy.length;i++)points.push(...this.xy(edge.xy[i-1],4),...this.xy(edge.xy[i],4));}
   if(points.length)this.pathGroup.add(this.lines(points,0x1259ab));this.lastRoute=route;
  }
  const key=foci.map(f=>`${f.cell}/${f.start}`).join('|');
  if(key!==this.lastFoci){clear(this.focusGroup);for(const f of foci){const p=cellCorners(this.grid,f.cell),marker=new THREE.Mesh(new THREE.ConeGeometry(4,13,8),new THREE.MeshStandardMaterial({color:0xdd582c}));marker.position.set(...this.xy([(p[0][0]+p[2][0])/2,(p[0][1]+p[2][1])/2],9));this.focusGroup.add(marker);}this.lastFoci=key;}
  this.agent.visible=!!agent;if(agent)this.agent.position.set(...this.xy(agent,5));
  const blockKey=[...(blocked??[])].sort().join('|');
  if(blockKey!==this.lastBlocked){
   if(this.blockedLine){this.groups.roads.remove(this.blockedLine);this.blockedLine.geometry.dispose();this.blockedLine.material.dispose();}
   const points=[];for(const e of this.data.edges)if(blocked.has(e.id))for(let i=1;i<e.xy.length;i++)points.push(...this.xy(e.xy[i-1],2),...this.xy(e.xy[i],2));
   this.blockedLine=this.lines(points,0xc4392a);this.groups.roads.add(this.blockedLine);this.lastBlocked=blockKey;
  }
 }
 setNavigation(overlays,agents){
  clear(this.navigationGroup);
  this.container.dataset.navigationLines=overlays.reduce((sum,overlay)=>sum+overlay.lines.length,0);
  overlays.forEach((overlay,index)=>{
   const points=[];for(const line of overlay.lines)for(let i=1;i<line.length;i++)points.push(...this.xy(line[i-1],5+index*.15),...this.xy(line[i],5+index*.15));
   if(!points.length)return;
   const mesh=this.lines(points,overlay.color);
   if(overlay.dash){mesh.material.dispose();mesh.material=new THREE.LineDashedMaterial({color:overlay.color,dashSize:overlay.kind==='initial'?5:1,gapSize:4});mesh.computeLineDistances();}
   if(overlay.kind==='touched'){mesh.material.transparent=true;mesh.material.opacity=.4;}
   this.navigationGroup.add(mesh);
  });
  for(const agent of agents){const marker=new THREE.Mesh(new THREE.SphereGeometry(4,10,8),new THREE.MeshStandardMaterial({color:agent.color}));marker.position.set(...this.xy(agent.point,7));this.navigationGroup.add(marker);}
 }
 pick(event){
  const rect=this.renderer.domElement.getBoundingClientRect();this.pointer.set((event.clientX-rect.left)/rect.width*2-1,-(event.clientY-rect.top)/rect.height*2+1);this.raycaster.setFromCamera(this.pointer,this.camera);
  this.raycaster.params.Points.threshold=Math.max(2,(this.focusArea?.span??600)/250);
  if(this.groups.nodes.visible){const hit=this.raycaster.intersectObject(this.nodePoints)[0];if(hit){const node=this.data.nodes[hit.index];this.onPick({point:[node.x,node.y],nodeId:node.id});return;}}
  const targets=Object.values(this.groups).filter(g=>g.visible),hits=this.raycaster.intersectObjects(targets,true);
  const hit=hits.find(h=>h.object.userData.kind==='building')??hits.find(h=>h.object.isMesh&&!h.object.isInstancedMesh&&h.object.userData.layer==='base');
  if(!hit)return;
  if(hit.object.userData.kind==='building'){
   const item=hit.object.userData.ranges.find(r=>hit.faceIndex>=r.start&&hit.faceIndex<r.end),p=item?.feature.properties;
   if(p)this.onInfo(`${p.name??'Edificação OSM'} · ${p.heightM.toFixed(1)} m · ${p.heightSource} · OSM ${p.osm_id??''}`);
  }
  this.onPick({point:[hit.point.x+this.cx,-hit.point.z+this.cy]});
 }
 resize(){const w=this.container.clientWidth,h=this.container.clientHeight;if(w&&h){this.renderer.setSize(w,h,false);if(this.focusArea)this.view(this.viewMode??'tilted');}}
 destroy(){this.observer.disconnect();this.renderer.setAnimationLoop(null);this.controls.dispose();for(const group of Object.values(this.groups))clear(group);this.renderer.dispose();this.renderer.domElement.remove();}
}
