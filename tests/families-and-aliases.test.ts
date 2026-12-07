import assert from 'node:assert/strict';
import {readdirSync,readFileSync} from 'node:fs';
import {PGlite} from '@electric-sql/pglite';
import {createDatabase} from '../supabase/functions/s21-api/database.ts';
import {createService} from '../supabase/functions/s21-api/service.ts';
import {proposeAlias,suggestAlias} from '../supabase/functions/s21-api/aliases.ts';
import {lastClosedMonth,serviceYear,today,type Row} from '../lib/domain.ts';
import {buildExportPlan,serviceYearRange} from '../lib/export-plan.ts';

const pg=new PGlite();
for(const file of readdirSync('supabase/migrations').filter(f=>f.endsWith('.sql')).sort()){
 await pg.exec(readFileSync('supabase/migrations/'+file,'utf8'));
}
const owner={userId:'owner',email:'owner@example.test',displayName:'Owner'};
const manager={userId:'manager',email:'manager@example.test',displayName:'Manager'};
const guest={userId:'guest',email:'guest@example.test',displayName:'Guest'};
const service=(client:any,identity=owner)=>createService(createDatabase(async(sql,args)=>{
 const res=await client.query(sql,args);
 return {rows:res.rows,count:res.affectedRows??res.rows.length};
}),identity);
const root=service(pg);
await root.defaults();
await root.statement('INSERT INTO profiles(id,name,permissions) VALUES(?,?,?)',['scoped','Scoped','["families.read","families.write","families.history","pdf.single","pdf.bulk"]']).run();
for(const [who,profile] of [[owner,'admin'],[manager,'scoped'],[guest,'invitado']] as const){
 await root.statement('INSERT INTO users(id,subject,email,name,profile_id,groups_json) VALUES(?,?,?,?,?,?)',[who.userId,who.userId,who.email,who.displayName,profile,'["G1"]']).run();
}
const mutate=(body:Row,who=owner)=>pg.transaction(async tx=>{
 const s=service(tx,who);
 return s.mutation(await s.actor(),body);
});
const read=async(view:string,who=owner,params:Row={})=>{
 const s=service(pg,who);
 return s.readFeature(await s.actor(),new URLSearchParams({view,...params})) as Promise<Row>;
};
const save=(data:Row,who=owner)=>mutate({action:'family-save',data},who) as Promise<Row>;
async function publisher(id:string,group_id:string,alias:string,names:string,surnames:string,preaching_type_id='PUB',status='ACTIVO'){
 const result=await mutate({action:'save',entity:'publisher',data:{id,group_id,names,surnames,record_alias:alias,
  full_name:surnames+' '+names,preaching_type_id,status:'ACTIVO',gender:'MASCULINO',effective_month:'2024-01'}});
 if(status==='INACTIVO'){await root.statement("UPDATE publishers SET status='INACTIVO' WHERE id=?",[id]).run();await root.statement("UPDATE histories SET value='INACTIVO' WHERE publisher_id=? AND kind='status'",[id]).run();}
 if(alias!==surnames+' '+names)await root.statement('UPDATE publishers SET alias=?,legacy_alias=? WHERE id=?',[alias,alias,id]).run();
 return result;
}
const list=async(who=owner)=>(await read('families',who)).families as Row[];
await publisher('father','G1','Carlos Zeta','Carlos','Zeta');
await publisher('mother','G1','Arias Eva','Eva','Arias');
await publisher('child-a','G1','Cano José','José','Cano');
await publisher('child-b','G1','Cano Ana','Ana','Cano');
await publisher('elsewhere','G3','Cano Joel','Joel','Cano');
await publisher('pioneer','G1','Del Valle Julia','Julia','Del Valle','PR');
await publisher('inactive','G1','Acosta Luis','Luis','Acosta','PUB','INACTIVO');
await publisher('outside','G1','Barrera Andrés','Andrés','Barrera');
await mutate({action:'report',data:{publisher_id:'child-a',month:'2024-11',participation:'SI',courses:2,submit:false}});
const reportBaseline=await root.rows('SELECT * FROM reports ORDER BY id');
const historyBaseline=await root.rows('SELECT * FROM histories ORDER BY id');
const first='2024-09-13',second='2025-01-31',third='2025-08-30';
const member=(publisher_id:string,role:string)=>({publisher_id,role});
const base={name:'Cano Zeta',notes:'Synthetic only',active:true,effective_on:first,reason:'Documented fixture'};
const members=[member('father','father'),member('mother','mother'),member('child-a','son'),member('child-b','daughter'),member('elsewhere','son'),member('pioneer','daughter'),member('inactive','son')];
await assert.rejects(()=>save({...base,members:[]}),/al menos/);
await assert.rejects(()=>save({...base,members:[...members,member('father','son')]}),/único/);
await assert.rejects(()=>save({...base,members:[...members,member('outside','father')]}),/padre/);
await assert.rejects(()=>save({...base,members:[member('missing','son')]}),/existentes/);
await assert.rejects(()=>save({...base,members:[member('father','father')]},guest),/perfil/);
await assert.rejects(()=>save({...base,members:[member('elsewhere','son')]},manager),/ámbito/);
await assert.rejects(()=>read('families',guest),/perfil/);
const created=await save({...base,members});
const family=(await list()).find(f=>f.id===created.id)!;
assert.equal(family.members.length,7);
const simultaneous=await Promise.allSettled([
 save({...family,reason:'Concurrent fixture'}),
 save({...family,reason:'Concurrent fixture'})
]);
assert.equal(simultaneous.filter(x=>x.status==='fulfilled').length,1);
assert.equal(simultaneous.filter(x=>x.status==='rejected').length,1);
assert.equal((await list(manager)).length,0);
assert((await read('families',manager)).restricted_members.includes('father'));
assert(!(await read('families',manager)).restricted_members.includes('elsewhere'));
await assert.rejects(()=>read('family-history',manager,{id:family.id}),/historial/);
await assert.rejects(()=>save({...family,name:'Stale',version:0,reason:'fixture'}),/Otro usuario/);

const exportAt=async(cutoff:string,mode='organized')=>{
 const out=await mutate({action:'export',ids:[...members.map(m=>m.publisher_id),'outside'],cutoff,mode,years:[2025,2026]}) as Row;
 return out.data;
};
const unlinked=await exportAt('2024-09-12');
assert.equal(unlinked.families.length,0);
const data=await exportAt(first);
const ids=data.publishers.map((p:Row)=>p.id);
const plan=buildExportPlan(data,ids,first,'organized',true);
assert.deepEqual(plan.filter(r=>r.folder==='Grupo 1').map(r=>r.person.id),['outside','father','mother','child-b','child-a']);
assert.equal(plan.find(r=>r.person.id==='elsewhere')?.path,`Grupo 3/001 - Cano Joel ${serviceYearRange(plan[0].year)}.pdf`);
assert.match(plan.find(r=>r.person.id==='pioneer')?.path,/^Grupo Precursores/);
assert.match(plan.find(r=>r.person.id==='inactive')?.path,/^Inactivos/);
assert.equal(buildExportPlan(data,['father'],first,'organized',false)[0].filename,`Carlos Zeta ${serviceYearRange(plan[0].year)}.pdf`);
assert.equal(buildExportPlan(data,['father','mother'],first,'flat',true)[0].filename,`Arias Eva ${serviceYearRange(plan[0].year)}.pdf`);
const singleton=buildExportPlan(data,['father','outside'],first,'organized',false);
assert.deepEqual(singleton.map(r=>r.person.id),['outside','father']);
assert.equal((await exportAt(first,'flat')).families.length,0);
const motherPioneer={...data,publishers:data.publishers.map((p:Row)=>p.id==='mother'?{...p,preaching_type_id:'PR'}:p),histories:data.histories.filter((h:Row)=>!(h.publisher_id==='mother'&&h.kind==='preaching'))};
assert.match(buildExportPlan(motherPioneer,ids,first,'organized').find(r=>r.person.id==='mother')!.folder,/Precursores/);
const fatherInactive={...data,publishers:data.publishers.map((p:Row)=>p.id==='father'?{...p,status:'INACTIVO'}:p),histories:data.histories.filter((h:Row)=>!(h.publisher_id==='father'&&h.kind==='status'))};
assert.equal(buildExportPlan(fatherInactive,ids,first,'organized').find(r=>r.person.id==='father')!.folder,'Inactivos');

assert.deepEqual(buildExportPlan(data,['father','mother'],first,'organized').map(r=>r.person.id),['father','mother']);
assert.deepEqual(buildExportPlan(data,['mother','child-a','child-b'],first,'organized').map(r=>r.person.id),['mother','child-b','child-a']);
const before=(await root.state(await root.actor())).publishers;
const added={...base,name:'Otro hogar',effective_on:second,members:[member('child-b','daughter')]};
const confirm=await save(added);
assert.equal(confirm.transfer_required,true);
assert.equal((await list()).length,1);
const addedResult=await save({...added,confirm_transfers:confirm.confirmation});
const [other]= (await list()).filter(f=>f.id===addedResult.id);
assert.equal(other.members.length,1);
assert.equal((await list()).find(f=>f.id===family.id)!.members.length,6);
assert.equal((await exportAt(first)).families[0].members.length,7);
assert.equal((await exportAt(second)).families[0].members.length,6);
await save({...other,active:false,members:[],effective_on:third,reason:'fixture'});
assert.equal((await read('family-history',owner,{id:other.id})).revisions.length,2);
await save({...other,version:other.version+1,active:true,effective_on:today(),reason:'fixture'});
assert.deepEqual((await root.state(await root.actor())).publishers,before);
assert.deepEqual(await root.rows('SELECT * FROM reports ORDER BY id'),reportBaseline);
assert.deepEqual(await root.rows('SELECT * FROM histories ORDER BY id'),historyBaseline);

assert.deepEqual(proposeAlias({alias:'María de la Cruz',names:'María del Carmen',surnames:'Pérez de la Cruz',full_name:'Pérez de la Cruz María del Carmen'}),{state:'automatic',proposed:'de la Cruz María'});
assert.equal(proposeAlias({alias:'Juan José García',names:'Juan José',surnames:'José García'}).state,'review');
assert.equal(proposeAlias({alias:'Paco',names:'Francisco José',surnames:'Pérez'}).state,'review');
assert.equal(proposeAlias({alias:'Ñúñez José',names:'José',surnames:'Ñúñez'}).state,'unchanged');
assert.equal(suggestAlias('De la Cruz Ñúñez','José Andrés'),'De la Cruz Ñúñez José Andrés');
const aliases=(await read('aliases')).aliases as Row[];
const proposed=aliases.find(a=>a.id==='father')!;
assert.equal(proposed.proposed,'Zeta Carlos');
await assert.rejects(()=>mutate({action:'aliases-apply',changes:[{id:proposed.id,version:proposed.version}]}),/edita manualmente/);
const alias=await root.one('SELECT alias FROM publishers WHERE id=?',['father']);
assert.equal(alias?.alias,'Carlos Zeta');
assert.equal((await root.rows('SELECT * FROM alias_changes WHERE publisher_id=?',['father'])).length,0);
await assert.rejects(()=>read('aliases',guest),/perfil/);

const month=lastClosedMonth();
await mutate({action:'report',data:{publisher_id:'father',month,participation:'SI',courses:0,submit:false}});
const state=await read('',owner,{workspace:'dashboard',year:String(serviceYear(month))});
assert.equal(state.reports[0].state,'draft');assert.equal(state.reports[0].courses,0);
assert.equal(state.report_months[0],month);assert.equal(state.audit.length,0);
assert.equal((await read('',owner,{workspace:'dashboard',year:'2024'})).reports.length,0);
assert.equal((await read('person-reports',manager,{id:'father'})).reports.length,1);
assert.equal((await read('person-reports',manager,{id:'elsewhere'})).reports.length,0);
const importedPublisher=(await root.rows('SELECT * FROM publishers WHERE id=?',['father']))[0];
const familyLinks=await root.rows('SELECT * FROM family_members ORDER BY family_id,publisher_id');
const importJob=await root.importChunk(await root.actor(),{action:'start',filename:'Synthetic.xlsx',summary:{}});
await root.importChunk(await root.actor(),{action:'chunk',job:importJob.id,entity:'publishers',rows:[{...importedPublisher,alias:'Carlos Zeta'}]});
assert.equal((await root.one('SELECT alias FROM publishers WHERE id=?',['father']))?.alias,importedPublisher.alias);
assert.deepEqual(await root.rows('SELECT * FROM family_members ORDER BY family_id,publisher_id'),familyLinks);
await assert.rejects(()=>save({...base,name:'Overlap',effective_on:first,members:[member('child-b','daughter')]}),/precede|superpone/);
await mutate({action:'save',entity:'publisher',data:{id:'generated-alias',code:'generated-alias',names:'José Andrés',surnames:'Del Valle',full_name:'Del Valle José Andrés',gender:'MASCULINO',group_id:'G1'}});
assert.equal((await root.one('SELECT alias FROM publishers WHERE id=?',['generated-alias']))?.alias,'');
await pg.close();
console.log('PASS: familias, roles, alcance, vigencias, traslado, desactivación, reactivación, orden, numeración, apodos y dashboard diferido.');
