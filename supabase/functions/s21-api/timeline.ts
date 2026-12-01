import {type Row,validateMonth,previousMonth,nextMonth,valueAt} from './domain.ts';

export type TimelinePlan={removed:Row[];updated:{before:Row,after:Row}[];inserted:Row[];assignment:Row};
/** Plan one concept independently. Explicit later changes always keep their date and value. */
export function planTimeline(p:Row,histories:Row[],input:Row,author:string,makeId:()=>string):TimelinePlan{
 const {kind,value,start_month:start}=input,end=input.end_month||null;
 if(!validateMonth(start)||end&&(!validateMonth(end)||end<start))throw new Error('Revisa los meses de vigencia.');
 const timeline=histories.filter(h=>h.publisher_id===p.id&&h.kind===kind).sort((a,b)=>a.start_month.localeCompare(b.start_month));
 const same=timeline.find(h=>h.start_month===start);
 if(input.id&&(!same||input.id!==same.id||input.version!==same.version))throw Object.assign(new Error('La vigencia cambió. Actualiza antes de continuar.'),{status:409});
 const previous=timeline.find(h=>h.start_month<start&&(!h.end_month||h.end_month>=start));
 const sources=new Set([same?.id,previous?.id].filter(Boolean));
 const removed=timeline.filter(h=>[...sources].some(id=>h.origin===`return:${id}`));
 const kept=timeline.filter(h=>!removed.includes(h));
 const next=kept.find(h=>h.start_month>start);
 if(end&&next&&end>=next.start_month)throw new Error('El rango alcanza una vigencia posterior. Ajusta el último mes sin sustituir ese cambio.');
 const effectiveEnd=end||(next?previousMonth(next.start_month):null);
 const base=(id:string,at:string,val:string,last:string|null,origin='manual'):Row=>({id,publisher_id:p.id,kind,value:val,start_month:at,end_month:last,campaign_id:null,notes:input.notes||'',origin,unverified:0,created_by:author});
 const assignment:Row={...base(same?.id||makeId(),start,value,effectiveEnd),campaign_id:input.campaign_id||null};
 const updated:{before:Row,after:Row}[]=[],inserted:Row[]=[];
 if(previous)updated.push({before:previous,after:{...previous,end_month:previousMonth(start)}});
 if(!timeline.length&&validateMonth(p.historical_since)&&p.historical_since<start){
  const baseline=valueAt(p,kind,p.historical_since,[]);
  if(baseline)inserted.push({...base(makeId(),p.historical_since,baseline,previousMonth(start),'baseline'),notes:'Valor previo conservado desde el inicio conocido del registro.'});
 }
 if(same)updated.push({before:same,after:{...same,...assignment}});else inserted.push(assignment);
 if(end){
  const resume=nextMonth(end),nextAfter=kept.find(h=>h.start_month>=resume);
  if(!nextAfter||nextAfter.start_month>resume){
   const returned=kind==='preaching'?'PUB':input.next_value||valueAt(p,kind,resume,histories);
   if(!returned)throw new Error('Indica qué valor debe continuar al terminar la vigencia.');
   inserted.push({...base(makeId(),resume,returned,nextAfter?previousMonth(nextAfter.start_month):null,`return:${assignment.id}`),notes:kind==='preaching'?'Retorno automático a Normal al finalizar la vigencia.':'Continuidad posterior al cierre de la vigencia.'});
  }
 }
 return {removed,updated,inserted,assignment};
}
