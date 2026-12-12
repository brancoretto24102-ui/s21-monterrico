import {useState,useMemo,useEffect,useRef} from 'react';
import {type Row,lastClosedMonth,monthName,can} from '../lib/domain';
import {inactivityOverview} from '../supabase/functions/s21-api/inactivity';
import {apiRequest} from './api';

export default function Inactivity({data}:{data:Row}){
 const [group,setGroup]=useState(''),[filter,setFilter]=useState('all'),[month,setMonth]=useState(lastClosedMonth()),[minimum,setMinimum]=useState(0),[status,setStatus]=useState(''),[proposal,setProposal]=useState<Row[]|null>(null),[error,setError]=useState('');
 const [snapshot,setSnapshot]=useState(data),[loading,setLoading]=useState(false);
 const proposalSequence=useRef(0);
 useEffect(()=>{
  let active=true;proposalSequence.current++;setProposal(null);setError('');
  if(month===lastClosedMonth()){setSnapshot(data);setLoading(false);return;}
  setLoading(true);
  apiRequest('state?view=inactivity&month='+month).then(result=>{if(active){setSnapshot(result);setLoading(false);}}).catch(e=>{if(active){setError(e.message);setLoading(false);setSnapshot({...data,publishers:[]});}});
  return()=>{active=false;};
 },[data,month]);
 const rows=useMemo(()=>loading?[]:inactivityOverview(snapshot,month),[snapshot,month,loading]);
 const list=rows.filter((r:Row)=>(!group||r.group_id===group)&&(!status||r.status===status)&&r.consecutive>=minimum
  &&(filter==='all'||filter==='risk'&&r.status==='ACTIVO'&&r.consecutive>=5||filter==='inactive'&&r.status==='INACTIVO'||filter==='reactivated'&&!!r.last_reactivation||filter==='pending'&&(r.pending.length>0||r.warnings.length>0)));
 const reconcile=async()=>{const request=++proposalSequence.current;setError('');setProposal(null);try{const result=await apiRequest('state?view=status-reconciliation&month='+month);if(request===proposalSequence.current)setProposal(result.historical_proposals);}catch(e:any){if(request===proposalSequence.current)setError(e.message);}};
 return <>
  <div className="notice">Los meses sin participación y la antigüedad como inactivo son medidas diferentes. La secuencia usa informes confirmados de todo el historial; los vacíos, borradores y conflictos la interrumpen. La fecha de importación solo acredita una observación.</div>
  <div className="panel list-toolbar publisher-filter-bar">
   <label className="field"><span>Mes de seguimiento</span><input aria-label="Mes de seguimiento" type="month" max={lastClosedMonth()} value={month} onChange={e=>{if(e.target.value&&e.target.value<=lastClosedMonth()){setMonth(e.target.value);setProposal(null);}}}/></label>
   <select aria-label="Grupo de seguimiento" value={group} onChange={e=>setGroup(e.target.value)}><option value="">Todos los grupos</option>{data.groups.map((g:Row)=><option key={g.id} value={g.id}>{g.name}</option>)}</select>
   <select aria-label="Estado de seguimiento" value={status} onChange={e=>setStatus(e.target.value)}><option value="">Activos e inactivos</option><option value="ACTIVO">Activos</option><option value="INACTIVO">Inactivos</option></select>
   <select aria-label="Filtro de seguimiento" value={filter} onChange={e=>setFilter(e.target.value)}><option value="all">Todo el seguimiento</option><option value="risk">Próximos a inactividad</option><option value="inactive">Inactivos</option><option value="reactivated">Reactivados</option><option value="pending">Pendientes de verificar</option></select>
   <label className="field"><span>Meses consecutivos mínimos</span><input aria-label="Meses consecutivos mínimos" type="number" min="0" max="1200" value={minimum} onChange={e=>setMinimum(Number(e.target.value))}/></label>
   <span>{loading?'Cargando corte histórico…':list.length+' publicadores'}</span>
  </div>
  {loading&&<p role="status">Cargando el grupo y la evidencia autorizados al corte…</p>}{error&&<p role="alert">{error}</p>}
  <div className="panel table-wrap inactivity-table"><table><thead><tr>{['Publicador','Grupo','Estado al corte','Última participación','Secuencia sin participación','Inicio efectivo y antigüedad','Fuente y certeza','Pendientes de verificar','Última reactivación'].map(h=><th key={h}>{h}</th>)}</tr></thead><tbody>{list.map((r:Row)=><tr key={r.publisher_id}>
   <td data-label="Publicador"><strong>{r.alias}</strong><small>Código {r.code}</small></td><td data-label="Grupo">{data.groups.find((g:Row)=>g.id===r.group_id)?.name||'Sin información'}</td><td data-label="Estado al corte">{r.status==='ACTIVO'?'Activo':'Inactivo'}{!r.status_certain&&<small>Antecedente observado; cronología por verificar</small>}</td>
   <td data-label="Última participación">{r.last_participation?monthName(r.last_participation):'Sin información histórica'}</td>
   <td data-label="Secuencia sin participación"><span className={`reception-status ${r.tone}`}><i aria-hidden="true"/>{r.sequence_known?r.consecutive+' meses':'Sin información'}</span>{r.sequence_start&&<small>Desde {monthName(r.sequence_start)}</small>}<progress aria-label={`Secuencia de ${r.alias}`} max={6} value={Math.min(6,r.consecutive)}/></td>
   <td data-label="Inicio efectivo y antigüedad">{r.status!=='INACTIVO'?'No aplica':r.inactivity_since?<><strong>{monthName(r.inactivity_since)}</strong><small>{r.inactivity_months} meses como inactivo</small></>:<><strong>Inicio no determinado</strong>{r.observed_inactive_since?<small>Consta inactivo al menos desde {monthName(r.observed_inactive_since)}. Mínimo observado: {r.minimum_inactivity_months} {r.minimum_inactivity_months===1?'mes':'meses'}.</small>:<small>Sin antecedente fechado al corte</small>}</>}{r.proposed_inactivity_since&&!r.inactivity_since&&<small>Umbral acreditado: {monthName(r.proposed_inactivity_since)}. {r.proposal_exact?'Fecha propuesta para revisión.':'El inicio pudo ser anterior.'} Sin aplicar.</small>}</td>
   <td data-label="Fuente y certeza">{r.certainty}<small>{({excel:'Importación Excel',manual:'Vigencia manual',automatic:'Informes mensuales',reviewed_baseline:'Antecedente revisado'} as Row)[r.source]||r.source||'Sin fuente de inactividad'}</small>{r.reason&&<details><summary>Antecedente</summary><p>{r.reason}</p></details>}</td>
   <td data-label="Pendientes de verificar">{r.pending.length>0&&<span className="badge amber" title={r.pending.map(monthName).join(', ')}>{r.pending.length} meses por verificar</span>}{r.warnings.length?<ul>{r.warnings.map((w:string)=><li key={w}>{w}</li>)}</ul>:!r.pending.length?'Sin pendientes detectados':null}</td>
   <td data-label="Última reactivación">{r.last_reactivation?monthName(r.last_reactivation):'Sin información'}</td>
  </tr>)}</tbody></table>{!loading&&!list.length&&<p className="note-block">No hay publicadores para estos filtros.</p>}</div>
  {can(data.actor,'states.reconcile')&&<div className="panel note-block"><h2>Reconciliación histórica</h2><p>Compara la evidencia completa con el estado registrado al corte. La propuesta conserva las decisiones existentes y requiere revisión antes de aplicar fechas.</p><button className="button" onClick={reconcile}>Evaluar sin modificar datos</button>{proposal&&<><p>{proposal.length} casos para revisar en {monthName(month)}. No se modificaron datos.</p><div className="table-wrap"><table><thead><tr><th>Código</th><th>Estado registrado</th><th>Estado según secuencia</th><th>Fecha propuesta</th><th>Certeza y evidencia</th></tr></thead><tbody>{proposal.map((r:Row)=><tr key={r.publisher_id}><td>{r.code}</td><td>{r.current_status}</td><td>{r.proposed_status}</td><td>{r.proposed_inactivity_since?monthName(r.proposed_inactivity_since):'Sin fecha propuesta'}</td><td>{r.proposed_date_kind} · {r.warnings?.join(' ')}</td></tr>)}</tbody></table></div></>}</div>}
 </>;
}
