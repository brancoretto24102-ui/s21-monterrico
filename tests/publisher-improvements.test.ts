import assert from 'node:assert/strict';
import {readdirSync,readFileSync} from 'node:fs';
import {PGlite} from '@electric-sql/pglite';
import {createService} from '../supabase/functions/s21-api/service.ts';
import {createDatabase} from '../supabase/functions/s21-api/database.ts';
import {identityValues,publisherName,publisherView,s21PublisherName,splitSurnames} from '../supabase/functions/s21-api/publisher-identity.ts';
import {computeDashboard,DEFAULT_TYPES,lastClosedMonth,previousMonth,serviceYear,valueAt,type Row} from '../lib/domain.ts';
import {buildExportPlan} from '../lib/export-plan.ts';

process.on('uncaughtException',(e:any)=>{console.error('Publisher improvements:',e.message,e.code||'',e.where||'',e.stack);process.exit(1);});
const pg=new PGlite();
const files=readdirSync('supabase/migrations').filter(f=>f.endsWith('.sql')).sort();
const identityIndex=files.findIndex(f=>f.endsWith('_s21_publisher_identity_and_system_status.sql'));
for(const file of files.slice(0,identityIndex))await pg.exec(readFileSync('supabase/migrations/'+file,'utf8'));
const sql=async(query:string,args:any[]=[])=>{const r=await pg.query(query,args);return r.rows as Row[];};
const raw=async(id:string)=> (await sql('SELECT * FROM s21.publishers WHERE id=$1',[id]))[0];
for(const [id,code,surnames] of [['old','99997','Pérez Ortiz'],['compound','71','De la Cruz Ramírez'],['single','70','Ríos']]){
 await sql("INSERT INTO s21.publishers(id,code,names,surnames,full_name,alias,gender,status,historical_since,group_id) VALUES($1,$2,'Ana María',$3,$3||' Ana María','Ana de antes','FEMENINO','ACTIVO','2024-01','G1')",[id,code,surnames]);
}
const operationalBefore=await sql('SELECT id,code,names,surnames,full_name,alias,status,version FROM s21.publishers ORDER BY id');
await pg.exec(readFileSync('supabase/migrations/'+files[identityIndex],'utf8'));
assert.deepEqual(await sql('SELECT id,code,names,surnames,full_name,alias,status,version FROM s21.publishers ORDER BY id'),operationalBefore,'Migration does not rename people or replace existing codes or activity');
assert.equal((await raw('old')).paternal_surname,'Pérez');assert.equal((await raw('old')).maternal_surname,'Ortiz');
assert.equal((await raw('compound')).surname_review_pending,1);assert.equal((await raw('compound')).paternal_surname,null);
assert.equal((await raw('single')).maternal_surname,'');
assert.equal(splitSurnames('De la Cruz Ramírez').pending,true);
assert.equal(publisherView(await raw('old')).full_name,publisherName(await raw('old')));
assert.equal(publisherView(await raw('old')).legacy_alias,'Ana de antes');
const original=await raw('old');
assert.equal(identityValues({deaf:1},original).full_name,original.full_name,'Unrelated changes preserve the registered official name');
assert.equal(s21PublisherName({...original,deaf:1}),'Ana de antes (Sorda)');
assert.equal(s21PublisherName({...original,deaf:1,gender:'MASCULINO'}),'Ana de antes (Sordo)');

for(const file of files.slice(identityIndex+1))await pg.exec(readFileSync('supabase/migrations/'+file,'utf8'));
const owner={userId:'owner',email:'owner@example.test',displayName:'Synthetic Owner'};
const leader={userId:'leader',email:'leader@example.test',displayName:'Synthetic Leader'};
const assistant={userId:'assistant',email:'assistant@example.test',displayName:'Synthetic Assistant'};
function service(client:any,who=owner){return createService(createDatabase(async(q,args)=>{const r=await client.query(q,args);return {rows:r.rows,count:r.affectedRows??r.rows.length};}),who);}
const root=service(pg);await root.defaults();
for(const [who,profile] of [[owner,'admin'],[leader,'encargado'],[assistant,'auxiliar']] as const)await root.statement('INSERT INTO users(id,subject,email,name,profile_id,groups_json) VALUES(?,?,?,?,?,?)',[who.userId,who.userId,who.email,who.displayName,profile,'["G1"]']).run();
const run=(body:Row,who=owner)=>pg.transaction(async tx=>{const s=service(tx,who);return s.mutation(await s.actor(),body) as Promise<Row>;});
const save=(data:Row)=>run({action:'save',entity:'publisher',data});
const create=(id:string,extra:Row={})=>save({id,names:'José Andrés',paternal_surname:'Prueba',maternal_surname:'Sintética',gender:'MASCULINO',group_id:'G1',preaching_type_id:'PUB',effective_month:'2024-01',...extra});
await create('generated',{code:'USER-CODE',record_alias:'Independent name',full_name:'Another name'});
assert.equal((await raw('generated')).code,'99998');assert.equal((await raw('generated')).alias,'Independent name');
await Promise.all([create('next-a'),create('next-b')]);
assert.deepEqual((await sql("SELECT code FROM s21.publishers WHERE id IN ('next-a','next-b') ORDER BY code")).map(p=>p.code),['100000','99999']);
await assert.rejects(async()=>save({...await raw('generated'),code:'REPLACED',effective_month:'2024-01'}),/código/);
await assert.rejects(()=>sql("UPDATE s21.publishers SET code='REPLACED' WHERE id='generated'"),/código/);
await assert.rejects(()=>create('manual-inactive',{status:'INACTIVO'}),/sistema/);
await assert.rejects(()=>run({action:'assignment',data:{publisher_id:'generated',kind:'status',value:'INACTIVO',start_month:lastClosedMonth(),notes:'Manual'}}),/calculan/);
const firstHistory=(await sql("SELECT * FROM s21.histories WHERE publisher_id='generated' AND kind='status'"))[0];
await assert.rejects(()=>run({action:'closeHistory',id:firstHistory.id,version:firstHistory.version,end_month:lastClosedMonth(),next_value:'INACTIVO',reason:'Manual'}),/calculan/);
await sql('SELECT s21.enqueue_publisher_reviews()');
assert.equal((await sql("SELECT * FROM s21.issues WHERE publisher_id='compound' AND kind='publisher_identity' AND state='pending'")).length,1);
await save({...await raw('compound'),paternal_surname:'De la Cruz',maternal_surname:'Ramírez',effective_month:'2024-01',reason:'Confirmed synthetic identity'});
assert.equal((await raw('compound')).surname_review_pending,0);
assert.equal((await sql("SELECT * FROM s21.issues WHERE publisher_id='compound' AND state='pending'")).length,0);
const dashboard=await root.state(await root.actor(),'masters');
assert(dashboard.publishers.every(p=>p.alias===(p.record_alias||p.full_name)),'Lists use the manual alias or identify unnamed records by official name');
const hugeName='Árbol '.repeat(100),planData={publishers:[{...await raw('generated'),record_alias:hugeName,full_name:hugeName}],histories:[],reports:[],groups:[],types:DEFAULT_TYPES,catalogs:[]};
const filename=buildExportPlan(planData,['generated'],'2026-11-30','flat')[0].filename;
assert(Buffer.byteLength(filename)<220,'Full names produce filesystem-safe export names');

const month=lastClosedMonth(),months=[month];for(let i=0;i<5;i++)months.unshift(previousMonth(months[0]));
await create('group-person');await create('other-group',{group_id:'G2'});
for(const date of months)await run({action:'report',data:{publisher_id:'group-person',month:date,participation:'NO',courses:0,submit:true}},leader);
assert.equal((await raw('group-person')).status,'INACTIVO');
let report=(await sql('SELECT * FROM s21.reports WHERE publisher_id=$1 AND month=$2',['group-person',months[1]]))[0];
await assert.rejects(()=>run({action:'report',data:{...report,participation:'SI',reason:'Assistant correction'}},assistant),/no permite/);
await assert.rejects(()=>run({action:'report',data:{...report,participation:'SI',type_id:'PR',hours:50,reason:'Not authorized to change ministry'}},leader),/no permite/);
await run({action:'report',data:{...report,participation:'SI',reason:'Historical participation confirmed'}},leader);
assert.equal((await raw('group-person')).status,'ACTIVO','A group leader historical correction removes an unsupported six-NO streak');
assert.equal((await sql("SELECT * FROM s21.histories WHERE publisher_id='group-person' AND kind='status' AND value='INACTIVO'")).length,0);
await assert.rejects(()=>run({action:'report',data:{publisher_id:'other-group',month,participation:'SI',reason:'Outside scope',submit:true}},leader),/ámbito/);
assert((await service(pg,leader).readFeature(await service(pg,leader).actor(),new URLSearchParams({view:'person-reports',id:'group-person'})) as Row).reports.length===6);

// Legacy inactive anchors are reversible. Same-month SI wins without a manual state edit.
async function legacy(id:string,at=month){
 await create(id);
 await sql("UPDATE s21.histories SET end_month=$2 WHERE publisher_id=$1 AND kind='status'",[id,previousMonth(at)]);
 await sql("INSERT INTO s21.histories(id,publisher_id,kind,value,start_month,origin,created_by) VALUES($1,$2,'status','INACTIVO',$3,'legacy','fixture')",[id+'-anchor',id,at]);
 await sql("UPDATE s21.publishers SET status='INACTIVO' WHERE id=$1",[id]);
}
await legacy('same-month');
await run({action:'report',data:{publisher_id:'same-month',month,participation:'SI',courses:0,submit:true}});
assert.equal((await raw('same-month')).status,'ACTIVO');
assert.equal(valueAt(await raw('same-month'),'status',month,await root.rows('SELECT * FROM histories WHERE publisher_id=?',['same-month'])),'ACTIVO');
assert.equal((await sql("SELECT * FROM s21.issues WHERE publisher_id='same-month' AND kind='status_baseline' AND state='pending'")).length,0);
report=(await sql("SELECT * FROM s21.reports WHERE publisher_id='same-month'"))[0];
await run({action:'report',data:{...report,participation:'NO',reason:'Withdraw incorrect SI'}});
assert.equal((await raw('same-month')).status,'INACTIVO','Removing the same-month evidence restores the saved baseline until review');
let issue=(await sql("SELECT * FROM s21.issues WHERE publisher_id='same-month' AND kind='status_baseline' AND state='pending'"))[0];
assert(issue);
await assert.rejects(()=>run({action:'review-decision',id:issue.id,version:issue.version,confirm:false,reason:'Not authorized'},leader),/no permite/);
await assert.rejects(()=>run({action:'resolve',id:issue.id,version:issue.version,reason:'Skip decision'}),/Sí o No/);
report=(await sql("SELECT * FROM s21.reports WHERE publisher_id='same-month'"))[0];
await run({action:'report',data:{...report,participation:null,courses:null,reset:true,reason:'Withdraw unconfirmed participation'}});
await assert.rejects(()=>run({action:'review-decision',id:issue.id,version:issue.version,confirm:false,reason:'Stale review'}),/cambió|cambiaron/);
issue=(await sql('SELECT * FROM s21.issues WHERE id=$1',[issue.id]))[0];
await run({action:'review-decision',id:issue.id,version:issue.version,confirm:false,reason:'No valid inactive antecedent'});
assert.equal((await raw('same-month')).status,'ACTIVO');
assert.equal((await sql('SELECT * FROM s21.histories WHERE id=$1',['same-month-anchor']))[0].origin,'reviewed_baseline');
await legacy('confirm-baseline');await sql('SELECT s21.enqueue_publisher_reviews($1)',['confirm-baseline']);
const baselineBefore=await raw('confirm-baseline');
issue=(await sql("SELECT * FROM s21.issues WHERE publisher_id='confirm-baseline' AND kind='status_baseline' AND state='pending'"))[0];
assert.deepEqual(await raw('confirm-baseline'),baselineBefore,'Questions do not change publisher state');
await run({action:'review-decision',id:issue.id,version:issue.version,confirm:true,reason:'Confirmed historical antecedent'});
assert.equal((await raw('confirm-baseline')).status,'INACTIVO');
await sql('SELECT s21.enqueue_publisher_reviews($1)',['confirm-baseline']);
assert.equal((await sql("SELECT * FROM s21.issues WHERE publisher_id='confirm-baseline' AND kind='status_baseline' AND state='pending'")).length,0);

await sql("INSERT INTO s21.publishers(id,names,surnames,full_name,alias,gender,status,historical_since,group_id) VALUES('no-anchor','Prueba','Sin evidencia','Sin evidencia Prueba','Sin evidencia Prueba','MASCULINO','INACTIVO','2024-01','G1')");
await sql('SELECT s21.enqueue_publisher_reviews($1)',['no-anchor']);
issue=(await sql("SELECT * FROM s21.issues WHERE publisher_id='no-anchor' AND kind='status_baseline' AND state='pending'"))[0];
assert.equal(JSON.parse(issue.details).anchor_id,'baseline');
await run({action:'review-decision',id:issue.id,version:issue.version,confirm:false,reason:'Baseline without evidence rejected'});
assert.equal((await raw('no-anchor')).status,'ACTIVO');

// A decision must also correct historical status when the present status is already active.
await legacy('past-anchor',previousMonth(month));
await sql("UPDATE s21.histories SET end_month=$2 WHERE id=$1",['past-anchor-anchor',previousMonth(month)]);
await sql("INSERT INTO s21.histories(id,publisher_id,kind,value,start_month,origin,created_by) VALUES('present-active','past-anchor','status','ACTIVO',$1,'legacy','fixture')",[month]);
await sql("UPDATE s21.publishers SET status='ACTIVO' WHERE id='past-anchor'");
await sql('SELECT s21.enqueue_publisher_reviews($1)',['past-anchor']);
issue=(await sql("SELECT * FROM s21.issues WHERE publisher_id='past-anchor' AND kind='status_baseline' AND state='pending'"))[0];
await run({action:'review-decision',id:issue.id,version:issue.version,confirm:false,reason:'Historical anchor disproven'});
assert.equal((await sql("SELECT * FROM s21.histories WHERE id='past-anchor-anchor'"))[0].value,'ACTIVO');

const syStart=(serviceYear(month)-1)+'-09';
await create('continuous',{preaching_type_id:'PAC',effective_month:syStart});
const ambiguous=[syStart,syStart===month?previousMonth(month):month];
for(const [i,date] of ambiguous.entries())await sql("INSERT INTO s21.reports(id,publisher_id,month,group_id,type_id,counts_hours,participation,hours,courses,state,quality,updated_at,updated_by) VALUES($1,'continuous',$2,'G1','PA',1,'SI',30,0,'submitted','[\"meta_historica\",\"grupo_historico\"]','now','fixture')",['ambiguous-'+i,date]);
await sql('SELECT s21.enqueue_publisher_reviews($1)',['continuous']);
const pending=await sql("SELECT * FROM s21.issues WHERE publisher_id='continuous' AND kind='preaching_classification' AND state='pending' ORDER BY month");
assert.equal(pending.length,2);
await run({action:'review-decision',id:pending[0].id,version:pending[0].version,confirm:true,reason:'Confirmed continuous month'});
const resolved=(await sql('SELECT * FROM s21.reports WHERE id=$1',[JSON.parse(pending[0].details).report_id]))[0];
assert.equal(resolved.type_id,'PAC');assert.deepEqual(JSON.parse(resolved.quality),['grupo_historico']);
await run({action:'review-decision',id:pending[1].id,version:pending[1].version,confirm:false,reason:'This month was a campaign'});
assert.equal((await sql('SELECT * FROM s21.reports WHERE id=$1',[JSON.parse(pending[1].details).report_id]))[0].type_id,'PA');
await sql('SELECT s21.enqueue_publisher_reviews($1)',['continuous']);
assert.equal((await sql("SELECT * FROM s21.issues WHERE publisher_id='continuous' AND kind='preaching_classification' AND state='pending'")).length,0);

const p={id:'goal',code:'GOAL',alias:'Synthetic',status:'ACTIVO',group_id:'G1',preaching_type_id:'PAC',historical_since:'2050-09'};
const reports=['2050-09','2050-10','2050-11'].map((date,i)=>({id:date,publisher_id:'goal',month:date,group_id:'G1',type_id:i===1?'PA':'PAC',participation:'SI',counts_hours:1,hours:30,state:'submitted',quality:'["meta_historica"]'}));
const goal=computeDashboard({publishers:[p],histories:[],groups:[],reports,types:DEFAULT_TYPES,catalogs:[]},{year:2051,asOf:'2050-12-06',cutoff:'2050-11-30'}).goals;
assert.equal(goal.find(g=>g.type.id==='PAC')?.target,60);assert.equal(goal.find(g=>g.type.id==='PAC')?.hours,60);assert.equal(goal.find(g=>g.type.id==='PAC')?.eligible,2);
assert.equal(goal.find(g=>g.type.id==='PA')?.target,null);assert.equal(goal.find(g=>g.type.id==='PA')?.hours,30);

// Reimporting an old code reuses the immutable publisher and preserves generated identity.
const oldCode=(await raw('old')).code,job=await root.importChunk(await root.actor(),{action:'start',filename:'Synthetic.xlsx',summary:{}});
await root.importChunk(await root.actor(),{action:'chunk',job:job.id,entity:'publishers',rows:[{...await raw('old'),id:'import-renamed-id',code:oldCode,alias:'Ignored old alias'}]});
assert.equal((await raw('old')).code,oldCode);assert.equal((await sql("SELECT * FROM s21.publishers WHERE id='import-renamed-id'")).length,0);
const functions=await sql("SELECT proname,prosecdef,EXISTS(SELECT 1 FROM aclexplode(coalesce(proacl,acldefault('f',proowner))) a WHERE a.grantee=0 AND privilege_type='EXECUTE') AS public_execute FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='s21' AND proname IN ('next_publisher_code','status_evidence_signature','enqueue_publisher_reviews')");
assert.equal(functions.length,3);assert(functions.every(f=>!f.prosecdef&&!f.public_execute));
await pg.close();
console.log('PASS V2.2: shared identity, surname review, deaf S-21 labels, generated immutable codes, safe exports, scoped historical corrections, reversible same-month activation, audited review decisions and monthly continuous goals.');
