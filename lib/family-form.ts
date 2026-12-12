import {FAMILY_ROLES,validDate,type Family} from '../supabase/functions/s21-api/families.ts';

export type FamilyFormField='name'|'effective_on'|'reason'|'notes'|'members';
export function familyFormErrors(f:Family,reason:string,today:string):Partial<Record<FamilyFormField,string>> {
 const errors:Partial<Record<FamilyFormField,string>>={};
 if(!f.name.trim())errors.name='Escribe el nombre de la familia.';
 else if(f.name.trim().length>160)errors.name='El nombre admite hasta 160 caracteres.';
 if(!validDate(f.effective_on))errors.effective_on='Completa una fecha válida en «Vigente desde».';
 else if(f.effective_on>today)errors.effective_on='La fecha de vigencia no puede ser posterior a hoy.';
 else if(f.effective_on<today&&!reason.trim())errors.reason='Indica la fuente de la vigencia histórica porque elegiste una fecha anterior a hoy.';
 if(reason.trim().length>1000)errors.reason='La fuente admite hasta 1000 caracteres.';
 if(f.notes.trim().length>2000)errors.notes='Las observaciones admiten hasta 2000 caracteres.';
 if(!f.members.length&&(!f.id||f.active))errors.members='Selecciona al menos un integrante de la familia.';
 else if(f.members.length>500)errors.members='La familia admite hasta 500 integrantes.';
 else if(f.members.some(m=>!m.publisher_id||!Object.hasOwn(FAMILY_ROLES,m.role)))errors.members='Selecciona un publicador y un rol válido para cada integrante.';
 else if(new Set(f.members.map(m=>m.publisher_id)).size!==f.members.length)errors.members='Un publicador no puede ocupar dos roles en la misma familia.';
 else if(['father','mother'].some(role=>f.members.filter(m=>m.role===role).length>1))errors.members='Solo puede haber un padre y una madre. Revisa los roles de los integrantes.';
 return errors;
}
