import assert from 'node:assert/strict';
import {JSDOM} from 'jsdom';
import {createServer} from 'vite';

const dom=new JSDOM('<div id="root"></div>',{url:'http://localhost/'});
for(const key of ['window','document','HTMLElement','HTMLInputElement','HTMLTextAreaElement','FormData','Event','MouseEvent'])globalThis[key]=key==='window'?dom.window:key==='document'?dom.window.document:dom.window[key];
globalThis.IS_REACT_ACT_ENVIRONMENT=true;
const {createElement:h,act}=await import('react');
const {createRoot}=await import('react-dom/client');
const vite=await createServer({server:{middlewareMode:true},appType:'custom'});
try{
 const {FamilyEditor}=await vite.ssrLoadModule('/src/families.tsx');
 const {today}=await vite.ssrLoadModule('/lib/domain.ts');
 const date=today(),historical='2024-01-01';
 const root=createRoot(document.getElementById('root'));
 const members=[{publisher_id:'synthetic-father',role:'father'}];
 const people=[{id:'synthetic-father',alias:'Prueba Alfa'},{id:'synthetic-child',alias:'Prueba Beta'}];
 let saves=[];
 let key=0;
 async function render(overrides={},extra={}){
  saves=[];
  await act(async()=>root.render(h(FamilyEditor,{key:++key,value:{id:'',name:'Familia de prueba',notes:'',active:true,effective_on:date,version:0,members,...overrides},people,busy:false,editable:true,cancel:()=>{},save:async(f,reason)=>saves.push({f,reason}),...extra})));
 }
 async function submit(){await act(async()=>document.querySelector('button[type="submit"]').click());}
 async function input(name,value,event='input'){
  const control=document.querySelector(`[name="${name}"]`);
  // Use the native setter to model typing, including React's value tracking.
  Object.getOwnPropertyDescriptor(Object.getPrototypeOf(control),'value').set.call(control,value);
  await act(async()=>control.dispatchEvent(new dom.window.Event(event,{bubbles:true})));
 }
 const error=()=>document.querySelector('[role="alert"]').textContent;
 await render();await submit();
 assert.equal(saves.length,1,'A complete family saves with optional mother, children and notes empty');
 assert.equal(saves[0].f.effective_on,date);
 await render({members:[]});await submit();assert.equal(saves.length,0);assert.match(error(),/al menos un integrante/);
 await render({name:'   '});await submit();assert.equal(saves.length,0);assert.match(error(),/nombre de la familia/);
 assert.equal(document.activeElement,document.querySelector('[role="alert"]'),'Validation is focused and visible instead of a generic native popup');
 await input('name','Nombre corregido');await submit();assert.equal(saves.length,1);assert.equal(saves[0].f.name,'Nombre corregido');
 await render();await input('effective_on',historical);
 assert(document.querySelector('[name="reason"]'),'The historical source appears immediately on date input');
 await submit();assert.equal(saves.length,0);assert.match(error(),/fuente de la vigencia histórica/);
 await input('reason','Confirmado con la familia');await submit();assert.equal(saves.length,1);assert.equal(saves[0].reason,'Confirmado con la familia');
 await input('effective_on',date);await submit();assert.equal(saves.length,2);assert.equal(saves[1].reason,'','A hidden historical source is not submitted for today');
 await render({effective_on:''});await submit();assert.equal(saves.length,0);assert.match(error(),/fecha válida/);
 await render({effective_on:'2999-01-01'});await submit();assert.equal(saves.length,0);assert.match(error(),/posterior a hoy/);
 await render({members:[...members,{publisher_id:'synthetic-child',role:'father'}]});await submit();assert.equal(saves.length,0);assert.match(error(),/Solo puede haber un padre/);
 await render({id:'existing',active:false,members:[]});await submit();assert.equal(saves.length,1,'An existing inactive family may have no members');
 await render({name:''});
 // Autofill can update visible controls before a React event. Save the actual submitted value.
 document.querySelector('[name="name"]').value='Nombre autocompletado';
 await submit();assert.equal(saves.length,1);assert.equal(saves[0].f.name,'Nombre autocompletado');
 await render({}, {busy:true});await submit();assert.equal(saves.length,0);
 await act(async()=>root.unmount());
 console.log('PASS: family form save, optional roles, named errors, date input/history source, correction and retry, autofill, member roles and busy guard.');
}finally{await vite.close();dom.window.close();}
