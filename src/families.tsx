import {useEffect,useId,useMemo,useRef,useState,type FormEvent} from 'react';
import {apiRequest} from './api';
import {PublisherSearch} from './publisher-search';
import {can,inScope,today,type Row} from '../lib/domain';
import {FAMILY_ROLES,type Family,type Member,type FamilyRole} from '../supabase/functions/s21-api/families';
import {familyFormErrors,type FamilyFormField} from '../lib/family-form';

const collator=new Intl.Collator('es',{sensitivity:'base'});
const normalize=(value:string)=>value.normalize('NFD').replace(/\p{Diacritic}/gu,'').toLocaleLowerCase('es');
const personText=(p:Row)=>[p.alias,p.names,p.surnames,p.full_name,p.code].filter(Boolean).join(' ');
const initial=(members:Member[]=[]):Family=>({id:'',name:'',notes:'',active:true,effective_on:today(),version:0,members});

export default function FamiliesPanel({data,notify,publisherId,onClose,onDirtyChange}:{
 data:Row; notify:(message:string,type?:string)=>void; publisherId?:string; onClose?:()=>void; onDirtyChange?:(dirty:boolean)=>void;
}){
 const [families,setFamilies]=useState<Family[]|null>(null),[restricted,setRestricted]=useState<string[]>([]);
 const [editing,setEditing]=useState<Family|null>(null);
 const [history,setHistory]=useState<{id:string;name:string;revisions:Row[]}|null>(null);
 const [q,setQ]=useState(''),[group,setGroup]=useState(''),[status,setStatus]=useState(''),[offset,setOffset]=useState(0);
 const [error,setError]=useState(''),[busy,setBusy]=useState(false),[reload,setReload]=useState(0);
 const [addTo,setAddTo]=useState(''),[publisherRole,setPublisherRole]=useState<FamilyRole|''>('');
 const editable=can(data.actor,'families.write');
 useEffect(()=>{onDirtyChange?.(!!editing);return()=>onDirtyChange?.(false);},[editing,onDirtyChange]);
 const showHistory=can(data.actor,'families.history')&&can(data.actor,'groups.all');
 const publishers=useMemo(()=>(data.publishers as Row[]).filter(p=>inScope(data.actor,p.group_id)),[data.publishers,data.actor]);
 const people=useMemo(()=>new Map(publishers.map(p=>[p.id,p])),[publishers]);
 const groups=new Map<string,string>((data.groups as Row[]).map(g=>[g.id,g.name]));
 useEffect(()=>{
  let live=true;
  apiRequest('state?view=families').then(result=>{if(live){setFamilies(result.families);setRestricted(result.restricted_members??[]);setError('');}})
   .catch(e=>{if(live)setError(e.message);});
  return()=>{live=false;};
 },[reload,data.actor,data.publishers]);
 const list=(families??[]).filter(f=>
  (!status||f.active===(status==='active')) &&
  (!group||f.members.some(m=>people.get(m.publisher_id)?.group_id===group)) &&
  (!q||[f.name,...f.members.map(m=>personText(people.get(m.publisher_id)??{}))].some(text=>normalize(text).includes(normalize(q.trim()))))
 ).sort((a,b)=>collator.compare(a.name,b.name)||a.id.localeCompare(b.id));
 const linked=new Set([...(families??[]).filter(f=>f.active).flatMap(f=>f.members.map(m=>m.publisher_id)),...restricted]);
 const publishFamilies=(families??[]).filter(f=>f.members.some(m=>m.publisher_id===publisherId));
 async function save(f:Family,reason:string) {
  setBusy(true);
  try{
   const send=(confirm_transfers?:Row)=>apiRequest('mutate',{action:'family-save',data:{...f,reason,confirm_transfers}});
   let result=await send();
   if(result.transfer_required){
    if(!window.confirm(`¿Trasladar los integrantes seleccionados desde ${result.families.join(', ')}?`))return;
    result=await send(result.confirmation);
    if(result.transfer_required)throw Error('Los vínculos cambiaron. Revisa la familia antes de volver a guardar.');
   }
   setEditing(null);setAddTo('');setPublisherRole('');setReload(n=>n+1);
   notify('Familia guardada.');
  }catch(e){notify((e as Error).message,'error');}
  finally{setBusy(false);}
 }
 async function openHistory(f:Family) {
  try {
   const result=await apiRequest('state?'+new URLSearchParams({view:'family-history',id:f.id}));
   setHistory({id:f.id,name:f.name,revisions:result.revisions});
  }catch(e){notify((e as Error).message,'error');}
 }
 function edit(f:Family) {
  setHistory(null);
  setEditing({...f,effective_on:today()});
 }
 function membersIn(f:Family,role?:FamilyRole) {
  return f.members.filter(m=>!role||m.role===role)
   .map(m=>people.get(m.publisher_id)?.alias).filter(Boolean).join(', ')||'—';
 }
 if(error)return <div role="alert" className="notice error">{error} <button className="button small" onClick={()=>setReload(n=>n+1)}>Reintentar</button></div>;
 if(!families)return <p role="status">Cargando familias…</p>;
 const page=Math.min(offset,Math.max(0,Math.ceil(list.length/20)-1)*20);
 const roleOptions=Object.entries(FAMILY_ROLES).map(([key,label])=><option value={key} key={key}>{label}</option>);
 return <>
  {publisherId?<section className="permission-section">
   <h3>Información familiar</h3>
   {!publishFamilies.length&&<p>{restricted.includes(publisherId)?'La información de esta familia requiere un ámbito autorizado más amplio.':'Sin familia vinculada'}</p>}
   {publishFamilies.map(f=><div key={f.id} className="note-block">
    <strong>{f.name} · {FAMILY_ROLES[f.members.find(m=>m.publisher_id===publisherId)!.role]}{f.active?'':' · Inactiva'}</strong>
    <ul>{f.members.filter(m=>m.publisher_id!==publisherId).map(m=>{
     const p=people.get(m.publisher_id);
     return p&&<li key={m.publisher_id}>{p.alias} · {groups.get(p.group_id)||'Sin grupo'}</li>;
    })}</ul>
    {editable&&<button className="button small" onClick={()=>edit(f)}>Gestionar vínculo</button>}
   </div>)}
   {editable&&people.has(publisherId)&&!restricted.includes(publisherId)&&<div className="list-toolbar">
    <label className="field"><span>Vincular a una familia</span><select value={addTo} onChange={e=>setAddTo(e.target.value)}>
     <option value="">Selecciona una familia</option><option value="new">Nueva familia</option>
     {families.filter(f=>!f.members.some(m=>m.publisher_id===publisherId)).map(f=><option key={f.id} value={f.id}>{f.name}</option>)}
    </select></label>
    <label className="field"><span>Rol familiar</span><select value={publisherRole} onChange={e=>setPublisherRole(e.target.value as FamilyRole)}>
     <option value="">Selecciona un rol</option>{roleOptions}
    </select></label>
    <button className="button small" disabled={!addTo||!publisherRole} onClick={()=>{
     const member={publisher_id:publisherId,role:publisherRole as FamilyRole};
     const f=families.find(x=>x.id===addTo);
     edit(f?{...f,members:[...f.members,member]}:initial([member]));
    }}>Vincular</button>
   </div>}
  </section>:<>
   <div className="metrics-grid">
    {[['Familias registradas',families.length],['Publicadores vinculados',linked.size],[can(data.actor,'groups.all')?'Publicadores sin familia vinculada':'Publicadores sin vínculo visible',publishers.length-linked.size]].map(([label,number])=>
     <div key={label} className="metric panel"><div className="metric-top"><span>{label}</span></div><strong>{number}</strong></div>
    )}
   </div>
   <div className="panel">
    <div className="list-toolbar">
     <input aria-label="Buscar familia o integrante" placeholder="Buscar familia o integrante" value={q} onChange={e=>{setQ(e.target.value);setOffset(0);}}/>
     <select aria-label="Grupo congregacional" value={group} onChange={e=>{setGroup(e.target.value);setOffset(0);}}>
      <option value="">Todos los grupos</option>{[...groups].map(([id,name])=><option key={id} value={id}>{name}</option>)}
     </select>
     <select aria-label="Estado de familia" value={status} onChange={e=>{setStatus(e.target.value);setOffset(0);}}>
      <option value="">Todos los estados</option><option value="active">Activas</option><option value="inactive">Inactivas</option>
     </select>
     {editable&&<button className="button primary" onClick={()=>edit(initial())}>Nueva familia</button>}
    </div>
    <div className="table-wrap"><table>
     <thead><tr>{['Familia','Integrantes','Padre','Madre','Hijos e hijas','Grupos','Estado','Acciones'].map(label=><th key={label}>{label}</th>)}</tr></thead>
     <tbody>{list.slice(page,page+20).map(f=><tr key={f.id}>
      <td><strong>{f.name}</strong></td><td>{f.members.length}</td><td>{membersIn(f,'father')}</td><td>{membersIn(f,'mother')}</td>
      <td>{f.members.filter(m=>m.role==='son'||m.role==='daughter').map(m=>people.get(m.publisher_id)?.alias).filter(Boolean).sort(collator.compare).join(', ')||'—'}</td>
      <td>{[...new Set(f.members.map(m=>groups.get(people.get(m.publisher_id)?.group_id))).values()].filter(Boolean).join(', ')||'—'}</td>
      <td>{f.active?'Activa':'Inactiva'}</td><td>
       <button className="button small" onClick={()=>{setEditing({...f,effective_on:today()});setHistory(null);}}>{editable?'Consultar / editar':'Consultar'}</button>
       {showHistory&&<button className="button small" onClick={()=>void openHistory(f)}>Historial</button>}
      </td>
     </tr>)}</tbody>
    </table></div>
    {!list.length&&<p className="note-block">No hay familias con estos filtros.</p>}
    {list.length>20&&<div className="pagination">
     <span>{page+1}–{Math.min(page+20,list.length)} de {list.length}</span>
     <button className="button small" disabled={page===0} onClick={()=>setOffset(page-20)}>Anterior</button>
     <button className="button small" disabled={page+20>=list.length} onClick={()=>setOffset(page+20)}>Siguiente</button>
    </div>}
   </div>
  </>}
  {editing&&<FamilyEditor key={editing.id+'-'+editing.members.length} value={editing} people={publishers} editable={editable} busy={busy}
   cancel={()=>setEditing(null)} save={save}/>}
  {history&&<section className="panel note-block">
   <div className="panel-heading"><h2>Historial de {history.name}</h2><button className="button small" onClick={()=>setHistory(null)}>Cerrar</button></div>
   {history.revisions.map(r=><details key={r.version}>
    <summary>{r.effective_on} · {r.snapshot.name} · {r.snapshot.active?'Activa':'Inactiva'} · Versión {r.version}</summary>
    <p>{r.reason||'Cambio registrado'} · {new Date(r.recorded_at).toLocaleString('es-PE',{timeZone:'America/Lima'})}</p>
    {r.snapshot.notes&&<p>{r.snapshot.notes}</p>}
    <ul>{r.snapshot.members.map((m:Member)=><li key={m.publisher_id}>{people.get(m.publisher_id)?.alias||'Publicador registrado'} · {FAMILY_ROLES[m.role]}</li>)}</ul>
   </details>)}
  </section>}
  {publisherId&&onClose&&<button className="button small" onClick={onClose}>Cerrar ficha</button>}
 </>;
}

export function FamilyEditor({value,people,busy,editable,cancel,save}:{
 value:Family;people:Row[];busy:boolean;editable:boolean;cancel:()=>void;save:(family:Family,reason:string)=>Promise<void>;
}){
 const [f,setF]=useState(value),[childQuery,setChildQuery]=useState(''),[childRole,setChildRole]=useState<'son'|'daughter'|''>(''),[reason,setReason]=useState('');
 const [attempt,setAttempt]=useState(0),errorSummary=useRef<HTMLDivElement>(null),id=useId();
 const errors=attempt?familyFormErrors(f,reason,today()):{};
 const errorId=(field:FamilyFormField)=>id+'-'+field+'-error';
 const errorFor=(field:FamilyFormField)=>errors[field]&&<small className="family-field-error" id={errorId(field)}>{errors[field]}</small>;
 useEffect(()=>{if(attempt)errorSummary.current?.focus();},[attempt]);
 const parentOptions=(role:FamilyRole)=>[
  {value:'',label:role==='father'?'Sin padre registrado':'Sin madre registrada'},
  ...people.filter(p=>!f.members.some(m=>m.publisher_id===p.id&&m.role!==role))
   .map(p=>({value:p.id,label:p.alias,searchText:personText(p)}))
 ];
 const children=people.filter(p=>!f.members.some(m=>m.publisher_id===p.id&&['father','mother'].includes(m.role))&&normalize(personText(p)).includes(normalize(childQuery.trim())));
 const options=Object.entries(FAMILY_ROLES).map(([key,label])=><option key={key} value={key}>{label}</option>);
 function submit(e:FormEvent<HTMLFormElement>){
  e.preventDefault();
  if(busy||!editable)return;
  // Read the submitted controls too: browser autofill can precede React's change event.
  const fields=new FormData(e.currentTarget);
  const next={...f,name:String(fields.get('name')??'').trim(),effective_on:String(fields.get('effective_on')??''),notes:String(fields.get('notes')??'').trim()};
  const source=String(fields.get('reason')??reason).trim();
  setF(next);setReason(source);
  if(Object.keys(familyFormErrors(next,source,today())).length){setAttempt(n=>n+1);return;}
  setAttempt(0);void save(next,next.effective_on<today()?source:'');
 }
 return <section className="panel note-block family-editor">
  <h2>{value.id?'Ficha de familia':'Nueva familia'}</h2>
  <form onSubmit={submit} noValidate>
   <p>Completa el nombre, la fecha de vigencia y al menos un integrante. Padre, madre, hijos y observaciones son opcionales por separado.</p>
   <div ref={errorSummary} tabIndex={-1} role="alert" className="notice error" hidden={!Object.keys(errors).length}>
    <strong>Revisa estos datos para guardar la familia:</strong><ul>{Object.entries(errors).map(([field,message])=><li key={field}>{message}</li>)}</ul>
   </div>
   <fieldset disabled={!editable||busy}>
    <div className="form-grid">
     <label className="field"><span>Nombre de la familia</span><input name="name" aria-label="Nombre de la familia" required maxLength={160} aria-invalid={!!errors.name} aria-describedby={errors.name?errorId('name'):undefined} value={f.name} onChange={e=>setF({...f,name:e.target.value})}/>{errorFor('name')}</label>
     <label className="field"><span>Estado</span><select value={f.active?'active':'inactive'} onChange={e=>setF({...f,active:e.target.value==='active'})}>
      <option value="active">Activa</option><option value="inactive">Inactiva</option>
     </select></label>
     <label className="field"><span>Vigente desde</span><input name="effective_on" aria-label="Vigente desde" type="date" required max={today()} aria-invalid={!!errors.effective_on} aria-describedby={errors.effective_on?errorId('effective_on'):undefined} value={f.effective_on} onInput={e=>setF({...f,effective_on:e.currentTarget.value})} onChange={e=>setF({...f,effective_on:e.target.value})}/>{errorFor('effective_on')}</label>
     {f.effective_on&&f.effective_on<today()&&<label className="field"><span>Fuente de la vigencia histórica</span><input name="reason" aria-label="Fuente de la vigencia histórica" value={reason} required maxLength={1000} aria-invalid={!!errors.reason} aria-describedby={id+'-reason-hint'+(errors.reason?' '+errorId('reason'):'')} onChange={e=>setReason(e.target.value)}/><small id={id+'-reason-hint'}>Obligatoria si eliges una fecha anterior a hoy. Indica cómo confirmaste desde cuándo está vigente esta familia.</small>{errorFor('reason')}</label>}
     {(['father','mother'] as const).map(role=><PublisherSearch key={role} label={FAMILY_ROLES[role]}
      value={f.members.find(m=>m.role===role)?.publisher_id||''} options={parentOptions(role)}
      onChange={publisher_id=>setF({...f,members:[...f.members.filter(m=>m.role!==role),...(publisher_id?[{publisher_id,role}]:[])]})}/>)}
     <label className="field span-two"><span>Observaciones</span><textarea name="notes" aria-label="Observaciones" maxLength={2000} aria-invalid={!!errors.notes} aria-describedby={errors.notes?errorId('notes'):undefined} value={f.notes} onChange={e=>setF({...f,notes:e.target.value})}/>{errorFor('notes')}</label>
    </div>
    {errorFor('members')}
    {f.members.map((m,i)=><div className="list-toolbar" key={m.publisher_id}>
     <strong>{people.find(p=>p.id===m.publisher_id)?.alias||'Publicador registrado'}</strong>
     <select aria-label="Rol del integrante" value={m.role} onChange={e=>{
      const role=e.target.value as FamilyRole;
      setF({...f,members:f.members.map((other,j)=>j===i?{...m,role}:other)});
     }}>{options}</select>
     <button type="button" className="button small" onClick={()=>{
      const members=f.members.filter(x=>x.publisher_id!==m.publisher_id);
      setF({...f,members,active:members.length>0&&f.active});
     }}>Retirar integrante</button>
    </div>)}
    <h3>Hijos e hijas</h3>
    <div className="form-grid">
     <label className="field"><span>Buscar hijos(as)</span><input value={childQuery} onChange={e=>setChildQuery(e.target.value)} placeholder="Apodo, nombres, apellidos o código"/></label>
     <label className="field"><span>Rol para agregar hijos(as)</span><select aria-label="Rol para agregar hijos(as)" value={childRole} onChange={e=>setChildRole(e.target.value as 'son'|'daughter'|'')}>
      <option value="">Selecciona el rol</option><option value="son">Hijo</option><option value="daughter">Hija</option>
     </select></label>
    </div>
    <div className="checkbox-grid family-child-options" aria-label="Hijos(as)">
     {children.map(p=>{
      const selected=f.members.some(m=>m.publisher_id===p.id);
      return <label key={p.id}><input type="checkbox" checked={selected} disabled={!selected&&!childRole}
       onChange={e=>{
        const members=f.members.filter(m=>m.publisher_id!==p.id);
        if(e.target.checked&&childRole)members.push({publisher_id:p.id,role:childRole});
        setF({...f,members});
       }}/>{p.alias} <small>{p.code}</small></label>;
     })}
     {!children.length&&<p>No hay publicadores con esta búsqueda.</p>}
    </div>
   </fieldset>
   <div className="dialog-actions">
    <button type="button" className="button" onClick={cancel}>{editable?'Cancelar':'Cerrar'}</button>
    {editable&&<button type="submit" className="button primary" disabled={busy}>{busy?'Guardando…':'Guardar familia'}</button>}
   </div>
  </form>
 </section>;
}
