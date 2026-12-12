import assert from 'node:assert/strict';
import {test} from 'node:test';
import {VERSION, STORAGE_KEY, emptyLibrary, newRoadmap, load, parse, save, validate} from '../src/model.js';
import {restoreWorkspace, openWorkspaceProject} from '../src/workspace.js';

const storageFor = raw => {
  const items = new Map(raw === undefined ? [] : [[STORAGE_KEY,raw]]);
  return {getItem:key=>items.get(key)??null,setItem:(key,value)=>items.set(key,value)};
};

test('an empty library round-trips and can open its first project',()=>{
  const storage = storageFor();
  const library = load(storage) ?? emptyLibrary();
  const workspace = restoreWorkspace(null,[],library.activeId);
  assert.deepEqual(library,{schemaVersion:VERSION,activeId:null,roadmaps:[]});
  assert.deepEqual(workspace.openIds,[]);
  assert.equal(workspace.activeId,null);
  save(storage,library);
  assert.deepEqual(load(storage),library);

  const first = newRoadmap('Первый синтетический проект','2026-12-21');
  library.roadmaps.push(first);
  library.activeId = first.id;
  assert.ok(openWorkspaceProject(workspace,first.id,[first.id]));
  assert.equal(workspace.activeId,first.id);
  save(storage,library);
  assert.deepEqual(load(storage),library);
  assert.deepEqual(first.tasks,[]);
});

test('empty backup preserves folders and rejects orphan or missing active IDs',()=>{
  const folders = [{id:'drafts-folder',name:'Черновики'}];
  const original = {...emptyLibrary(),folders};
  assert.deepEqual(parse(JSON.stringify(original)),original);
  for (const activeId of [undefined,'missing']) {
    assert.throws(()=>validate({...original,activeId}),/активный роадмап/);
  }
  assert.throws(()=>validate({...original,roadmaps:[newRoadmap('План','2026-12-21')]}),/активный роадмап/);
});
