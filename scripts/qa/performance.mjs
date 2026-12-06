await import('./server.ts');
import {chromium} from 'playwright-core';
import chrome from '@sparticuz/chromium';
import fs from 'node:fs/promises';
import {performance} from 'node:perf_hooks';
const browser=await chromium.launch({headless:true,executablePath:await chrome.executablePath(),args:chrome.args});
const observations=[];
async function trial(version,mobile,run) {
 const port=version==='old'?4174:4173;
 const context=await browser.newContext({viewport:mobile?{width:390,height:844}:{width:1440,height:1000},serviceWorkers:'block'});
 await context.route('https://lexohsdrmgunjacocxtx.supabase.co/**',async route=>{
  const req=route.request(),url=new URL(req.url());
  const out=await fetch('http://127.0.0.1:'+port+url.pathname+url.search,{method:req.method(),headers:req.headers(),body:['GET','HEAD'].includes(req.method())?undefined:req.postData()});
  await route.fulfill({status:out.status,headers:Object.fromEntries(out.headers),body:Buffer.from(await out.arrayBuffer())});
 });
 const page=await context.newPage(),errors=[];
 await page.addInitScript(()=>{
  window.qaTimes={};
  let nav;
  const update=()=>{
   if(!window.qaTimes.loginReady&&document.querySelector('input[autocomplete="username"]'))window.qaTimes.loginReady=performance.now();
   if(!window.qaTimes.firstUseful&&document.querySelector('.metrics-grid .metric'))window.qaTimes.firstUseful=performance.now();
   if(nav&&document.querySelector(nav.selector)){window.qaTimes[nav.metric]=performance.now()-nav.started;nav=undefined;}
  };
  document.addEventListener('submit',()=>{window.qaTimes.submitted=performance.now();},true);
  document.addEventListener('click',e=>{
   const button=e.target.closest?.('.nav-item');
   if(button?.textContent==='Publicadores')nav={selector:'.publisher-history-bar',metric:'publishers',started:performance.now()};
   if(button?.textContent==='Dashboard')nav={selector:'.metrics-grid .metric',metric:'dashboard',started:performance.now()};
  },true);
  document.addEventListener('DOMContentLoaded',()=>{new MutationObserver(update).observe(document.body,{childList:true,subtree:true});update();},{once:true});
 });
 page.on('pageerror',e=>errors.push(e.message));
 if(mobile){const cdp=await context.newCDPSession(page);await cdp.send('Emulation.setCPUThrottlingRate',{rate:4});}
 const started=performance.now();
 await page.goto('http://127.0.0.1:'+port+'/s21-monterrico/');
 await page.locator('input[autocomplete="username"]').waitFor();
 const loginReady=performance.now()-started;
 const initialJs=null;
 await page.locator('input[autocomplete="username"]').fill('qa@example.test');
 await page.locator('input[autocomplete="current-password"]').fill('synthetic');
 const authenticated=performance.now();
 await page.getByRole('button',{name:'Ingresar',exact:true}).click();
 await page.getByText(version==='old'?'Personas bajo seguimiento':'Publicadores bajo seguimiento',{exact:true}).waitFor();
 const times=await page.evaluate(()=>window.qaTimes);
 const dashboardAfterLogin=times.firstUseful-times.submitted,firstUseful=times.firstUseful;
 await page.waitForFunction(()=>document.querySelectorAll('.recharts-wrapper').length===3);
 const heap=await page.evaluate(()=>performance.memory?.usedJSHeapSize??null);
 async function navigate(name,selector) {
  if(mobile)await page.getByLabel('Abrir menú',{exact:true}).click();
  const start=performance.now();
  await page.getByRole('button',{name,exact:true}).click();
  await page.locator(selector).first().waitFor();
  return await page.evaluate(name=>window.qaTimes[name==='Publicadores'?'publishers':'dashboard'],name);
 }
 const publishers=await navigate('Publicadores','.publisher-history-bar');
 // Wait for the preceding background load to settle in both versions before comparing return navigation.
 await page.waitForTimeout(200);
 const dashboard=await navigate('Dashboard','.metrics-grid .metric');
 const requests=await page.evaluate(()=>performance.getEntriesByType('resource').filter(r=>r.name.includes('/functions/v1/s21-api/state')).length);
 observations.push({version,mobile,run,loginReady,initialJs,dashboardAfterLogin,firstUseful,publishers,dashboard,requests,heap,errors});
 await context.close();
}
for(const mobile of [false,true]){
 for(let run=0;run<5;run++){
  for(const version of run%2?['new','old']:['old','new'])await trial(version,mobile,run);
 }
}
const percentile=(values,p)=>values.slice().sort((a,b)=>a-b)[Math.min(values.length-1,Math.ceil(values.length*p)-1)];
const summary=[];
for(const mobile of [false,true]){
 for(const version of ['old','new']){
  const samples=observations.filter(o=>o.version===version&&o.mobile===mobile&&o.run>0);
  const row={version,mobile,runs:samples.length};
  for(const metric of ['loginReady','dashboardAfterLogin','firstUseful','publishers','dashboard','requests','heap']){
   const values=samples.map(s=>s[metric]);
   row[metric]={median:percentile(values,.5),p95:percentile(values,.95)};
  }
  summary.push(row);
 }
}
const stats=await (await fetch('http://127.0.0.1:4173/qa/stats')).json();
const api=[];
for(const version of ['old','new']){
 const rows=stats.filter(r=>r.version===version&&r.path==='state').slice(1);
 api.push({version,runs:rows.length,medianMs:percentile(rows.map(r=>r.ms),.5),p95Ms:percentile(rows.map(r=>r.ms),.95),medianBytes:percentile(rows.map(r=>r.bytes),.5),medianQueries:percentile(rows.map(r=>r.queries),.5)});
}
const output={method:{browser:await browser.version(),desktopViewport:[1440,1000],mobileViewport:[390,844],mobileCpuRate:4,network:'loopback sin demora añadida',database:'PostgreSQL PGlite con datos ficticios, 133 publicadores y 3591 informes',auth:'respuesta de autenticación simulada',readiness:'MutationObserver del DOM, navegación después de cargar los tres gráficos',repetitions:4,warmup:1},summary,api,observations};
await fs.writeFile(new URL('../../docs/evidence/v21-performance.json',import.meta.url),JSON.stringify(output,null,2)+'\n');
console.log(JSON.stringify({summary,api,errors:observations.flatMap(o=>o.errors)}));
await browser.close();
process.exit(0);
