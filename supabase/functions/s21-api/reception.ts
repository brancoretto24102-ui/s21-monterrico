import {type Row,valueAt,registeredReports} from './domain.ts';

export const RECEPTION_STATES=[
 {id:'inactive',label:'Inactivo',plural:'Inactivos',color:'#9CA3AF'},
 {id:'pending',label:'Pendiente',plural:'Pendientes',color:'#EF4444'},
 {id:'draft',label:'Borrador',plural:'Borradores',color:'#EAB308'},
 {id:'sent',label:'Enviado',plural:'Enviados',color:'#22C55E'}
] as const;
export function receptionState(person:Row,month:string,histories:Row[],report?:Row){
 if(valueAt(person,'status',month,histories)==='INACTIVO')return 'inactive';
 if(report&&registeredReports([report],false).length)return 'sent';
 if(report?.state==='draft')return 'draft';
 return 'pending';
}
export function receptionCounts(people:Row[],month:string,histories:Row[],reports:Row[]){
 const index=new Map(reports.filter(r=>r.month===month).map(r=>[r.publisher_id,r]));
 const counts:Record<string,number>=Object.fromEntries(RECEPTION_STATES.map(s=>[s.id,0]));
 for(const person of people)counts[receptionState(person,month,histories,index.get(person.id))]++;
 return counts;
}
