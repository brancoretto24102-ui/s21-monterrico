import type {Row} from './domain.ts';

const clean=(value:unknown)=>String(value??'').trim().replace(/\s+/g,' ');
export function splitSurnames(value:unknown){
 const names=clean(value).split(' ').filter(Boolean);
 const particles=new Set(['DE','DEL','LA','LAS','LOS','SAN','SANTA','DA','DAS','DO','DOS','VAN','VON']);
 if(names.length===1)return {paternal_surname:names[0],maternal_surname:'',pending:false};
 if(names.length===2&&!names.some(n=>particles.has(n.toLocaleUpperCase('es'))))return {paternal_surname:names[0],maternal_surname:names[1],pending:false};
 return {paternal_surname:null,maternal_surname:null,pending:true};
}
/** Official identity stays separate from the manual alias used in S-21. */
export function publisherName(person:Row){
 if(clean(person.full_name))return clean(person.full_name);
 if(person.paternal_surname!=null){
  return [person.paternal_surname,person.maternal_surname,person.names].map(clean).filter(Boolean).join(' ');
 }
 return [person.surnames,person.names].map(clean).filter(Boolean).join(' ')||clean(person.alias)||clean(person.code);
}
export const cleanRecordAlias=(value:unknown)=>clean(value).replace(/(?:\s*\((?:sordo|sorda)\))+\s*$/i,'').trim();
export const recordAlias=(person:Row)=>cleanRecordAlias(Object.hasOwn(person,'record_alias')?person.record_alias:person.alias);
export const s21NameSuffix=(person:Row)=>person.deaf===true||person.deaf===1?` (${person.gender==='FEMENINO'?'Sorda':'Sordo'})`:'';
export function s21PublisherName(person:Row){
 const name=recordAlias(person);
 if(!name)throw Error(`Completa el apodo de ${publisherName(person)||person.code} antes de generar su registro S-21.`);
 return name+s21NameSuffix(person);
}
export function publisherView(person:Row):Row{
 const name=publisherName(person),manual=recordAlias(person);
 return {...person,legacy_alias:person.legacy_alias||person.alias,record_alias:manual,alias:manual||name,full_name:name,display_name:manual||name};
}
export function identityValues(input:Row,existing?:Row){
 const person={...existing,...input};
 const hasStructured=Object.hasOwn(input,'paternal_surname')&&input.paternal_surname!=null;
 const legacyChanged=Object.hasOwn(input,'surnames')&&input.surnames!==existing?.surnames&&!hasStructured;
 let paternal=hasStructured?clean(input.paternal_surname):existing?.paternal_surname;
 let maternal=Object.hasOwn(input,'maternal_surname')&&input.maternal_surname!=null?clean(input.maternal_surname):existing?.maternal_surname;
 if(paternal==null||legacyChanged){const split=splitSurnames(person.surnames);paternal=split.paternal_surname;maternal=split.maternal_surname;}
 const surnames=paternal==null?clean(person.surnames):[paternal,maternal].filter(Boolean).join(' ');
 const names=clean(person.names);
 const changed=!existing||names!==clean(existing.names)||surnames!==clean(existing.surnames);
 const full_name=changed?[surnames,names].filter(Boolean).join(' '):publisherName(existing);
 const alias=cleanRecordAlias(Object.hasOwn(input,'alias')?input.alias:existing?.alias);
 return {names,paternal_surname:paternal??null,maternal_surname:maternal??null,surnames,full_name,alias,
  surname_review_pending:paternal==null?1:0,deaf:person.deaf===true||person.deaf===1?1:0};
}
