import assert from 'node:assert/strict';
import fs from 'node:fs';
import {once} from 'node:events';
import {createServer} from 'node:net';
import {PGlite} from '@electric-sql/pglite';
import {PGLiteSocketServer} from '@electric-sql/pglite-socket';
import postgres from 'postgres';
import {createDatabase} from '../supabase/functions/s21-api/database.ts';
import {createService,type Identity} from '../supabase/functions/s21-api/service.ts';
import type {Row} from '../lib/domain.ts';
const pg=await PGlite.create();
for(const file of fs.readdirSync('supabase/migrations').filter(f=>f.endsWith('.sql')).sort())await pg.exec(fs.readFileSync('supabase/migrations/'+file,'utf8'));
const probe=createServer();probe.listen(0,'127.0.0.1');await once(probe,'listening');
const address=probe.address();assert(address&&typeof address==='object');const port=address.port;
await new Promise<void>(resolve=>probe.close(()=>resolve()));
const server=new PGLiteSocketServer({db:pg,host:'127.0.0.1',port});await server.start();
const sql=postgres({host:'127.0.0.1',port,database:'postgres',username:'postgres',password:'postgres',prepare:false,max:1,connect_timeout:10,idle_timeout:20});
const identity:Identity={userId:'wire-admin',email:'wire@example.test',displayName:'Synthetic Wire Admin'};
const make=(client:any)=>createService(createDatabase(async(q,args)=>{const r=await client.unsafe(q,args);return {rows:Array.from(r) as Row[],count:r.count};}),identity);
try{
 // Reproduce the production serializer: the direct PGlite query path does not reveal this bug.
 const encoded=JSON.stringify({valid:true,label:'Synthetic'});
 for(let n=0;n<2;n++){
  const old=await sql.unsafe('select jsonb_typeof($1::jsonb) kind',[encoded]);
  assert.equal(old[0].kind,'string','postgres.js serializes a JSON-typed string a second time');
  const fixed=await sql.unsafe('select jsonb_typeof($1::text::jsonb) kind',[encoded]);assert.equal(fixed[0].kind,'object');
 }
 const root=make(sql);await root.defaults();
 await root.statement('insert into users(id,subject,email,name,profile_id) values(?,?,?,?,?)',[identity.userId,identity.userId,identity.email,identity.displayName,'admin']).run();
 for(const id of ['wire-father','wire-mother','wire-daughter','review-yes','review-no'])await sql.unsafe("insert into s21.publishers(id,code,names,surnames,full_name,alias,gender,status,historical_since,group_id) values($1,$1,'Prueba','Sintética','Sintética Prueba',$1,'MASCULINO',$2,'2024-01','G1')",[id,id.startsWith('review-')?'INACTIVO':'ACTIVO']);
 const mutate=(body:Row)=>sql.begin(async tx=>{const service=make(tx);return service.mutation(await service.actor(),body);}) as Promise<Row>;
 const input={name:'Familia sintética completa',active:true,effective_on:'2024-01-01',reason:'Fuente sintética',notes:'',members:[{publisher_id:'wire-father',role:'father'},{publisher_id:'wire-mother',role:'mother'},{publisher_id:'wire-daughter',role:'daughter'}]};
 const result=await mutate({action:'family-save',data:input});assert.equal(result.version,1);
 const feature:Row=await root.readFeature(await root.actor(),new URLSearchParams({view:'families'}));assert('families' in feature);const family=feature.families[0];assert(family);
 assert.equal(family.members.length,3);assert.equal(family.effective_on,'2024-01-01');assert.equal(family.active,true);
 let revision=(await sql.unsafe('select snapshot,jsonb_typeof(snapshot) kind from s21.family_revisions where family_id=$1',[result.id]))[0];assert.equal(revision.kind,'object');assert.deepEqual(revision.snapshot.members,input.members);
 const updated=await mutate({action:'family-save',data:{...input,...family,notes:'Cambio sintético conservado',reason:'Fuente de la edición'}});assert.equal(updated.version,2);
 assert.equal((await sql.unsafe('select count(*)::int n from s21.family_revisions where family_id=$1',[result.id]))[0].n,2);
 const membershipBefore=await sql.unsafe('select * from s21.family_members order by publisher_id');
 await assert.rejects(()=>mutate({action:'family-save',data:{...input,...family,name:'Edición obsoleta'}}),/Otro usuario/);
 assert.deepEqual(await sql.unsafe('select * from s21.family_members order by publisher_id'),membershipBefore);
 for(const [id,valid] of [['review-yes',true],['review-no',false]] as const){
  await sql.unsafe("insert into s21.histories(id,publisher_id,kind,value,start_month,origin,created_by) values($1,$2,'status','INACTIVO','2024-01','legacy','fixture')",[id+'-anchor',id]);
  await sql.unsafe('select s21.enqueue_publisher_reviews($1)',[id]);
  const issue=(await sql.unsafe("select * from s21.issues where publisher_id=$1 and kind='status_baseline' and state='pending'",[id]))[0];assert(issue);
  await mutate({action:'review-decision',id:issue.id,version:issue.version,confirm:valid,reason:'Decisión sintética'});
  const row=(await sql.unsafe("select reviewed_anchors->$2::text value,jsonb_typeof(reviewed_anchors->$2::text) kind from s21.status_engine_checkpoints where publisher_id=$1",[id,id+'-anchor']))[0];assert.equal(row.kind,'object');assert.equal(row.value.valid,valid);
  assert.equal((await sql.unsafe('select status from s21.publishers where id=$1',[id]))[0].status,valid?'INACTIVO':'ACTIVO');
 }
 console.log('PASS wire: postgres.js 3.4.8 reproduces double encoding; complete family create/edit/read/history, transaction/version protection and true/false review decisions use JSON objects.');
}finally{await sql.end({timeout:1});await server.stop();await pg.close();}
