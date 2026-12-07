import assert from 'node:assert/strict';
import {PDFDocument,StandardFonts} from 'pdf-lib';
import JSZip from 'jszip';
import {readFileSync,writeFileSync,mkdirSync,mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';
import {renderS21Document} from '../lib/s21-document.ts';
import {assembleS21Export} from '../lib/s21-export.ts';
import {buildExportPlan,selectedExportYears,validateExportYears} from '../lib/export-plan.ts';
import {exportYears} from '../supabase/functions/s21-api/export-years.ts';
import {type Row} from '../lib/domain.ts';

const first=2026,second=2027,cutoff='2026-11-30';
const person=(n:number,status='ACTIVO')=>({id:`synthetic-${n}`,code:`TEST-${n}`,alias:`Prueba ${n}`,gender:'MASCULINO',deaf:n===1,status,group_id:'G1',preaching_type_id:'PR'});
const people=Array.from({length:100},(_,i)=>person(i+1));
const report=(year:number,extra:Row={})=>({id:`r-${year}`,publisher_id:people[0].id,month:`${year}-01`,participation:'SI',state:'submitted',quality:'[]',counts_hours:1,hours:year===first?11:22,courses:0,comment:year===first?'SOLO-PRIMER-PERIODO':'SOLO-SEGUNDO-PERIODO',type_id:'PR',...extra});
const data={publishers:people,histories:[],groups:[{id:'G1',name:'Grupo 1'}],types:[],catalogs:[],issues:[],reports:[report(first),report(second,{month:'2026-10'}),report(first,{id:'draft',month:'2026-02',state:'draft',comment:'BORRADOR-EXCLUIDO'}),report(second,{id:'future',month:'2026-12',comment:'FUTURO-EXCLUIDO'})]};
assert.deepEqual(selectedExportYears(first),[first]);assert.deepEqual(selectedExportYears(first,0),[first]);assert.deepEqual(selectedExportYears(first,second),[first,second]);assert(validateExportYears([0]));
for(const invalid of [[],[first,first],[first,second,2028],null,'2026',[2026.5],[1899],[2101]])assert(validateExportYears(invalid));
assert.equal(validateExportYears([second,first]),'');
for(const count of [1,5,10,100])for(const years of [[first],[first,second]]){
 const plan=buildExportPlan(data,people.slice(0,count).map(p=>p.id),cutoff,'flat',false,years);
 assert.equal(plan.length,count*years.length);assert.equal(new Set(plan.map(r=>r.path)).size,plan.length);assert(plan.every(r=>r.years.length===1&&years.includes(r.year)));
}
const stale={...data,export_context:{[people[0].id]:{status:'INACTIVO',years:[2023,2027],warnings:[]}}};
assert.deepEqual(buildExportPlan(stale,[people[0].id],cutoff,'flat',false,[first]).map(r=>r.year),[first]);
for(const status of ['ACTIVO','INACTIVO','EXPULSADO'])assert.deepEqual(exportYears(person(1,status),data,cutoff,[first]).years,[first]);
const clash={...data,publishers:[person(1),{...person(2),alias:'Prueba 1',deaf:1}]};
assert.equal(new Set(buildExportPlan(clash,clash.publishers.map(p=>p.id),cutoff,'flat',false,[first,second]).map(r=>r.path)).size,4);

// A synthetic two-card template demonstrates clipping without distributing the private original.
const template=await PDFDocument.create(),page=template.addPage([595.2,841.9]),font=await template.embedFont(StandardFonts.Helvetica);
page.drawText('TARJETA S-21 SINTETICA',{x:18,y:824,size:13,font});
page.drawText('SEGUNDA-TARJETA-NO-VISIBLE',{x:18,y:405,size:13,font});
const assets={template:await template.save(),regular:readFileSync('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf'),bold:readFileSync('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf')};
const temp=mkdtempSync(join(tmpdir(),'s21-pdf-test-'));
const textOf=(bytes:Uint8Array,name:string)=>{const path=join(temp,name);writeFileSync(path,bytes);return execFileSync('pdftotext',[path,'-'],{encoding:'utf8'});};
const original=structuredClone(data);
for(const year of [first,second]){
 const rendered=await renderS21Document(people[0],data,year,cutoff,assets),doc=await PDFDocument.load(rendered.bytes),text=textOf(rendered.bytes,`${year}.pdf`);
 assert.equal(doc.getPageCount(),1);assert.equal(doc.getPage(0).getWidth(),595.2);assert.equal(doc.getPage(0).getHeight(),420.95);
 assert(text.includes('Prueba 1 (Sordo)'));assert.equal(text.split('Prueba 1 (Sordo)').length-1,1);assert(text.includes(year===first?'SOLO-PRIMER-PERIODO':'SOLO-SEGUNDO-PERIODO'));
 for(const excluded of ['SEGUNDA-TARJETA-NO-VISIBLE','BORRADOR-EXCLUIDO','FUTURO-EXCLUIDO',year===first?'SOLO-SEGUNDO-PERIODO':'SOLO-PRIMER-PERIODO'])assert(!text.includes(excluded),excluded);
}
const one=await assembleS21Export(data,[people[0].id],[first],cutoff,'flat',()=>{},false,assets);assert.equal(one.filename,'Prueba 1 (Sordo) 2025-2026.pdf');
const progress:number[]=[];
const two=await assembleS21Export(data,[people[0].id],[first,second],cutoff,'flat',(n,total)=>{progress.push(n);assert.equal(total,2);},false,assets);
const zip=await JSZip.loadAsync(await two.blob.arrayBuffer()),pdfs=Object.keys(zip.files).filter(path=>path.endsWith('.pdf'));
assert.deepEqual(pdfs,['Prueba 1 (Sordo) 2025-2026.pdf','Prueba 1 (Sordo) 2026-2027.pdf']);assert.deepEqual(progress,[1,2]);
for(const path of pdfs)assert.equal((await PDFDocument.load(await zip.file(path)!.async('uint8array'))).getPageCount(),1);
assert((await zip.file('LEEME.txt')!.async('text')).includes('PDF preparados: 2'));
const removed=await assembleS21Export(data,[people[0].id],[first],cutoff,'flat',()=>{},false,assets);assert.equal(removed.blob.type,'application/pdf');
let current=true;
await assert.rejects(()=>assembleS21Export(data,[people[0].id],[first,second],cutoff,'flat',()=>{current=false;},false,assets,()=>current),/selección cambió/);
const partial=await assembleS21Export(data,[people[0].id],[first,second],cutoff,'flat',()=>{},false,assets,()=>true,async(p,d,y,c,a)=>{if(y===second)throw Error('Fallo sintético');return renderS21Document(p,d,y,c,a);});
assert.equal(partial.failures.length,1);const partialZip=await JSZip.loadAsync(await partial.blob.arrayBuffer());assert(partialZip.file('FALLIDOS.txt'));assert.equal(Object.keys(partialZip.files).filter(p=>p.endsWith('.pdf')).length,1);
assert.deepEqual(data,original,'Rendering does not change publisher or historical data');
rmSync(temp,{recursive:true,force:true});
console.log('PASS: 1/2 years, 1/5/10/100 publishers, exact periods for all statuses, unique filenames, single-card dimensions and text, isolated months, ZIP PDFs, removal, stale-operation cancellation, partial failures and immutable data.');
