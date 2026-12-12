import test from 'node:test';
import assert from 'node:assert/strict';
import {demo,parse,validate,save,createCalendarDraft,applyCalendarDraft} from '../src/model.js';
test('folders are additive schema 2 metadata; roundtrip retains plan, vacations, estimate and release',()=>{
 const old=demo(),original=structuredClone(old.roadmaps[0]);
 assert.deepEqual(parse(JSON.stringify(old)),old);
 old.folders=[{id:'folder-2026',name:'2026'}];old.roadmaps[0].folderId='folder-2026';
 const restored=parse(JSON.stringify(old));assert.deepEqual(restored,old);
 restored.roadmaps[0].folderId=null;
 const {folderId,...unfiled}=restored.roadmaps[0];assert.deepEqual(unfiled,original);
});
test('invalid or dangling folders are rejected before saving',()=>{
 const state=demo();state.roadmaps[0].folderId='missing';assert.throws(()=>validate(state),/папка/);
 state.folders=[{id:'missing',name:'2026'},{id:'missing',name:'2027'}];assert.throws(()=>validate(state),/идентификатор/);
 state.folders=[{id:'missing',name:'2026'}];let saved;save({setItem:(k,v)=>saved=v},state);assert.equal(parse(saved).folders[0].name,'2026');
});

test('calendar editing inside a folder validates its schedule without losing the folder link',()=>{
 const state=demo(),r=state.roadmaps[0];state.folders=[{id:'folder',name:'2026'}];r.folderId='folder';
 const changed=applyCalendarDraft(r,createCalendarDraft(r),{slotId:r.slots[0].id,offStart:'2026-11-25',offEnd:'2026-11-27'});
 assert.equal(changed.folderId,'folder');assert.equal(changed.slots[0].unavailable.length,1);
 state.roadmaps[0]=changed;validate(state);
});
