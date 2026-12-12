import assert from 'node:assert/strict';
import {JSDOM} from 'jsdom';
import {createServer} from 'vite';

const dom=new JSDOM('<div id="root"></div>',{url:'http://localhost/'});
for(const key of ['window','document','HTMLElement','HTMLInputElement','HTMLTextAreaElement','FormData','Event','MouseEvent'])globalThis[key]=key==='window'?dom.window:key==='document'?dom.window.document:dom.window[key];
globalThis.IS_REACT_ACT_ENVIRONMENT=true;
const {createElement:h,act}=await import('react');
const {createRoot}=await import('react-dom/client');
globalThis.__familyDateApi=async()=>{throw Error('Unexpected family API request');};
const vite=await createServer({server:{middlewareMode:true},appType:'custom',plugins:[{
 name:'family-date-api-fixture',enforce:'pre',
 resolveId(id,importer){if(id==='./api'&&importer?.endsWith('/src/families.tsx'))return '\0family-date-api';},
 load(id){if(id==='\0family-date-api')return 'export const apiRequest=(...args)=>globalThis.__familyDateApi(...args);';}
}]});
try{
 const {FamilyEditor,default:FamiliesPanel}=await vite.ssrLoadModule('/src/families.tsx');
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
 // Exercise the real panel entry points: the editor alone never replaced the saved date.
 let savedFamily={id:'11111111-1111-4111-8111-111111111111',name:'Familia histórica sintética',notes:'',active:true,effective_on:historical,version:1,members};
 const requests=[];
 globalThis.__familyDateApi=async(path,body)=>{
  if(path==='state?view=families')return {families:[structuredClone(savedFamily)],restricted_members:[]};
  assert.equal(path,'mutate');assert.equal(body.action,'family-save');requests.push(structuredClone(body.data));
  savedFamily={...body.data,version:savedFamily.version+1};return {id:savedFamily.id,version:savedFamily.version};
 };
 const actor={permissions:['groups.all','families.read','families.write'],groups:[]};
 const data={actor,publishers:people.map(p=>({...p,group_id:'G1'})),groups:[{id:'G1',name:'Grupo sintético'}]};
 async function panel(extra={},readOnly=false){
  await act(async()=>root.render(h(FamiliesPanel,{key:++key,data:readOnly?{...data,actor:{...actor,permissions:['groups.all','families.read']}}:data,notify:()=>{},...extra})));
 }
 async function click(text){const button=[...document.querySelectorAll('button')].find(b=>b.textContent===text);assert(button,text);await act(async()=>button.click());}
 const effective=()=>document.querySelector('[name="effective_on"]');
 await panel();await click('Consultar / editar');assert.equal(effective().value,historical,'Opening a saved family must retain its recorded date');
 await input('reason','Antecedente sintético conservado');await click('Guardar familia');
 assert.equal(requests.length,1);assert.equal(requests[0].effective_on,historical,'Saving an existing family does not silently date it today');
 await click('Consultar / editar');assert.equal(effective().value,historical,'The recorded date survives save, list reload and reopen');await click('Cancelar');
 await click('Nueva familia');assert.equal(effective().value,date,'Today is the default only for a new family');await click('Cancelar');
 await panel({publisherId:'synthetic-father'});await click('Gestionar vínculo');assert.equal(effective().value,historical,'Publisher-linked management also retains the date');await click('Cancelar');
 await panel({publisherId:'synthetic-child'});
 const selects=[...document.querySelectorAll('select')];
 await act(async()=>{selects[0].value=savedFamily.id;selects[0].dispatchEvent(new dom.window.Event('change',{bubbles:true}));});
 await act(async()=>{selects[1].value='daughter';selects[1].dispatchEvent(new dom.window.Event('change',{bubbles:true}));});
 await click('Vincular');assert.equal(effective().value,historical,'Adding a member does not silently replace the family date');await click('Cancelar');
 await panel({},true);await click('Consultar');assert.equal(effective().value,historical,'Read-only consultation displays the stored date');assert(effective().matches(':disabled'));
 assert.equal(requests.length,1,'Opening and cancelling forms never writes a revision');
 await act(async()=>root.unmount());
 delete globalThis.__familyDateApi;
 console.log('PASS: family form save, optional roles, named errors, date input/history source, correction and retry, autofill, member roles, busy guard, saved-date preservation on all panel entry points, save/reopen and new-family defaults.');
}finally{await vite.close();dom.window.close();}
