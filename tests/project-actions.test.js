import test from 'node:test';
import assert from 'node:assert/strict';
import {projectHasUnsavedChanges, scopedSaveSnapshot, createTabCloseCoordinator} from '../src/project-actions.js';

const library = () => ({roadmaps: [{id:'a',name:'A',tasks:[]},{id:'b',name:'B',tasks:[]}]});
const deferred = () => { let resolve; const promise = new Promise(accept=>resolve=accept); return {promise,resolve}; };
function setup() {
  const state=library(), saved=structuredClone(state), open=new Set(['a','b']);
  const stats={prompts:0,saves:0,closed:[]};
  const config={
    exists:id=>state.roadmaps.some(project=>project.id===id),
    changed:id=>projectHasUnsavedChanges(state,saved,id),
    prepare:()=>()=>true,confirm:async()=>{stats.prompts++;return 'cancel';},
    saveProject:async id=>{stats.saves++;saved.roadmaps=scopedSaveSnapshot(state,saved,id).roadmaps;return true;},
    close:id=>{open.delete(id);stats.closed.push(id);}
  };
  return {state,saved,open,stats,config};
}
test('clean A closes immediately with dirty B retained and no write', async()=>{
  const x=setup();x.state.roadmaps[1].name='B edited';
  const close=createTabCloseCoordinator(x.config);
  const result=close('a');
  assert.equal(x.open.has('a'),false);
  assert.equal(await result,true);
  assert.deepEqual(x.stats,{prompts:0,saves:0,closed:['a']});
  assert.equal(x.state.roadmaps[1].name,'B edited');assert.equal(x.config.changed('b'),true);
});
test('cancel leaves both dirty projects and their saved baseline intact',async()=>{
  const x=setup();x.state.roadmaps.forEach(project=>project.name+=' edited');
  const before=JSON.stringify(x.state),baseline=JSON.stringify(x.saved);
  assert.equal(await createTabCloseCoordinator(x.config)('a'),false);
  assert.equal(JSON.stringify(x.state),before);assert.equal(JSON.stringify(x.saved),baseline);
  assert.equal(x.open.has('a'),true);assert.equal(x.stats.saves,0);
});
test('save-and-close commits only the requested background tab',async()=>{
  const x=setup();x.state.roadmaps.forEach(project=>project.name+=' edited');
  x.config.confirm=async()=>'save';
  assert.equal(await createTabCloseCoordinator(x.config)('b'),true);
  assert.deepEqual(x.saved.roadmaps.map(p=>p.name),['A','B edited']);assert.deepEqual([...x.open],['a']);
  assert.equal(x.config.changed('a'),true);
  assert.equal(x.stats.saves,1);assert.equal(x.state.roadmaps.length,2);
});
test('write rejection keeps the tab and every project edit; retry is possible',async()=>{
  const x=setup();x.state.roadmaps[0].name='edited';x.config.confirm=async()=>'save';
  const original=x.config.saveProject;let rejectWrite=true;
  x.config.saveProject=async id=>{if(rejectWrite)throw Error('disk denied');return original(id);};
  const close=createTabCloseCoordinator(x.config);await assert.rejects(close('a'),/disk denied/);
  assert.equal(x.open.has('a'),true);assert.equal(x.config.changed('a'),true);
  rejectWrite=false;
  assert.equal(await close('a'),true);
});
test('an edit arriving after the saved snapshot prevents premature close',async()=>{
  const x=setup();x.state.roadmaps[0].name='first edit';x.config.confirm=async()=>'save';
  x.config.saveProject=async()=>{x.saved.roadmaps=structuredClone(x.state.roadmaps);x.state.roadmaps[0].name='late edit';return true;};
  assert.equal(await createTabCloseCoordinator(x.config)('a'),false);
  assert.equal(x.open.has('a'),true);assert.equal(x.state.roadmaps[0].name,'late edit');
});
test('duplicate close requests create one prompt and one save',async()=>{
  const x=setup(),answer=deferred();x.state.roadmaps[0].name='edited';
  x.config.confirm=()=>{x.stats.prompts++;return answer.promise;};
  const close=createTabCloseCoordinator(x.config),first=close('a');
  assert.equal(await close('a'),false);assert.equal(await close('b'),false);
  answer.resolve('save');assert.equal(await first,true);
  assert.equal(x.stats.prompts,1);assert.equal(x.stats.saves,1);
});
test('new project is dirty; undo-to-baseline and object key order are clean',()=>{
  const x=setup();x.state.roadmaps.push({id:'new',name:'New',tasks:[]});
  assert.equal(x.config.changed('new'),true);
  x.state.roadmaps[0]={tasks:[],name:'A',id:'a'};assert.equal(x.config.changed('a'),false);
  x.state.roadmaps[0].name='edit';assert.equal(x.config.changed('a'),true);
  x.state.roadmaps[0].name='A';assert.equal(x.config.changed('a'),false);
  assert.equal(x.config.changed('deleted'),false);
});
test('library metadata changes do not falsely mark a clean project dirty',()=>{
  const x=setup();x.state.folders=[{id:'folder',name:'Folder'}];
  assert.equal(x.config.changed('a'),false);
  x.state.roadmaps[0].folderId='folder';assert.equal(x.config.changed('a'),true);
});

test('web fallback opens with Cancel focused and returns one explicit choice',async()=>{
  const {readFileSync}=await import('node:fs');
  const app=readFileSync(new URL('../src/app.js',import.meta.url),'utf8');
  const exact=app.slice(app.indexOf('function confirmCloseProject('),app.indexOf('function prepareTabClose('));
  for(const [input,expected] of [['escape','cancel'],['return','cancel'],['save','save'],['discard','discard']]){
    let focused=null;
    const buttons=['cancel','save','discard'].map(choice=>({dataset:{choice},focus(){focused=this;}}));
    const opener={isConnected:true,focus(){focused=this;}};
    const prompt={
      querySelectorAll:()=>buttons,querySelector:()=>buttons[0],
      showModal(){this.open=true;},remove(){this.removed=true;},
      close(){this.open=false;this.onclose();}
    };
    const document={activeElement:opener,createElement:()=>prompt,body:{append(){}}};
    const choose=new Function('state','native','document','esc',exact+'\nreturn confirmCloseProject;')({roadmaps:[]},null,document,String);
    const done=choose('a');
    assert.match(prompt.innerHTML,/data-choice="cancel" autofocus/);
    assert.match(prompt.innerHTML,/data-choice="discard"[^>]*>Закрыть без сохранения/);
    assert.equal(focused,buttons[0]);
    if(input==='escape'){prompt.oncancel();prompt.close();}
    else if(input==='return')focused.onclick();
    else buttons.find(button=>button.dataset.choice===input).onclick();
    assert.equal(await done,expected);
    assert.equal(focused,opener);
    assert.equal(prompt.removed,true);
  }
});
