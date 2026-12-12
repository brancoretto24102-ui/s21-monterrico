import {type Row,valueAt,historyAt,registeredReports,inScope,lastClosedMonth,previousMonth,nextMonth,validateMonth} from './domain.ts';

export function inclusiveMonths(start:string,end:string){
 if(!validateMonth(start)||!validateMonth(end)||start>end)return null;
 const [sy,sm]=start.split('-').map(Number),[ey,em]=end.split('-').map(Number);
 return (ey-sy)*12+em-sm+1;
}

/** Import anchors describe an observation, even if an old importer marked them verified. */
export function observedStatus(h:Row|undefined){
 return !h||!!Number(h.unverified)||['excel','automatic_baseline','automatic_reconstruction'].includes(h.origin)
  ||String(h.notes||'').startsWith('Dato vigente al importar.');
}

export function inactivityOverview(data:Row,month=lastClosedMonth()){
 if(!validateMonth(month))return [];
 const histories=new Map<string,Row[]>(),reports=new Map<string,Map<string,Row>>();
 for(const h of data.histories||[]){const list=histories.get(h.publisher_id)||[];list.push(h);histories.set(h.publisher_id,list);}
 for(const r of registeredReports(data.reports||[],false)){const list=reports.get(r.publisher_id)||new Map();list.set(r.month,r);reports.set(r.publisher_id,list);}
 return (data.publishers||[]).filter((p:Row)=>['ACTIVO','INACTIVO'].includes(valueAt(p,'status',month,histories.get(p.id)||[]))&&(!data.actor||inScope(data.actor,valueAt(p,'group',month,histories.get(p.id)||[])))).map((p:Row)=>{
  const hs=histories.get(p.id)||[],rs=reports.get(p.id)||new Map<string,Row>(),status=valueAt(p,'status',month,hs);
  // Evidence is independent of import dates, service years and visible filters.
  const confirmed=[...rs.values()].filter(r=>r.month<=month&&validateMonth(r.month));
  const first=confirmed.map(r=>r.month).sort()[0]||null;
  const last=confirmed.filter(r=>r.participation==='SI'&&['ACTIVO','INACTIVO'].includes(valueAt(p,'status',r.month,hs))).sort((a,b)=>b.month.localeCompare(a.month))[0]?.month||null;
  let consecutive=0,at=month;
  while(validateMonth(at)&&rs.get(at)?.participation==='NO'){
   const explicit=historyAt(p,'status',at,hs);
   if(explicit&&!['ACTIVO','INACTIVO'].includes(explicit.value))break;
   consecutive++;at=previousMonth(at);
  }
  const sequenceStart=consecutive?nextMonth(at):null;
  let sixth=sequenceStart;
  for(let i=1;sixth&&i<6;i++)sixth=nextMonth(sixth);
  const candidate=consecutive>=6?sixth:null;
  const decisionBoundary=!!candidate&&hs.some(h=>h.kind==='status'&&['manual','reviewed_baseline'].includes(h.origin)&&h.start_month>=sequenceStart!&&h.start_month<=month);
  const candidateExact=!!candidate&&last===at&&!decisionBoundary;
  const pending:string[]=[],warnings:string[]=[];
  const floor=[p.historical_since,first].filter(validateMonth).sort()[0]||month;
  for(let i=0,m=month;i<6&&m>=floor;i++,m=previousMonth(m))if(!rs.has(m))pending.push(m);
  const boundaryConflict=!!first&&validateMonth(p.historical_since)&&first<p.historical_since;
  if(boundaryConflict)warnings.push('Hay informes anteriores a Historia confirmada desde; el límite requiere revisión. Se muestran sin recortarlos.');
  if(decisionBoundary)warnings.push('Hay una decisión manual o revisada dentro de la secuencia; se conserva el estado registrado y la contradicción requiere revisión.');
  const anchor=historyAt(p,'status',month,hs);
  const automatic=hs.filter(h=>h.kind==='status'&&h.origin==='automatic'&&h.start_month<=month).sort((a,b)=>b.start_month.localeCompare(a.start_month));
  const reactivated=automatic.find(h=>h.value==='ACTIVO');
  let effective:string|null=null,certainty='Sin antecedente',source='',observed:string|null=null;
  if(status==='INACTIVO'){
   if(anchor?.value==='INACTIVO'){
    observed=anchor.start_month;
    source=anchor.origin||'Sin fuente';
    if(!observedStatus(anchor)){
     let proven=anchor.origin!=='automatic';
     if(anchor.origin==='automatic'){
      proven=true;
      for(let i=0,m=anchor.start_month;i<6;i++,m=previousMonth(m))if(rs.get(m)?.participation!=='NO')proven=false;
     }
     const laterYes=confirmed.some(r=>r.participation==='SI'&&r.month>=anchor.start_month);
     if(proven&&!laterYes){effective=anchor.start_month;certainty=anchor.origin==='automatic'?'Evidencia mensual confirmada':'Antecedente validado';}
     else{certainty='Contradicción por revisar';warnings.push(proven?'Hay participación confirmada dentro del episodio inactivo; se conserva el estado registrado hasta revisar.':'La transición automática ya no tiene seis NO confirmados; requiere reevaluación.');}
    }else certainty='Observación; inicio no determinado';
   }else{
    certainty='Inicio no determinado';
    warnings.push('No hay una vigencia inactiva que respalde el estado en este corte.');
   }
   if(candidate&&effective&&candidateExact&&candidate!==effective)warnings.push('La secuencia mensual y el antecedente registrado señalan fechas distintas; se conserva la decisión y se propone revisión.');
  }
  // A recorded minimum that already covers the threshold is not an unapplied proposal.
  const proposedCandidate=status==='INACTIVO'&&!effective&&observed&&candidate&&observed<=candidate?null:candidate;
  if(proposedCandidate&&(status==='ACTIVO'||!effective))warnings.push('La evidencia mensual acredita el umbral de seis NO; la fecha propuesta no está aplicada al historial.');
  const statusCertain=!!anchor&&!observedStatus(anchor);
  return {publisher_id:p.id,code:p.code,version:p.version,alias:p.alias,group_id:valueAt(p,'group',month,hs),status,status_certain:statusCertain,
   last_participation:last,consecutive,sequence_known:rs.has(month),sequence_start:sequenceStart,pending,first_report:first,historical_since:p.historical_since,boundary_conflict:boundaryConflict,
   inactivity_since:effective,inactivity_months:effective?inclusiveMonths(effective,month):null,
   observed_inactive_since:observed,minimum_inactivity_months:!effective&&observed?inclusiveMonths(observed,month):null,
   proposed_inactivity_since:proposedCandidate,proposal_exact:candidateExact,preserved_decision:decisionBoundary,certainty,source,warnings,
   last_reactivation:reactivated?.start_month||null,reason:anchor?.notes||automatic[0]?.notes||'',
   tone:status==='INACTIVO'?'inactive':consecutive>=5?'pending':consecutive>=3||pending.length||warnings.length?'draft':'sent'};
 }).sort((a:Row,b:Row)=>(b.status==='ACTIVO'&&b.consecutive===5?1:0)-(a.status==='ACTIVO'&&a.consecutive===5?1:0)||b.consecutive-a.consecutive||String(a.alias).localeCompare(String(b.alias),'es'));
}

/** Read-only differences: never changes historical_since, anchors or reports. */
export function historicalInactivityProposals(data:Row,month=lastClosedMonth()){
 return inactivityOverview(data,month).filter((r:Row)=>r.boundary_conflict||r.status==='INACTIVO'&&!r.inactivity_since||r.proposed_inactivity_since&&r.status==='ACTIVO').map((r:Row)=>({
  ...r,cutoff:month,current_status:r.status,proposed_status:r.proposed_inactivity_since&&!r.preserved_decision?'INACTIVO':r.status,
  proposed_date_kind:r.proposal_exact?'Fecha respaldada por SI anterior y NO continuos':r.proposed_inactivity_since?'Umbral acreditado; inicio exacto no determinado':'Sin fecha propuesta',
  requires_review:true,read_only:true,
 }));
}
