export type Row=Record<string,any>;
export const MONTHS=['Septiembre','Octubre','Noviembre','Diciembre','Enero','Febrero','Marzo','Abril','Mayo','Junio','Julio','Agosto'];
export const PERMISSIONS=[['dashboard','Ver dashboard'],['masters.read','Consultar todos los maestros'],['publishers.read','Consultar publicadores'],['groups.read','Consultar grupos'],['publishers.write','Administrar publicadores'],['groups.write','Administrar grupos'],['catalogs.write','Administrar catálogos y metas'],['assignments.write','Administrar vigencias'],['reports.write','Registrar informes'],['reports.submit','Enviar informes'],['reports.correct','Corregir informes enviados'],['reports.correct.group','Corregir informes del grupo autorizado'],['reports.clear','Vaciar datos de informes'],['periods.write','Cerrar y reabrir períodos'],['comments.read','Consultar comentarios'],['groups.all','Todos los grupos'],['pdf.single','Exportar PDF individual'],['pdf.bulk','Exportar PDF masivo y ZIP'],['import','Importar Excel'],['audit','Consultar auditoría'],['users.write','Administrar usuarios y perfiles'],['backup','Respaldo y recuperación'],['families.read','Consultar familias'],['families.write','Gestionar familias'],['families.history','Consultar historial familiar'],['aliases.manage','Revisar y migrar apodos'],['expelled.read','Consultar y exportar expulsados'],['inactivity.read','Seguimiento de inactividad'],['states.reconcile','Revisar reconciliación de estados']] as const;
export const GUEST_PERMISSIONS=['dashboard','publishers.read','groups.read','comments.read','groups.all','pdf.single','pdf.bulk'] as const;
export const DEFAULT_TYPES:Row[]=[
 {id:'PUB',name:'Normal',counts_hours:0,goal_kind:'none',monthly_goal:null,annual_goal:null,monthly_reference:null,requires_campaign:0,description:'Participación y cursos bíblicos.'},
 {id:'PA',name:'Auxiliar por campaña',counts_hours:1,goal_kind:'monthly',monthly_goal:15,annual_goal:null,monthly_reference:null,requires_campaign:1,description:'15 horas durante una campaña autorizada.'},
 {id:'PAC',name:'Auxiliar de continuo',counts_hours:1,goal_kind:'monthly',monthly_goal:30,annual_goal:null,monthly_reference:null,requires_campaign:0,description:'Responsabilidad continua, con vigencia mensual.'},
 {id:'PR',name:'Regular',counts_hours:1,goal_kind:'annual',monthly_goal:null,annual_goal:600,monthly_reference:50,requires_campaign:0,description:'600 horas anuales. 50 horas mensuales como referencia.'},
 {id:'PE',name:'Especial',counts_hours:1,goal_kind:'monthly',monthly_goal:90,annual_goal:null,monthly_reference:null,requires_campaign:0,description:'Meta mensual inicial de 90 horas.'},
 {id:'MIS',name:'Misionero',counts_hours:1,goal_kind:'monthly',monthly_goal:120,annual_goal:null,monthly_reference:null,requires_campaign:0,description:'Meta mensual inicial de 120 horas.'}];
export function today(){return new Date().toLocaleDateString('en-CA',{timeZone:'America/Lima'});}
export function currentMonth(){return today().slice(0,7);}
export const HISTORY_CONCEPTS=[{id:'group',field:'group_id',label:'Grupo'},{id:'preaching',field:'preaching_type_id',label:'Predicación'},{id:'status',field:'status',label:'Estado'},{id:'role',field:'role',label:'Clasificación congregacional'},{id:'condition',field:'condition',label:'Condición'}] as const;
export function nextMonth(month:string){const[y,m]=month.split('-').map(Number);return `${m===12?y+1:y}-${String(m===12?1:m+1).padStart(2,'0')}`;}
export function availableCampaigns(campaigns:Row[],type:string,month:string){return campaigns.filter(c=>c.active===1&&c.type_id===type&&c.start_month<=month&&c.end_month>=month);}
export function serviceYear(month:string){const[y,m]=month.split('-').map(Number);return y+(m>=9?1:0);}
export function serviceMonths(year:number){return Array.from({length:12},(_,i)=>{const n=i+9;return `${year-(n<=12?1:0)}-${String(n<=12?n:n-12).padStart(2,'0')}`;});}
export function monthName(month:string){const[y,m]=month.split('-').map(Number);return new Date(Date.UTC(y,m-1,10)).toLocaleDateString('es-PE',{month:'long',year:'numeric',timeZone:'UTC'});}
export function previousMonth(month:string){const[y,m]=month.split('-').map(Number);return `${m===1?y-1:y}-${String(m===1?12:m-1).padStart(2,'0')}`;}
export function lastClosedMonth(asOf=today()){return previousMonth(asOf.slice(0,7));}
export function reportingMonths(year:number,asOf=today()){return serviceMonths(year).filter(m=>validateMonth(m)&&m<=lastClosedMonth(asOf));}
export function reportingMonth(year:number,selected='',asOf=today()){const months=reportingMonths(year,asOf);return months.includes(selected)?selected:months.at(-1)||'';}
export function closedReportingCutoff(asOf=today()){const [y,m]=asOf.slice(0,7).split('-').map(Number);return new Date(Date.UTC(y,m-1,0)).toISOString().slice(0,10);}
export function validateMonth(month:any){return typeof month==='string'&&/^\d{4}-(0[1-9]|1[0-2])$/.test(month);}
export function parseJSON<T=any>(v:any,fallback:T):T{try{return typeof v==='string'?JSON.parse(v):v??fallback;}catch{return fallback;}}
export function historyAt(p:Row,kind:string,m:string,hs:Row[]){return hs.filter(h=>h.publisher_id===p.id&&h.kind===kind&&h.start_month<=m&&(!h.end_month||h.end_month>=m)).sort((a,b)=>b.start_month.localeCompare(a.start_month))[0];}
export function valueAt(p:Row,kind:string,m:string,hs:Row[]){const h=historyAt(p,kind,m,hs);if(h)return h.value;const timeline=hs.filter(h=>h.publisher_id===p.id&&h.kind===kind).sort((a,b)=>a.start_month.localeCompare(b.start_month));if(kind==='preaching'&&timeline.some(h=>h.start_month<=m))return 'PUB';if(timeline.length&&m<timeline[0].start_month)return timeline[0].value;return ({group:p.group_id,status:p.status,role:p.role,condition:p.condition,preaching:p.preaching_type_id}[kind]??null);}
export function overlaps(a:Row,b:Row){return a.start_month<=(b.end_month||'9999-12')&&b.start_month<=(a.end_month||'9999-12');}
export function typeVersion(t:Row|undefined,m:string):Row|undefined{if(!t)return;const v=parseJSON<Row[]>(t.versions,[]).filter(v=>v.since<=m).sort((a,b)=>b.since.localeCompare(a.since))[0];return v?{...t,...v}:t;}
export function inScope(a:Row,g:string|null){return a.permissions.includes('groups.all')||a.groups.includes(g);}
export function can(a:Row,p:string){const ps=a?.permissions||[];return ps.includes(p)||(['publishers.read','groups.read'].includes(p)&&ps.includes('masters.read'));}
export function canCorrectReport(a:Row,group?:string|null){return can(a,'reports.correct')||can(a,'reports.correct.group')&&(group===undefined||inScope(a,group));}
export function validateReport(i:Row,counts:boolean,complete=false,allowEmpty=false){const e:string[]=[];
 if(i.participation!=null&&!['SI','NO'].includes(i.participation))e.push('Selecciona SI o NO en participación.');
 for(const k of ['hours','courses'])if(i[k]!=null&&(typeof i[k]!=='number'||!Number.isFinite(i[k])||i[k]<0))e.push(`${k==='hours'?'Horas':'Cursos bíblicos'} debe ser un número no negativo.`);
 if(i.courses!=null&&!Number.isInteger(i.courses))e.push('Los cursos bíblicos deben ser enteros.');
 if(!counts&&i.hours!=null)e.push('El tipo de predicación no contabiliza horas en este mes.');
 if(i.participation==='NO'&&i.hours>0)e.push('Una participación NO no puede tener horas positivas.');
 if(complete&&!allowEmpty&&i.participation==null)e.push('Falta registrar la participación.');
 if(complete&&!allowEmpty&&counts&&i.participation==='SI'&&i.hours==null&&!String(i.comment||'').trim())e.push('Registra las horas o explica por qué no se contabilizaron.');return e;}
export function goalFor(t:Row|undefined,m:string,r?:Row):number|null{const v=typeVersion(t,m);if(!v||!v.counts_hours)return null;if(v.id==='PAC')return 30;if(r&&parseJSON<string[]>(r.quality,[]).includes('meta_historica'))return null;return v.goal_kind==='annual'?(v.monthly_reference??v.annual_goal/12):v.monthly_goal;}
export function reportQualityValid(quality:unknown){const flags=parseJSON<unknown>(quality,null);return Array.isArray(flags)&&!flags.includes('duplicado_conflictivo');}
/** A saved SI/NO is visible immediately. Null participation and unresolved conflicts remain pending. */
export function registeredReports(reports:Row[],includeDrafts=true){
 const latest=new Map<string,Row>(),version=(r:Row)=>Number(r.version)||0;
 for(const r of reports){const key=r.publisher_id+'/'+r.month,old=latest.get(key);if(!old||version(r)>version(old)||version(r)===version(old)&&String(r.updated_at||'')>String(old.updated_at||''))latest.set(key,r);}
 return [...latest.values()].filter(r=>['SI','NO'].includes(r.participation)&&['submitted','corrected',...(includeDrafts?['draft']:[])].includes(r.state)&&reportQualityValid(r.quality));
}
export function computeDashboard(data:Row,f:Row){
 const cutoff=[f.cutoff||today(),closedReportingCutoff(f.asOf)].sort()[0];
 const months=serviceMonths(Number(f.year)).filter(m=>m<=cutoff.slice(0,7)&&(!f.month||f.month===m));
 const people:Row[]=data.publishers||[],hs:Row[]=data.histories||[],types:Row[]=data.types||[];
 const selected=people.filter(p=>!f.person||p.id===f.person);
 const personIds=new Set(selected.map(p=>p.id)),historyIndex=new Map<string,Row[]>(),values=new Map<string,any>();
 for(const history of hs){const entries=historyIndex.get(history.publisher_id)||[];entries.push(history);historyIndex.set(history.publisher_id,entries);}
 const at=(p:Row,kind:string,month:string)=>{
  const key=p.id+'/'+kind+'/'+month;
  if(!values.has(key))values.set(key,valueAt(p,kind,month,historyIndex.get(p.id)||[]));
  return values.get(key);
 };
 const peopleIndex=new Map(selected.map(p=>[p.id,p]));
 const monthlyReports=new Map<string,Row>();
 for(const report of data.reports||[]){const key=report.publisher_id+'/'+report.month,old=monthlyReports.get(key);if(!old||Number(report.version||0)>Number(old.version||0)||Number(report.version||0)===Number(old.version||0)&&String(report.updated_at||'')>String(old.updated_at||''))monthlyReports.set(key,report);}
 const typeAt=(p:Row,month:string)=>monthlyReports.get(p.id+'/'+month)?.type_id||at(p,'preaching',month);
 const typeMatches=(p:Row,month:string)=>!f.preachingType||typeAt(p,month)===f.preachingType;
 const reportList:Row[]=[...monthlyReports.values()].filter((r:Row)=>months.includes(r.month)&&personIds.has(r.publisher_id)&&(!f.group||r.group_id===f.group)&&['ACTIVO','INACTIVO'].includes(at(peopleIndex.get(r.publisher_id)!,'status',r.month))&&typeMatches(peopleIndex.get(r.publisher_id)!,r.month));
 const latest=months.at(-1)||serviceMonths(Number(f.year))[0];
 const roster=selected.filter(p=>(!f.group||at(p,'group',latest)===f.group)&&['ACTIVO','INACTIVO'].includes(at(p,'status',latest))&&typeMatches(p,latest));
 let expected=0;for(const m of months)for(const p of selected)if((!f.group||at(p,'group',m)===f.group)&&at(p,'status',m)==='ACTIVO'&&typeMatches(p,m))expected++;
 const received=registeredReports(reportList),drafts=received.filter(r=>r.state==='draft').length;
 const activeReceived=received.filter(r=>at(peopleIndex.get(r.publisher_id)!,'status',r.month)==='ACTIVO').length;
 const yes=received.filter(r=>r.participation==='SI'),no=received.filter(r=>r.participation==='NO');
 const hours=received.reduce((s,r)=>s+(r.participation==='SI'&&r.counts_hours?Number(r.hours||0):0),0),courses=yes.reduce((s,r)=>s+Number(r.courses||0),0);
 const trend=months.map(m=>{const rs=received.filter(r=>r.month===m);return{month:m,label:monthName(m).slice(0,3),participation:rs.filter(r=>r.participation==='SI').length,no:rs.filter(r=>r.participation==='NO').length,hours:rs.reduce((s,r)=>s+(r.participation==='SI'&&r.counts_hours?Number(r.hours||0):0),0),courses:rs.reduce((s,r)=>s+(r.participation==='SI'?Number(r.courses||0):0),0),reports:rs.length};});
 const reportsByPerson=new Map<string,Row[]>(),receivedByPerson=new Map<string,Row[]>(),reportIndex=new Map<string,Row>(),typeIndex=new Map(types.map(t=>[t.id,t]));
 for(const report of reportList){const list=reportsByPerson.get(report.publisher_id)||[];list.push(report);reportsByPerson.set(report.publisher_id,list);const key=report.publisher_id+'/'+report.month;if(!reportIndex.has(key))reportIndex.set(key,report);}
 for(const report of received){if(!report.counts_hours)continue;const list=receivedByPerson.get(report.publisher_id)||[];list.push(report);receivedByPerson.set(report.publisher_id,list);}
 const goals=selected.flatMap(p=>{
  const groups=new Map<string,Row>();
  for(const m of months){
   if(f.group&&at(p,'group',m)!==f.group||!['ACTIVO','INACTIVO'].includes(at(p,'status',m))||!typeMatches(p,m))continue;
   const r=reportIndex.get(p.id+'/'+m),t=typeVersion(typeIndex.get(r?.type_id||at(p,'preaching',m)),m);
   if(!t?.counts_hours)continue;
   const row=groups.get(t.id)||{key:p.id+'/'+t.id,publisher:p,type:t,hours:0,target:0,unknown:false,eligible:0,missing:0,comments:[] as Row[],months:[] as string[]};
   const goal=goalFor(t,m,r);if(goal==null)row.unknown=true;else row.target+=goal;
   row.eligible++;row.months.push(m);groups.set(t.id,row);
  }
  for(const row of groups.values()){
   const reports=(receivedByPerson.get(p.id)||[]).filter(r=>r.type_id===row.type.id&&row.months.includes(r.month));
   row.hours=reports.reduce((sum,r)=>sum+(r.participation==='SI'?Number(r.hours||0):0),0);
   row.missing=Math.max(0,row.eligible-reports.length);
   row.comments=(reportsByPerson.get(p.id)||[]).filter(r=>r.type_id===row.type.id&&r.comment);
   row.target=row.unknown?null:row.target;
  }
  return [...groups.values()].sort((a,b)=>(b.type.id===typeAt(p,latest)?1:0)-(a.type.id===typeAt(p,latest)?1:0));
 });
 return{roster,total:roster.length,active:roster.filter(p=>at(p,'status',latest)==='ACTIVO').length,inactive:roster.filter(p=>at(p,'status',latest)==='INACTIVO').length,expelled:roster.filter(p=>at(p,'status',latest)==='EXPULSADO').length,received:received.length,drafts,confirmed:received.length-drafts,provisional:drafts>0,receivedReports:received,pending:Math.max(0,expected-activeReceived),expected,activeReceived,inactiveReceived:received.length-activeReceived,yes:yes.length,no:no.length,uniqueParticipants:new Set(yes.map(r=>r.publisher_id)).size,hours,courses,participation:yes.length+no.length?yes.length/(yes.length+no.length)*100:0,coverage:expected?activeReceived/expected*100:0,trend,goals,reportList,months,cutoff,closedThrough:lastClosedMonth(f.asOf),historyUnverified:roster.some(p=>p.historical_since>latest)};
}

