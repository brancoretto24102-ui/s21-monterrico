import {type Row,valueAt,registeredReports,serviceYear,currentMonth,lastClosedMonth,validateMonth} from './domain.ts';

export function exportYears(person:Row,data:Row,cutoff:string,manual:number[],asOf=currentMonth(),options:{historical?:boolean;manualMissing?:boolean}={}){
 const at=cutoff.slice(0,7),status=valueAt(person,'status',at,data.histories||[]);
 const limit=[at,lastClosedMonth(asOf+'-01')].sort()[0];
 // An ordinary export at the latest enabled month still belongs to September's new service year.
 const reference=serviceYear(!options.historical&&at===lastClosedMonth(asOf+'-01')?asOf:at);
 const reports=registeredReports((data.reports||[]).filter((r:Row)=>r.publisher_id===person.id),false);
 const last=reports.filter(r=>validateMonth(r.month)&&r.month<=limit&&r.participation==='SI'
  &&['ACTIVO','INACTIVO'].includes(valueAt(person,'status',r.month,data.histories||[])))
  .sort((a,b)=>b.month.localeCompare(a.month))[0]?.month||null;
 const special=['INACTIVO','EXPULSADO'].includes(status),warnings:string[]=[];
 if(special&&!last)warnings.push('Sin información histórica de última predicación.');
 const lastYear=last?serviceYear(last):reference;
 const override=special&&!last&&options.manualMissing&&manual.length===2;
 if(override)warnings.push('Años seleccionados manualmente por un usuario autorizado; no establecen una fecha de última predicación.');
 const suggested_years=override?manual:special?[lastYear<reference?lastYear:reference-1,reference]:manual;
 return {status,last_participation:last,years:[...manual],suggested_years,cutoff,warnings};
}
