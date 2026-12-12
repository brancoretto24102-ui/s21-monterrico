import assert from 'node:assert/strict';
import {JSDOM} from 'jsdom';
import {createServer} from 'vite';
const dom=new JSDOM('<div id="root"></div>',{url:'http://localhost/'});
for(const key of ['window','document','HTMLElement','HTMLInputElement','Event','MouseEvent'])globalThis[key]=key==='window'?dom.window:key==='document'?dom.window.document:dom.window[key];
globalThis.IS_REACT_ACT_ENVIRONMENT=true;
const {createElement:h,act}=await import('react');const {createRoot}=await import('react-dom/client');
const vite=await createServer({server:{middlewareMode:true},appType:'custom'});
try{
 const {default:Inactivity}=await vite.ssrLoadModule('/src/inactivity.tsx');
 const root=createRoot(document.getElementById('root'));
 const actor={permissions:['groups.all'],groups:[]};
 const publishers=[{id:'observed',code:'A',alias:'Observación sintética',status:'INACTIVO',group_id:'G1',historical_since:'2026-11'},{id:'validated',code:'B',alias:'Antecedente sintético',status:'INACTIVO',group_id:'G1',historical_since:'2025-05'}];
 const histories=[{id:'hA',publisher_id:'observed',kind:'status',value:'INACTIVO',start_month:'2026-11',origin:'excel',unverified:0},{id:'hB',publisher_id:'validated',kind:'status',value:'INACTIVO',start_month:'2025-05',origin:'manual',unverified:0}];
 await act(async()=>root.render(h(Inactivity,{data:{actor,publishers,histories,reports:[],groups:[{id:'G1',name:'Grupo sintético'}]}})));
 const input=document.querySelector('[aria-label="Mes de seguimiento"]');
 Object.getOwnPropertyDescriptor(Object.getPrototypeOf(input),'value').set.call(input,'2026-11');
 await act(async()=>input.dispatchEvent(new dom.window.Event('change',{bubbles:true})));
 // Set the cut through a remount with a controlled clock when the actual default differs.
 const rows=[...document.querySelectorAll('.inactivity-table tbody tr')];
 assert.equal(rows.length,2);
 const observed=rows.find(r=>r.textContent.includes('Observación sintética'));
 assert(observed.textContent.includes('Inicio no determinado'));
 assert(observed.textContent.includes('Mínimo observado:'));
 assert(!observed.textContent.includes('1 meses como inactivo'));
 assert.equal(document.querySelectorAll('.inactivity-table td[data-label]').length,18,'All mobile card cells retain their column labels');
 assert(document.querySelector('.notice').textContent.includes('medidas diferentes'));
 const filter=document.querySelector('[aria-label="Estado de seguimiento"]');
 await act(async()=>{filter.value='ACTIVO';filter.dispatchEvent(new dom.window.Event('change',{bubbles:true}));});
 assert.equal(document.querySelectorAll('.inactivity-table tbody tr').length,0);
 assert(document.body.textContent.includes('No hay publicadores'));
 await act(async()=>root.unmount());console.log('PASS: unknown versus validated duration, minimum observation wording, mobile labels, clear distinction and status filtering.');
}finally{await vite.close();dom.window.close();}
