/** Selected years are the only source of periods to generate. */
export function validateExportYears(years:unknown):string {
 if(!Array.isArray(years)||years.length<1||years.length>2)return 'Selecciona uno o dos años de servicio.';
 if(years.some(y=>!Number.isInteger(y)||y<1901||y>2100))return 'Selecciona un año de servicio válido.';
 if(new Set(years).size!==years.length)return 'Selecciona años de servicio diferentes.';
 return '';
}
export function selectedExportYears(first:number,second=0):number[]{return second===0?[first]:[first,second];}
