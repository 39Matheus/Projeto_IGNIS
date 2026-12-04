import {test,expect} from '@playwright/test';

test.beforeEach(async({page})=>{
 await page.goto('/');await expect(page.locator('#status')).toContainText('Cenário pronto');
});

test('rota real, comparação, animação, exportação e captura',async({page})=>{
 const errors=[];page.on('pageerror',error=>errors.push(error.message));
 await page.getByRole('button',{name:'Calcular rotas',exact:true}).click();
 await expect(page.locator('#status')).toContainText('concordam no custo ótimo');
 await expect(page.locator('#results-body tr')).toHaveCount(2);
 await page.getByRole('button',{name:'Reproduzir',exact:true}).click();
 await expect(page.locator('#time-label')).not.toHaveText('00:00');
 await page.getByRole('button',{name:'Pausar',exact:true}).click();
 const paused=await page.locator('#timeline').inputValue();
 await page.screenshot({path:'artifacts/local/ignis-desktop.png',fullPage:true});
 expect(await page.locator('#timeline').inputValue()).toBe(paused);
 const downloadPromise=page.waitForEvent('download');await page.getByRole('button',{name:'Exportar resultados'}).click();
 const download=await downloadPromise;expect(download.suggestedFilename()).toBe('ignis-resultados.json');
 expect(errors).toEqual([]);
});

test('múltiplos focos, linha do tempo, remoção e origem/destino',async({page})=>{
 await page.locator('#scenario').selectOption('multiple');
 await expect(page.locator('#status')).toContainText('Cenário pronto');
 await expect(page.locator('#focus-list li')).toHaveCount(2);
 await page.locator('#timeline').fill('320');await expect(page.locator('#time-label')).toHaveText('05:20');
 await page.screenshot({path:'artifacts/local/ignis-fire.png',fullPage:true});
 await page.getByRole('button',{name:'Remover foco 1',exact:true}).click();
 await expect(page.locator('#focus-list li')).toHaveCount(1);
 await expect(page.locator('#status')).toContainText('Cenário pronto');
 await page.getByRole('button',{name:'Limpar focos'}).click();
 await expect(page.locator('#status')).toContainText('0 foco(s)');
 await expect(page.locator('#focus-list li')).toHaveCount(0);
 await page.getByRole('button',{name:'Origem A',exact:true}).click();
 const before=await page.locator('#origin-name').textContent();
 await page.locator('#map').click({position:{x:400,y:230}});
 await expect(page.locator('#origin-name')).not.toHaveText(before);
});

test('custo de exposição e parâmetros inválidos não produzem rota silenciosa',async({page})=>{
 await page.locator('#criterion').selectOption('risk');
 await page.getByRole('button',{name:'Calcular rotas',exact:true}).click();
 await expect(page.locator('#status')).toContainText('concordam no custo ótimo');
 await expect(page.locator('#result-note')).toContainText('h = 0');
 const rows=page.locator('#results-body tr');
 expect(await rows.nth(0).locator('td').nth(5).textContent()).toBe(await rows.nth(1).locator('td').nth(5).textContent());
 await page.locator('.sidebar summary').click();await page.locator('#horizon').fill('601');
 await page.getByRole('button',{name:'Aplicar parâmetros'}).click();
 await expect(page.locator('#status')).toContainText('Horizonte deve ser múltiplo');
 await expect(page.getByRole('button',{name:'Reproduzir',exact:true})).toBeDisabled();
});

test('layout móvel e informação sobre limitações',async({page})=>{
 await page.setViewportSize({width:390,height:844});
 await page.getByRole('button',{name:'Sobre o modelo'}).click();
 await expect(page.getByRole('dialog')).toContainText('grade urbana independente');
 await page.getByRole('button',{name:'Fechar',exact:true}).click();
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth)).toBe(true);
 await page.screenshot({path:'artifacts/local/ignis-mobile.png',fullPage:true});
});

test('foco manual e bloqueio dirigido podem ser adicionados e removidos',async({page})=>{
 await page.locator('#map').click({position:{x:400,y:230}});
 await expect(page.locator('#focus-list li')).toHaveCount(1);
 await expect(page.locator('#status')).toContainText('Cenário pronto');
 await page.getByRole('button',{name:'Limpar focos'}).click();
 await expect(page.locator('#status')).toContainText('0 foco(s)');
 await page.getByRole('button',{name:'Bloquear via ×',exact:true}).click();
 const point=await page.locator('.leaflet-roads-pane path').first().evaluate(el=>{
  const p=el.getPointAtLength(el.getTotalLength()/2),screen=new DOMPoint(p.x,p.y).matrixTransform(el.getScreenCTM());
  return {x:screen.x,y:screen.y};
 });
 await page.mouse.click(point.x,point.y);
 await expect(page.locator('#clear-blocks')).toContainText('1 bloqueio(s)');
 await page.locator('#clear-blocks').click();await expect(page.locator('#clear-blocks')).toBeHidden();
});
