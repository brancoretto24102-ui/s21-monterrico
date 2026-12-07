import assert from 'node:assert/strict';
import fs from 'node:fs';
import {PGlite} from '@electric-sql/pglite';
import {createDatabase} from '../supabase/functions/s21-api/database.ts';
import {createService} from '../supabase/functions/s21-api/service.ts';
import {type Row} from '../lib/domain.ts';
const pg=new PGlite();
for(const file of fs.readdirSync('supabase/migrations').filter(f=>f.endsWith('.sql')).sort())await pg.exec(fs.readFileSync('supabase/migrations/'+file,'utf8'));
const identity={userId:'export-admin',email:'export@example.test',displayName:'Synthetic Admin'};
const query=(client:any)=>async(sql:string,args:any[])=>{const r=await client.query(sql,args);return {rows:r.rows,count:r.affectedRows??r.rows.length};};
const service=createService(createDatabase(query(pg)),identity);await service.defaults();
await service.statement('INSERT INTO users(id,subject,email,name,profile_id) VALUES(?,?,?,?,?)',[identity.userId,identity.userId,identity.email,identity.displayName,'admin']).run();
const actor=await service.actor();
const run=(body:Row)=>pg.transaction(async tx=>createService(createDatabase(query(tx)),identity).mutation(actor,body)) as Promise<Row>;
for(const [id,status,group] of [['first','ACTIVO','G1'],['second','INACTIVO','G2'],['third','EXPULSADO','G1']]){
 await run({action:'save',entity:'publisher',data:{id,names:'Synthetic',surnames:id,record_alias:`Prueba ${id}`,gender:'MASCULINO',status:status==='INACTIVO'?'ACTIVO':status,group_id:group,effective_month:'2024-01'}});
 if(status==='INACTIVO'){await service.statement("UPDATE publishers SET status='INACTIVO' WHERE id=?",[id]).run();await service.statement("UPDATE histories SET value='INACTIVO' WHERE publisher_id=? AND kind='status'",[id]).run();}
}
await service.statement("INSERT INTO reports(id,publisher_id,month,type_id,participation,state,quality,updated_by,updated_at) VALUES('r-old','first','2025-01','PUB','SI','submitted','[]','fixture','now')").run();
await service.statement("INSERT INTO reports(id,publisher_id,month,type_id,participation,state,quality,updated_by,updated_at) VALUES('r-now','first','2026-10','PUB','SI','submitted','[]','fixture','now')").run();
const snapshot=async()=>({publishers:await service.rows('SELECT * FROM publishers ORDER BY id'),reports:await service.rows('SELECT * FROM reports ORDER BY id'),histories:await service.rows('SELECT * FROM histories ORDER BY id')});
const before=await snapshot();
for(const years of [[2026],[2027],[2026,2027],[2027,2026]])for(const id of ['first','second','third']){
 const out=await run({action:'export',ids:[id],years,cutoff:'2026-11-30',mode:'flat'});
 assert.deepEqual(out.data.export_context[id].years,years);assert(out.data.reports.every((r:Row)=>r.publisher_id===id&&years.includes(Number(r.month.slice(0,4))+(Number(r.month.slice(5))>=9?1:0))));
}
for(const years of [[],[0],[2026,2026],[2025,2026,2027],['2026']])await assert.rejects(()=>run({action:'export',ids:['first'],years,cutoff:'2026-11-30',mode:'flat'}),/año/);
const context:Row=await service.readFeature(actor,new URLSearchParams({view:'export-context',cutoff:'2026-11-30',year1:'2026'}));
assert(Object.values(context.contexts).every((c:any)=>JSON.stringify(c.years)==='[2026]'));
await assert.rejects(()=>service.readFeature(actor,new URLSearchParams({view:'export-context',cutoff:'2026-11-30',year1:'2026',year2:'2026'})),/diferentes/);
const restricted={...actor,permissions:['pdf.single'],groups:['G1']};
await assert.rejects(()=>service.mutation(restricted,{action:'export',ids:['first','second'],years:[2026],cutoff:'2026-11-30',mode:'flat'}),/ámbito|perfil/);
await assert.rejects(()=>service.mutation({...actor,permissions:actor.permissions.filter((p:string)=>p!=='expelled.read')},{action:'export',ids:['third'],years:[2026],cutoff:'2026-11-30',mode:'flat'}),/ámbito|perfil/);
assert.deepEqual(await snapshot(),before,'Exports preserve all personal records, reports and histories');
await pg.close();console.log('PASS: API accepts one/two distinct years in either order, rejects malformed/duplicate/third years, excludes removed months, retains scope and permissions, and preserves historical rows.');
