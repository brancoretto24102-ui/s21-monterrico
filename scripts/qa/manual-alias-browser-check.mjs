import {service,pg} from './server.ts';
import {lastClosedMonth,serviceYear} from '../../lib/domain.ts';
import {chromium} from 'playwright-core';
import chrome from '@sparticuz/chromium';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {execFileSync} from 'node:child_process';

await service.statement("UPDATE publishers SET alias='',paternal_surname=surnames,maternal_surname=''").run();
assert((await service.rows('SELECT alias FROM publishers')).every(p=>p.alias===''));
const browser=await chromium.launch({headless:true,executablePath:await chrome.executablePath(),args:chrome.args});
const context=await browser.newContext({viewport:{width:1440,height:1000},serviceWorkers:'block',acceptDownloads:true});
await context.route('https://lexohsdrmgunjacocxtx.supabase.co/**',async route=>{
 const req=route.request(),url=new URL(req.url()),out=await fetch('http://127.0.0.1:4173'+url.pathname+url.search,{method:req.method(),headers:req.headers(),body:['GET','HEAD'].includes(req.method())?undefined:req.postData()});
 await route.fulfill({status:out.status,headers:Object.fromEntries(out.headers),body:Buffer.from(await out.arrayBuffer())});
});
const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>d.accept());
await page.goto('http://127.0.0.1:4173/s21-monterrico/');
await page.locator('input[autocomplete="username"]').fill('qa@example.test');await page.locator('input[autocomplete="current-password"]').fill('synthetic');
await page.getByRole('button',{name:'Ingresar',exact:true}).click();await page.getByText('Publicadores bajo seguimiento',{exact:true}).waitFor();
const year=serviceYear(lastClosedMonth());
const years=async()=>{await page.getByLabel(/^Año 1 de servicio/).selectOption(String(year-1));await page.getByLabel(/^Año 2 de servicio/).selectOption(String(year));};
await page.getByRole('button',{name:'Registros S-21',exact:true}).click();await years();
await page.getByLabel('Buscar publicadores para exportar',{exact:true}).fill('Zeta Carlos 001');
await page.getByRole('checkbox',{name:'Seleccionar Zeta Carlos 001',exact:true}).check();
await page.getByText(/Completa el apodo de Zeta Carlos 001/).waitFor();assert(await page.getByRole('button',{name:'Descargar PDF',exact:true}).isDisabled());
await page.getByRole('checkbox',{name:'Seleccionar Zeta Carlos 001',exact:true}).uncheck();
const cases=[{id:1,legal:'Zeta Carlos 001',alias:'Ensayo Uno',gender:'MASCULINO',deaf:true,suffix:' (Sordo)'},{id:2,legal:'Arias Eva 002',alias:'Ensayo Dos',gender:'FEMENINO',deaf:true,suffix:' (Sorda)'},{id:3,legal:'Cano Ana 003',alias:'Ensayo Tres',gender:'MASCULINO',deaf:false,suffix:''}];
const dialog=()=>page.getByRole('dialog');
for(const c of cases){
 await page.getByRole('button',{name:'Publicadores',exact:true}).click();await page.getByLabel('Buscar publicadores',{exact:true}).fill(c.legal);
 await page.locator('button.person').filter({hasText:c.legal}).first().click();await dialog().getByRole('button',{name:'Datos principales',exact:true}).click();
 await dialog().getByRole('button',{name:'Editar datos',exact:true}).click();
 assert.equal(await dialog().getByLabel(/^Apodo/).inputValue(),'');
 await dialog().getByText('Apodo pendiente: complétalo antes de exportar',{exact:true}).waitFor();
 await dialog().getByLabel(/^Apodo/).fill(c.alias);await dialog().getByLabel(/^Género/).selectOption(c.gender);
 await dialog().getByLabel(/^Sordo\(a\)/).setChecked(c.deaf);await dialog().getByText(c.alias+c.suffix,{exact:true}).waitFor();
 if(c.id===1){await page.setViewportSize({width:390,height:844});assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));await fs.mkdir(new URL('../../docs/evidence/',import.meta.url),{recursive:true});await page.screenshot({path:new URL('../../docs/evidence/manual-alias-mobile.png',import.meta.url).pathname,fullPage:true});await page.setViewportSize({width:1440,height:1000});}
 await dialog().getByRole('button',{name:'Guardar cambios',exact:true}).click();await dialog().getByRole('heading',{name:'Ficha del publicador',exact:true}).waitFor();await dialog().getByLabel('Cerrar ventana',{exact:true}).click();
 const stored=await service.one('SELECT * FROM publishers WHERE id=?',['synthetic-'+c.id]);assert.equal(stored.full_name,c.legal);assert.equal(stored.alias,c.alias);
}
await page.getByRole('button',{name:'Registros S-21',exact:true}).click();await years();
assert.equal(await page.getByRole('checkbox',{name:'Numerar archivos según orden familiar'}).isChecked(),false);
const downloads=[];
for(const c of cases){
 await page.getByLabel('Buscar publicadores para exportar',{exact:true}).fill(c.alias);await page.getByRole('checkbox',{name:'Seleccionar '+c.alias,exact:true}).check();
 const event=page.waitForEvent('download');await page.getByRole('button',{name:'Descargar PDF',exact:true}).click();const download=await event;
 const expected=c.alias+c.suffix;assert.equal(download.suggestedFilename(),expected+'.pdf');
 const text=execFileSync('pdftotext',[await download.path(),'-'],{encoding:'utf8'});assert(text.includes(expected));assert(!text.includes(c.legal),'The official name must not replace the manual record alias');
 if(!c.deaf)assert(!text.includes('(Sordo)')&&!text.includes('(Sorda)'));
 downloads.push(download.suggestedFilename());
 if(c.id===1){await page.getByLabel('Vista previa de '+c.alias,{exact:true}).click();await dialog().locator('iframe').waitFor();assert.equal(await dialog().getByRole('link',{name:'Descargar PDF',exact:true}).getAttribute('download'),expected+'.pdf');await dialog().getByLabel('Cerrar ventana',{exact:true}).click();}
 await page.getByRole('checkbox',{name:'Seleccionar '+c.alias,exact:true}).uncheck();
}
assert.deepEqual(errors,[]);
const result={browser:await browser.version(),checks:['All record aliases initially blank','Empty-alias export guard','Manual input independent of official names','PDF name equals filename for Sordo, Sorda and unmarked','Preview download uses the same alias and suffix','No default numbering prefix','Mobile form fits viewport'],downloads,errors};
await fs.writeFile(new URL('../../docs/evidence/manual-alias-browser-results.json',import.meta.url),JSON.stringify(result,null,2)+'\n');
console.log(JSON.stringify(result));await browser.close();await pg.close();process.exit(0);
