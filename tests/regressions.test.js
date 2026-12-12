import {test} from 'node:test';
import assert from 'node:assert/strict';
import {newRoadmap,uid,taskRange,resizeTaskRange,moveRange,workingDays,createCalendarDraft,applyCalendarDraft,save,load,VERSION} from '../src/model.js';
function scenario(){
 const r=newRoadmap('QA regression','2026-12-21'),front=r.slots.find(s=>s.name==='Фронт');
 front.unavailable=[{start:'2026-12-22',end:'2026-12-23'}];
 r.calendar.exceptions=[{date:'2026-12-24',working:false}];
 const t={id:uid(),name:'QA task',team:'Synthetic',start:'2026-12-21',end:'2026-12-25',release:'2026-12-24',estimate:{start:'2026-12-21',end:'2026-12-23'},color:'#dedbfb',works:[{id:uid(),name:'Front',slotId:front.id,start:'2026-12-21',end:'2026-12-25'},{id:uid(),name:'NT',slotId:r.slots.find(s=>s.name==='НТ').id,start:'2026-12-31',end:'2027-01-01'}]};
 r.tasks=[t];return {r,t,front};
}
test('QA-01: cancel a draft vacation/exception removal leaves availability, graph and source unchanged',()=>{
 const {r,t,front}=scenario(),before=structuredClone(r),draft=createCalendarDraft(r);
 draft.slots.find(s=>s.id===front.id).unavailable.splice(0,1);draft.calendar.exceptions.splice(0,1);
 assert.equal(workingDays(r,'2026-12-21','2026-12-25',front.id),2);
 assert.deepEqual(r,before);assert.deepEqual(taskRange(t),{start:'2026-12-21',end:'2027-01-01'});
 // Discarding the draft is also the close-button and native Escape path.
 assert.deepEqual(createCalendarDraft(r),{calendar:before.calendar,slots:before.slots});
});
test('QA-01: apply commits all draft changes together; undo snapshot restores calendar and available days',()=>{
 const {r,front}=scenario(),before=structuredClone(r),draft=createCalendarDraft(r);
 draft.slots.find(s=>s.id===front.id).unavailable=[];draft.calendar.exceptions=[];
 const candidate=applyCalendarDraft(r,draft,{exceptionDate:'2026-12-26',working:'true',newSlot:'QA custom'});
 assert.equal(workingDays(candidate,'2026-12-21','2026-12-25',front.id),5);
 assert.equal(candidate.slots.at(-1).name,'QA custom');assert.equal(candidate.calendar.exceptions[0].date,'2026-12-26');
 assert.deepEqual(r,before);assert.equal(workingDays(before,'2026-12-21','2026-12-25',front.id),2);
 const memory=new Map(),storage={setItem:(k,v)=>memory.set(k,v),getItem:k=>memory.get(k)};
 save(storage,{schemaVersion:VERSION,activeId:candidate.id,roadmaps:[candidate]});assert.deepEqual(load(storage).roadmaps[0],candidate);
});
test('QA-01: failed validation after staged deletion changes neither source nor draft and retry can succeed',()=>{
 const {r,front}=scenario(),before=structuredClone(r),draft=createCalendarDraft(r);draft.slots.find(s=>s.id===front.id).unavailable=[];draft.calendar.exceptions=[];
 const staged=structuredClone(draft);
 for(const fields of [{offStart:'2026-12-24'},{offStart:'2026-12-25',offEnd:'2026-12-21',slotId:front.id},{exceptionDate:'2026-02-30'}]){
  assert.throws(()=>applyCalendarDraft(r,draft,fields));assert.deepEqual(r,before);assert.deepEqual(draft,staged);
 }
 const candidate=applyCalendarDraft(r,draft,{offStart:'2026-12-28',offEnd:'2026-12-29',slotId:front.id});assert.equal(candidate.slots.find(s=>s.id===front.id).unavailable.length,1);
});
test('QA-02: right edge expands from visible Jan 1 to Jan 2, preserves children, estimate and release',()=>{
 const {t}=scenario(),before=structuredClone(t);Object.assign(t,resizeTaskRange(t,1,'end'));
 assert.equal(t.end,'2027-01-02');assert.equal(taskRange(t).end,'2027-01-02');
 assert.deepEqual(t.works,before.works);assert.deepEqual(t.estimate,before.estimate);assert.equal(t.release,before.release);assert.equal(t.start,before.start);
});
test('QA-02: blocked right edge does not change hidden manual date; zero and returned gesture are no-ops',()=>{
 const {t}=scenario();for(const delta of [-1,-50,0])assert.deepEqual(resizeTaskRange(t,delta,'end'),{start:t.start,end:t.end});
 const outward=resizeTaskRange(t,1,'end');assert.equal(outward.end,'2027-01-02');assert.deepEqual(resizeTaskRange(t,0,'end'),{start:t.start,end:t.end});
 const extended={...t,...outward},inward=resizeTaskRange(extended,-5,'end');assert.equal(inward.end,'2027-01-01');assert.equal(taskRange({...extended,...inward}).end,'2027-01-01');
});
test('QA-02: symmetric left edge follows visible start and clamps to earliest child without a hidden edit',()=>{
 const {t}=scenario();t.works.push({...t.works[0],id:uid(),start:'2026-12-15',end:'2026-12-18'});
 const before=structuredClone(t),outward=resizeTaskRange(t,-1,'start');assert.equal(outward.start,'2026-12-14');
 assert.equal(taskRange({...t,...outward}).start,'2026-12-14');
 for(const delta of [0,1,30])assert.deepEqual(resizeTaskRange(t,delta,'start'),{start:t.start,end:t.end});
 assert.deepEqual(t,before);
 const extended={...t,...outward};assert.equal(resizeTaskRange(extended,30,'start').start,'2026-12-15');
});
test('QA-02: ordinary tasks keep normal edge semantics and one-day minimum; work/body moves unchanged',()=>{
 const {t}=scenario();t.works=[];for(const edge of ['start','end'])for(const delta of [-50,-1,0,1,50])assert.deepEqual(resizeTaskRange(t,delta,edge),moveRange(t,delta,edge));
 assert.deepEqual(resizeTaskRange(t,3),moveRange(t,3));
});
