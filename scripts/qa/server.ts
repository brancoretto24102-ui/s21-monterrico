import {createServer} from 'node:http';
import {readFileSync,readdirSync,existsSync,statSync} from 'node:fs';
import {resolve,extname} from 'node:path';
import {PGlite} from '@electric-sql/pglite';
import {createDatabase} from '../../supabase/functions/s21-api/database.ts';
import {generateTemporaryPassword} from '../../supabase/functions/s21-api/credentials.ts';
import {createService} from '../../supabase/functions/s21-api/service.ts';
const baseline=resolve(import.meta.dirname,process.env.S21_BASELINE_DIR||'../../../s21-baseline');
const {createService:createOld}=await import(baseline+'/supabase/functions/s21-api/service.ts');
import {computeDashboard,lastClosedMonth,currentMonth,serviceYear,serviceMonths} from '../../lib/domain.ts';

import pdf from 'pdf-lib';
const {PDFDocument}=pdf;

const root=resolve(import.meta.dirname,'../..');
const pg=new PGlite();
for(const name of readdirSync(root+'/supabase/migrations').filter(n=>n.endsWith('.sql')).sort()){
 await pg.exec(readFileSync(root+'/supabase/migrations/'+name,'utf8'));
}
const identity={userId:'00000000-0000-4000-8000-000000000001',email:'qa@example.test',displayName:'QA Synthetic'};
let queryCount=0;
const db=createDatabase(async(sql,args)=>{
 queryCount++;
 const out=await pg.query(sql,args);
 return {rows:out.rows,count:out.affectedRows??out.rows.length};
});
const service=createService(db,identity),old=createOld(db,identity);
await service.defaults();
await service.statement('INSERT INTO users(id,subject,email,name,profile_id,groups_json) VALUES(?,?,?,?,?,?)',[identity.userId,identity.userId,identity.email,identity.displayName,'admin','[]']).run();
const month=lastClosedMonth(),year=serviceYear(month);
await service.statement("INSERT INTO imports(id,filename,created_at,created_by,summary) VALUES('qa-load','synthetic','now','qa','{\"state\":\"loading\"}')").run();
const names=['Carlos','Eva','Ana','Diego','Julia','Luis'];
for(let n=1;n<=Number(process.env.S21_QA_PUBLISHERS||133);n++){
 const id='synthetic-'+n;
 const surname=['Zeta','Arias','Cano','Cano','Del Valle','Acosta'][(n-1)%6];
 await service.statement("INSERT INTO publishers(id,code,names,surnames,full_name,alias,gender,group_id,preaching_type_id,status,historical_since) VALUES(?,?,?,?,?,?,'MASCULINO',?,?,'ACTIVO','2024-01')",[
  id,String(n).padStart(3,'0'),names[(n-1)%6]+' '+String(n).padStart(3,'0'),surname,surname+' '+names[(n-1)%6]+' '+String(n).padStart(3,'0'),surname+' '+names[(n-1)%6]+' '+String(n).padStart(3,'0'),
  'G'+(Math.floor((n-1)/20)%6+1),n%9===0?'PR':'PUB'
 ]).run();
 for(const [kind,value] of [['group','G'+(Math.floor((n-1)/20)%6+1)],['status','ACTIVO'],['preaching',n%9===0?'PR':'PUB'],['role','HERMANO'],['condition','OO']]){
  await service.statement('INSERT INTO histories(id,publisher_id,kind,value,start_month,origin,created_by) VALUES(?,?,?,?,?,?,?)',[crypto.randomUUID(),id,kind,value,'2024-01','synthetic',identity.userId]).run();
 }
 for(const date of [...serviceMonths(year-2),...serviceMonths(year-1),...serviceMonths(year)].filter(m=>m<=month)){
  await service.statement("INSERT INTO reports(id,publisher_id,month,group_id,type_id,counts_hours,participation,hours,courses,state,comment,updated_at,updated_by) VALUES(?,?,?,?,?,?,'SI',?,1,'submitted',?,?,?)",[
   crypto.randomUUID(),id,date,'G'+(Math.floor((n-1)/20)%6+1),n%9===0?'PR':'PUB',n%9===0?1:0,n%9===0?50:null,
   n%10===0?'Synthetic observation '.repeat(20):'',new Date().toISOString(),identity.userId
  ]).run();
 }
}
await service.statement("UPDATE imports SET summary='{\"state\":\"completed\"}' WHERE id='qa-load'").run();
for(let n=0;n<140;n++){
 await service.statement('INSERT INTO audit(id,at,actor,action,entity,entity_id,before_json,after_json) VALUES(?,?,?,?,?,?,?,?)',[crypto.randomUUID(),new Date().toISOString(),identity.userId,'Synthetic','publishers','synthetic-1','{}',JSON.stringify({comment:'Synthetic history '.repeat(50)})]).run();
}
const template=await PDFDocument.create();template.addPage([595.2,841.9]).drawText('TARJETA S-21 - PRUEBA SINTETICA',{x:18,y:824,size:13});const templateBytes=await template.save();
const assets={
 template:Buffer.from(templateBytes).toString('base64'),
 regular:readFileSync('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf').toString('base64'),
 bold:readFileSync('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf').toString('base64')
};
const user={id:identity.userId,email:identity.email,role:'authenticated',aud:'authenticated',email_confirmed_at:new Date().toISOString(),app_metadata:{provider:'email',providers:['email']},user_metadata:{}};
const token=Buffer.from('{}').toString('base64url')+'.'+Buffer.from(JSON.stringify({sub:user.id,role:'authenticated',aud:'authenticated',exp:Math.floor(Date.now()/1000)+3600,session_id:'00000000-0000-4000-8000-000000000002'})).toString('base64url')+'.synthetic';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.webmanifest':'application/manifest+json','.png':'image/png'};
const stats=[];
for(const [port,version] of (process.env.S21_QA_PORT?[[Number(process.env.S21_QA_PORT),'new']]:[[4173,'new'],[4174,'old']])){
 const server=createServer(async(req,res)=>{
  try{
   const url=new URL(req.url,'http://localhost');
   let value;
   res.setHeader('Access-Control-Allow-Origin','*');
   res.setHeader('Access-Control-Allow-Headers','*');
   res.setHeader('Access-Control-Allow-Methods','*');
   if(req.method==='OPTIONS'){res.writeHead(204);res.end();return;}
   if(url.pathname==='/auth/v1/settings')value={external:{email:true,google:true}};
   else if(url.pathname==='/auth/v1/token')value={access_token:token,refresh_token:'synthetic-refresh',token_type:'bearer',expires_in:3600,user};
   else if(url.pathname==='/auth/v1/user')value=user;
   else if(url.pathname.startsWith('/auth/'))value={};
   else if(url.pathname.startsWith('/functions/v1/s21-api/')){
    const start=performance.now();const before=queryCount;const s=version==='old'?old:service;
    const a=await s.actor();const path=url.pathname.split('/').at(-1);
    if(path==='auth-status')value={must_change_password:false,can_change_password:true};
    else if(path==='template')value=assets;
    else if(path==='credentials')value={temporary_password:generateTemporaryPassword(),must_change_password:true,provider_access:false};
    else if(path==='state')value=s.readFeature?await s.readFeature(a,url.searchParams):await s.state(a);
    else if(path==='mutate'||path==='import'){
     let text='';for await(const chunk of req)text+=chunk.toString();
     const body=JSON.parse(text);
     value=await pg.transaction(async tx=>{
      const txdb=createDatabase(async(q,args)=>{const r=await tx.query(q,args);return {rows:r.rows,count:r.affectedRows??r.rows.length};});
      const scoped=version==='old'?createOld(txdb,identity):createService(txdb,identity);
      if(path==='import')return scoped.importChunk(a,body);
      return scoped.mutation(a,body);
     });
    }else throw Error('Unknown path');
    stats.push({version,path,ms:performance.now()-start,queries:queryCount-before,bytes:Buffer.byteLength(JSON.stringify(value))});
   }else if(url.pathname==='/qa/stats'){value=stats;}
   else if(url.pathname==='/qa/baseline'){value=await old.state(await old.actor());}
   else{
    const path=resolve((version==='old'?baseline:root)+'/'+(process.env.S21_QA_DIST||'dist'),'.'+url.pathname.replace(/^\/(?:s21-monterrico|qa)/,''));
    const file=existsSync(path)&&statSync(path).isFile()?path:resolve((version==='old'?baseline:root)+'/'+(process.env.S21_QA_DIST||'dist')+'/index.html');
    res.writeHead(200,{'Content-Type':types[extname(file)]||'application/octet-stream'});
    let body=readFileSync(file);if(extname(file)==='.js')body=Buffer.from(body.toString().replace(/([`"'])https:\/\/lexohsdrmgunjacocxtx\.supabase\.co\1/g,'location.origin'));res.end(body);return;
   }
   res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify(value));
  }catch(e){res.writeHead(e.status||500,{'Content-Type':'application/json'});res.end(JSON.stringify({error:e.message,code:e.code}));}
 });
 server.listen(port,'127.0.0.1',()=>console.log('QA server '+version+' '+port));
}

export {service,pg,identity};
