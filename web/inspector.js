import {exportOSM,parseOSM,elementFromOSM} from './core/osm.js';
export class GraphInspector{
 constructor(host,{onSave,onDelete,getData,getProjection}){
  Object.assign(this,{onSave,onDelete,getData,getProjection});
  this.panel=document.createElement('aside');this.panel.id='graph-inspector';this.panel.hidden=true;this.panel.setAttribute('aria-label','Inspetor do grafo');host.append(this.panel);
 }
 close(){this.panel.hidden=true;this.selection=null;}
 show(kind,entity){
  this.selection={kind,id:entity.id};this.panel.hidden=false;this.panel.replaceChildren();
  const header=document.createElement('div');header.className='inspector-header';const title=document.createElement('h3');title.textContent=kind==='node'?'Inspecionar vértice':'Inspecionar aresta';const close=document.createElement('button');close.textContent='Fechar';close.onclick=()=>this.close();header.append(title,close);this.panel.append(header);
  const summary=document.createElement('p');summary.className='hint';summary.textContent=`ID: ${entity.id}${kind==='edge'?` · ${entity.length.toFixed(2)} m · ${entity.u} → ${entity.v}`:''}`;this.panel.append(summary);
  const fields={};
  const input=(key,label,type,value,readonly=false)=>{const wrapper=document.createElement('label');wrapper.textContent=label;const element=document.createElement('input');element.id=`inspect-${key}`;element.type=type;element.step='any';if(type==='checkbox')element.checked=value;else element.value=value??'';element.readOnly=readonly;wrapper.append(element);this.panel.append(wrapper);fields[key]=element;return element;};
  if(kind==='node'){input('id','Identificador do vértice','text',entity.id);input('lat','Latitude','number',entity.lat);input('lon','Longitude','number',entity.lon);}
  else{
   input('u','Vértice inicial (u)','text',entity.u);input('v','Vértice final (v)','text',entity.v);input('speed','Fator de velocidade','number',entity.speedFactor);
   input('accessible','Acesso permitido','checkbox',entity.accessible!==false);input('blocked','Bloqueada','checkbox',!!entity.blocked);
   const label=document.createElement('label');label.textContent='Sentidos do segmento';const select=document.createElement('select');select.id='inspect-direction';for(const [value,text] of [['keep','Manter arestas existentes'],['forward','Somente u → v'],['reverse','Inverter para v → u'],['both','Nos dois sentidos']]){const option=document.createElement('option');option.value=value;option.textContent=text;select.append(option);}label.append(select);this.panel.append(label);fields.direction=select;
  }
  input('osm-id','Identificador OSM de origem','text',entity.osmId??entity.osmWayId??'');
  const tags=document.createElement('label');tags.textContent='Tags OSM (JSON)';const tagEditor=document.createElement('textarea');tagEditor.id='inspect-tags';tagEditor.rows=5;tagEditor.value=JSON.stringify(entity.tags??{},null,2);tags.append(tagEditor);this.panel.append(tags);
  const error=document.createElement('p');error.id='inspect-error';error.setAttribute('role','status');this.panel.append(error);
  const act=callback=>{try{callback();}catch(e){error.textContent=e.message;}};
  const button=(text,id,action,parent=this.panel)=>{const b=document.createElement('button');b.textContent=text;b.id=id;b.className='secondary';b.onclick=()=>act(action);parent.append(b);return b;};
  button('Salvar alterações','inspect-save',()=>{
   const patch=kind==='node'?{...entity,id:fields.id.value,lat:Number(fields.lat.value),lon:Number(fields.lon.value),osmId:fields['osm-id'].value}:{...entity,u:fields.u.value,v:fields.v.value,speedFactor:Number(fields.speed.value),accessible:fields.accessible.checked,blocked:fields.blocked.checked,osmWayId:fields['osm-id'].value};patch.tags=JSON.parse(tagEditor.value);
   this.onSave(kind,entity.id,patch,fields.direction?.value??'keep');
  });
  const advanced=(title,id,value)=>{const details=document.createElement('details'),summary=document.createElement('summary'),text=document.createElement('textarea');summary.textContent=title;text.id=id;text.rows=12;text.value=value;details.append(summary,text);this.panel.append(details);return {details,text};};
  const json=advanced('Todas as propriedades (JSON)','inspect-json',JSON.stringify(entity,null,2));
  button('Aplicar JSON','inspect-apply-json',()=>this.onSave(kind,entity.id,JSON.parse(json.text.value),fields.direction?.value??'keep'),json.details);
  const data=this.getData(),subset=kind==='node'?{nodes:[entity],edges:[]}:{nodes:data.nodes.filter(n=>n.id===entity.u||n.id===entity.v),edges:[entity]};
  const xml=advanced('Código OSM associado (XML)','inspect-osm',exportOSM(subset,{unproject:this.getProjection().forward}));
  button('Aplicar OSM','inspect-apply-osm',()=>{const change=elementFromOSM(parseOSM(xml.text.value),kind,entity,{project:this.getProjection().inverse});this.onSave(kind,entity.id,change.patch,change.direction);},xml.details);
  const note=document.createElement('p');note.className='hint';note.textContent='Comprimento e coordenadas métricas são recalculados a partir da geometria. Edições são locais; nenhuma alteração é enviada ao OpenStreetMap.';this.panel.append(note);
  button(kind==='node'?'Excluir vértice e incidências':'Excluir esta aresta','inspect-delete',()=>this.onDelete(kind,entity.id));
 }
}
