import {lastClosedMonth,serviceYear} from '../../lib/domain.ts';
await import('./server.ts');
import {chromium} from 'playwright-core';
import chrome from '@sparticuz/chromium';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const JSZip=require('jszip');
const {PDFDocument}=require('pdf-lib');
const browser=await chromium.launch({headless:true,executablePath:await chrome.executablePath(),args:chrome.args});
const evidence=new URL('../../docs/evidence/',import.meta.url);
await fs.mkdir(evidence,{recursive:true});
const context=await browser.newContext({viewport:{width:1440,height:1000},serviceWorkers:'block',acceptDownloads:true});
await context.route('https://lexohsdrmgunjacocxtx.supabase.co/**',async route=>{
 const request=route.request(),url=new URL(request.url());
 const response=await fetch('http://127.0.0.1:4173'+url.pathname+url.search,{
  method:request.method(),headers:request.headers(),body:['GET','HEAD'].includes(request.method())?undefined:request.postData()
 });
 await route.fulfill({response:undefined,status:response.status,headers:Object.fromEntries(response.headers),body:Buffer.from(await response.arrayBuffer())});
});
const page=await context.newPage(),errors=[];
page.on('pageerror',error=>errors.push(error.message));
page.on('dialog',dialog=>dialog.accept());
await page.goto('http://127.0.0.1:4173/s21-monterrico/');
await page.locator('input[autocomplete="username"]').fill('qa@example.test');
await page.locator('input[autocomplete="current-password"]').fill('synthetic-only');
await page.getByRole('button',{name:'Ingresar',exact:true}).click();
await page.getByText('Publicadores bajo seguimiento',{exact:true}).waitFor();
await page.getByRole('button',{name:'Familias',exact:true}).click();
await page.getByRole('heading',{name:'Gestión de familias',exact:true}).waitFor();
await page.getByRole('button',{name:'Nueva familia',exact:true}).click();
await page.getByLabel('Nombre de la familia',{exact:true}).fill('Familia sintética Zeta');
await page.getByLabel('Vigente desde',{exact:true}).fill(lastClosedMonth()+'-01');
await page.getByLabel('Fuente de la vigencia histórica',{exact:true}).fill('Evidencia sintética para QA');
await page.getByLabel('Observaciones',{exact:true}).fill('Datos ficticios de validación');
async function member(alias,role){
 if(role==='father'||role==='mother'){
  await page.getByRole('combobox',{name:role==='father'?'Padre':'Madre',exact:true}).fill(alias);
  await page.getByRole('option',{name:alias,exact:true}).click();
  return;
 }
 await page.getByLabel('Rol para agregar hijos(as)',{exact:true}).selectOption(role);
 await page.getByLabel('Buscar hijos(as)',{exact:true}).fill(alias);
 await page.getByRole('checkbox',{name:new RegExp('^'+alias)}).check();
}

await member('Zeta Carlos 001','father');
await member('Arias Eva 002','mother');
await member('Cano Ana 003','daughter');
await member('Cano Diego 004','son');
await page.getByRole('button',{name:'Guardar familia',exact:true}).click();
await page.getByRole('cell',{name:'Familia sintética Zeta',exact:true}).waitFor();
await page.screenshot({path:new URL('families-desktop.png',evidence).pathname,fullPage:true});
await page.getByRole('button',{name:'Consultar / editar',exact:true}).click();
await page.getByLabel('Nombre de la familia',{exact:true}).fill('Edición pendiente de prueba');
await page.getByRole('button',{name:'Actualizar datos',exact:true}).click();
assert.equal(await page.getByLabel('Nombre de la familia',{exact:true}).inputValue(),'Edición pendiente de prueba');
page.removeAllListeners('dialog');
page.once('dialog',dialog=>dialog.dismiss());
await page.getByRole('button',{name:'Dashboard',exact:true}).click();
assert.equal(await page.getByLabel('Nombre de la familia',{exact:true}).inputValue(),'Edición pendiente de prueba');
await page.getByRole('button',{name:'Cancelar',exact:true}).click();
page.on('dialog',dialog=>dialog.accept());
await page.getByRole('button',{name:'Historial',exact:true}).click();
await page.getByText('Historial de Familia sintética Zeta',{exact:true}).waitFor();
await page.getByRole('button',{name:'Registros S-21',exact:true}).click();
await page.getByLabel(/^Año 1 de servicio/).selectOption(String(serviceYear(lastClosedMonth())-1));
await page.getByLabel(/^Año 2 de servicio/).selectOption(String(serviceYear(lastClosedMonth())));
for(const alias of ['Zeta Carlos 001','Arias Eva 002','Cano Ana 003','Cano Diego 004']){
 await page.getByRole('checkbox',{name:'Seleccionar '+alias,exact:true}).check();
}
assert.equal(await page.getByRole('checkbox',{name:'Numerar archivos según orden familiar'}).isChecked(),false);
await page.getByRole('checkbox',{name:'Numerar archivos según orden familiar'}).check();
await page.getByText('Vista previa del orden de los archivos',{exact:true}).click();
const paths=await page.locator('.export-settings details li').allTextContents();
assert.deepEqual(paths,[
 'Grupo 1/001 - Zeta Carlos 001.pdf','Grupo 1/002 - Arias Eva 002.pdf',
 'Grupo 1/003 - Cano Ana 003.pdf','Grupo 1/004 - Cano Diego 004.pdf'
]);
assert.equal(await page.getByRole('checkbox',{name:'Numerar archivos según orden familiar'}).isChecked(),true);
await page.screenshot({path:new URL('export-family-order.png',evidence).pathname,fullPage:true});
const downloadEvent=page.waitForEvent('download');
await page.getByRole('button',{name:'Generar y descargar ZIP',exact:true}).click();
const download=await downloadEvent;
const file=await fs.readFile(await download.path()),zip=await JSZip.loadAsync(file);
const names=Object.keys(zip.files).filter(f=>f.endsWith('.pdf'));
assert.deepEqual(names,paths);
for(const name of names){
 const doc=await PDFDocument.load(await zip.file(name).async('uint8array'));
 assert.equal(doc.getPageCount(),1);
 assert(Math.abs(doc.getPage(0).getWidth()-595.2)<.01);
 assert(Math.abs(doc.getPage(0).getHeight()-841.9)<.01);
}
const index=await zip.file('LEEME.txt').async('string');
assert(paths.every(path=>index.includes(path)));
await page.getByRole('checkbox',{name:'Numerar archivos según orden familiar'}).uncheck();
const plainEvent=page.waitForEvent('download');
await page.getByRole('button',{name:'Generar y descargar ZIP',exact:true}).click();
const plain=await plainEvent;
const plainZip=await JSZip.loadAsync(await fs.readFile(await plain.path()));
assert(Object.keys(plainZip.files).includes('Grupo 1/Zeta Carlos 001.pdf'));
await page.getByRole('button',{name:'Publicadores',exact:true}).click();
await page.getByRole('button',{name:'Nuevo publicador',exact:true}).waitFor();
await page.getByLabel('Buscar publicadores',{exact:true}).fill('Zeta Carlos 001');
await page.locator('button.person').filter({hasText:'Zeta Carlos 001'}).first().click();
await page.getByRole('button',{name:'Datos principales',exact:true}).click();
await page.getByText('Información familiar',{exact:true}).waitFor();
await page.getByText('Familia sintética Zeta · Padre',{exact:true}).waitFor();
await page.getByLabel('Cerrar ventana',{exact:true}).click();
await page.getByRole('button',{name:'Familias',exact:true}).click();
await page.getByRole('cell',{name:'Familia sintética Zeta',exact:true}).waitFor();
await page.setViewportSize({width:390,height:844});
await page.waitForFunction(()=>document.querySelector('.sidebar').getBoundingClientRect().right<=1);
await page.screenshot({path:new URL('families-mobile.png',evidence).pathname,fullPage:true});
const fits=await page.evaluate(()=>({viewport:innerWidth,width:document.documentElement.scrollWidth}));
assert.equal(fits.width<=fits.viewport+1,true,JSON.stringify(fits));
assert.deepEqual(errors,[]);
const result={browser:await browser.version(),checks:['Create complete family','Historical source','Search by alias','Family history','Group-first family order','Default numbering','ZIP matches preview','A4 PDFs','Traditional filenames','Publisher family integration','Mobile width','Unsaved family edit confirmation','Manual refresh preserves family edit'],pdfs:names.length,errors};
await fs.writeFile(new URL('browser-results.json',evidence),JSON.stringify(result,null,2)+'\n');
console.log(JSON.stringify(result));
await browser.close();
process.exit(0);
