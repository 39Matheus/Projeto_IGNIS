import {defineConfig} from '@playwright/test';
export default defineConfig({
 testDir:'./tests/browser',timeout:45000,workers:1,
 use:{baseURL:'http://127.0.0.1:4173',viewport:{width:1440,height:1100},headless:true,
  ...(process.platform==='win32'?{channel:'msedge'}:{}),screenshot:'only-on-failure'},
 webServer:{command:'node scripts/serve.mjs',url:'http://127.0.0.1:4173',reuseExistingServer:!process.env.CI,timeout:10000},
 outputDir:'artifacts/local/browser'
});
