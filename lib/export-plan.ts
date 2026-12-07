import {publisherView,s21PublisherName,s21NameSuffix,recordAlias} from '../supabase/functions/s21-api/publisher-identity.ts';
import {exportYears,validateExportYears} from '../supabase/functions/s21-api/export-years.ts';
import {type Row,valueAt,currentMonth,serviceYear} from './domain.ts';

export const S21_FOLDERS=[...Array.from({length:6},(_,i)=>`Grupo ${i+1}`),'Grupo Precursores regulares, especiales y misioneros','Inactivos','Expulsados'];
export const serviceYearRange=(year:number)=>`${year-1}-${year}`;
export const safeFileName=(s:string)=>s.replace(/[<>:"/\\|?*\x00-\x1f]/g,' ').replace(/[. ]+$/,'').trim();
const fileBase=(name:string,suffix='')=>{let result='';for(const char of safeFileName(name)){if(new TextEncoder().encode(result+char+suffix).length>180)break;result+=char;}return result.trim()+suffix;};
export {validateExportYears};
export function folderFor(p:Row,data:Row,cutoff:string,mode:string){
 const at=cutoff.slice(0,7),status=valueAt(p,'status',at,data.histories),type=valueAt(p,'preaching',at,data.histories),group=data.groups.find((g:Row)=>g.id===valueAt(p,'group',at,data.histories))?.name||'Sin grupo';
 if(mode==='flat')return '';
 if(mode==='group')return safeFileName(group);
 if(mode==='type')return safeFileName(data.types.find((t:Row)=>t.id===type)?.name||type);
 if(mode==='status')return safeFileName(data.catalogs.find((c:Row)=>c.id===status)?.name||status);
 if(status==='INACTIVO')return 'Inactivos';
 if(status==='EXPULSADO')return 'Expulsados';
 if(status!=='ACTIVO')throw Error('El envío al superintendente incluye activos, inactivos y expulsados autorizados. Para otros estados, selecciona otra organización.');
 if(['PR','PE','MIS'].includes(type))return S21_FOLDERS[6];
 const folder=safeFileName(group);
 if(!S21_FOLDERS.slice(0,6).includes(folder))throw Error(`Revisa el grupo de ${p.alias} antes de generar el envío al superintendente.`);
 return folder;
}
const alphabet = new Intl.Collator('es', {sensitivity:'base', numeric:true});
function comparePeople(a:Row,b:Row) {
 return alphabet.compare(a.person.alias,b.person.alias)
  || alphabet.compare(a.person.code,b.person.code)
  || String(a.person.id).localeCompare(String(b.person.id),'es');
}
function familyOrder(rows:Row[],families:Row[]) {
 const links=new Map<string,{family:Row;role:string}>();
 for(const family of families){
  for(const member of family.members)links.set(member.publisher_id,{family,role:member.role});
 }
 const blocks=new Map<string,{key:string;rows:Row[]}>();
 for(const row of rows){
  const link=links.get(row.person.id);
  const key=link?'family:'+link.family.id:'person:'+row.person.id;
  const block=blocks.get(key)??{key:link?.family.name??row.person.alias,rows:[] as Row[]};
  block.rows.push({...row,role:link?.role});
  blocks.set(key,block);
 }
 const rank=(role:string)=>role==='father'?0:role==='mother'?1:2;
 const childOrder=(a:Row,b:Row)=>alphabet.compare(
  a.person.full_name||[a.person.surnames,a.person.names].filter(Boolean).join(' ')||a.person.alias,
  b.person.full_name||[b.person.surnames,b.person.names].filter(Boolean).join(' ')||b.person.alias
 )||comparePeople(a,b);
 for(const block of blocks.values()){
  if(block.rows.length===1)block.key=block.rows[0].person.alias;
  else block.rows.sort((a,b)=>rank(a.role)-rank(b.role)||childOrder(a,b));
 }
 return [...blocks.values()].sort((a,b)=>alphabet.compare(a.key,b.key)||comparePeople(a.rows[0],b.rows[0]))
  .flatMap(block=>block.rows);
}
export function buildExportPlan(data:Row,ids:string[],cutoff:string,mode:string,numbered=false,years:number[]=[serviceYear(currentMonth())-1,serviceYear(currentMonth())]):Row[]{
 const wanted=new Set(ids);
 const histories=new Map<string,Row[]>();
 for(const history of data.histories){
  const list=histories.get(history.publisher_id)??[];
  list.push(history);
  histories.set(history.publisher_id,list);
 }
 const reports=new Map<string,Row[]>();
 for(const report of data.reports||[]){const list=reports.get(report.publisher_id)||[];list.push(report);reports.set(report.publisher_id,list);}
 const rows:Row[]=data.publishers.filter((p:Row)=>wanted.has(p.id)).map((source:Row)=>{
  const person=publisherView(source);
  s21PublisherName(person);
  const scoped={...data,histories:histories.get(person.id)??[],reports:reports.get(person.id)??[]};
  const context=data.export_context?.[person.id]||exportYears(person,scoped,cutoff,years,currentMonth(),data.export_options);
  return {person,...context,years:['INACTIVO','EXPULSADO'].includes(context.status)?context.years:years,
   folder:folderFor(person,scoped,cutoff,mode),base:fileBase(recordAlias(person),s21NameSuffix(person))};
 });
 if(rows.length!==wanted.size||new Set(rows.map(r=>r.person.id)).size!==rows.length)throw Error('Hay publicadores que ya no están disponibles. Actualiza la selección.');
 const ordered=mode==='organized'
  ?S21_FOLDERS.flatMap(folder=>familyOrder(rows.filter(r=>r.folder===folder),data.families??[]))
  :rows.sort((a,b)=>a.folder.localeCompare(b.folder,'es')||a.base.localeCompare(b.base,'es')||a.person.code.localeCompare(b.person.code));
 const duplicates=new Map<string,number>(),used=new Set<string>(),counts=new Map<string,number>(),positions=new Map<string,number>();
 const key=(folder:string,name:string)=>`${folder}/${name}`.normalize('NFC').toLocaleLowerCase('es');
 for(const r of ordered){
  const k=key(r.folder,r.base);
  duplicates.set(k,(duplicates.get(k)||0)+1);
  counts.set(r.folder,(counts.get(r.folder)||0)+1);
 }
 return ordered.map(r=>{
  let name=duplicates.get(key(r.folder,r.base))!>1?`${r.base} - ${r.person.code}`:r.base;
  if(numbered&&mode==='organized'){
   const position=(positions.get(r.folder)??0)+1;
   positions.set(r.folder,position);
   const width=Math.max(3,String(counts.get(r.folder)).length);
   name=`${String(position).padStart(width,'0')} - ${name}`;
  }
  const candidate=name;let n=2;
  while(used.has(key(r.folder,name)))name=`${candidate} - ${n++}`;
  used.add(key(r.folder,name));
  return {...r,filename:`${name}.pdf`,path:`${r.folder?r.folder+'/':''}${name}.pdf`};
 });
}

/** One physical document per publisher and explicitly selected year. Preserve folder and family order. */
export function buildDocumentPlan(data:Row,ids:string[],cutoff:string,mode:string,numbered:boolean,years:number[]):Row[]{
 const error=validateExportYears(years);if(error)throw Error(error);
 return buildExportPlan(data,ids,cutoff,mode,numbered,years).flatMap(entry=>years.map(year=>{
  const filename=entry.filename.slice(0,-4)+' '+serviceYearRange(year)+'.pdf';
  return {...entry,year,years:[year],filename,path:(entry.folder?entry.folder+'/':'')+filename};
 }));
}
