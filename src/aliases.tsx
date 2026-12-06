import {useEffect,useState} from 'react';
import {apiRequest} from './api';
import type {Row} from '../lib/domain';

export default function AliasReview({notify,refresh}:{
 notify:(message:string,type?:string)=>void; refresh:()=>Promise<unknown>;
}){
 const [items,setItems]=useState<Row[]|null>(null),[edits,setEdits]=useState<Record<string,string>>({});
 const [error,setError]=useState(''),[busy,setBusy]=useState(false),[revision,setRevision]=useState(0),[offset,setOffset]=useState(0);
 useEffect(()=>{
  let live=true;
  apiRequest('state?view=aliases').then(out=>{if(live){setItems(out.aliases);setError('');}}).catch(e=>{if(live)setError(e.message);});
  return()=>{live=false;};
 },[revision]);
 async function submit(automatic:boolean){
  const changes=(items??[]).flatMap(item=>{
   const alias=automatic?(item.state==='automatic'?item.proposed:''):edits[item.id]?.trim();
   return alias&&alias!==item.alias?[{id:item.id,version:item.version,alias}]:[];
  });
  if(!changes.length||!window.confirm(`¿Aplicar ${changes.length} cambios de apodo?`))return;
  setBusy(true);
  try {
   const out=await apiRequest('mutate',{action:'aliases-apply',changes});
   await refresh();
   setEdits({});setRevision(r=>r+1);
   notify(`${out.updated} apodos actualizados.`);
  }catch(e){notify((e as Error).message,'error');}
  finally{setBusy(false);}
 }
 if(error)return <p role="alert" className="notice error">{error}</p>;
 if(!items)return <p role="status">Preparando vista previa de apodos…</p>;
 const labels:Row={automatic:'Inequívoco',review:'Revisión manual',unchanged:'Ya estandarizado'};
 return <section className="panel">
  <div className="panel-heading"><div><h2>Revisión de apodos</h2><p>{items.filter(p=>p.state==='automatic').length} propuestas inequívocas · {items.filter(p=>p.state==='review').length} para revisión manual</p></div></div>
  <div className="list-toolbar">
   <button className="button primary" disabled={busy||!items.some(p=>p.state==='automatic')} onClick={()=>void submit(true)}>Migrar casos inequívocos</button>
   <button className="button" disabled={busy||!Object.values(edits).some(s=>s.trim())} onClick={()=>void submit(false)}>Guardar correcciones manuales</button>
  </div>
  <div className="table-wrap"><table><thead><tr>{['Código','Apodo anterior','Apodo propuesto','Estado','Corrección manual'].map(x=><th key={x}>{x}</th>)}</tr></thead><tbody>
   {items.slice(offset,offset+20).map(p=><tr key={p.id}><td>{p.code}</td><td>{p.alias}</td><td>{p.proposed||'—'}</td><td>{labels[p.state]}</td>
    <td><input aria-label={`Apodo del código ${p.code}`} maxLength={160} value={edits[p.id]??''} onChange={e=>setEdits(d=>({...d,[p.id]:e.target.value}))}/></td>
   </tr>)}
  </tbody></table></div>
  <div className="pagination">
   <span>{items.length?offset+1:0}–{Math.min(offset+20,items.length)} de {items.length}</span>
   <button className="button small" disabled={!offset} onClick={()=>setOffset(o=>o-20)}>Anterior</button>
   <button className="button small" disabled={offset+20>=items.length} onClick={()=>setOffset(o=>o+20)}>Siguiente</button>
  </div>
 </section>;
}
