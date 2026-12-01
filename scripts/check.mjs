/** Critérios em sequência: falhar interrompe antes de validar o próximo módulo. */
import {spawnSync} from 'node:child_process';
import {writeFileSync,mkdirSync} from 'node:fs';
const gates=[
 ['1. Dados geográficos','uv',['run','pytest','tests/python/test_data.py','-q']],
 ['2. Grafo e algoritmos','node',['--test','tests/js/algorithms.test.js']],
 ['3. Grade espacial','uv',['run','pytest','tests/python/test_grid.py','-q']],
 ['3. Simulação espacial','node',['--test','tests/js/fire.test.js']],
 ['4. Associação espacial','uv',['run','pytest','tests/python/test_association.py','-q']],
 ['5. Roteamento temporal','node',['--test','tests/js/temporal.test.js']],
 ['6. Relógio e integração real','node',['--test','tests/js/clock.test.js','tests/js/integration.test.js']]
];
if(process.argv.includes('--browser'))gates.push(['6. Interface no navegador','node',['node_modules/@playwright/test/cli.js','test']]);
const report={generatedAt:new Date().toISOString(),gates:[]};mkdirSync('artifacts',{recursive:true});
for(const [module,command,args] of gates) {
 console.log(`\n${module}`);
 const start=performance.now(),r=spawnSync(command,args,{stdio:'inherit',shell:false});
 report.gates.push({module,passed:r.status===0,durationMs:performance.now()-start,error:r.error?.message});
 writeFileSync('artifacts/acceptance.json',JSON.stringify(report,null,2));
 if(r.status!==0){console.error(`Interrompido no módulo: ${module}`);process.exit(1);}
}
console.log('\nTodos os critérios executados foram atendidos.');
