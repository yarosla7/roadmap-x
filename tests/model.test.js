import {test} from 'node:test';
import assert from 'node:assert/strict';
import {day,add,distance,taskRange,sprintAt,horizonEnd,newRoadmap,demo,workingDays,isAvailable,validate,parse,save,load,STORAGE_KEY,VERSION} from '../src/model.js';
test('date-only arithmetic works over leap days, month and year boundaries',()=>{
 assert.equal(add('2028-02-28',1),'2028-02-29');assert.equal(add('2026-12-31',1),'2027-01-01');assert.equal(distance('2026-03-28','2026-03-30'),2);assert.throws(()=>day('2026-02-29'));assert.throws(()=>day('2026-2-01'));
});
test('sprints have 14 calendar days without gaps; year horizon handles leap anchor',()=>{
 assert.equal(sprintAt('2026-11-23','2026-12-06'),1);assert.equal(sprintAt('2026-11-23','2026-12-07'),2);assert.equal(horizonEnd('2028-02-29'),'2029-02-27');assert.equal(horizonEnd('2026-11-23'),'2027-11-22');
});
test('late child expands task and returning it shrinks to manual floor without changing release/estimate',()=>{
 const t=demo().roadmaps[0].tasks[0];const fixed=JSON.stringify({release:t.release,estimate:t.estimate});t.works.push({id:'nt',start:'2026-12-12',end:'2026-12-30'});assert.deepEqual(taskRange(t),{start:'2026-11-24',end:'2026-12-30'});t.works.at(-1).end='2026-12-13';assert.equal(taskRange(t).end,'2026-12-14');t.works.forEach(w=>{w.start='2026-11-24';w.end='2026-12-01';});assert.equal(taskRange(t).end,'2026-12-11');assert.equal(JSON.stringify({release:t.release,estimate:t.estimate}),fixed);
});
test('early child expands start; empty task uses manual bounds',()=>{
 const t={start:'2026-12-01',end:'2026-12-03',works:[]};assert.deepEqual(taskRange(t),{start:t.start,end:t.end});t.works.push({start:'2026-11-27',end:'2026-12-02'});assert.equal(taskRange(t).start,'2026-11-27');
});
test('calendar exceptions and slot vacation are independent; duplicate slot names do not alias',()=>{
 const r=newRoadmap('Test','2026-11-23'),a=r.slots[0],b=r.slots[1];b.name=a.name;a.unavailable.push({start:'2026-11-24',end:'2026-11-25'});assert.equal(workingDays(r,'2026-11-23','2026-11-29',a.id),3);assert.equal(workingDays(r,'2026-11-23','2026-11-29',b.id),5);r.calendar.exceptions.push({date:'2026-11-28',working:true},{date:'2026-11-23',working:false});assert.equal(isAvailable(r,'2026-11-28',b.id),true);assert.equal(workingDays(r,'2026-11-23','2026-11-29',a.id),3);assert.equal(workingDays(r,'2026-11-23','2026-11-29',b.id),5);
});
test('multiple named roadmaps roundtrip with all independent dates and calendar data',()=>{
 const state=demo();state.roadmaps.push(newRoadmap('Second','2027-01-01'));state.activeId=state.roadmaps[1].id;state.roadmaps[0].slots[0].unavailable.push({start:'2026-12-01',end:'2026-12-05'});const memory=new Map(),storage={setItem:(k,v)=>memory.set(k,v),getItem:k=>memory.get(k)};save(storage,state);assert.deepEqual(load(storage),state);assert.equal(JSON.parse(memory.get(STORAGE_KEY)).schemaVersion,VERSION);
});
test('reject corrupt/unsupported input, duplicate ids, invalid dates and dangling slots before storage',()=>{
 for(const corrupt of [s=>s.schemaVersion=999,s=>s.roadmaps[0].tasks[0].end='2026-02-30',s=>s.roadmaps[0].tasks[0].works[0].slotId='missing',s=>s.roadmaps[0].tasks[1].id=s.roadmaps[0].tasks[0].id,s=>s.roadmaps[0].calendar.exceptions=[{date:'2026-11-23',working:'false'}],s=>s.roadmaps[0].tasks[0].start='2029-01-01']) {const state=demo();corrupt(state);let written=false;assert.throws(()=>save({setItem:()=>written=true},state));assert.equal(written,false);}
 assert.throws(()=>parse('{broken'));assert.throws(()=>parse(' '.repeat(5000001)));
});
test('saving propagates full-storage errors; absent storage produces no fabricated persistence',()=>{
 assert.throws(()=>save({setItem:()=>{throw Error('quota');}},demo()),/quota/);assert.equal(load({getItem:()=>null}),null);
});
test('overlapping vacations subtract available days once; count matches day-by-day reference',()=>{
 const r=newRoadmap('Intervals','2026-11-23'),slot=r.slots[0];slot.unavailable=[{start:'2026-11-24',end:'2026-11-27'},{start:'2026-11-26',end:'2026-12-02'}];r.calendar.exceptions=[{date:'2026-11-28',working:true},{date:'2026-12-04',working:false}];let expected=0;for(let d='2026-11-23';d<='2026-12-08';d=add(d,1))if(isAvailable(r,d,slot.id))expected++;assert.equal(workingDays(r,'2026-11-23','2026-12-08',slot.id),expected);
});
test('pointer range operation shifts both dates or clamps either edge to one inclusive day',async()=>{
 const {moveRange}=await import('../src/model.js');const r={start:'2026-12-01',end:'2026-12-03'};
 assert.deepEqual(moveRange(r,2),{start:'2026-12-03',end:'2026-12-05'});
 assert.deepEqual(moveRange(r,20,'start'),{start:'2026-12-03',end:'2026-12-03'});
 assert.deepEqual(moveRange(r,-20,'end'),{start:'2026-12-01',end:'2026-12-01'});
 assert.deepEqual(moveRange(r,0),r);assert.throws(()=>moveRange(r,0.5));
});
