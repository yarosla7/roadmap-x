import test from 'node:test';
import assert from 'node:assert/strict';
import {restoreWorkspace,openWorkspaceProject,closeWorkspaceProject,reconcileWorkspace} from '../src/workspace.js';
test('project tabs use IDs, deduplicate reopening and retain separate view contexts',()=>{
  const w=restoreWorkspace(null,['same-name-a','same-name-b'],'same-name-a');
  w.views['same-name-a']={zoom:48,scrollLeft:912,scrollTop:55,collapsed:['task-a']};
  openWorkspaceProject(w,'same-name-b',['same-name-a','same-name-b']);
  w.views['same-name-b'].zoom=22;
  openWorkspaceProject(w,'same-name-a',['same-name-a','same-name-b']);
  assert.deepEqual(w.openIds,['same-name-a','same-name-b']);
  assert.equal(w.views['same-name-a'].zoom,48);assert.equal(w.views['same-name-b'].zoom,22);
  assert.equal(w.views['same-name-a'].scrollLeft,912);
});
test('closing background, active and last tab retains project data and context for reopening',()=>{
  const plans=[{id:'a',name:'same',draft:'unsaved'},{id:'b',name:'same'}];
  const ids=plans.map(x=>x.id),w=restoreWorkspace(null,ids,'a');
  openWorkspaceProject(w,'b',ids);closeWorkspaceProject(w,'a');
  assert.equal(w.activeId,'b');closeWorkspaceProject(w,'b');
  assert.equal(w.activeId,null);assert.deepEqual(w.openIds,[]);
  openWorkspaceProject(w,'a',ids);assert.equal(plans[0].draft,'unsaved');assert.equal(w.activeId,'a');
});
test('save/reopen preserves closed workspace and all per-project contexts without serializing plans',()=>{
  const w=restoreWorkspace(null,['a','b'],'a');w.views.a.collapsed=['t'];w.views.a.scrollTop=80;closeWorkspaceProject(w,'a');
  const restored=restoreWorkspace(JSON.stringify(w),['a','b'],'a');
  assert.deepEqual(restored,w);assert.equal(restored.activeId,null);assert.equal('roadmaps' in restored,false);
});
test('restore rejects corrupt view values and filters removed/duplicate project IDs',()=>{
  const w=restoreWorkspace({version:1,openIds:['a','gone','a','b'],activeId:'gone',views:{a:{zoom:999,scrollLeft:-4,scrollTop:Infinity,collapsed:['t','t',2]}}},['a','b'],'b');
  assert.deepEqual(w.openIds,['a','b']);assert.equal(w.activeId,'a');
  assert.deepEqual(w.views.a,{zoom:34,scrollLeft:0,scrollTop:0,selectedQuarter:null,fit:false,teamFiltersNone:false,slotFiltersNone:false,teamFilters:[],slotFilters:[],collapsed:['t']});
  assert.equal(restoreWorkspace('{bad',['a'],'a').activeId,'a');
});
test('undo/import reconciliation removes orphan tabs and opens the origin without duplicate tabs',()=>{
  const w=restoreWorkspace(null,['a','imported'],'a');openWorkspaceProject(w,'imported',['a','imported']);
  reconcileWorkspace(w,['a']);openWorkspaceProject(w,'a',['a']);
  assert.deepEqual(w.openIds,['a']);assert.equal(w.activeId,'a');assert.equal('imported' in w.views,false);
  assert.equal(openWorkspaceProject(w,'unknown',['a']),false);
});

test('manual fractional zoom, fit mode, recent IDs and library coexist with open tabs',()=>{
 const w=restoreWorkspace({version:1,openIds:['a','b'],activeId:null,recentIds:['b','b','gone','a'],views:{a:{zoom:1.25,fit:true}},libraryFolder:'2026'},['a','b'],'a');
 assert.equal(w.activeId,null);assert.equal(w.views.a.zoom,1.25);assert.equal(w.views.a.fit,true);assert.deepEqual(w.recentIds,['b','a']);assert.equal(w.libraryFolder,'2026');
 openWorkspaceProject(w,'a',['a','b']);assert.deepEqual(w.recentIds,['a','b']);
});
