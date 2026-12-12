import assert from 'node:assert/strict';
import fs from 'node:fs';
import {PGlite} from '@electric-sql/pglite';
import {createDatabase} from '../supabase/functions/s21-api/database.ts';
import {createService} from '../supabase/functions/s21-api/service.ts';
type Row=Record<string,any>;
const pg=new PGlite();
for(const file of fs.readdirSync('supabase/migrations').filter(f=>f.endsWith('.sql')).sort())await pg.exec(fs.readFileSync('supabase/migrations/'+file,'utf8'));
const rows=async(q:string,args:any[]=[])=>((await pg.query(q,args)).rows as Row[]);
const one=async(q:string,args:any[]=[])=>((await rows(q,args))[0]);
const fixture=async(id:string,origin:string,reviewed=false)=>{
 await pg.query("insert into s21.publishers(id,code,names,surnames,full_name,alias,gender,status,historical_since) values($1,$1,'Prueba','Sintética',$1,$1,'MASCULINO','INACTIVO','2099-01')",[id]);
 await pg.query("insert into s21.histories(id,publisher_id,kind,value,start_month,origin,created_by) values($1,$2,'status','INACTIVO','2099-01',$3,'fixture')",[id+'-anchor',id,origin]);
 if(reviewed){await pg.query('select s21.queue_status_evaluation($1)',[id]);await pg.query("update s21.status_engine_checkpoints set reviewed_anchors=jsonb_build_object($2::text,jsonb_build_object('valid',true,'reason','Confirmed antecedent','reviewed_by','fixture')) where publisher_id=$1",[id,id+'-anchor']);}
 await pg.query("insert into s21.reports(id,publisher_id,month,type_id,participation,state,quality,updated_by,updated_at) values($1,$1,'2099-01','PUB','SI','submitted','[]','fixture','2099-02-01')",[id]);
};
for(const [id,origin,reviewed] of [['manual','manual',false],['reviewed','excel',true],['reviewed-origin','reviewed_baseline',false]] as [string,string,boolean][]){
 await fixture(id,origin,reviewed);
 const plan=(await one("select s21.status_plan($1,'2099-02-01') as plan",[id])).plan;
 assert.equal(plan.proposed_status,'INACTIVO');assert(plan.warnings.some((w:string)=>w.includes('decisión manual o revisada')));
 const before=await rows('select * from s21.reports where publisher_id=$1',[id]);
 await pg.query("select s21.reconcile_status($1,'2099-02-01')",[id]);
 assert.equal((await one('select status from s21.publishers where id=$1',[id])).status,'INACTIVO');
 assert.equal((await one('select origin from s21.histories where id=$1',[id+'-anchor'])).origin,reviewed?'reviewed_baseline':origin);
 assert.deepEqual(await rows('select * from s21.reports where publisher_id=$1',[id]),before);
 assert.equal((await one("select count(*)::int n from s21.issues where publisher_id=$1 and kind='status_engine' and state='pending'",[id])).n,1);
 await pg.query("select s21.reconcile_status($1,'2099-02-01')",[id]);
 assert.equal((await one("select count(*)::int n from s21.issues where publisher_id=$1 and kind='status_engine' and state='pending'",[id])).n,1);
 // A later confirmed SI starts a new active episode, preserving the reviewed boundary.
 await pg.query("insert into s21.reports(id,publisher_id,month,type_id,participation,state,quality,updated_by,updated_at) values($1,$2,'2099-02','PUB','SI','submitted','[]','fixture','2099-03-01')",[id+'-later',id]);
 await pg.query("select s21.reconcile_status($1,'2099-03-01')",[id]);
 assert.equal((await one('select status from s21.publishers where id=$1',[id])).status,'ACTIVO');
}
await fixture('observation','excel');
assert.equal((await one("select s21.status_plan('observation','2099-02-01') plan")).plan.proposed_status,'ACTIVO','Unreviewed import observations still yield to confirmed monthly evidence');
const identity={userId:'synthetic-admin',email:'admin@example.test',displayName:'Synthetic Admin'};
const service=createService(createDatabase(async(q,args)=>{const r=await pg.query(q,args);return {rows:r.rows as Row[],count:r.affectedRows??r.rows.length};}),identity);
await service.defaults();
await service.statement('insert into users(id,subject,email,name,profile_id) values(?,?,?,?,?)',[identity.userId,identity.userId,identity.email,identity.displayName,'admin']).run();
const actor=await service.actor(),job:any=await service.importChunk(actor,{action:'start',filename:'synthetic.xlsx',summary:{}});
const old=await one("select * from s21.publishers where id='observation'");
await service.importChunk(actor,{action:'chunk',job:job.id,entity:'publishers',rows:[{...old,status:'ACTIVO',historical_since:'2001-01'}]});
assert.equal((await one("select status from s21.publishers where id='observation'")).status,old.status);
assert.equal((await one("select historical_since from s21.publishers where id='observation'")).historical_since,old.historical_since);
await assert.rejects(()=>service.importChunk(actor,{action:'chunk',job:job.id,entity:'histories',rows:[{id:'observation-anchor',publisher_id:'observation',kind:'status',value:'ACTIVO',start_month:'2001-01',origin:'excel'}]}),/no reemplaza vigencias/);
await pg.query("insert into s21.publishers(id,code,names,surnames,full_name,alias,gender,status,historical_since,group_id) values('moved','moved','Prueba','Sintética','Sintética Prueba','Prueba','MASCULINO','ACTIVO','2024-01','G2')");
await pg.query("insert into s21.histories(id,publisher_id,kind,value,start_month,end_month,origin,created_by) values('old-group','moved','group','G1','2024-01','2025-12','manual','fixture'),('new-group','moved','group','G2','2026-01',null,'manual','fixture')");
const scoped={...actor,permissions:['inactivity.read','publishers.read'],groups:['G1']};
const past:any=await service.readFeature(scoped,new URLSearchParams({view:'inactivity',month:'2025-11'}));
assert(past.publishers.some((p:Row)=>p.id==='moved'),'Historical scope uses the group at the requested month');
const present:any=await service.readFeature(scoped,new URLSearchParams({view:'inactivity',month:'2026-11'}));
assert(!present.publishers.some((p:Row)=>p.id==='moved'),'The current group stays outside the old leader scope');
await assert.rejects(()=>service.readFeature({...scoped,permissions:[]},new URLSearchParams({view:'inactivity',month:'2025-11'})),/no permite/);
const before=await rows('select * from s21.histories order by id');
await pg.exec(fs.readFileSync('supabase/rollback/s21_v24_rollback.sql','utf8'));
assert.deepEqual(await rows('select * from s21.histories order by id'),before);
assert.equal((await one("select s21.status_plan('manual','2099-02-01') plan")).plan.proposed_status,'ACTIVO');
await pg.close();
console.log('PASS: manual/reviewed decisions preserved, conflicts queued once, later reactivation allowed, import observations reversible and technical rollback preserves histories.');
