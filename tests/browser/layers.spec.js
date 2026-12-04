import {test,expect} from '@playwright/test';
test.setTimeout(120000);
test.beforeEach(async({page})=>{await page.goto('/');await expect(page.locator('#status')).toContainText('Cenário pronto');});

test('camadas 3D, edifícios reais, separação e relógio compartilhado',async({page})=>{
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.locator('#scenario').selectOption('multiple');await expect(page.locator('#status')).toContainText('Cenário pronto');
 await page.locator('#calculate').click();await expect(page.locator('#status')).toContainText('concordam');
 await page.getByRole('button',{name:'Camadas 3D',exact:true}).click();
 await expect(page.locator('#layer-buildings')).toBeVisible();await expect(page.locator('#view-note')).toContainText('edifícios OSM');
 await expect(page.locator('#three-view canvas')).toBeVisible();
 await page.locator('#timeline').fill('320');await expect(page.locator('#time-label')).toHaveText('05:20');
 await page.locator('#layer-gap').fill('60');
 await page.locator('#layer-plates').uncheck();await page.locator('#layer-plates').check();
 await page.locator('#layer-buildings').uncheck();await page.locator('#layer-buildings').check();
 await page.screenshot({path:'artifacts/local/ignis-3d-layers.png',fullPage:true});
 await page.locator('#view-top').click();await page.locator('#view-tilted').click();
 await page.locator('#view-2d').click();await expect(page.locator('#time-label')).toHaveText('05:20');
 expect(errors).toEqual([]);
});

test('editor divide arestas, desfaz e remove origem em cascata',async({page})=>{
 const initial=await page.locator('#network-stats').textContent();
 await page.getByRole('button',{name:'Adicionar nó',exact:true}).click();
 const point=await page.locator('.leaflet-roads-pane path').first().evaluate(el=>{const p=el.getPointAtLength(el.getTotalLength()/2),q=new DOMPoint(p.x,p.y).matrixTransform(el.getScreenCTM());return {x:q.x,y:q.y};});
 await page.mouse.click(point.x,point.y);await expect(page.locator('#edit-info')).toContainText('dividida');
 await expect(page.locator('#network-stats')).not.toHaveText(initial);
 await page.locator('#calculate').click();await expect(page.locator('#status')).toContainText('concordam');
 await page.getByRole('button',{name:'Desfazer',exact:true}).click();await expect(page.locator('#network-stats')).toHaveText(initial);
 await page.getByRole('button',{name:'Remover nó',exact:true}).click();
 await page.locator('.map-marker').filter({hasText:/^A$/}).click();
 await expect(page.locator('#edit-info')).toContainText('incidente');await expect(page.locator('#origin-name')).toHaveText('Selecionar nó');
 await page.locator('#calculate').click();await expect(page.locator('#status')).toContainText('Selecione origem');
 await page.locator('#undo-edit').click();await expect(page.locator('#network-stats')).toHaveText(initial);
});

test('Natal inteira carrega grade municipal e mantém simulação esparsa',async({page})=>{
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.locator('#dataset').selectOption('city');await expect(page.locator('#status')).toContainText('Cenário pronto',{timeout:90000});
 await expect(page.locator('#network-stats')).toContainText('27.301');await expect(page.locator('#grid-info')).toContainText('4.255.370');
 await expect(page.locator('#grid-info')).toContainText('esparso');
 await page.locator('#scenario').selectOption('multiple');await expect(page.locator('#status')).toContainText('2 foco(s)',{timeout:90000});
 await page.locator('#calculate').click();await expect(page.locator('#results-body tr')).toHaveCount(2,{timeout:90000});
 await expect(page.locator('#status')).toContainText('concordam');
 await page.getByRole('button',{name:'Camadas 3D',exact:true}).click();
 await expect(page.locator('#view-note')).toContainText('13022 edifícios',{timeout:90000});
 await page.locator('#timeline').fill('320');
 await page.screenshot({path:'artifacts/local/ignis-city-3d.png',fullPage:true});
 await page.locator('#focus-city').click();await page.screenshot({path:'artifacts/local/ignis-city-overview.png',fullPage:true});
 expect(errors).toEqual([]);
});
