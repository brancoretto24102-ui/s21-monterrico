import {type Row,valueAt,HISTORY_CONCEPTS,lastClosedMonth,today,validateMonth} from './domain.ts';
export function publisherAt(person:Row,histories:Row[],month=''):Row{return month?{...person,...Object.fromEntries(HISTORY_CONCEPTS.map(c=>[c.field,valueAt(person,c.id,month,histories)]))}:{...person};}
export function publisherHistoryMonths(year:number,asOf=today()){return Array.from({length:12},(_,i)=>`${year}-${String(i+1).padStart(2,'0')}`).filter(m=>validateMonth(m)&&m<=lastClosedMonth(asOf));}
export function publisherHistoryYears(data:Row,asOf=today()){
 const latest=Number(lastClosedMonth(asOf).slice(0,4)),dates=[...(data.histories||[]).map((h:Row)=>h.start_month),...(data.reports||[]).map((r:Row)=>r.month),...(data.publishers||[]).map((p:Row)=>p.historical_since)].filter(validateMonth);
 const first=Math.min(latest,...dates.map((m:string)=>Number(m.slice(0,4))));return Array.from({length:latest-first+1},(_,i)=>latest-i);
}
export type PublisherFilters={query?:string;group?:string;type?:string;status?:string;person?:string;month?:string;operationalOnly?:boolean};
const searchable=(value:unknown)=>String(value??'').normalize('NFD').replace(/\p{M}/gu,'').toLocaleLowerCase('es');
export function filterPublishers(people:Row[],histories:Row[],filters:PublisherFilters){
 const terms=searchable(filters.query).trim().split(/\s+/).filter(Boolean);
 const index=new Map<string,Row[]>();
 for(const history of histories){const entries=index.get(history.publisher_id)||[];entries.push(history);index.set(history.publisher_id,entries);}
 return people.filter(person=>{
  const at=filters.month,personHistories=index.get(person.id)||[];
  const group=at?valueAt(person,'group',at,personHistories):person.group_id;
  const type=at?valueAt(person,'preaching',at,personHistories):person.preaching_type_id;
  const status=at?valueAt(person,'status',at,personHistories):person.status;
  if(filters.group&&group!==filters.group||filters.type&&type!==filters.type||filters.person&&person.id!==filters.person)return false;
  if(filters.operationalOnly&&!['ACTIVO','INACTIVO'].includes(status))return false;
  if(filters.status&&filters.status!=='all'&&(filters.status==='operational'?!['ACTIVO','INACTIVO'].includes(status):status!==filters.status))return false;
  const text=searchable([person.alias,person.full_name,person.legacy_alias,person.legacy_code,person.code].filter(Boolean).join(' '));
  return terms.every(term=>text.includes(term));
 }).sort((a,b)=>String(a.alias||'').localeCompare(String(b.alias||''),'es'));
}
export function filteredSelection(selected:string[],visible:Row[]){
 const allowed=new Set(visible.map(person=>person.id));
 return [...new Set(selected)].filter(id=>allowed.has(id));
}
