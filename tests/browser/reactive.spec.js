import {test,expect} from '@playwright/test';
import {readFileSync} from 'node:fs';
test.setTimeout(120000);
test.beforeEach(async({page})=>{await page.goto('/');await expect(page.locator('#status')).toContainText('Cenário pronto');});
async function exported(page){const done=page.waitForEvent('download');await page.locator('#export').click();const file=await done;return JSON.parse(readFileSync(await file.path(),'utf8'));}

test('bloqueio durante percurso preserva passado, registra recálculo e custos reais',async({page})=>{
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.locator('#calculate').click();await expect(page.locator('#status')).toContainText('concordam');
 const before=await exported(page),plan=before.results[0].plans[0],target=plan.transitions.at(-1).edgeId;
 await page.locator('#timeline').fill('40');
 const data=await page.evaluate(async()=>await (await fetch('./data/graph.json')).json());
 const index=data.edges.findIndex(e=>e.id===target),path=page.locator('.leaflet-roads-pane path').nth(index);
 await page.getByRole('button',{name:'Bloquear via ×',exact:true}).click();await path.scrollIntoViewIfNeeded();
 const point=await path.evaluate(el=>{const p=el.getPointAtLength(el.getTotalLength()/2),q=new DOMPoint(p.x,p.y).matrixTransform(el.getScreenCTM());return {clientX:q.x,clientY:q.y};});
 await path.dispatchEvent('click',point);await expect(page.locator('#status')).toContainText('percurso anterior foi preservado');
 const after=await exported(page);expect(after.blockEvents).toContainEqual({time:40,edgeId:target,blocked:true});
 expect(after.results[0].travel.filter(t=>t.end<=40)).toEqual(before.results[0].travel.filter(t=>t.end<=40));
 expect(after.results[0].plans.some(p=>p.at===40)).toBe(true);
 await expect(page.locator('#totals-body tr')).toHaveCount(2);expect(await page.locator('#history-body tr').count()).toBeGreaterThan(2);
 await page.locator('#touched-dijkstra').check();await page.locator('#touched-astar').check();await expect(page.locator('#exploration-info')).toContainText('arestas examinadas');
 await page.locator('#timeline').fill('80');await page.locator('.journey-history summary').click();
 await page.screenshot({path:'artifacts/local/ignis-reactive.png',fullPage:true});
 await page.locator('#view-3d').click();await expect(page.locator('#three-view canvas')).toBeVisible();
 await expect(page.locator('#three-view')).toHaveAttribute('data-navigation-lines',/^[1-9]\d*$/);
 await page.screenshot({path:'artifacts/local/ignis-reactive-3d.png',fullPage:true});
 expect(errors).toEqual([]);
});

test('linha do tempo não revela recálculos futuros e limites são ajustáveis',async({page})=>{
 await page.locator('#scenario').selectOption('multiple');await expect(page.locator('#status')).toContainText('Cenário pronto');
 await page.locator('#calculate').click();await expect(page.locator('#status')).toContainText('concordam');
 await expect(page.locator('#history-body tr')).toHaveCount(2);
 await page.locator('#timeline').fill('320');expect(await page.locator('#history-body tr').count()).toBeGreaterThan(2);
 await page.locator('#timeline').fill('0');await expect(page.locator('#history-body tr')).toHaveCount(2);
 await page.locator('#search-states').fill('1');await page.locator('#calculate').click();await expect(page.locator('#status')).toContainText('limite de busca');
 await page.locator('#search-states').fill('400000');await page.locator('#calculate').click();await expect(page.locator('#status')).toContainText('concordam');
});

test('Norte–Sul atravessa Igapó com Newton Navarro bloqueada e horizonte ampliado',async({page})=>{
 await page.locator('#bridge-example').click();await expect(page.locator('#status')).toContainText('concordam',{timeout:90000});
 const result=await exported(page);expect(result.config.horizon_s).toBe(10800);
 for(const r of result.results){expect(r.plans[0].distance).toBeGreaterThan(10000);expect(r.plans[0].time).toBeGreaterThan(600);expect(r.terminal).toBe('arrived');expect(r.arrival).toBeLessThan(10800);}
 expect(result.results[0].cost).toBeCloseTo(result.results[1].cost,6);
 await page.locator('#timeline').fill('7800');await expect(page.locator('#agent-status')).toHaveText('Destino alcançado');
 await page.locator('#touched-dijkstra').check();await page.screenshot({path:'artifacts/local/ignis-north-south.png',fullPage:true});
});

test('foco adicionado durante execução não retroage e mantém plano inicial e percurso',async({page})=>{
 await page.locator('#calculate').click();await expect(page.locator('#status')).toContainText('concordam');
 const before=await exported(page);await page.locator('#timeline').fill('20');
 await page.getByRole('button',{name:'Adicionar foco +',exact:true}).click();await page.locator('#map').click({position:{x:400,y:230}});
 await expect(page.locator('#status')).toContainText('percurso anterior foi preservado');
 const after=await exported(page);expect(after.foci[0].start).toBe(20);
 expect(after.results[0].travel.filter(t=>t.end<=20)).toEqual(before.results[0].travel.filter(t=>t.end<=20));
 expect(after.results[0].plans[0]).toEqual(before.results[0].plans[0]);expect(after.results[0].plans.some(p=>p.at===20&&p.reason==='Intervenção manual')).toBe(true);
});
