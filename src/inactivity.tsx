import {useState,useMemo} from 'react';
import {type Row,lastClosedMonth,monthName,valueAt,can} from '../lib/domain';
import {inactivityOverview} from '../supabase/functions/s21-api/inactivity';
import {apiRequest} from './api';

export default function Inactivity({data}:{data:Row}){
 const [group,setGroup]=useState(''),[filter,setFilter]=useState('all'),[month,setMonth]=useState(lastClosedMonth()),[minimum,setMinimum]=useState(0),[status,setStatus]=useState(''),[proposal,setProposal]=useState<Row[]|null>(null),[error,setError]=useState('');
 const rows=useMemo(()=>inactivityOverview(data,month),[data,month]);
 const list=rows.filter((r:Row)=>(!group||r.group_id===group)&&(!status||r.status===status)&&r.consecutive>=minimum
  &&(filter==='all'||filter==='risk'&&r.status==='ACTIVO'&&r.consecutive>=5||filter==='inactive'&&r.status==='INACTIVO'||filter==='reactivated'&&!!r.last_reactivation||filter==='pending'&&r.pending.length>0));
 const reconcile=async()=>{setError('');try{const result=await apiRequest('state?view=status-reconciliation');setProposal(result.proposals);}catch(e:any){setError(e.message);}};
 return <>
  <div className="notice">La secuencia utiliza únicamente participaciones confirmadas. Los meses pendientes, borradores y conflictos interrumpen la secuencia; requieren verificación.</div>
  <div className="panel list-toolbar publisher-filter-bar">
   <label className="field"><span>Mes de seguimiento</span><input aria-label="Mes de seguimiento" type="month" max={lastClosedMonth()} value={month} onChange={e=>{if(e.target.value&&e.target.value<=lastClosedMonth())setMonth(e.target.value);}}/></label>
   <select aria-label="Grupo de seguimiento" value={group} onChange={e=>setGroup(e.target.value)}><option value="">Todos los grupos</option>{data.groups.map((g:Row)=><option key={g.id} value={g.id}>{g.name}</option>)}</select>
   <select aria-label="Estado de seguimiento" value={status} onChange={e=>setStatus(e.target.value)}><option value="">Activos e inactivos</option><option value="ACTIVO">Activos</option><option value="INACTIVO">Inactivos</option></select>
   <select aria-label="Filtro de seguimiento" value={filter} onChange={e=>setFilter(e.target.value)}><option value="all">Todo el seguimiento</option><option value="risk">Próximos a inactividad</option><option value="inactive">Inactivos</option><option value="reactivated">Reactivados</option><option value="pending">Pendientes de verificar</option></select>
   <label className="field"><span>Meses consecutivos mínimos</span><input aria-label="Meses consecutivos mínimos" type="number" min="0" max="1200" value={minimum} onChange={e=>setMinimum(Number(e.target.value))}/></label>
   <span>{list.length} publicadores</span>
  </div>
  <div className="panel table-wrap"><table><thead><tr>{['Publicador','Grupo','Estado','Última predicación','Secuencia confirmada','Pendientes de verificar','Inicio de inactividad','Última reactivación','Motivo'].map(h=><th key={h}>{h}</th>)}</tr></thead><tbody>{list.map((r:Row)=><tr key={r.publisher_id}>
   <td><strong>{r.alias}</strong></td><td>{data.groups.find((g:Row)=>g.id===r.group_id)?.name}</td><td>{r.status==='ACTIVO'?'Activo':'Inactivo'}</td>
   <td>{r.last_participation?monthName(r.last_participation):'Sin información histórica'}</td>
   <td><span className={`reception-status ${r.tone}`}><i aria-hidden="true"/>{r.consecutive} meses</span><progress aria-label={`Progreso de ${r.alias}`} max={6} value={Math.min(6,r.consecutive)}/></td>
   <td>{r.pending.length?<span className="badge amber" title={r.pending.map(monthName).join(', ')}>{r.pending.length} por verificar</span>:'Verificado'}</td>
   <td>{r.inactivity_since?monthName(r.inactivity_since):'—'}</td><td>{r.last_reactivation?monthName(r.last_reactivation):'—'}</td><td>{r.reason||'—'}</td>
  </tr>)}</tbody></table>{!list.length&&<p className="note-block">No hay publicadores para estos filtros.</p>}</div>
  {can(data.actor,'states.reconcile')&&<div className="panel note-block"><h2>Reconciliación histórica</h2><p>Genera una propuesta de solo lectura. Su aplicación requiere autorización específica.</p><button className="button" onClick={reconcile}>Evaluar sin modificar datos</button>{error&&<p role="alert">{error}</p>}{proposal&&<><p>{proposal.length} casos propuestos.</p><div className="table-wrap"><table><thead><tr><th>Código</th><th>Estado actual</th><th>Estado propuesto</th><th>Mes efectivo</th><th>Certeza y evidencia</th></tr></thead><tbody>{proposal.map((r:Row)=><tr key={r.publisher_id}><td>{r.code}</td><td>{r.current_status}</td><td>{r.proposed_status}</td><td>{r.transitions?.at(-1)?.start_month||'Revisión'}</td><td>{r.certainty} · {r.warnings?.join(' ')||r.transitions?.at(-1)?.notes}</td></tr>)}</tbody></table></div></>}</div>}
 </>;
}
