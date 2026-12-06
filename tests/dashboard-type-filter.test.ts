import assert from 'node:assert/strict';
import {computeDashboard,DEFAULT_TYPES,type Row} from '../lib/domain.ts';
import {computePreachingSummary} from '../lib/preaching-summary.ts';

const person=(id:string,type='PR',group='G1',status='ACTIVO'):Row=>({id,alias:id,group_id:group,status,preaching_type_id:type,historical_since:'2026-09'});
const report=(publisher_id:string,month:string,type_id:string,participation='SI',hours:number|null=50,courses=1,state='submitted'):Row=>({publisher_id,month,type_id,group_id:publisher_id==='B'?'G2':'G1',participation,hours,courses,counts_hours:type_id==='PR'?1:0,state,quality:'[]',version:1});
const data:Row={publishers:[person('A'),person('B','PR','G2'),person('C','PUB'),person('D','PR','G1','INACTIVO'),person('E','PR','G1','EXPULSADO')],types:DEFAULT_TYPES,
 histories:[{publisher_id:'A',kind:'preaching',value:'PUB',start_month:'2026-09',end_month:'2026-10'},{publisher_id:'A',kind:'preaching',value:'PR',start_month:'2026-11'},
 {publisher_id:'E',kind:'status',value:'ACTIVO',start_month:'2026-09',end_month:'2026-10'},{publisher_id:'E',kind:'status',value:'EXPULSADO',start_month:'2026-11'}],
 reports:[report('A','2026-09','PUB','SI',null,1),report('A','2026-10','PUB','NO',null,0),report('A','2026-11','PR','SI',50,2),
 report('B','2026-09','PR','SI',40,3),report('B','2026-10','PR','SI',30,1,'draft'),
 report('C','2026-09','PUB','SI',null,2),report('C','2026-10','PR','SI',25,1),report('C','2026-11','PUB','SI',null,4),
 report('D','2026-09','PR','NO',0,0),report('E','2026-09','PR','SI',10,1),report('E','2026-11','PR','SI',999,999)]};
const saved=JSON.stringify(data),filters={year:2027,asOf:'2026-12-06',preachingType:'PR'};
let d=computeDashboard(data,filters),s=computePreachingSummary(data,filters);
assert.equal(d.total,3);assert.equal(d.active,2);assert.equal(d.inactive,1);assert.equal(d.expected,7);assert.equal(d.received,6);assert.equal(d.activeReceived,5);assert.equal(d.pending,2);
assert.equal(d.hours,155);assert.equal(d.courses,8);assert.equal(d.drafts,1);assert.equal(d.yes,5);assert.equal(d.no,1);assert.equal(d.uniqueParticipants,4);
assert.equal(d.coverage,5/7*100);assert.equal(d.trend.reduce((sum: number,r:Row)=>sum+r.hours,0),155);
assert(d.receivedReports.every((r:Row)=>r.type_id==='PR'));
assert.equal(d.goals.find((g:Row)=>g.publisher.id==='A')?.target,50);
assert.equal(d.goals.find((g:Row)=>g.publisher.id==='B')?.target,150);
assert.equal(d.goals.find((g:Row)=>g.publisher.id==='C')?.target,50,'Authorized report classification is retained even when a later roster edit differs');
assert.equal(d.goals.find((g:Row)=>g.publisher.id==='E')?.target,100,'No target during expulsion');
assert(d.goals.every((g:Row)=>g.type.id==='PR'));
assert.equal(s.received,d.received);assert.equal(s.groups.regular.hours,155);assert.equal(s.groups.regular.active,2);assert(s.types.filter(t=>t.id!=='PR').every(t=>t.reports===0&&t.hours===0&&t.active===0));
d=computeDashboard(data,{...filters,preachingType:'PUB'});assert.equal(d.total,1);assert.equal(d.received,4);assert.equal(d.expected,4);assert.equal(d.pending,0);assert.equal(d.hours,0);assert.equal(d.courses,7);assert.equal(d.goals.length,0);
d=computeDashboard(data,{...filters,group:'G2'});assert.equal(d.total,1);assert.equal(d.expected,3);assert.equal(d.pending,1);assert.equal(d.received,2);assert.equal(d.hours,70);
d=computeDashboard(data,{...filters,person:'A'});assert.equal(d.received,1);assert.equal(d.expected,1);assert.equal(d.hours,50);assert.equal(d.courses,2);
d=computeDashboard(data,{...filters,month:'2026-09'});assert.equal(d.total,3);assert.equal(d.received,3);assert.equal(d.expected,2);assert.equal(d.pending,0);assert.equal(d.hours,50);
d=computeDashboard(data,{...filters,preachingType:'PA'});assert.equal(d.total,0);assert.equal(d.received,0);assert.equal(d.expected,0);assert.equal(d.coverage,0);assert.equal(d.goals.length,0);
const restored=computeDashboard(data,{...filters,preachingType:''});assert.equal(restored.hours,155);assert.equal(restored.received,10);assert.equal(restored.total,4);
const replaced={...data,reports:[...data.reports,report('B','2026-11','PR'),{...report('B','2026-11','PUB','SI',null,2),version:2}]};
assert.equal(computeDashboard(replaced,filters).expected,6,'Latest saved classification controls the expected month');
assert(computeDashboard(replaced,{...filters,preachingType:'PUB'}).goals.length===0,'A superseded type cannot leave a false goal');
assert.equal(JSON.stringify(data),saved,'Filtering never mutates data');
console.log('PASS: dashboard preaching type, historical changes, report snapshots, pending months, goals, provisional drafts, expulsion, summaries and combined filters.');
