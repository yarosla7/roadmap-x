import {legacyBase} from '../src/federal-calendar.js';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {VERSION,STORAGE_KEY,LEGACY_STORAGE_KEY,uid,newRoadmap,scheduleWork,recalculateRoadmap,normalizeState,parse,save,load,taskRange,createCalendarDraft,applyCalendarDraft,moveScheduledWork,chartWindow,sprintAt} from '../src/model.js';
function scenario(){
 const r=newRoadmap('Vacation QA','2026-12-07'),slot=r.slots.find(s=>s.name==='Фронт');
 r.calendar.base=legacyBase();
 const w={id:uid(),name:'Ten days',slotId:slot.id,scheduleMode:'working',requestedStart:'2026-12-07',durationDays:10,start:'2026-12-07',end:'2026-12-18'};
 const t={id:uid(),name:'Synthetic',team:'QA',start:'2026-12-07',end:'2026-12-18',color:'#dedbfb',release:'2026-12-18',estimate:{start:'2026-12-07',end:'2026-12-16'},works:[w]};r.tasks=[t];
 return {r,slot,w,t};
}
test('10 working days plus 3-day middle vacation retains work before break, resumes after and crosses sprint',()=>{
 const {r,slot,w,t}=scenario(),fixed=JSON.stringify({release:t.release,estimate:t.estimate,anchor:r.anchor});
 slot.unavailable=[{start:'2026-12-09',end:'2026-12-11'}];recalculateRoadmap(r);
 assert.equal(w.start,'2026-12-07');assert.equal(w.end,'2026-12-23');assert.equal(w.requestedStart,'2026-12-07');assert.equal(w.durationDays,10);
 assert.deepEqual(scheduleWork(r,w).segments,[{start:'2026-12-07',end:'2026-12-08'},{start:'2026-12-14',end:'2026-12-18'},{start:'2026-12-21',end:'2026-12-23'}]);
 assert.equal(taskRange(t).end,'2026-12-23');assert.equal(sprintAt(r.anchor,w.end),2);assert.equal(JSON.stringify({release:t.release,estimate:t.estimate,anchor:r.anchor}),fixed);
});
test('vacation crossing requested start defers start; deleting returns original sources and graph',()=>{
 const {r,slot,w}=scenario();slot.unavailable=[{start:'2026-12-04',end:'2026-12-09'}];recalculateRoadmap(r);assert.equal(w.start,'2026-12-10');assert.equal(w.end,'2026-12-23');
 slot.unavailable=[];recalculateRoadmap(r);assert.equal(w.start,'2026-12-07');assert.equal(w.end,'2026-12-18');assert.equal(w.requestedStart,'2026-12-07');assert.equal(w.durationDays,10);
});
test('vacation entirely before requested start does not move work',()=>{
 const {r,slot,w}=scenario();slot.unavailable=[{start:'2026-11-23',end:'2026-12-06'}];recalculateRoadmap(r);assert.equal(w.start,'2026-12-07');assert.equal(w.end,'2026-12-18');
});
test('weekends, working/nonworking exceptions and overlapping vacation have correct priority',()=>{
 const {r,slot,w}=scenario();w.durationDays=5;r.calendar.exceptions=[{date:'2026-12-08',working:false},{date:'2026-12-12',working:true}];
 assert.equal(scheduleWork(r,w).end,'2026-12-12');
 slot.unavailable=[{start:'2026-12-09',end:'2026-12-12'},{start:'2026-12-10',end:'2026-12-14'}];
 assert.deepEqual(scheduleWork(r,w),{start:'2026-12-07',end:'2026-12-18',segments:[{start:'2026-12-07',end:'2026-12-07'},{start:'2026-12-15',end:'2026-12-18'}]});
});
test('only affected slot moves; task expands and shrinks back across sprint; assessment/release/anchor fixed',()=>{
 const {r,t,w,slot}=scenario(),other={...w,id:uid(),slotId:r.slots.find(s=>s.name==='Фронт 2').id};t.works.push(other);const oldOther=structuredClone(other);
 slot.unavailable=[{start:'2026-12-09',end:'2026-12-11'}];recalculateRoadmap(r);assert.equal(taskRange(t).end,'2026-12-23');assert.deepEqual(other,oldOther);
 slot.unavailable=[];recalculateRoadmap(r);assert.equal(taskRange(t).end,'2026-12-18');assert.equal(t.end,'2026-12-18');assert.equal(t.release,'2026-12-18');assert.equal(t.estimate.end,'2026-12-16');assert.equal(r.anchor,'2026-12-07');
});
test('calendar draft cancel/apply/delete and undo snapshots preserve duration and restore computed graph',()=>{
 const {r,slot,w}=scenario(),before=structuredClone(r),draft=createCalendarDraft(r);
 draft.slots.find(s=>s.id===slot.id).unavailable=[{start:'2026-12-09',end:'2026-12-11'}];assert.deepEqual(r,before);
 const applied=applyCalendarDraft(r,draft);assert.equal(applied.tasks[0].works[0].end,'2026-12-23');assert.equal(w.end,'2026-12-18');
 const removed=createCalendarDraft(applied);removed.slots.find(s=>s.id===slot.id).unavailable=[];const restored=applyCalendarDraft(applied,removed);
 assert.equal(restored.tasks[0].works[0].end,'2026-12-18');assert.equal(applied.tasks[0].works[0].durationDays,10);assert.equal(before.tasks[0].works[0].end,'2026-12-18');
});
test('slot change preserves R,D and recalculates with target availability',()=>{
 const {r,w,slot}=scenario();slot.unavailable=[{start:'2026-12-09',end:'2026-12-11'}];recalculateRoadmap(r);assert.equal(w.end,'2026-12-23');
 w.slotId=r.slots.find(s=>s.name==='Фронт 2').id;recalculateRoadmap(r);assert.equal(w.end,'2026-12-18');assert.equal(w.requestedStart,'2026-12-07');assert.equal(w.durationDays,10);
});
test('new storage saves R,D; reopening recalculates, never derives duration from shortened old count',()=>{
 const {r,w,slot}=scenario();slot.unavailable=[{start:'2026-12-09',end:'2026-12-11'}];recalculateRoadmap(r);
 const state={schemaVersion:VERSION,activeId:r.id,roadmaps:[r]},map=new Map(),storage={getItem:k=>map.get(k),setItem:(k,v)=>map.set(k,v)};
 save(storage,state);assert.deepEqual(load(storage),state);
 const restored=load(storage);restored.roadmaps[0].slots.find(s=>s.id===slot.id).unavailable=[];recalculateRoadmap(restored.roadmaps[0]);assert.equal(restored.roadmaps[0].tasks[0].works[0].end,'2026-12-18');assert.equal(w.durationDays,10);
});
test('legacy load/import is lossless for dates/vacation, leaves v1 untouched and requires explicit duration',()=>{
 const {r,w,slot}=scenario();delete w.scheduleMode;delete w.requestedStart;delete w.durationDays;slot.unavailable=[{start:'2026-12-09',end:'2026-12-11'}];
 const legacy={schemaVersion:1,activeId:r.id,roadmaps:[r]},raw=JSON.stringify(legacy),map=new Map([[LEGACY_STORAGE_KEY,raw]]),storage={getItem:k=>map.get(k),setItem:(k,v)=>map.set(k,v)};
 const migrated=load(storage),mw=migrated.roadmaps[0].tasks[0].works[0];assert.equal(mw.scheduleMode,'fixed');assert.equal(mw.durationDays,undefined);assert.equal(mw.requestedStart,undefined);assert.equal(mw.end,'2026-12-18');assert.equal(map.get(LEGACY_STORAGE_KEY),raw);
 assert.deepEqual(parse(raw),migrated);save(storage,migrated);assert.ok(map.has(STORAGE_KEY));assert.equal(map.get(LEGACY_STORAGE_KEY),raw);assert.deepEqual(JSON.parse(raw),legacy);
 const converted={...mw,scheduleMode:'working',requestedStart:mw.start,durationDays:10};assert.equal(scheduleWork(migrated.roadmaps[0],converted).end,'2026-12-23');
});
test('body drag keeps D; edges explicitly change D; unavailable boundary is a true no-op',()=>{
 const {r,w}=scenario();assert.equal(moveScheduledWork(r,w,1).durationDays,10);assert.equal(moveScheduledWork(r,w,1).requestedStart,'2026-12-08');assert.equal(moveScheduledWork(r,w,1).end,'2026-12-21');
 assert.equal(moveScheduledWork(r,w,1,'end').end,'2026-12-21'); // Saturday snaps forward to Monday.
 const extended=moveScheduledWork(r,w,3,'end');assert.equal(extended.durationDays,11);assert.equal(extended.end,'2026-12-21');
 const shortened=moveScheduledWork(r,w,1,'start');assert.equal(shortened.durationDays,9);assert.equal(shortened.requestedStart,'2026-12-08');assert.equal(shortened.end,'2026-12-18');
 assert.deepEqual(moveScheduledWork(r,w,0),w);
});
test('no clipping at year boundary; derived chart expands without moving sprint anchor',()=>{
 const {r,w,slot}=scenario();r.anchor='2026-01-01';w.requestedStart='2026-12-28';slot.unavailable=[{start:'2026-12-30',end:'2027-01-04'}];recalculateRoadmap(r);
 assert.equal(w.end,'2027-01-14');assert.equal(chartWindow(r).end,'2027-01-14');assert.equal(r.anchor,'2026-01-01');
});
test('blocked five-year search errors atomically; no partial work update, no clipping or hang',()=>{
 const {r,w,slot}=scenario();const before=structuredClone(w);slot.unavailable=[{start:'2026-12-01',end:'2032-12-31'}];assert.throws(()=>recalculateRoadmap(r),/пять лет/);assert.deepEqual(w,before);
});
test('invalid duration or missing source is rejected rather than inferred; unknown version fails',()=>{
 const {r,w}=scenario();for(const n of [0,-1,1.5,1828,NaN])assert.throws(()=>scheduleWork(r,{...w,durationDays:n}));assert.throws(()=>scheduleWork(r,{...w,requestedStart:undefined}));assert.throws(()=>normalizeState({schemaVersion:999,roadmaps:[]}));
});
