import {type Row} from './domain.ts';
import {renderS21Document,type Assets} from './s21-document.ts';
import {buildExportPlan,S21_FOLDERS,serviceYearRange,validateExportYears} from './export-plan.ts';
export async function assembleS21Export(data:Row,ids:string[],years:number[],cutoff:string,mode:string,onProgress:(n:number,total:number)=>void,numbered=false,assets:Assets,isCurrent:()=>boolean=()=>true,render:typeof renderS21Document=renderS21Document){
 const checkCurrent=()=>{if(!isCurrent())throw Error('La selección cambió. Vuelve a preparar los documentos.');};
 checkCurrent();
 const error=validateExportYears(years);if(error)throw Error(error);
 const plan=buildExportPlan(data,ids,cutoff,mode,numbered,years),people=[...new Map(plan.map((r:Row)=>[r.person.id,r.person])).values()];if(!people.length)throw Error('Selecciona al menos un publicador.');
 checkCurrent();
 if(plan.length===1){const pdf=await render(people[0],data,plan[0].year,cutoff,assets);checkCurrent();onProgress(1,1);return {blob:new Blob([pdf.bytes as BlobPart],{type:'application/pdf'}),filename:plan[0].filename,failures:[] as {path:string;message:string}[]};}
 const reports=new Map<string,Row[]>(),histories=new Map<string,Row[]>();
 for(const report of data.reports){
  const list=reports.get(report.publisher_id)??[];
  list.push(report);
  reports.set(report.publisher_id,list);
 }
 for(const history of data.histories){
  const list=histories.get(history.publisher_id)??[];
  list.push(history);
  histories.set(history.publisher_id,list);
 }
 const JSZip=(await import('jszip')).default,zip=new JSZip(),counts:Row=Object.fromEntries((mode==='organized'?S21_FOLDERS:[]).map(f=>[f,0])),annexNames:string[]=[],failures:{path:string;message:string}[]=[];
 if(mode==='organized')for(const folder of S21_FOLDERS)zip.folder(folder);
 for(const [i,r] of plan.entries()){
  checkCurrent();
  try{
   const pdf=await render(r.person,{...data,reports:reports.get(r.person.id)??[],histories:histories.get(r.person.id)??[]},r.year,cutoff,assets);checkCurrent();
   zip.file(r.path,pdf.bytes);counts[r.folder||'Raíz']=(counts[r.folder||'Raíz']||0)+1;if(pdf.annexes)annexNames.push(r.path);
  }catch(error){checkCurrent();failures.push({path:r.path,message:error instanceof Error?error.message:'Error al generar el documento.'});}
  onProgress(i+1,plan.length);await new Promise(resolve=>setTimeout(resolve,0));
 }
 if(failures.length===plan.length)throw Error(`No se pudo generar ningún PDF. Revisa ${failures[0].path}: ${failures[0].message}`);
 if(failures.length)zip.file('FALLIDOS.txt',failures.map(f=>`${f.path}: ${f.message}`).join('\n'));

 const lines=['REGISTROS S-21 MONTERRICO',mode==='organized'?'Formato de envío al superintendente':'Exportación de registros',`Generación: ${new Date().toLocaleString('es-PE',{timeZone:'America/Lima'})}`,`Años de servicio seleccionados: ${years.map(serviceYearRange).join(', ')}`,`Fecha de corte: ${cutoff.split('-').reverse().join('/')}`,`Último mes disponible: ${data.reports.map((r:Row)=>r.month).sort().at(-1)||'Sin informes'}`,`Publicadores: ${people.length}`,`PDF preparados: ${plan.length-failures.length}`,`PDF fallidos: ${failures.length}`,`Documentos con anexos: ${annexNames.length}`,...['ACTIVO','INACTIVO','EXPULSADO'].map(status=>`${status}: ${new Set(plan.filter(r=>r.status===status).map(r=>r.person.id)).size}`),'','Años individuales de registros especiales:',...plan.filter(r=>r.status!=='ACTIVO').map(r=>`${r.path}: ${r.years.map(serviceYearRange).join(' y ')}; última predicación: ${r.last_participation||'Sin información histórica de última predicación'}`),'','Advertencias:',...plan.flatMap(r=>r.warnings.map((w:string)=>`${r.person.alias}: ${w}`)),'',...Object.entries(counts).map(([k,v])=>`${k}: ${v}`),'','Orden de los documentos:',...plan.map(r=>r.path),'','Los meses sin informe confirmado permanecen vacíos. Cero y vacío se conservan por separado.','Los totales suman horas numéricas contabilizables. Los créditos mencionados en notas no se suman nuevamente.','Los encabezados históricos sin evidencia de vigencia utilizan el maestro disponible y requieren revisión.','Las agrupaciones antiguas importadas del Excel pueden reflejar el grupo actual.','','Datos personales faltantes:',...people.filter((p:Row)=>!p.birth_date||(p.baptized&&!p.baptism_date)).map((p:Row)=>`${p.alias}: ${[!p.birth_date?'nacimiento':'',p.baptized&&!p.baptism_date?'bautismo':''].filter(Boolean).join(', ')} en blanco.`),'','Documentos con anexos:',...annexNames,'','Observaciones pendientes:',...data.issues.filter((x:Row)=>x.state==='pending'&&ids.includes(x.publisher_id)).map((x:Row)=>`${people.find((p:Row)=>p.id===x.publisher_id)?.alias||''} · ${x.month||'Maestro'} · ${x.message}`)];zip.file('LEEME.txt','\ufeff'+lines.join('\n'));const blob=await zip.generateAsync({type:'blob',compression:'DEFLATE'});checkCurrent();return{blob,failures,filename:`S21_${years.map(serviceYearRange).join('_')}_${mode==='organized'?'superintendente':'registros'}.zip`};
}

