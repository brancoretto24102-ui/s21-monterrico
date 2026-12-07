import {apiRequest} from '../src/api';
import {type Row} from './domain';
import {renderS21Document,type Assets} from './s21-document';
import {assembleS21Export} from './s21-export';
import {validateExportYears} from './export-plan';
export {folderFor} from './export-plan';
async function loadAssets():Promise<Assets>{
 const data=await apiRequest('template');const decode=(s:string)=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));return {template:decode(data.template),regular:decode(data.regular),bold:decode(data.bold)};
}
export async function generateS21(person:Row,data:Row,year:number,cutoff:string,assets?:Assets){return renderS21Document(person,data,year,cutoff,assets??await loadAssets());}
export function saveDownload(blob:Blob,name:string){const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);}
export async function exportPdfs(data:Row,ids:string[],years:number[],cutoff:string,mode:string,onProgress:(n:number,total:number)=>void,numbered=false,isCurrent:()=>boolean=()=>true){
 const error=validateExportYears(years);if(error)throw Error(error);
 return assembleS21Export(data,ids,years,cutoff,mode,onProgress,numbered,await loadAssets(),isCurrent);
}
