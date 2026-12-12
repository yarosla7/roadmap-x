import {legacyBase} from '../src/federal-calendar.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {VERSION,STORAGE_KEY,uid,newRoadmap,taskRange,displayRange,chartWindow,resizeTaskRange,moveOptionalRange,scheduleWork,recalculateRoadmap,validate,parse,load} from '../src/model.js';
const d1='2026-12-07',d2='2026-12-23';
const work=(start,end)=>({id:uid(),name:'Работа',slotId:'slot',start,end,scheduleMode:'fixed'});
test('each task boundary derives independently from actual dates across its works',()=>{
 const first='2026-12-09',last='2026-12-18';
 for(const [works,start,end] of [
  [[],null,null],[[work(null,null)],null,null],
  [[work(first,last),work(null,null)],first,last],
  [[work(first,null)],first,null],[[work(null,last)],null,last],
  [[work(first,null),work(null,last)],first,last],
  [[work(last,null),work(null,first)],first,last],
  [[work(first,null),work(last,null)],first,null],
  [[work(null,first),work(null,last)],null,last],
 ]){
  const t={start:null,end:null,works},before=structuredClone(t);
  assert.deepEqual(taskRange(t),{start,end});
  assert.deepEqual(t,before);
 }
});
test('envelope retains manual dates and can derive a missing edge from a partial work',()=>{
 const t={start:'2027-01-20',end:null,works:[work('2027-01-01','2027-01-05')]};
 assert.deepEqual(taskRange(t),{start:'2027-01-01',end:'2027-01-20'});assert.equal(t.end,null);
 t.works[0].end=null;assert.deepEqual(taskRange(t),{start:'2027-01-01',end:null});t.works[0].end='2027-01-05';assert.equal(taskRange(t).end,'2027-01-20');
 const reverse={start:null,end:'2027-01-01',works:[work('2027-01-20','2027-01-25')]};assert.deepEqual(taskRange(reverse),{start:'2027-01-01',end:'2027-01-25'});
 const partial={start:'2027-01-20',end:null,works:[work(null,'2027-01-05')]};
 assert.deepEqual(taskRange(partial),{start:'2027-01-05',end:'2027-01-20'});
 assert.deepEqual(partial,{start:'2027-01-20',end:null,works:partial.works});
});
test('display range is bounded view-only; no dates gives no bar and a dated child outside year stays in window',()=>{
 const window={start:d1,end:d2};assert.equal(displayRange({start:null,end:null},window),null);
 assert.deepEqual(displayRange({start:d1,end:null},window),window);assert.deepEqual(displayRange({start:null,end:d2},window),window);
 const r=newRoadmap('Открытый','2026-01-01');r.tasks=[{start:null,end:null,works:[work('2028-12-01',null)]}];
 assert.deepEqual(taskRange(r.tasks[0]),{start:'2028-12-01',end:null});const bounds=chartWindow(r);assert.equal(bounds.end,'2028-12-15');assert(bounds.start<='2026-01-01');
 r.tasks[0]={start:'2029-01-01',end:null,works:[work('2028-12-01',null)]};assert(chartWindow(r).end>='2029-01-01');
 assert.equal(r.tasks[0].end,null);
});
test('open task and fixed-work gestures move only given dates; derived body and blocked edges do not materialize dates',()=>{
 for(const source of [{start:d1,end:null},{start:null,end:d2},{start:null,end:null}]){
  const t={...source,works:[]};const shifted=resizeTaskRange(t,2);assert.equal(shifted.start,source.start?'2026-12-09':null);assert.equal(shifted.end,source.end?'2026-12-25':null);
  const edge=source.start?'end':'start';assert.deepEqual(resizeTaskRange(t,3,edge),source);
 }
 const inferred={start:null,end:null,works:[work(d1,d2)]};assert.deepEqual(resizeTaskRange(inferred,2),{start:null,end:null});assert.deepEqual(resizeTaskRange(inferred,-2,'end'),{start:null,end:null});
 assert.deepEqual(resizeTaskRange(inferred,2,'end'),{start:null,end:'2026-12-25'});
 const partial={start:null,end:null,works:[work(null,d2),work(null,null)]};
 assert.deepEqual(resizeTaskRange(partial,2,'start'),{start:null,end:null});
 assert.deepEqual(resizeTaskRange(partial,-2,'end'),{start:null,end:null});
 assert.deepEqual(resizeTaskRange(partial,2,'end'),{start:null,end:'2026-12-25'});
 assert.deepEqual(moveOptionalRange({start:d1,end:null},2,'start'),{start:'2026-12-09',end:null});
});
test('schema4 optional task/fixed dates roundtrip; working effort and independent estimate/release stay strict',()=>{
 const r=newRoadmap('Без дат',d1),slot=r.slots[0];r.tasks=[{id:uid(),name:'Название',team:'Команда',color:'#b5a1d8',start:null,end:null,release:d2,estimate:{start:d1,end:d2},works:[{...work(d1,null),slotId:slot.id}]}];
 const state={schemaVersion:VERSION,activeId:r.id,roadmaps:[r]};validate(state);assert.deepEqual(parse(JSON.stringify(state)),state);
 assert.deepEqual(scheduleWork(r,r.tasks[0].works[0]),{start:d1,end:null,segments:[]});
 for(const version of [1,2,3]){const old={...state,schemaVersion:version};assert.throws(()=>validate(old));}
 const w=r.tasks[0].works[0];Object.assign(w,{scheduleMode:'working',start:d1,end:d2,requestedStart:d1,durationDays:10});recalculateRoadmap(r);assert.deepEqual(taskRange(r.tasks[0]),{start:d1,end:'2026-12-18'});assert.equal(r.tasks[0].start,null);assert.equal(r.tasks[0].end,null);assert.equal(r.tasks[0].release,d2);assert.deepEqual(r.tasks[0].estimate,{start:d1,end:d2});
 delete w.durationDays;assert.throws(()=>validate(state));
});
test('v3 full/scoped plans migrate to5; corrupt new/current legacy files never fall through to an older good file',()=>{
 const r=newRoadmap('Старый',d1),slot=r.slots[0];slot.unavailable=[{start:d1,end:'2026-12-08',teamKey:'команда'}];r.tasks=[{id:uid(),name:'История',team:'Команда',start:d1,end:d2,color:'#dedbfb',works:[]}];
 r.calendar.base=legacyBase();const old={schemaVersion:3,activeId:r.id,roadmaps:[r]},raw=JSON.stringify(old),migrated=parse(raw);assert.equal(migrated.schemaVersion,VERSION);assert.deepEqual(migrated.roadmaps,old.roadmaps);
 assert.equal(STORAGE_KEY,'rmx.roadmaps.v9');assert.equal(load({getItem:key=>key==='rmx.roadmaps.v3'?raw:null}).schemaVersion,VERSION);
 for(const broken of ['', '{bad'])assert.throws(()=>load({getItem:key=>key==='rmx.roadmaps.v3'?broken:key==='rmx.roadmaps.v2'?raw:null}));
});
