import {can, currentMonth, inScope, today, valueAt, type Row} from './domain.ts';
import type {Prepared} from './database.ts';

export const FAMILY_ROLES = {father:'Padre', mother:'Madre', son:'Hijo', daughter:'Hija'} as const;
export type FamilyRole = keyof typeof FAMILY_ROLES;
export type Member = {publisher_id:string; role:FamilyRole};
export type Family = {
 id:string; name:string; notes:string; active:boolean; effective_on:string; version:number; members:Member[];
};
type Dependencies = {
 rows:(sql:string,args?:unknown[])=>Promise<Row[]>;
 statement:(sql:string,args?:unknown[])=>Prepared;
 batch:(statements:Prepared[])=>Promise<unknown>;
 audit:(actor:Row,action:string,entity:string,id:string,before:unknown,after:unknown,reason?:string)=>Prepared;
};
const idPattern = /^[0-9a-f-]{36}$/i;
const fail = (message:string,status=400,code?:string):never => {
 throw Object.assign(new Error(message),{status,code});
};
export const validDate = (date:unknown):date is string =>
 typeof date==='string' && /^\d{4}-\d{2}-\d{2}$/.test(date) &&
 Number.isFinite(Date.parse(date)) && new Date(date).toISOString().slice(0,10)===date;

export function familyService({rows,statement,batch,audit}:Dependencies) {
 async function current():Promise<Family[]> {
  const records = await rows(`SELECT f.id,f.name,f.notes,f.active,CAST(f.effective_on AS text) AS effective_on,f.version,
    COALESCE(jsonb_agg(jsonb_build_object('publisher_id',m.publisher_id,'role',m.role)
      ORDER BY m.publisher_id) FILTER (WHERE m.publisher_id IS NOT NULL),'[]'::jsonb) AS members
    FROM families f LEFT JOIN family_members m ON m.family_id=f.id GROUP BY f.id`);
  return records as Family[];
 }

 async function peopleInScope(a:Row,month:string) {
  if (can(a,'groups.all')) return undefined;
  const [publishers,histories] = await Promise.all([
   rows('SELECT id,group_id FROM publishers'),
   rows("SELECT publisher_id,kind,value,start_month,end_month FROM histories WHERE kind='group'")
  ]);
  const byPublisher = new Map<string,Row[]>();
  for (const h of histories) {
   const current = byPublisher.get(h.publisher_id) ?? [];
   current.push(h);
   byPublisher.set(h.publisher_id,current);
  }
  return new Set(publishers.filter(p=>inScope(a,valueAt(p,'group',month,byPublisher.get(p.id)??[]))).map(p=>p.id));
 }

 function visible(f:Family,allowed:Set<string>|undefined) {
  return !allowed || (f.members.length>0 && f.members.every(m=>allowed.has(m.publisher_id)));
 }

 async function overview(a:Row) {
  if (!can(a,'families.read')) return fail('Tu perfil no permite consultar familias.',403);
  const [families,allowed] = await Promise.all([current(),peopleInScope(a,currentMonth())]);
  return {
   families:families.filter(f=>visible(f,allowed)),
   restricted_members:allowed?[...new Set(families.filter(f=>f.active&&!visible(f,allowed))
    .flatMap(f=>f.members.filter(m=>allowed.has(m.publisher_id)).map(m=>m.publisher_id)))]:[]
  };
 }

 async function list(a:Row){return (await overview(a)).families;}

 async function asOf(a:Row,cutoff:string,ids:string[]) {
  if (!can(a,'families.read') || !validDate(cutoff) || ids.length<2) return [];
  const [revisions,allowed] = await Promise.all([
   rows(`SELECT DISTINCT ON (family_id) snapshot FROM family_revisions
         WHERE effective_on<=?::date ORDER BY family_id,effective_on DESC,version DESC`,[cutoff]),
   peopleInScope(a,cutoff.slice(0,7))
  ]);
  const selected = new Set(ids);
  return revisions.map(r=>r.snapshot as Family)
   .filter(f=>f.active && visible(f,allowed))
   .map(f=>({id:f.id,name:f.name,members:f.members.filter(m=>selected.has(m.publisher_id))}))
   .filter(f=>f.members.length>1);
 }

 async function history(a:Row,id:string) {
  if (!can(a,'families.read') || !can(a,'families.history') || !can(a,'groups.all')) {
   return fail('Tu perfil no permite consultar el historial familiar.',403);
  }
  if (!idPattern.test(id)) return fail('Selecciona una familia válida.');
  return rows(`SELECT version,CAST(effective_on AS text) AS effective_on,recorded_at,recorded_by,snapshot,reason
    FROM family_revisions WHERE family_id=? ORDER BY version DESC`,[id]);
 }

 async function write(a:Row,input:Row) {
  if (!can(a,'families.read') || !can(a,'families.write')) return fail('Tu perfil no permite gestionar familias.',403);
  if (!input || (input.id && (typeof input.id!=='string' || !idPattern.test(input.id)))) return fail('Selecciona una familia válida.');
  const name = String(input.name??'').trim(), notes = String(input.notes??'').trim();
  const effective_on = input.effective_on;
  if (!name || name.length>160 || notes.length>2000 || typeof input.active!=='boolean') return fail('Revisa el nombre, el estado y las observaciones.');
  if (!validDate(effective_on) || effective_on>today()) return fail('Registra una fecha de vigencia comprobada hasta hoy.');
  if (effective_on<today() && !String(input.reason??'').trim()) return fail('Indica la fuente de la vigencia histórica.');
  if (!Array.isArray(input.members) || input.members.length>500 || (input.members.length===0 && (!input.id || input.active))) return fail('Selecciona al menos un integrante.');
  const members:Member[] = input.members.map((m:Row)=>{
   if (!m || typeof m.publisher_id!=='string' || !m.publisher_id || !Object.hasOwn(FAMILY_ROLES,m.role)) return fail('Selecciona un publicador y un rol familiar válido.');
   return {publisher_id:m.publisher_id,role:m.role};
  });
  const selected = new Set(members.map(m=>m.publisher_id));
  if (selected.size!==members.length || ['father','mother'].some(role=>members.filter(m=>m.role===role).length>1)) return fail('Cada integrante debe ser único. Solo puede haber un padre y una madre.');
  const [families,allowed,allowedAt,people] = await Promise.all([
   current(),peopleInScope(a,currentMonth()),peopleInScope(a,effective_on.slice(0,7)),rows('SELECT id FROM publishers')
  ]);
  const known = new Set(people.map(p=>p.id));
  if (members.some(m=>!known.has(m.publisher_id))) return fail('Vincula publicadores existentes.');
  if (members.some(m=>(allowed && !allowed.has(m.publisher_id)) || (allowedAt && !allowedAt.has(m.publisher_id)))) return fail('Hay integrantes fuera de tu ámbito.',403);
  const old = families.find(f=>f.id===input.id);
  if (input.id && (!old || !visible(old,allowed) || !visible(old,allowedAt))) return fail('Familia no disponible.',404);
  if (old && old.version!==input.version) return fail('Otro usuario modificó esta familia. Actualiza antes de guardar.',409);
  if (old && effective_on<old.effective_on) return fail('La vigencia debe ser igual o posterior a la última modificación de la familia.');
  const transfers = input.active ? families.filter(f=>f.active && f.id!==old?.id && f.members.some(m=>selected.has(m.publisher_id))) : [];
  if (transfers.some(f=>!visible(f,allowed) || !visible(f,allowedAt))) return fail('Hay un vínculo familiar fuera de tu ámbito autorizado.',403);
  if (transfers.some(f=>effective_on<f.effective_on)) return fail('La fecha precede a una vigencia existente en otra familia.');
  const confirmation = Object.fromEntries(transfers.map(f=>[f.id,f.version]));
  if (transfers.some(f=>input.confirm_transfers?.[f.id]!==f.version)) {
   return {transfer_required:true, confirmation, families:transfers.map(f=>f.name)};
  }

  const id = old?.id ?? crypto.randomUUID();
  const reason = String(input.reason??'').trim().slice(0,1000);
  const next = {id,name,notes,active:input.active,effective_on,version:(old?.version??0)+1,members};
  // Dates are insert-only. Reject a retroactive revision that would overlap a
  // different family's historical ownership before reaching the present.
  if (next.active) {
   const past = await rows(`SELECT snapshot FROM (
     SELECT family_id,snapshot,effective_on,
       lead(effective_on) OVER (PARTITION BY family_id ORDER BY effective_on,version) AS until
     FROM family_revisions
   ) timeline WHERE (until IS NULL OR (until>effective_on AND until>?::date))`,[effective_on]);
   const replace = new Set([id,...transfers.map(f=>f.id)]);
   if (past.some(row=>{
    const f = row.snapshot as Family;
    return !replace.has(f.id) && f.active && f.members.some(m=>selected.has(m.publisher_id));
   })) return fail('La fecha se superpone con otra vigencia familiar registrada.',409);
  }

  const changes:Prepared[] = [];
  const save = (before:Family|undefined,after:Family,why:string) => {
   if (before) {
    changes.push(statement('DELETE FROM family_members WHERE family_id=?',[after.id]));
    changes.push(statement(`UPDATE families SET name=?,notes=?,active=?,effective_on=?::date,
       version=version+1,updated_at=now(),updated_by=? WHERE id=? AND version=?`,
       [after.name,after.notes,after.active,effective_on,a.id,after.id,before.version]));
   } else {
    changes.push(statement(`INSERT INTO families(id,name,notes,active,effective_on,created_by,updated_by)
      VALUES(?,?,?,?,?::date,?,?)`,[after.id,after.name,after.notes,after.active,effective_on,a.id,a.id]));
   }
   for (const m of after.members) changes.push(statement('INSERT INTO family_members(family_id,publisher_id,role,active) VALUES(?,?,?,?)',[after.id,m.publisher_id,m.role,after.active]));
   // Bind serialized JSON as text: postgres.js otherwise JSON-encodes the string again.
   changes.push(statement('INSERT INTO family_revisions(family_id,version,effective_on,recorded_by,snapshot,reason) VALUES(?,?,?::date,?,?::text::jsonb,?)',[after.id,after.version,effective_on,a.id,JSON.stringify(after),why]));
   // Keep names and memberships in the dedicated history and out of general audit.
   changes.push(audit(a,before?'Actualizar familia':'Crear familia','families',after.id,null,{version:after.version,active:after.active}));
  };
  for (const from of transfers) {
   const remaining = from.members.filter(m=>!selected.has(m.publisher_id));
   save(from,{...from,members:remaining,active:remaining.length>0,version:from.version+1,effective_on},reason||'Traslado confirmado');
  }
  save(old,next,reason);
  await batch(changes);
  return {id,version:next.version};
 }
 return {list,overview,asOf,history,write};
}
