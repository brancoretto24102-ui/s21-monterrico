import assert from 'node:assert/strict';
import fs from 'node:fs';
import {PGlite} from '@electric-sql/pglite';
import {inactivityOverview} from '../supabase/functions/s21-api/inactivity.ts';
import {nextMonth,valueAt,type Row} from '../lib/domain.ts';
const pg=new PGlite();for(const file of fs.readdirSync('supabase/migrations').filter(f=>f.endsWith('.sql')).sort())await pg.exec(fs.readFileSync('supabase/migrations/'+file,'utf8'));
const rows=async(q:string,args:any[]=[])=>((await pg.query(q,args)).rows as Row[]),one=async(q:string,args:any[]=[])=>((await rows(q,args))[0]);
const months=(start:string,count:number)=>{const out:string[]=[];for(let i=0,m=start;i<count;i++,m=nextMonth(m))out.push(m);return out;};
const hs=(id:string)=>rows("select * from s21.histories where publisher_id=$1 and kind='status' order by start_month",[id]);
const person=(id:string)=>one('select * from s21.publishers where id=$1',[id]);
const plan=async(id:string,date='2099-12-01')=>(await one('select s21.status_plan($1,$2::date) plan',[id,date])).plan;
const apply=async(id:string,date='2099-12-01')=>Number((await one('select s21.reconcile_status($1,$2::date) n',[id,date])).n);
async function fixture(id:string,review:unknown=null,origin='excel',notes='Dato vigente al importar. Los meses anteriores sin evidencia se señalan para revisión.'){
 await pg.query("insert into s21.publishers(id,code,names,surnames,full_name,alias,gender,status,historical_since) values($1,$1,'Prueba','Sintética',$1,$1,'MASCULINO','ACTIVO','2099-11')",[id]);
 await pg.query("insert into s21.histories(id,publisher_id,kind,value,start_month,origin,notes,created_by) values($1,$2,'status',$3,'2099-11',$4,$5,'fixture')",[id+'-anchor',id,review===null?'ACTIVO':'INACTIVO',origin,notes]);
 const anchors=await hs(id);
 await pg.query("insert into s21.status_engine_checkpoints(publisher_id,baseline_status,since_month,anchors,reviewed_anchors) values($1,'ACTIVO','2099-11',$2::jsonb,$3::jsonb) on conflict(publisher_id) do update set baseline_status='ACTIVO',since_month='2099-11',anchors=excluded.anchors,reviewed_anchors=excluded.reviewed_anchors",[id,JSON.stringify(anchors),JSON.stringify(review===null?{}:{[id+'-anchor']:review})]);
}
const report=(id:string,month:string,participation='NO',state='submitted',quality='[]')=>pg.query("insert into s21.reports(id,publisher_id,month,type_id,participation,state,quality,updated_by,updated_at) values($1,$2,$3,'PUB',$4,$5,$6,'fixture','synthetic')",[id+':'+month,id,month,participation,state,quality]);
for(const [id,review] of [['unreviewed',null],['legacy-true',JSON.stringify({valid:true,reason:'Synthetic confirmation'})],['legacy-false',JSON.stringify({valid:false,reason:'Rejected import observation'})]] as [string,unknown][]){
 await fixture(id,review);await report(id,'2099-03','SI');for(const m of months('2099-04',8))await report(id,m);
 const before=await rows('select * from s21.reports where publisher_id=$1 order by id',[id]);
 const proposed=await plan(id);assert.equal(proposed.proposed_status,'INACTIVO');assert.equal(proposed.since_month,'2099-03');
 assert(proposed.transitions.some((t:Row)=>t.value==='INACTIVO'&&t.start_month==='2099-09'&&t.unverified===0));
 await apply(id);const p=await person(id),histories=await hs(id);
 assert.equal(p.status,'INACTIVO');assert.equal(p.historical_since,'2099-11','The master evidence boundary is not backdated');
 assert.equal(valueAt(p,'status','2099-11',histories),'INACTIVO','The old November observation cannot cover the reconstructed episode');
 assert(!histories.some(h=>h.origin==='excel'||h.origin==='reviewed_baseline'));
 assert.equal(inactivityOverview({publishers:[p],histories,reports:before},'2099-11')[0].inactivity_months,3);
 assert.deepEqual(await rows('select * from s21.reports where publisher_id=$1 order by id',[id]),before);
 const checkpoint=(await one('select * from s21.status_engine_checkpoints where publisher_id=$1',[id]));assert.equal(checkpoint.anchors[0].id,id+'-anchor','Original observation and review remain archived');
 const version=p.version;assert.equal(await apply(id),0);assert.equal((await person(id)).version,version);
}
await fixture('unknown',JSON.stringify({valid:true}));for(const m of months('2097-09',27))await report('unknown',m);
await apply('unknown');let p=await person('unknown'),histories=await hs('unknown');
let overview=inactivityOverview({publishers:[p],histories,reports:await rows('select * from s21.reports where publisher_id=$1',['unknown'])},'2099-11')[0];
assert.equal(p.status,'INACTIVO');assert.equal(overview.consecutive,27);assert.equal(overview.inactivity_since,null);assert.equal(overview.minimum_inactivity_months,22);assert.equal(histories.find(h=>h.value==='INACTIVO')?.unverified,1,'Six NO prove a lower bound when the initial active state is unknown');
assert.equal(overview.proposed_inactivity_since,null,'An incorporated minimum is not still pending application');
assert(!overview.warnings.some((w:string)=>w.includes('no está aplicada')));
await report('unknown','2099-12','SI');await apply('unknown','2100-01-01');assert.equal((await person('unknown')).status,'ACTIVO');
for(const m of months('2100-01',6))await report('unknown',m);await apply('unknown','2100-07-01');histories=await hs('unknown');assert.equal(histories.filter(h=>h.value==='INACTIVO').length,2);assert.equal(histories.find(h=>h.start_month==='2100-06')?.unverified,0,'A later SI establishes a confirmed new episode');
for(const [id,state,quality] of [['draft','draft','[]'],['conflict','submitted','["duplicado_conflictivo"]'],['malformed','submitted','broken']]){
 await fixture(id);await report(id,'2099-03','SI');for(const m of months('2099-04',8))await report(id,m,'NO',m==='2099-08'?state:'submitted',m==='2099-08'?quality:'[]');assert.equal((await plan(id)).proposed_status,'ACTIVO');
}
for(const [id,origin,notes] of [['manual','manual','Genuine manual decision'],['reviewed','reviewed_baseline','Explicit validated boundary']]){
 await fixture(id,{valid:false},origin,notes);await report(id,'2099-03','SI');for(const m of months('2099-04',8))await report(id,m);assert.equal((await plan(id)).proposed_status,'ACTIVO','A genuine manual decision is not an import observation');
}
await fixture('broken-review','not-json');assert.equal((await plan('broken-review')).blocked,true);assert.equal(await apply('broken-review'),0);
await fixture('invalid-review',{valid:'true'});assert.equal((await plan('invalid-review')).blocked,true);
await pg.query("update s21.publishers set status='EXPULSADO' where id='unreviewed'");assert.equal((await plan('unreviewed')).blocked,true);
await pg.close();console.log('PASS: legacy JSON decisions, full confirmed evidence before import, six-NO dates, lower-bound uncertainty, archived observations, no overlaps, interruptions, later cycles, manual/protected decisions and idempotency.');
