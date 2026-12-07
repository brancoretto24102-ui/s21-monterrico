/** Produce shareable examples with synthetic people and a synthetic card, never private assets. */
import {PDFDocument,StandardFonts,rgb} from 'pdf-lib';
import {readFileSync,mkdirSync,writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {assembleS21Export} from '../../lib/s21-export.ts';
import {renderS21Document} from '../../lib/s21-document.ts';
const template=await PDFDocument.create(),page=template.addPage([595.2,841.9]),font=await template.embedFont(StandardFonts.Helvetica),bold=await template.embedFont(StandardFonts.HelveticaBold);
const text=(s:string,x:number,y:number,size=9,b=false)=>page.drawText(s,{x,y:841.9-y,size,font:b?bold:font,color:rgb(.15,.15,.18)});
const line=(x:number,y:number,x2:number,y2:number)=>page.drawLine({start:{x,y:841.9-y},end:{x:x2,y:841.9-y2},thickness:.5,color:rgb(.35,.35,.4)});
text('REGISTRO S-21 - EJEMPLO CON DATOS FICTICIOS',18,20,14,true);
text('PLANTILLA SINTETICA DE PRUEBA; NO ES EL FORMULARIO OFICIAL',18,34,8);
text('Nombre:',18,49);text('Nacimiento:',18,63.6);text('Bautismo:',18,78.1);
text('Masculino',400,62);text('Femenino',502,62);text('Otras ovejas',400,76);text('Ungido',502,76);
text('Anciano',28,91);text('Siervo ministerial',92,91);text('Regular',214,91);text('Especial',339,91);text('Misionero',465,91);
const xs=[18,101,172.5,242.2,313.8,411.8,577.2],ys=[139,158.3518,176.2617,193.9928,211.7248,229.4559,247.2759,265.007,282.7381,300.4692,318.2892,336.0203,353.7514,372.1086,389];
for(const y of ys)line(18,y,577.2,y);for(const x of xs)line(x,139,x,389);
text('Servicio',23,118,8,true);text('Participo',110,132,8,true);text('Cursos',184,132,8,true);text('Auxiliar',253,132,8,true);text('Horas',347,132,8,true);text('Observaciones',442,132,8,true);
const months=['Septiembre','Octubre','Noviembre','Diciembre','Enero','Febrero','Marzo','Abril','Mayo','Junio','Julio','Agosto'];months.forEach((m,i)=>text(m,21,170+i*17.7312,8));text('TOTAL',21,384,8,true);text('Documento generado exclusivamente para validar periodos independientes.',18,409,8);
// A visibly marked lower card must never appear in the output.
text('SEGUNDA TARJETA SINTETICA - NO DEBE MOSTRARSE',18,450,12,true);
const person={id:'sample-alpha',code:'TEST-001',alias:'Prueba Alfa',names:'Alfa',surnames:'Prueba',full_name:'Prueba Alfa',gender:'MASCULINO',deaf:1,status:'ACTIVO',group_id:'G1',preaching_type_id:'PR',baptized:1};
const report=(id:string,month:string,hours:number,comment:string)=>({id,publisher_id:person.id,month,type_id:'PR',counts_hours:1,participation:'SI',hours,courses:1,comment,state:'submitted',quality:'[]'});
const data={publishers:[person],reports:[report('a','2025-09',50,'Solo periodo 2025-2026'),report('b','2026-08',45,'Cierre del periodo anterior'),report('c','2026-09',51,'Solo periodo 2026-2027'),report('d','2026-10',50,'Informe confirmado'),report('e','2026-11',48,'Ultimo mes habilitado')],histories:[],groups:[{id:'G1',name:'Grupo 1'}],types:[],catalogs:[],issues:[]};
const assets={template:await template.save(),regular:readFileSync('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf'),bold:readFileSync('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf')};
const folder=resolve('outputs/independent-pdfs');mkdirSync(folder,{recursive:true});
for(const year of [2026,2027])writeFileSync(`${folder}/S21_Prueba_${year-1}-${year}.pdf`,(await renderS21Document(person,data,year,'2026-11-30',assets)).bytes);
const result=await assembleS21Export(data,[person.id],[2026,2027],'2026-11-30','flat',()=>{},false,assets);
writeFileSync(`${folder}/S21_Ejemplos_PDF_Independientes.zip`,new Uint8Array(await result.blob.arrayBuffer()));
console.log(folder);
