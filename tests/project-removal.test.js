import assert from 'node:assert/strict';
import {test} from 'node:test';
import {emptyLibrary, newRoadmap, removeRoadmap, validate} from '../src/model.js';
import {reconcileWorkspace, rememberProjectWorkspace, restoreProjectWorkspace, restoreWorkspace} from '../src/workspace.js';

test('remove active, inactive and last project without rewriting other data',()=>{
  const projects=['Первый','Второй','Последний'].map(name=>newRoadmap(name,'2026-12-21'));
  const [first,second,last]=projects;
  const folders=[{id:'folder',name:'2026'}];
  last.folderId=folders[0].id;
  const state={...emptyLibrary(),activeId:second.id,roadmaps:projects.slice(),folders};
  const survivor=structuredClone(last);
  removeRoadmap(state,first.id);
  assert.equal(state.activeId,second.id);
  removeRoadmap(state,second.id);
  assert.equal(state.activeId,last.id);
  assert.deepEqual(state.roadmaps,[survivor]);
  assert.strictEqual(state.roadmaps[0],last);
  removeRoadmap(state,last.id);
  assert.deepEqual(validate(state),{...emptyLibrary(),folders});
  assert.throws(()=>removeRoadmap(state,last.id),/Проект не найден/);
});

test('reconcile and Undo delete only the selected project workspace references',()=>{
  const workspace=restoreWorkspace({
    version:1,openIds:['before','removed','after'],activeId:null,
    recentIds:['removed','after'],views:{removed:{zoom:10},after:{zoom:23}},libraryFolder:'folder'
  },['before','removed','after'],null);
  const removed=rememberProjectWorkspace(workspace,'removed');
  reconcileWorkspace(workspace,['before','after']);
  assert.deepEqual(workspace.openIds,['before','after']);
  assert.deepEqual(workspace.recentIds,['after']);
  assert.equal(workspace.views.removed,undefined);
  workspace.views.after.zoom=13;
  restoreProjectWorkspace(workspace,removed);
  reconcileWorkspace(workspace,['before','removed','after']);
  assert.deepEqual(workspace.openIds,['before','removed','after']);
  assert.deepEqual(workspace.recentIds,['removed','after']);
  assert.equal(workspace.activeId,null);
  assert.equal(workspace.views.removed.zoom,10);
  assert.equal(workspace.views.after.zoom,13);
  assert.equal(workspace.libraryFolder,'folder');
});
