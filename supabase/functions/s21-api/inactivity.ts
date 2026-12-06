import {type Row,valueAt,historyAt,registeredReports,inScope,lastClosedMonth,previousMonth,validateMonth} from './domain.ts';

export function inactivityOverview(data:Row,month=lastClosedMonth()){
 const histories=new Map<string,Row[]>(),reports=new Map<string,Map<string,Row>>();
 for(const h of data.histories||[]){const list=histories.get(h.publisher_id)||[];list.push(h);histories.set(h.publisher_id,list);}
 for(const r of registeredReports(data.reports||[],false)){const list=reports.get(r.publisher_id)||new Map();list.set(r.month,r);reports.set(r.publisher_id,list);}
 return (data.publishers||[]).filter((p:Row)=>['ACTIVO','INACTIVO'].includes(valueAt(p,'status',month,histories.get(p.id)||[]))&&(!data.actor||inScope(data.actor,valueAt(p,'group',month,histories.get(p.id)||[])))).map((p:Row)=>{
  const hs=histories.get(p.id)||[],rs=reports.get(p.id)||new Map<string,Row>(),status=valueAt(p,'status',month,hs);
  const confirmed=[...rs.values()].filter(r=>r.month<=month&&r.month>=p.historical_since);
  const last=confirmed.filter(r=>r.participation==='SI'&&['ACTIVO','INACTIVO'].includes(valueAt(p,'status',r.month,hs))).sort((a,b)=>b.month.localeCompare(a.month))[0]?.month||null;
  let consecutive=0,at=month;
  while(validateMonth(at)&&at>=p.historical_since&&rs.get(at)?.participation==='NO'){consecutive++;at=previousMonth(at);}
  const pending:string[]=[];
  // Six enabled months suffice to establish the current prevention threshold.
  for(let i=0,m=month;i<6&&m>=p.historical_since;i++,m=previousMonth(m))if(!rs.has(m))pending.push(m);
  const automatic=hs.filter(h=>h.kind==='status'&&h.origin==='automatic'&&h.start_month<=month).sort((a,b)=>b.start_month.localeCompare(a.start_month));
  const reactivated=automatic.find(h=>h.value==='ACTIVO');
  return {publisher_id:p.id,alias:p.alias,group_id:valueAt(p,'group',month,hs),status,last_participation:last,consecutive,pending,
   inactivity_since:status==='INACTIVO'?historyAt(p,'status',month,hs)?.start_month||null:null,
   last_reactivation:reactivated?.start_month||null,reason:automatic[0]?.notes||'',
   tone:status==='INACTIVO'?'inactive':consecutive>=5?'pending':consecutive>=3||pending.length?'draft':'sent'};
 }).sort((a:Row,b:Row)=>(b.status==='ACTIVO'&&b.consecutive===5?1:0)-(a.status==='ACTIVO'&&a.consecutive===5?1:0)||b.consecutive-a.consecutive||a.alias.localeCompare(b.alias,'es'));
}
