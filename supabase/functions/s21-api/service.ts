import {publisherView,identityValues,recordAlias} from './publisher-identity.ts';
import {exportYears} from './export-years.ts';
import {validateExportYears,selectedExportYears} from './export-selection.ts';
import {familyService,validDate} from './families.ts';
import {proposeAlias} from './aliases.ts';
import {type Row,DEFAULT_TYPES,PERMISSIONS,GUEST_PERMISSIONS,parseJSON,currentMonth,today,lastClosedMonth,serviceYear,serviceMonths,previousMonth,validateMonth,validateReport,valueAt,historyAt,typeVersion,HISTORY_CONCEPTS,inScope,can,canCorrectReport} from './domain.ts';
import type {Prepared,Database} from './database.ts';
import {planTimeline} from './timeline.ts';
import {historicalInactivityProposals} from './inactivity.ts';
export type Identity={userId:string,email:string,displayName:string,sessionCreatedAt?:string,authenticationMethod?:'password'|'oauth'};
export function createService(db:Database,identity:Identity){
 const database=()=>db;
class ApiError extends Error {status:number;constructor(message:string,status=400){super(message);this.status=status;}}

async function rows(sql:string,args:any[]=[]):Promise<Row[]>{return (await database().prepare(sql).bind(...args).all()).results as Row[];}
async function one(sql:string,args:any[]=[]):Promise<Row|undefined>{return (await rows(sql,args))[0];}
const uid=()=>crypto.randomUUID(),now=()=>new Date().toISOString(),json=(x:any)=>JSON.stringify(x??null);
function statement(sql:string,args:any[]=[]){return database().prepare(sql).bind(...args.map(x=>x===undefined?null:x));}
function auditStatement(actor:Row,action:string,entity:string,id:string,before:any,after:any,reason='',conditional=false){return statement(`INSERT INTO audit(id,at,actor,action,entity,entity_id,before_json,after_json,reason) ${conditional?'SELECT ?,?,?,?,?,?,?,?,? WHERE changes()>0':'VALUES(?,?,?,?,?,?,?,?,?)'}`,[uid(),now(),actor.name||actor.email||actor.id,action,entity,id,before?json(before):null,after?json(after):null,reason]);}
const families=familyService({rows,statement,batch:qs=>database().batch(qs),audit:auditStatement});
async function aliases(a:Row,input?:Row) {
 requirePermission(a,'aliases.manage');
 requirePermission(a,'groups.all');
 const people=await rows('SELECT id,code,alias,names,surnames,full_name,version FROM publishers ORDER BY code');
 const candidates=people.map(p=>({id:p.id,code:p.code,alias:p.alias,version:p.version,...proposeAlias(p)}));
 if(!input)return candidates;
 throw new ApiError('El apodo se edita manualmente en la ficha del publicador.');
}

async function readFeature(a:Row,query:URLSearchParams) {
 const feature=query.get('view');
 if(feature==='inactivity'){
  const cutoff=query.get('month')||lastClosedMonth();
  if(!validateMonth(cutoff)||cutoff>lastClosedMonth())throw new ApiError('Selecciona un mes hasta el anterior al actual.');
  return state(a,'inactivity',serviceYear(cutoff),cutoff);
 }
 if(feature==='status-reconciliation'){
  requirePermission(a,'states.reconcile');requirePermission(a,'groups.all');
  const cutoff=query.get('month')||lastClosedMonth();
  if(!validateMonth(cutoff)||cutoff>lastClosedMonth())throw new ApiError('Selecciona un mes hasta el anterior al actual.');
  const data=await state(a,'inactivity');
  const ids=data.publishers.map((p:Row)=>p.id);
  const plans=ids.length?await rows(`SELECT id,code,status,s21.status_plan(id) AS plan,(SELECT coalesce(jsonb_agg(jsonb_build_array(h.value,h.start_month,h.end_month,h.origin) ORDER BY h.start_month),'[]'::jsonb) FROM histories h WHERE h.publisher_id=publishers.id AND h.kind='status') AS signature FROM publishers WHERE id IN (${ids.map(()=>'?').join(',')})`,ids):[];
  return {proposals:plans.filter(r=>r.plan&&!r.plan.blocked&&(r.plan.current_status!==r.plan.proposed_status||r.plan.warnings.length||(r.plan.transitions.length>0||r.signature.some((h:Row)=>h[3]==='automatic'))&&JSON.stringify(r.signature)!==JSON.stringify(r.plan.histories.map((h:Row)=>[h.value,h.start_month,h.end_month,h.origin])))).map(r=>({...r.plan,code:r.code,certainty:r.plan.warnings.length?'Revisión manual':'Evidencia confirmada'})),historical_proposals:historicalInactivityProposals(data,cutoff),cutoff,read_only:true};
 }
 if(feature==='export-context'){
  requirePermission(a,'pdf.single');
  const cutoff=query.get('cutoff')||'';
  if(!validDate(cutoff)||cutoff>today())throw new ApiError('Selecciona una fecha de corte válida.');
  const data=await state(a,'review');
  const options={historical:query.get('historical')==='true',manualMissing:query.get('manual_missing')==='true'};
  const years=selectedExportYears(Number(query.get('year1')),Number(query.get('year2')));
  const yearError=validateExportYears(years);if(yearError)throw new ApiError(yearError);
  if(options.manualMissing)requirePermission(a,'assignments.write');
  return {contexts:Object.fromEntries(data.publishers.filter((p:Row)=>inScope(a,valueAt(p,'group',cutoff.slice(0,7),data.histories))&&(can(a,'expelled.read')||valueAt(p,'status',cutoff.slice(0,7),data.histories)!=='EXPULSADO')).map((p:Row)=>[p.id,exportYears(p,data,cutoff,years,currentMonth(),options)]))};
 }
 if(feature==='families')return families.overview(a);
 if(feature==='family-history')return {revisions:await families.history(a,query.get('id')||'')};
 if(feature==='aliases')return {aliases:await aliases(a)};
 if(feature==='export-order'){
  requirePermission(a,'pdf.bulk');
  const cutoff=query.get('cutoff');
  if(!validDate(cutoff))throw new ApiError('Selecciona una fecha de corte válida.');
  if(!can(a,'families.read'))return {families:[]};
  const data=await state(a,'masters');
  return {families:await families.asOf(a,cutoff,data.publishers.map((p:Row)=>p.id))};
 }
 if(feature==='person-reports'){
  const id=query.get('id');
  const person=await one('SELECT * FROM publishers WHERE id=?',[id]);
  if(!person)throw new ApiError('Publicador no encontrado.',404);
  if(!can(a,'groups.all')){const allowed=a.groups as string[],marks=allowed.map(()=>'?').join(',')||'NULL';const historical=await one(`SELECT id FROM reports WHERE publisher_id=? AND group_id IN (${marks}) LIMIT 1`,[id,...allowed]);if(!inScope(a,person.group_id)&&!historical)return {reports:[]};}
  if(person.status==='EXPULSADO')requirePermission(a,'expelled.read');
  const all=can(a,'groups.all'),groups=a.groups as string[];
  const marks=groups.map(()=>'?').join(',')||'NULL';
  const reports=await rows('SELECT * FROM reports WHERE publisher_id=?'+(all?'':` AND group_id IN (${marks})`),[id,...(all?[]:groups)]);
  if(!can(a,'comments.read'))for(const report of reports)report.comment='';
  return {reports};
 }
 const workspace=query.get('workspace')||'full';
 const year=Number(query.get('year'));
 return state(a,workspace,Number.isInteger(year)&&year>=1901&&year<=2100?year:serviceYear(lastClosedMonth()));
}
async function defaults(){
 if(await one('SELECT value FROM settings WHERE key=?',['defaults_v1']))return;
 const ps=PERMISSIONS.map(x=>x[0]);const leaders=['dashboard','masters.read','reports.write','reports.submit','comments.read','pdf.single'];
 const profiles=[['admin','Administrador',ps],['gestor','Gestor de informes',ps.filter(p=>!['users.write','backup','families.read','families.write','families.history','aliases.manage','expelled.read','inactivity.read','states.reconcile'].includes(p))],['encargado','Encargado de grupo',[...leaders,'reports.correct.group']],['auxiliar','Auxiliar de grupo',leaders],['consulta','Consulta',['dashboard','masters.read','comments.read']],['invitado','Invitado',GUEST_PERMISSIONS]];
 const qs=profiles.map(([id,name,permissions])=>statement('INSERT OR IGNORE INTO profiles(id,name,permissions) VALUES(?,?,?)',[id,name,json(permissions)]));
 for(const t of DEFAULT_TYPES)qs.push(statement('INSERT OR IGNORE INTO preaching_types(id,name,counts_hours,goal_kind,monthly_goal,annual_goal,monthly_reference,requires_campaign,versions,description) VALUES(?,?,?,?,?,?,?,?,?,?)',[t.id,t.name,t.counts_hours,t.goal_kind,t.monthly_goal,t.annual_goal,t.monthly_reference,t.requires_campaign,json([{since:'1900-01',...t}]),t.description]));
 for(let i=1;i<=6;i++)qs.push(statement('INSERT OR IGNORE INTO groups(id,code,name) VALUES(?,?,?)',[`G${i}`,`G${i}`,`Grupo ${i}`]));
 for(const [id,category,name] of [['ACTIVO','status','Activo'],['INACTIVO','status','Inactivo'],['EXPULSADO','status','Expulsado'],['FALLECIDO','status','Fallecido'],['TRASLADADO','status','Trasladado a otra congregación'],['HERMANO','role','Hermano(a)'],['SM','role','Siervo ministerial'],['ANCIANO','role','Anciano'],['OO','condition','Otras ovejas'],['UNGIDO','condition','Ungido']])qs.push(statement('INSERT OR IGNORE INTO catalogs(id,category,name) VALUES(?,?,?)',[id,category,name]));
 qs.push(statement('INSERT OR IGNORE INTO settings(key,value) VALUES(?,?)',['defaults_v1','1']));await database().batch(qs);
}
async function actor(allowPasswordChange=false):Promise<Row>{
 await defaults();
 const email=identity.email.toLowerCase();
 let u=await one('SELECT * FROM users WHERE subject=? OR (subject IS NULL AND email=?)',[identity.userId,email]);
 if(!u||!u.active)throw new ApiError('Tu cuenta todavía no tiene acceso a S-21. Contacta al administrador.',403);
 if(u.password_not_before&&(!identity.sessionCreatedAt||new Date(identity.sessionCreatedAt).getTime()<new Date(u.password_not_before).getTime()))throw new ApiError('Tu acceso fue actualizado. Inicia sesión nuevamente.',401);
 const external=identity.authenticationMethod==='oauth';
 if(!allowPasswordChange&&!external&&(u.must_change_password||u.credential_state&&u.credential_state!=='ready'))throw Object.assign(new ApiError('Debes crear tu nueva contraseña antes de ingresar.',423),{code:'PASSWORD_CHANGE_REQUIRED'});
 if(u.subject&&u.subject!==identity.userId)throw new ApiError('La cuenta está vinculada a otra identidad.',403);
 if(!u.subject){await statement('UPDATE users SET subject=? WHERE id=? AND subject IS NULL',[identity.userId,u.id]).run();u.subject=identity.userId;}
 const profile=await one('SELECT * FROM profiles WHERE id=?',[u.profile_id]);
 return {...u,authentication_method:external?'oauth':'password',permissions:parseJSON(profile?.permissions,[]),groups:parseJSON(u.groups_json,[]),profile_name:profile?.name||'Sin perfil'};
}
function requirePermission(a:Row,p:string){if(!can(a,p))throw new ApiError('Tu perfil no permite esta operación.',403);}
function requireScope(a:Row,g:string|null){if(!inScope(a,g))throw new ApiError('Este grupo está fuera de tu ámbito autorizado.',403);}
async function state(a:Row,view='full',year=serviceYear(lastClosedMonth()),inactivityMonth=lastClosedMonth()){
 if(view==='inactivity')requirePermission(a,'inactivity.read');
 const full=view==='full',dashboard=view==='dashboard',users=full||view==='users'||view==='groups',masters=['masters','families','users','groups','types','catalogs','assignments','audit'].includes(view),review=!masters&&(full||view==='review'||view==='reports');
 const all=can(a,'groups.all'),g=a.groups as string[],marks=g.map(()=>'?').join(',')||'NULL';
 const currentGroup=`COALESCE((SELECT h.value FROM histories h WHERE h.publisher_id=publishers.id AND h.kind='group' AND h.start_month<=? AND COALESCE(h.end_month,'9999-12')>=? ORDER BY h.start_month DESC LIMIT 1),group_id)`;
 const pWhere=all?'':` WHERE ${currentGroup} IN (${marks}) OR id IN (SELECT publisher_id FROM reports WHERE group_id IN (${marks}))`;
 const scopeMonth=view==='inactivity'?inactivityMonth:currentMonth();
 const pubArgs=all?[]:[scopeMonth,scopeMonth,...g,...g];
 const reportScope=all?'true':`group_id IN (${marks})`;
 const months=serviceMonths(year),scopeArgs=all?[]:g;
 const reportColumns=dashboard?'id,publisher_id,month,group_id,type_id,counts_hours,hours,courses,participation,state,quality,version,updated_at,comment':'*';
 const [pubs,reps,hs,gs,types,cats,cs,periods,requests,profs,us,is,logs,imps,reportMonths,pendingReview]=await Promise.all([
  rows('SELECT * FROM publishers'+pWhere,pubArgs),
  masters?Promise.resolve([]):rows(`SELECT ${reportColumns} FROM reports WHERE ${reportScope}`+(dashboard?' AND month>=? AND month<=?':''),dashboard?[...scopeArgs,months[0],months[11]]:scopeArgs),
  rows('SELECT * FROM histories'+(all?'':` WHERE publisher_id IN (SELECT id FROM publishers${pWhere})`),pubArgs),
  rows('SELECT * FROM groups'+(all?'':` WHERE id IN (${marks})`),all?[]:g),rows('SELECT * FROM preaching_types'),rows('SELECT * FROM catalogs'),rows('SELECT * FROM campaigns'),rows('SELECT * FROM periods'),
  review&&(can(a,'reports.write')||canCorrectReport(a))?rows('SELECT * FROM corrections'+(all?'':` WHERE publisher_id IN (SELECT id FROM publishers${pWhere})`),pubArgs):Promise.resolve([]),
  users&&can(a,'users.write')?rows('SELECT * FROM profiles'):Promise.resolve([]),
  users&&can(a,'users.write')?rows('SELECT * FROM users'):rows(`SELECT id,name FROM users WHERE active=1 AND id IN(SELECT leader_id FROM groups${all?'':` WHERE id IN (${marks})`} UNION SELECT assistant_id FROM groups${all?'':` WHERE id IN (${marks})`})`,all?[]:[...g,...g]),
  review&&(can(a,'reports.write')||canCorrectReport(a))?rows('SELECT * FROM issues'+(all?'':` WHERE publisher_id IN (SELECT id FROM publishers${pWhere})`),pubArgs):Promise.resolve([]),
  (full||view==='audit')&&can(a,'audit')?rows('SELECT * FROM audit ORDER BY at DESC LIMIT 500'):Promise.resolve([]),(full||view==='import')&&can(a,'import')?rows('SELECT * FROM imports ORDER BY created_at DESC'):Promise.resolve([]),
  (dashboard||masters)?rows('SELECT DISTINCT month FROM reports WHERE '+reportScope,scopeArgs):Promise.resolve([]),
  !review&&(can(a,'reports.write')||canCorrectReport(a))?rows(
   `SELECT (SELECT count(*) FROM corrections WHERE state='pending'${all?'':` AND publisher_id IN (SELECT id FROM publishers${pWhere})`})+
     (SELECT count(*) FROM issues WHERE state='pending'${all?'':` AND publisher_id IN (SELECT id FROM publishers${pWhere})`}) AS pending`,
   all?[]:[...pubArgs,...pubArgs]
  ):Promise.resolve([])
 ]);
 if(can(a,'users.write')&&us.some(u=>u.credential_state==='error')){
  const failures=await rows("SELECT entity_id,after_json FROM audit WHERE entity='users' AND action=? ORDER BY at DESC LIMIT 500",['Error al preparar acceso']);
  for(const u of us)if(u.credential_state==='error'){const failure=failures.find(f=>f.entity_id===u.id);if(failure)u.access_error=parseJSON<Row>(failure.after_json,{}).message;}
 }
 if(!can(a,'comments.read')){
  const scrub=(value:any):any=>Array.isArray(value)?value.map(scrub):value&&typeof value==='object'?Object.fromEntries(Object.entries(value).map(([key,v])=>[key,key==='comment'?'':scrub(v)])):value;
  for(const r of reps)r.comment='';for(const item of is)item.details=json(scrub(parseJSON(item.details,{})));for(const item of logs){item.before_json=json(scrub(parseJSON(item.before_json,null)));item.after_json=json(scrub(parseJSON(item.after_json,null)));}
 }
 const historiesByPerson=new Map<string,Row[]>();
 for(const history of hs){const entries=historiesByPerson.get(history.publisher_id)||[];entries.push(history);historiesByPerson.set(history.publisher_id,entries);}
 for(const p of pubs){for(const concept of HISTORY_CONCEPTS)p[concept.field]=valueAt(p,concept.id,currentMonth(),historiesByPerson.get(p.id)||[]);Object.assign(p,publisherView(p));}
 if(view==='inactivity'&&!all){
  const excluded=new Set(pubs.filter(p=>!inScope(a,valueAt(p,'group',inactivityMonth,hs))).map(p=>p.id));
  for(const collection of [pubs,reps,hs,is,requests])for(let i=collection.length-1;i>=0;i--)if(excluded.has(collection[i].publisher_id||collection[i].id))collection.splice(i,1);
 }
 if(!can(a,'expelled.read')){
  const restricted=new Set(pubs.filter(p=>p.status==='EXPULSADO').map(p=>p.id));
  if(dashboard){
   for(let i=0;i<pubs.length;i++)if(restricted.has(pubs[i].id))pubs[i]={id:pubs[i].id,alias:'Registro histórico',code:'',group_id:pubs[i].group_id,status:pubs[i].status,preaching_type_id:pubs[i].preaching_type_id,historical_since:pubs[i].historical_since};
   for(let i=reps.length-1;i>=0;i--)if(restricted.has(reps[i].publisher_id)){
    const p=pubs.find(p=>p.id===reps[i].publisher_id)!;
    if(valueAt(p,'status',reps[i].month,hs)==='EXPULSADO')reps.splice(i,1);else reps[i].comment='';
   }
  }else{
   for(const collection of [pubs,reps,hs,is,requests])for(let i=collection.length-1;i>=0;i--)if(restricted.has(collection[i].publisher_id||collection[i].id))collection.splice(i,1);
  }
 }
 return {pending_review:Number(pendingReview[0]?.pending??(requests.filter(r=>r.state==='pending').length+is.filter(r=>r.state==='pending').length)),workspace:view,report_year:dashboard?year:null,report_months:reportMonths.map(r=>r.month),actor:a,publishers:pubs,reports:reps,histories:hs,groups:gs,types,catalogs:cats,campaigns:cs,periods,corrections:requests,profiles:profs,users:us,issues:is,audit:logs,imports:imps};
}
const specs:Record<string,{table:string,permission:string,fields:string[]}>= {
 publisher:{table:'publishers',permission:'publishers.write',fields:['names','surnames','paternal_surname','maternal_surname','deaf','gender','birth_date','baptized','baptism_date','condition','role','status','group_id','preaching_type_id','notes','historical_since']},
 group:{table:'groups',permission:'groups.write',fields:['code','name','leader_id','assistant_id','notes','active','history']},
 type:{table:'preaching_types',permission:'catalogs.write',fields:['name','counts_hours','goal_kind','monthly_goal','annual_goal','monthly_reference','requires_campaign','versions','description','active']},
 catalog:{table:'catalogs',permission:'catalogs.write',fields:['category','name','config','active']},
 campaign:{table:'campaigns',permission:'assignments.write',fields:['name','start_month','end_month','type_id','active','notes']},
 user:{table:'users',permission:'users.write',fields:['email','name','profile_id','groups_json','active','publisher_id']},
 profile:{table:'profiles',permission:'users.write',fields:['name','permissions']}
};
async function syncPublisher(id:string){
 const p=await one('SELECT * FROM publishers WHERE id=?',[id]);if(!p)return;
 const hs=await rows('SELECT * FROM histories WHERE publisher_id=?',[id]);
 const changed=HISTORY_CONCEPTS.map(c=>({...c,value:valueAt(p,c.id,currentMonth(),hs)})).filter(c=>c.value!==p[c.field]);
 if(changed.length)await statement(`UPDATE publishers SET ${changed.map(c=>`${c.field}=?`).join(',')},version=version+1 WHERE id=?`,[...changed.map(c=>c.value),id]).run();
}
async function publisherScope(a:Row,p:Row,month=currentMonth()){
 const hs=await rows('SELECT * FROM histories WHERE publisher_id=? AND kind=?',[p.id,'group']);requireScope(a,valueAt(p,'group',month,hs));
}
async function validateAssignment(a:Row,p:Row,h:Row){
 if(!HISTORY_CONCEPTS.some(c=>c.id===h.kind))throw new ApiError('Vigencia desconocida.');
 if(!validateMonth(h.start_month)||h.end_month&&(!validateMonth(h.end_month)||h.end_month<h.start_month))throw new ApiError('Revisa los meses de vigencia.');
 if(h.kind==='status'){const hs=await rows("SELECT * FROM histories WHERE publisher_id=? AND kind='status'",[p.id]);const old=h.id?hs.find(x=>x.id===h.id):null;if(h.value==='INACTIVO'||old&&(old.value==='INACTIVO'||old.origin?.startsWith('automatic')||old.origin==='reviewed_baseline')||h.value==='ACTIVO'&&valueAt(p,'status',h.start_month,hs)==='INACTIVO')throw new ApiError('Actividad e inactividad se calculan por informes. Resuelve antecedentes dudosos en Revisión y correcciones.');}
 if(!String(h.value||'').trim())throw new ApiError('Selecciona un valor para la vigencia.');
 if(h.kind==='group'){
  const g=await one('SELECT * FROM groups WHERE id=? AND active=1',[h.value]);if(!g)throw new ApiError('Selecciona un grupo habilitado.');requireScope(a,h.value);
 }else if(h.kind==='preaching'){
  const raw=await one('SELECT * FROM preaching_types WHERE id=?',[h.value]),t=typeVersion(raw,h.start_month);
  if(!t?.active)throw new ApiError('Selecciona un tipo de predicación vigente.');
  if(t.requires_campaign){const c=await one('SELECT * FROM campaigns WHERE id=? AND active=1',[h.campaign_id]);
   if(!c||c.type_id!==h.value||h.start_month<c.start_month||!h.end_month||h.end_month>c.end_month)throw new ApiError('La asignación debe estar dentro de una campaña habilitada, con mes inicial y final.');
  }else h.campaign_id=null;
 }else if(!await one('SELECT * FROM catalogs WHERE id=? AND category=? AND active=1',[h.value,h.kind]))throw new ApiError('Selecciona un valor habilitado del concepto.');
 if(h.next_value&&h.kind!=='preaching')await validateAssignment(a,p,{kind:h.kind,value:h.next_value,start_month:h.end_month});
}
async function transition(a:Row,p:Row,h:Row){
 const histories=await rows('SELECT * FROM histories WHERE publisher_id=?',[p.id]);let plan;
 try{plan=planTimeline(p,histories,h,a.id,uid);}catch(e:any){throw new ApiError(e.message,e.status||400);}
 const qs:Prepared[]=[];
 for(const old of plan.removed){qs.push(statement('DELETE FROM histories WHERE id=? AND version=?',[old.id,old.version]));qs.push(auditStatement(a,'Sustituir retorno automático','histories',old.id,old,null,h.notes));}
 for(const {before,after} of plan.updated){qs.push(statement('UPDATE histories SET value=?,end_month=?,campaign_id=?,notes=?,origin=?,unverified=?,version=version+1 WHERE id=? AND version=?',[after.value,after.end_month,after.campaign_id,after.notes,after.origin,after.unverified,before.id,before.version]));qs.push(auditStatement(a,before.start_month===h.start_month?'Corregir vigencia':'Finalizar vigencia anterior','histories',before.id,before,{...after,version:before.version+1},h.notes,true));}
 for(const row of plan.inserted){qs.push(statement('INSERT INTO histories(id,publisher_id,kind,value,start_month,end_month,campaign_id,notes,origin,unverified,created_by) VALUES(?,?,?,?,?,?,?,?,?,?,?)',Object.values(row)));qs.push(auditStatement(a,row.origin.startsWith('return:')?'Programar continuidad':'Asignar vigencia','histories',row.id,null,row,h.notes));}
 return qs;
}
async function saveEntity(a:Row,entity:string,input:Row){
 const s=specs[entity];if(!s)throw new ApiError('Entidad desconocida.');requirePermission(a,s.permission);
 const existing=input.id?await one(`SELECT * FROM ${s.table} WHERE id=?`,[input.id]):undefined;
 const id=existing?.id||input.id||uid(),values:Row={};for(const k of s.fields)if(input[k]!==undefined)values[k]=input[k];
 const qs:Prepared[]=[];
 if(entity==='publisher'){
  if(existing)await publisherScope(a,existing);if(values.group_id)requireScope(a,values.group_id);
  const start=input.effective_month||currentMonth();if(!validateMonth(start))throw new ApiError('Selecciona un mes de vigencia válido.');
  if(existing&&input.code!==undefined&&input.code!==existing.code)throw new ApiError('El código único lo administra el sistema.');
  if(values.deaf!==undefined&&![0,1,true,false].includes(values.deaf))throw new ApiError('Selecciona Sí o No en Sordo(a).');
  if(Object.hasOwn(input,'record_alias'))values.alias=input.record_alias;
  Object.assign(values,identityValues(values,existing));
  if(values.alias.length>160)throw new ApiError('El apodo admite hasta 160 caracteres.');
  if(!values.names||!values.surnames||!['MASCULINO','FEMENINO'].includes(values.gender||existing?.gender))throw new ApiError('Completa nombres, apellidos y sexo.');
  if(!existing){values.historical_since=start;if(values.status==='INACTIVO')throw new ApiError('La inactividad la determina el sistema mediante los informes.');values.status=values.status||'ACTIVO';}
  if(values.baptized===0)values.baptism_date=null;
  const hs=existing?await rows('SELECT * FROM histories WHERE publisher_id=?',[existing.id]):[];
  if(existing)for(const {field,id:kind} of HISTORY_CONCEPTS){
   if(values[field]===undefined)continue;
   const old=historyAt(existing,kind,start,hs),campaignChange=kind==='preaching'&&input.campaign_id&&(input.campaign_id!==old?.campaign_id||input.end_month!==old?.end_month);
   if(values[field]!==valueAt(existing,kind,start,hs)||campaignChange){
    requirePermission(a,'assignments.write');
    const h={kind,value:values[field],start_month:start,end_month:kind==='preaching'?input.end_month||null:null,campaign_id:kind==='preaching'?input.campaign_id||null:null,notes:input.reason||'Cambio en ficha del publicador'};
    await validateAssignment(a,existing,h);qs.push(...await transition(a,existing,h));
   }
   values[field]=existing[field];
  }
 }
 if(entity==='group')for(const key of ['leader_id','assistant_id'])if(values[key]){const u=await one('SELECT * FROM users WHERE id=? AND active=1',[values[key]]);if(!u)throw new ApiError('Selecciona un responsable con usuario habilitado.');}
 if(entity==='campaign'){
  const c={...existing,...values};if(!String(c.name||'').trim()||!validateMonth(c.start_month)||!validateMonth(c.end_month)||c.end_month<c.start_month)throw new ApiError('La campaña necesita un nombre y un rango mensual válido.');
  const t=await one('SELECT * FROM preaching_types WHERE id=? AND active=1',[c.type_id]);if(!t?.requires_campaign)throw new ApiError('Selecciona un tipo de predicación que requiera campaña.');
  if(existing){const linked=await rows('SELECT * FROM histories WHERE campaign_id=? AND kind=?',[id,'preaching']);if(linked.some(h=>h.value!==c.type_id||h.start_month<c.start_month||!h.end_month||h.end_month>c.end_month))throw new ApiError('El cambio dejaría asignaciones fuera de la campaña. Revisa primero sus vigencias.');}
 }
 if(entity==='user'){
  if(values.email)values.email=String(values.email).toLowerCase().trim();const groupList=parseJSON<string[]>(values.groups_json,[]);if(groupList.some((x:any)=>typeof x!=='string'))throw new ApiError('Grupos inválidos.');
  if(!existing){values.must_change_password=1;values.credential_state='pending';}
  if(existing?.subject&&values.email&&values.email!==existing.email)throw new ApiError('El correo de una cuenta vinculada no se puede sustituir. Crea otro usuario si corresponde.');
  if(existing?.id===a.id&&(values.active===0||values.profile_id&&values.profile_id!=='admin'))throw new ApiError('Conserva tu acceso de administrador mientras administras el sistema.');
 }
 if(entity==='profile'){const ps=parseJSON<string[]>(values.permissions,[]);if(ps.some(p=>!PERMISSIONS.some(([k])=>k===p)))throw new ApiError('Permiso desconocido.');if(id==='admin'&&PERMISSIONS.some(([k])=>!can({permissions:ps},k)))throw new ApiError('El perfil Administrador debe conservar todos los permisos.');}
 if(entity==='type')for(const key of ['monthly_goal','annual_goal','monthly_reference'])if(values[key]!=null&&(typeof values[key]!=='number'||!Number.isFinite(values[key])||values[key]<0))throw new ApiError('Las metas deben ser números no negativos.');
 if(entity==='type'&&!existing)values.versions=json([{since:input.effective_month||currentMonth(),...Object.fromEntries(['counts_hours','goal_kind','monthly_goal','annual_goal','monthly_reference','requires_campaign'].map(k=>[k,values[k]??null]))}]);
 if(entity==='type'&&existing){
  const since=input.effective_month;if(!validateMonth(since))throw new ApiError('Selecciona el mes inicial de esta versión de la meta.');
  const versions=parseJSON<Row[]>(existing.versions,[]).filter(v=>v.since!==since);versions.push({since,...Object.fromEntries(['counts_hours','goal_kind','monthly_goal','annual_goal','monthly_reference','requires_campaign'].map(k=>[k,values[k]??existing[k]]))});values.versions=json(versions);
 }
 if(existing){if(input.version!==existing.version)throw new ApiError('Otro usuario modificó este registro. Actualiza antes de guardar.',409);
  const keys=Object.keys(values);if(!keys.length)return {id};qs.push(statement(`UPDATE ${s.table} SET ${keys.map(k=>`${k}=?`).join(',')},version=version+1 WHERE id=? AND version=?`,[...keys.map(k=>values[k]),id,input.version]));qs.push(auditStatement(a,'Actualizar',s.table,id,existing,{...existing,...values},input.reason||'',true));
 }else{const keys=Object.keys(values);qs.push(statement(`INSERT INTO ${s.table}(id,${keys.join(',')}) VALUES(?,${keys.map(()=>'?').join(',')})`,[id,...keys.map(k=>values[k])]));qs.push(auditStatement(a,'Crear',s.table,id,null,values,input.reason||''));}
 const result=await database().batch(qs);const change=result[qs.length-2]?.meta.changes;if(existing&&!change)throw new ApiError('El registro cambió durante el guardado.',409);if(entity==='publisher'){
  if(!existing){const p=(await one('SELECT * FROM publishers WHERE id=?',[id]))!;for(const c of HISTORY_CONCEPTS){const h={kind:c.id,value:p[c.field],start_month:p.historical_since,end_month:c.id==='preaching'?input.end_month||null:null,campaign_id:c.id==='preaching'?input.campaign_id||null:null,notes:input.reason||'Inicio del registro'};if(!h.value)continue;await validateAssignment(a,p,h);await database().batch(await transition(a,p,h));}}
  await syncPublisher(id);
  await statement('SELECT s21.enqueue_publisher_reviews(?)',[id]).run();
  if(!values.surname_review_pending)await statement("UPDATE issues SET state='resolved',resolved_by=?,resolved_at=?,version=version+1 WHERE publisher_id=? AND kind='publisher_identity' AND state='pending'",[a.id,now(),id]).run();
  if(existing&&(input.status!==undefined&&input.status!==existing.status||input.historical_since!==undefined&&input.historical_since!==existing.historical_since)){
   if(input.historical_since&&validateMonth(input.historical_since))await statement('UPDATE s21.status_engine_checkpoints SET since_month=?,dirty=true WHERE publisher_id=?',[input.historical_since,id]).run();
   await statement('SELECT s21.queue_status_evaluation(?)',[id]).run();await statement('SELECT s21.reconcile_status(?)',[id]).run();
  }
 }
 return{id};
}
async function saveReport(a:Row,b:Row){
 await statement("SELECT set_config('s21.actor',?,true)",[a.id]).run();
 if(!validateMonth(b.month)||b.month>lastClosedMonth())throw new ApiError('Solo puedes registrar o corregir informes hasta el mes anterior al actual.');
 const p=await one('SELECT * FROM publishers WHERE id=?',[b.publisher_id]);if(!p)throw new ApiError('Publicador no encontrado.',404);
 const hs=await rows('SELECT * FROM histories WHERE publisher_id=?',[p.id]);const old=await one('SELECT * FROM reports WHERE publisher_id=? AND month=?',[p.id,b.month]);
 const group=old?.group_id||valueAt(p,'group',b.month,hs);requireScope(a,group);
 const period=await one('SELECT * FROM periods WHERE month=?',[b.month]);if(period?.state==='closed')throw new ApiError('Este período está cerrado. Un perfil autorizado debe reabrirlo.',409);
 if(old&&old.version!==b.version)throw new ApiError('Otro usuario actualizó este informe. Recarga para revisar los cambios.',409);
 const correction=!!old&&(old.state!=='draft'||!can(a,'reports.write')||!!b.resolveQuality||!!b.reset);if(!correction)requirePermission(a,'reports.write');if(b.resolveQuality)requirePermission(a,'reports.correct');if(correction){if(!canCorrectReport(a,group))throw new ApiError('Tu perfil no permite corregir este informe.',403);if(!String(b.reason||'').trim())throw new ApiError('Indica el motivo de la corrección.');}
 if(b.submit&&!correction)requirePermission(a,'reports.submit');
 if(b.type_id!==undefined&&old&&b.type_id!==old.type_id){requirePermission(a,'reports.correct');if(!String(b.reason||'').trim())throw new ApiError('Indica el motivo del cambio de tipo.');}
 const typeId=b.type_id!==undefined&&can(a,'reports.correct')?(b.type_id||valueAt(p,'preaching',b.month,hs)||'PUB'):old?.type_id||valueAt(p,'preaching',b.month,hs)||'PUB';
 const rawType=await one('SELECT * FROM preaching_types WHERE id=?',[typeId]),t=typeVersion(rawType,b.month);if(!t)throw new ApiError('Tipo de predicación desconocido.');
 if(t.requires_campaign&&typeId!==old?.type_id){const h=historyAt(p,'preaching',b.month,hs),c=h?.campaign_id?await one('SELECT * FROM campaigns WHERE id=?',[h.campaign_id]):null;if(!c||h?.value!==typeId||b.month<c.start_month||b.month>c.end_month)throw new ApiError('Asigna primero la campaña de este mes en la vigencia del publicador.');}
 const counts=old&&typeId===old.type_id?!!old.counts_hours:!!t.counts_hours;
 const value:Row={};for(const key of ['participation','hours','courses'])value[key]=Object.hasOwn(b,key)?b[key]??null:old?.[key]??null;
 value.comment=String(Object.hasOwn(b,'comment')?b.comment||'':old?.comment||'').slice(0,20000);
 if(b.reset){value.participation=null;value.hours=null;value.courses=null;value.comment='';}
 const cleared=!!old&&(['participation','hours','courses'].some(k=>old[k]!=null&&value[k]==null)||!!old.comment&&!value.comment);
 if(cleared||b.reset){requirePermission(a,'reports.clear');requirePermission(a,'reports.correct');if(!String(b.reason||'').trim())throw new ApiError('Indica el motivo de los datos que dejas vacíos.');}
 if((b.submit||correction||b.reset)&&value.participation==null&&(value.hours!=null||value.courses!=null))throw new ApiError('Para dejar la participación vacía, deja también las horas y los cursos sin dato.');
 const errs=validateReport(value,counts,!!b.submit||!!correction,!!old&&can(a,'reports.clear')&&can(a,'reports.correct'));if(errs.length)throw new ApiError(errs.join(' '));
 if(old&&parseJSON<string[]>(old.quality,[]).includes('duplicado_conflictivo')&&!can(a,'reports.correct'))throw new ApiError('Este informe tiene un duplicado pendiente de revisión.');
 if(b.confirmContinuous)requirePermission(a,'reports.correct');
 const id=old?.id||uid(),time=now(),quality=b.confirmContinuous?json(parseJSON<string[]>(old?.quality,[]).filter(q=>q!=='meta_historica')):b.resolveQuality?'[]':old?.quality||'[]';
 const data={id,publisher_id:p.id,month:b.month,group_id:group,type_id:typeId,counts_hours:counts?1:0,...value,state:value.participation==null?'draft':correction?'corrected':b.submit?'submitted':'draft',quality,source:old?.source||'web',updated_by:a.id,updated_at:time,submitted_at:value.participation!=null&&(correction||b.submit)?time:null};
 const qs=old?[statement('UPDATE reports SET type_id=?,counts_hours=?,participation=?,hours=?,courses=?,comment=?,state=?,quality=?,updated_by=?,updated_at=?,submitted_at=?,version=version+1 WHERE id=? AND version=?',[typeId,counts?1:0,value.participation,value.hours,value.courses,value.comment,data.state,quality,a.id,time,data.submitted_at,id,b.version])]:[statement(`INSERT INTO reports(${Object.keys(data).join(',')}) VALUES(${Object.keys(data).map(()=>'?').join(',')})`,Object.values(data))];
 qs.push(auditStatement(a,cleared||b.reset?'Vaciar datos del informe':correction?'Corregir informe':b.submit?'Enviar informe':'Guardar borrador','reports',id,old,data,b.reason||'',!!old));const result=await database().batch(qs);if(!result[0].meta.changes)throw new ApiError('Conflicto de versión. Recarga el informe.',409);return {id};
}
async function mutation(a:Row,b:Row){
 if(b.action==='family-save')return families.write(a,b.data);
 if(b.action==='aliases-apply')return aliases(a,b);
 if(b.action==='save')return saveEntity(a,b.entity,b.data);
 if(b.action==='report')return saveReport(a,b.data);
 if(b.action==='assignment'){
  requirePermission(a,'assignments.write');const h={...b.data},p=await one('SELECT * FROM publishers WHERE id=?',[h.publisher_id]);if(!p)throw new ApiError('Publicador no encontrado.');await publisherScope(a,p);
  if(h.publisher_version!==undefined&&h.publisher_version!==p.version)throw new ApiError('El publicador cambió. Actualiza antes de guardar.',409);
  await validateAssignment(a,p,h);await database().batch(await transition(a,p,h));await syncPublisher(p.id);if(h.kind==='status'){await statement('SELECT s21.queue_status_evaluation(?)',[p.id]).run();await statement('SELECT s21.reconcile_status(?)',[p.id]).run();}return{};
 }
 if(b.action==='closeHistory'){
  requirePermission(a,'assignments.write');const h=await one('SELECT * FROM histories WHERE id=?',[b.id]);if(!h)throw new ApiError('Vigencia no encontrada.');
  if(h.version!==b.version)throw new ApiError('La vigencia cambió. Actualiza antes de continuar.',409);
  const p=(await one('SELECT * FROM publishers WHERE id=?',[h.publisher_id]))!;await publisherScope(a,p);
  if(!String(b.reason||'').trim())throw new ApiError('Indica el motivo del cierre.');
  if(h.kind!=='preaching'&&!b.next_value)throw new ApiError('Selecciona el valor que debe continuar después del cierre.');
  const change={...h,end_month:b.end_month,next_value:b.next_value,notes:b.reason};await validateAssignment(a,p,change);
  await database().batch(await transition(a,p,change));await syncPublisher(p.id);if(h.kind==='status'){await statement('SELECT s21.queue_status_evaluation(?)',[p.id]).run();await statement('SELECT s21.reconcile_status(?)',[p.id]).run();}return{};
 }
 if(b.action==='period'){
  requirePermission(a,'periods.write');requirePermission(a,'groups.all');if(!validateMonth(b.month)||b.month>lastClosedMonth()||!['open','closed'].includes(b.state)||!String(b.reason||'').trim())throw new ApiError('Indica período, estado y motivo.');const old=await one('SELECT * FROM periods WHERE month=?',[b.month]);if(old&&old.version!==b.version)throw new ApiError('El período fue modificado.',409);await database().batch([statement('INSERT INTO periods(month,state,notes) VALUES(?,?,?) ON CONFLICT(month) DO UPDATE SET state=excluded.state,notes=excluded.notes,version=periods.version+1',[b.month,b.state,b.reason]),auditStatement(a,b.state==='closed'?'Cerrar período':'Reabrir período','periods',b.month,old,b,b.reason)]);return{};
 }
 if(b.action==='correction'){
  requirePermission(a,'reports.write');const r=await one('SELECT * FROM reports WHERE id=?',[b.data.report_id]);if(!r)throw new ApiError('Informe no encontrado.');requireScope(a,r.group_id);if(!String(b.data.message||'').trim())throw new ApiError('Describe la corrección solicitada.');const d={id:uid(),publisher_id:r.publisher_id,report_id:r.id,month:r.month,field:b.data.field||'Informe',message:b.data.message,state:'pending',created_by:a.id,created_at:now()};await database().batch([statement(`INSERT INTO corrections(${Object.keys(d).join(',')}) VALUES(${Object.keys(d).map(()=>'?').join(',')})`,Object.values(d)),auditStatement(a,'Solicitar corrección','corrections',d.id,null,d)]);return{};
 }
 if(b.action==='review-decision'){
  requirePermission(a,'states.reconcile');
  if(typeof b.confirm!=='boolean'||!String(b.reason||'').trim())throw new ApiError('Selecciona Sí o No y explica la decisión.');
  const issue=await one('SELECT * FROM issues WHERE id=?',[b.id]);
  if(!issue||issue.state!=='pending'||issue.version!==b.version)throw new ApiError('La revisión cambió. Actualiza antes de decidir.',409);
  const p=await one('SELECT * FROM publishers WHERE id=?',[issue.publisher_id]);if(!p)throw new ApiError('Publicador no encontrado.');await publisherScope(a,p);
  const details=parseJSON<Row>(issue.details,{});
  if(issue.kind==='status_baseline'){
   const signature=(await one('SELECT s21.status_evidence_signature(?) AS signature',[p.id]))!.signature;
   if(signature!==details.source_signature)throw new ApiError('Los informes o las vigencias cambiaron. Actualiza la revisión.',409);
   await statement('SELECT s21.queue_status_evaluation(?)',[p.id]).run();
   await statement("UPDATE s21.status_engine_checkpoints SET reviewed_anchors=jsonb_set(reviewed_anchors,ARRAY[?]::text[],?::text::jsonb,true),dirty=true WHERE publisher_id=?",[details.anchor_id,json({valid:b.confirm,reviewed_by:a.id,at:now(),reason:b.reason,issue_id:issue.id}),p.id]).run();
   await statement("SELECT set_config('s21.actor',?,true)",[a.id]).run();
   await statement('SELECT s21.reconcile_status(?)',[p.id]).run();
  }else if(issue.kind==='preaching_classification'){
   requirePermission(a,'reports.correct');
   const report=await one('SELECT * FROM reports WHERE id=?',[details.report_id]);
   if(!report||b.confirm&&(report.type_id!=='PA'||!parseJSON<string[]>(report.quality,[]).includes('meta_historica')))throw new ApiError('La clasificación del informe cambió. Actualiza antes de decidir.',409);
   if(b.confirm)await saveReport(a,{...report,type_id:'PAC',confirmContinuous:true,reason:b.reason,submit:true});
  }else throw new ApiError('Esta revisión requiere corregir los datos de la ficha.');
  await database().batch([statement("UPDATE issues SET state='resolved',resolved_by=?,resolved_at=?,details=?,version=version+1 WHERE id=? AND version=?",[a.id,now(),json({...details,decision:b.confirm,decision_reason:b.reason}),issue.id,b.version]),auditStatement(a,'Resolver antecedente revisado','issues',issue.id,issue,{decision:b.confirm},b.reason)]);
  return {publisher_id:p.id,state:(await one('SELECT status FROM publishers WHERE id=?',[p.id]))!.status};
 }
 if(b.action==='resolve'){
  requirePermission(a,'reports.correct');const table=b.entity==='correction'?'corrections':'issues',old=await one(`SELECT * FROM ${table} WHERE id=?`,[b.id]);if(old&&['status_baseline','preaching_classification'].includes(old.kind))throw new ApiError('Responde Sí o No en la revisión antes de ejecutar la lógica.');if(old?.kind==='publisher_identity'&&(await one('SELECT surname_review_pending FROM publishers WHERE id=?',[old.publisher_id]))?.surname_review_pending)throw new ApiError('Primero confirma los apellidos en la ficha del publicador.');if(!old)throw new ApiError('Incidencia no encontrada.');if(old.publisher_id){const p=await one('SELECT * FROM publishers WHERE id=?',[old.publisher_id]);requireScope(a,p!.group_id);}if(!String(b.reason||'').trim())throw new ApiError('Indica la solución aplicada.');await database().batch([statement(`UPDATE ${table} SET state='resolved',resolved_by=?,resolved_at=?,version=version+1 WHERE id=? AND version=?`,[a.id,now(),old.id,b.version]),auditStatement(a,'Resolver revisión',table,old.id,old,{state:'resolved'},b.reason,true)]);return{};
 }
 if(b.action==='export'){
  if(!Array.isArray(b.ids)||!b.ids.length||b.ids.some((id:unknown)=>typeof id!=='string'))throw new ApiError('Selecciona los publicadores que deseas exportar.');
  const ids=[...new Set<string>(b.ids)];
  requirePermission(a,ids.length>1?'pdf.bulk':'pdf.single');
  if(!validDate(b.cutoff)||b.cutoff>today())throw new ApiError('Selecciona una fecha de corte válida.');
  if(b.mode&&!['organized','group','type','status','flat'].includes(b.mode))throw new ApiError('Organización desconocida.');
  const yearError=validateExportYears(b.years);if(yearError)throw new ApiError(yearError);
  const data=await state(a,b.mode?'review':'full');
  const selected=new Set(ids);
  const available=new Set(data.publishers.map(p=>p.id));
  if(ids.some(id=>!available.has(id)))throw new ApiError('La selección contiene personas fuera de tu ámbito.',403);
  const missingAlias=data.publishers.filter(p=>selected.has(p.id)&&!recordAlias(p));
  if(missingAlias.length)throw new ApiError(`Completa el apodo en la ficha antes de exportar: ${missingAlias.slice(0,3).map(p=>p.full_name||p.code).join(', ')}${missingAlias.length>3?` y ${missingAlias.length-3} más`:''}.`);
  if(b.mode){
   data.publishers=data.publishers.filter(p=>selected.has(p.id));
   data.histories=data.histories.filter(h=>selected.has(h.publisher_id));
   data.reports=data.reports.filter(r=>selected.has(r.publisher_id));
   data.issues=data.issues.filter(i=>selected.has(i.publisher_id));
  }
  for(const person of data.publishers.filter(p=>selected.has(p.id))){
   const status=valueAt(person,'status',b.cutoff.slice(0,7),data.histories);requireScope(a,valueAt(person,'group',b.cutoff.slice(0,7),data.histories));
   if(status==='EXPULSADO')requirePermission(a,'expelled.read');
   if(b.mode==='organized'&&!['ACTIVO','INACTIVO','EXPULSADO'].includes(status))throw new ApiError('Este estado requiere otra organización.');
  }
  if(b.historical!==undefined&&typeof b.historical!=='boolean'||b.manual_missing!==undefined&&typeof b.manual_missing!=='boolean')throw new ApiError('Opciones de exportación inválidas.');
  const options={historical:!!b.historical,manualMissing:!!b.manual_missing};if(options.manualMissing)requirePermission(a,'assignments.write');
  const context=Object.fromEntries(data.publishers.filter(p=>selected.has(p.id)).map(p=>[p.id,exportYears(p,data,b.cutoff,b.years,currentMonth(),options)]));
  data.reports=data.reports.filter(r=>selected.has(r.publisher_id)&&b.years.includes(serviceYear(r.month)));
  const familyOrder=b.mode==='organized'?await families.asOf(a,b.cutoff,ids):[];
  await auditStatement(a,'Exportar S-21','export',uid(),null,{ids,years:b.years,cutoff:b.cutoff}).run();
  return {data:{...data,families:familyOrder,export_context:context,export_options:options}};
 }
 if(b.action==='backup'){
  requirePermission(a,'backup');
  const backup:Row=await state(a);
  if(can(a,'families.read'))backup.families=await families.list(a);
  if(can(a,'families.history')&&can(a,'groups.all'))backup.family_revisions=await rows('SELECT * FROM family_revisions ORDER BY family_id,version');
  if(can(a,'aliases.manage')&&can(a,'groups.all'))backup.alias_changes=await rows('SELECT * FROM alias_changes ORDER BY changed_at,id');
  return {backup,format:'s21-monterrico-v2',createdAt:now()};
 }
 throw new ApiError('Operación no reconocida.');
}

const importFields:Record<string,string[]>={groups:['id',...specs.group.fields],publishers:['id','code','full_name','alias','legacy_code','legacy_alias','surname_review_pending',...specs.publisher.fields],reports:['id','publisher_id','month','group_id','type_id','counts_hours','participation','hours','courses','comment','state','quality','source','updated_by','updated_at','submitted_at'],histories:['id','publisher_id','kind','value','start_month','end_month','campaign_id','notes','origin','unverified','created_by'],issues:['id','publisher_id','month','kind','message','details','state']};
async function importChunk(a:Row,b:Row){
 requirePermission(a,'import');requirePermission(a,'groups.all');if(b.action==='start'){const id=uid();await database().batch([statement('INSERT INTO imports(id,filename,created_at,created_by,summary) VALUES(?,?,?,?,?)',[id,b.filename,now(),a.id,json({...b.summary,state:'loading'})]),auditStatement(a,'Iniciar importación','imports',id,null,b.summary)]);return{id};}
 const job=await one('SELECT * FROM imports WHERE id=?',[b.job]);if(!job)throw new ApiError('Importación no encontrada.');
 if(b.action==='finish'){const summary={...parseJSON(job.summary,{}),state:'completed'};await database().batch([statement('UPDATE imports SET summary=? WHERE id=?',[json(summary),b.job]),auditStatement(a,'Finalizar importación','imports',b.job,null,summary)]);return{};}
 const fields=importFields[b.entity];if(!fields||!Array.isArray(b.rows)||b.rows.length>25)throw new ApiError('Lote de importación inválido.');
 const qs=[];for(const input of b.rows){const row={...input};if(b.entity==='publishers'){
   requireScope(a,row.group_id);
   if(!row.id||!row.names||!row.surnames)throw new ApiError('Publicador incompleto.');
   const sourceCode=row.legacy_code||row.code;
   const matches=await rows('SELECT * FROM publishers WHERE id=? OR code=? OR legacy_code=?',[row.id,sourceCode,sourceCode]);
   if(matches.length>1)throw new ApiError('El identificador y el código de origen corresponden a personas distintas. Revisa la importación.',409);
   const existing=matches[0];if(existing)await publisherScope(a,existing);
   if(existing){row.status=existing.status;row.historical_since=existing.historical_since;}
   row.alias=Object.hasOwn(row,'record_alias')?row.record_alias:existing?.alias||'';
   Object.assign(row,identityValues(row,existing));
   row.id=existing?.id||row.id;
   row.code=existing?.code||(await one('SELECT s21.next_publisher_code() AS code'))!.code;
   row.legacy_code=existing?.legacy_code||sourceCode||null;
   row.legacy_alias=existing?.legacy_alias||existing?.alias||row.legacy_alias||null;
  }
  if(b.entity==='reports'){if(!validateMonth(row.month)||row.month>lastClosedMonth()||!['draft','submitted','corrected'].includes(row.state))throw new ApiError('Solo puedes importar informes hasta el mes anterior al actual.');requireScope(a,row.group_id);row.updated_by=a.id;row.updated_at=now();}
  if(b.entity==='histories'){if(!validateMonth(row.start_month)||row.end_month&&(!validateMonth(row.end_month)||row.end_month<row.start_month))throw new ApiError('Vigencia inválida.');if(row.kind==='status'&&await one("SELECT id FROM histories WHERE publisher_id=? AND kind='status' LIMIT 1",[row.publisher_id]))throw new ApiError('La importación no reemplaza vigencias de estado existentes. Revisa el antecedente por separado.');if(row.kind==='status'&&row.origin==='excel')row.unverified=1;row.created_by=a.id;}
  if(b.entity==='issues')row.state='pending';
  const updating=fields.filter(k=>k!=='id');qs.push(statement(`INSERT INTO ${b.entity}(${fields.join(',')}) VALUES(${fields.map(()=>'?').join(',')}) ON CONFLICT(${b.entity==='reports'?'publisher_id,month':b.entity==='publishers'?'id':'id'}) DO UPDATE SET ${updating.map(k=>`${k}=excluded.${k}`).join(',')}${b.entity==='issues'?'':',version='+b.entity+'.version+1'}`,fields.map(k=>row[k]??null)));
 }
 qs.push(auditStatement(a,'Importar lote',b.entity,b.job,null,{count:b.rows.length,mode:'upsert'}));await database().batch(qs);return{count:b.rows.length};
}

return {actor,state,readFeature,mutation,importChunk,defaults,one,rows,statement};
}

