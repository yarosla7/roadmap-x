import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {archivePlanTask,restorePlanTask,recalculateRoadmap,predecessorChoices,taskTeamName,emptyLibrary,newRoadmap,removeRoadmap,validate,parse,load,ensureDesignSlots,STORAGE_KEY,VERSION,
  COLORS,taskRange,editedEndRange,editedWorkRange,optionalRange,range,recalculateState,rememberTeam,uid,filteredRows} from '../src/model.js';
import {createTabCloseCoordinator,libraryHasUnsavedChanges,projectHasUnsavedChanges,projectHasDraftChanges,discardProjectDraft,scopedSaveSnapshot} from '../src/project-actions.js';
import {closeWorkspaceProject,reconcileWorkspace,openWorkspaceProject,restoreProjectWorkspace} from '../src/workspace.js';
import {appendImportedLibrary,copyRoadmap,editCatalogTeam,projectTeamForTask,selectProjectTeam,setTaskPlanningProcesses} from '../src/teams.js';

const app=readFileSync(new URL('../src/app.js',import.meta.url),'utf8');
const source=(from,to)=>app.slice(app.indexOf(from),app.indexOf(to,app.indexOf(from)));
const rawLibrary=(...ids)=>({...emptyLibrary(),activeId:ids[0]??null,roadmaps:ids.map(id=>({...newRoadmap(id,'2026-12-21'),id}))});

const harnessFactory=new Function('inputs',`
  const {working,snapshot,workspace,params,persist,history}=inputs;
  const {validate,libraryHasUnsavedChanges,projectHasUnsavedChanges,projectHasDraftChanges,discardProjectDraft,scopedSaveSnapshot,
    createTabCloseCoordinator,closeWorkspaceProject,reconcileWorkspace,openWorkspaceProject,restoreProjectWorkspace,
    archivePlanTask,restorePlanTask,recalculateRoadmap,predecessorChoices,taskTeamName,editedEndRange,optionalRange,range,rememberTeam,uid,ensureDesignSlots,recalculateState,projectTeamForTask,selectProjectTeam,setTaskPlanningProcesses,parse,appendImportedLibrary,copyRoadmap,COLORS:PASTELS}=params;
  let state=working,savedLibrary=snapshot,lastSavedRaw=JSON.stringify(snapshot),raw=lastSavedRaw,pendingFormatWrite=inputs.legacy;
  let tabClosePending=false,loadError=false,nativeFilterPending=false,cancelActiveDrag=null,saveInFlight=null,dirty=false;
  let undoStack=history,workspaceSaveDeferred=false;
  let lastMutationError=null,taskDraft=null;
  const STORAGE_KEY='plans',records=[],notices=[];
  const storage={getItem:()=>raw},busy=()=>tabClosePending,render=()=>{},notify=value=>notices.push(value);
  const roadmap=()=>state.roadmaps.find(r=>r.id===(workspace.activeId??state.activeId));
  const projectIds=()=>state.roadmaps.map(r=>r.id),syncHorizontal=()=>{},captureView=()=>{};
  const submitButton={};
  const panel={}, repeatButton={}, nameInput={focus(){nameInput.focused=true;}};
  const form={scrollHeight:0,requestSubmit(){taskDraft.apply(taskDraft.values);}};
  const archiveTrigger={focus(){}},keepButton={focus(){}},confirmButton={};
  const archiveDialog={open:false,close(){this.open=false;},showModal(){this.open=true;},querySelector:k=>k==='[data-keep]'?keepButton:confirmButton};
  const $=selector=>selector==='#editor button[type="submit"]'?submitButton:selector==='#archive-task'?archiveTrigger:selector==='#archive-confirm'?archiveDialog:selector==='#editor'?{open:false,close(){taskDraft=null;},style:{top:''}}:selector==='#task-estimate'?panel:selector==='#add-create-another'?repeatButton:selector==='#editor form'?form:selector==='#editor [name="name"]'?nameInput:null;
  const esc=String,input=()=>'',teamField=()=>'',datePair=()=>'',paletteField=()=>'',singleDate=()=>'';
  const dialog=(title,body,onSubmit)=>{
    taskDraft={title,body,apply:f=>{if(f&&!f.getAll)f.getAll=()=>[];if(onSubmit(f)!==false)taskDraft=null;},repeat:f=>{taskDraft.values=f;repeatButton.onclick();},cancel:()=>{taskDraft=null;}};
  };
  const motion={play(){}},confirmCloseProject=id=>inputs.choose(id);
  const native={
    save:async(text,expected)=>{await persist(text,expected);raw=text;},
    updateWorkspace:(text,projects,active,_busy,_layout,write)=>{
      records.push({view:JSON.parse(text),projects,active,write});
      return Promise.resolve();
    }
  };
  ${source('function syncWorkspace()','function openProject')}
  ${source('function projectChanged(','function confirmCloseProject')}
  ${source('function prepareTabClose(','function projectsPicker')}
  ${source('function restoreInPlace(','function confirmDeleteProject')}
  ${source('async function saveScope(','let dialogOpener=')}
  ${source('function applyTeamCatalog(','function teamEditor')}
  ${source('function taskTeamOptions(','function workForm')}
  ${source('function confirmImportText(','function startDrag')}
  refreshDirty();
  return {duplicateProjectForm,openArchive:()=>archiveTrigger.onclick(),keepArchive:()=>keepButton.onclick(),confirmArchive:()=>confirmButton.onclick(),act,saveScope,closeProject,mutate,applyTeamCatalog,confirmImportText,syncWorkspace,records,notices,refreshDirty,setRaw:text=>{raw=text;},raw:()=>raw,
    durable:()=>savedLibrary,state:()=>state,dirty:()=>dirty,history:()=>undoStack,projectChanged,draft:()=>taskDraft,repeatFocused:()=>nameInput.focused};
`);

function setup(base=rawLibrary('A','B'),persist=async()=>{},legacy=false,choose=async()=>'cancel'){
  const working=structuredClone(base),history=[];
  const workspace={version:1,openIds:working.roadmaps.map(r=>r.id),recentIds:[],activeId:working.activeId,views:{},libraryFolder:null};
  const params={validate,libraryHasUnsavedChanges,projectHasUnsavedChanges,projectHasDraftChanges,discardProjectDraft,scopedSaveSnapshot,
    createTabCloseCoordinator,closeWorkspaceProject,reconcileWorkspace,openWorkspaceProject,restoreProjectWorkspace,
    archivePlanTask,restorePlanTask,recalculateRoadmap,predecessorChoices,taskTeamName,editedEndRange,optionalRange,range,rememberTeam,uid,ensureDesignSlots,recalculateState,projectTeamForTask,selectProjectTeam,setTaskPlanningProcesses,parse,appendImportedLibrary,copyRoadmap,COLORS};
  return {working,workspace,history,h:harnessFactory({working,snapshot:base,workspace,params,persist,history,legacy,choose})};
}

test('S01/S02/S07 current Save writes only A, keeps B and its Undo history, then saves B explicitly',async()=>{
  const base=rawLibrary('A','B'),writes=[];
  const {working,workspace,history,h}=setup(base,async(text,expected)=>writes.push({text,expected}));
  working.roadmaps[0].name='A новая';
  history.push({state:structuredClone(working),origin:'B'});
  const b=working.roadmaps[1];
  b.name='B черновик';
  b.slots[0].unavailable.push({start:'2026-12-21',end:'2026-12-22'});
  h.refreshDirty();
  assert.equal(await h.act('save'),true);
  assert.deepEqual(parse(h.raw()).roadmaps,[working.roadmaps[0],base.roadmaps[1]]);
  assert.strictEqual(h.state().roadmaps[1],b);
  assert.equal(b.name,'B черновик');
  assert.equal(h.history().length,1);
  assert.equal(projectHasUnsavedChanges(h.state(),h.durable(),'B'),true);
  await h.act('undo');
  assert.equal(h.state().roadmaps[0].name,'A новая');
  assert.equal(h.state().roadmaps[1].name,'B');
  assert.equal(h.dirty(),false);
  h.state().roadmaps[1].name='B явная правка';
  workspace.activeId='B';
  h.refreshDirty();
  assert.equal(await h.act('save'),true);
  assert.deepEqual(parse(h.raw()).roadmaps.map(r=>r.name),['A новая','B явная правка']);
  assert.equal(writes[1].expected,writes[0].text);
});

test('add-task cancels cleanly and applies only to the selected project draft before scoped Save',async()=>{
  const base=rawLibrary('A','B'),writes=[];
  const {working,workspace,history,h}=setup(base,async text=>writes.push(text));
  const slotFilters=[working.roadmaps[0].slots[0].id];
  workspace.views.A={slotFilters};
  working.roadmaps[1].name='Несохранённый проект B';
  history.push({state:structuredClone(base),origin:'B'});
  h.refreshDirty();
  const initial=structuredClone(working),stored=h.raw();
  await h.act('add-task');
  assert.equal(h.draft().title,'Новая задача');
  h.draft().cancel();
  assert.deepEqual(working,initial);
  assert.equal(h.projectChanged('A'),false);
  assert.equal(h.projectChanged('B'),true);
  assert.equal(h.history().length,1);
  assert.deepEqual(workspace.views.A.slotFilters,slotFilters);
  assert.equal(h.raw(),stored);

  await h.act('add-task');
  h.draft().apply(new Map([['name','Первая задача в A'],['team','Синтетика'],['color',COLORS[0]]]));
  assert.equal(working.roadmaps[0].tasks.length,1);
  assert.equal(working.roadmaps[0].tasks[0].name,'Первая задача в A');
  assert.deepEqual(workspace.views.A.slotFilters,slotFilters);
  assert.equal(filteredRows(working.roadmaps[0],workspace.views.A).length,0);
  assert.deepEqual(working.roadmaps[1],initial.roadmaps[1]);
  assert.equal(h.projectChanged('A'),true);
  assert.equal(h.projectChanged('B'),true);
  assert.equal(h.history().length,2);
  assert.equal(h.raw(),stored);
  assert.equal(writes.length,0);

  assert.equal(await h.act('save'),true);
  assert.equal(writes.length,1);
  assert.deepEqual(parse(h.raw()).roadmaps,[working.roadmaps[0],base.roadmaps[1]]);
  assert.equal(h.projectChanged('A'),false);
  assert.equal(h.projectChanged('B'),true);
  assert.equal(h.history().length,2);

  await h.act('undo');
  assert.deepEqual(h.state().roadmaps,initial.roadmaps);
  assert.equal(h.projectChanged('A'),true);
  assert.equal(h.projectChanged('B'),true);
  assert.equal(writes.length,1);
});

test('S03 saves the selected new project and only its necessary new folder',async()=>{
  const {working,workspace,h}=setup(rawLibrary());
  working.folders=[{id:'needed',name:'Нужная'},{id:'private',name:'Чужой черновик'}];
  working.roadmaps.push({...newRoadmap('A','2026-12-21'),id:'A',folderId:'needed'},
    {...newRoadmap('B','2026-12-21'),id:'B',folderId:'private'});
  working.activeId='B';
  workspace.activeId='A';
  h.refreshDirty();
  assert.equal(await h.act('save'),true);
  const saved=parse(h.raw());
  assert.deepEqual(saved.roadmaps.map(r=>r.id),['A']);
  assert.equal(saved.activeId,'A');
  assert.deepEqual(saved.folders,[working.folders[0]]);
  assert.equal(working.activeId,'B');
  assert.equal(projectHasUnsavedChanges(working,h.durable(),'B'),true);
  assert.equal(h.dirty(),true);
});

test('S04/S06 Save+close uses the background ID; refusal, conflict and late edits leave it open',async()=>{
  let policy='reject',writes=0;
  const {working,workspace,h}=setup(rawLibrary('A','B'),async()=>{
    writes++;
    if(policy==='reject')throw Error('disk refused');
    if(policy==='late')working.roadmaps[1].name='B поздняя';
  });
  working.roadmaps[0].name='A черновик';
  working.roadmaps[1].name='B правка';
  h.refreshDirty();
  const close=createTabCloseCoordinator({
    exists:id=>workspace.openIds.includes(id),changed:id=>projectHasUnsavedChanges(working,h.durable(),id),
    prepare:()=>()=>true,confirm:async()=>'save',saveProject:h.saveScope,close:id=>closeWorkspaceProject(workspace,id)
  });
  const initial=h.raw();
  assert.equal(await close('B'),false);
  assert.equal(h.raw(),initial);
  h.setRaw(initial+' ');
  assert.equal(await close('B'),false);
  assert.equal(writes,1);
  assert.equal(h.durable().roadmaps[1].name,'B');
  h.setRaw(initial);
  policy='late';
  assert.equal(await close('B'),false);
  assert.equal(h.durable().roadmaps[1].name,'B правка');
  assert.equal(working.roadmaps[1].name,'B поздняя');
  policy='ok';
  assert.equal(await close('B'),true);
  assert.deepEqual(workspace.openIds,['A']);
  assert.equal(workspace.activeId,'A');
  assert.deepEqual(parse(h.raw()).roadmaps.map(r=>r.name),['A','B поздняя']);
  assert.equal(h.dirty(),true);
});

test('S05 SaveA does not save a folder rename, delete B or move C; explicit library Save excludes drafts',async()=>{
  const base=rawLibrary('A','B','C');
  base.folders=[{id:'old-folder',name:'Старая папка'}];
  base.roadmaps[0].folderId='old-folder';
  const {working,workspace,h}=setup(base);
  working.folders[0].name='Переименована';
  working.folders.push({id:'another',name:'Новая'});
  working.roadmaps[0].name='A новая';
  working.roadmaps[2].name='C черновик';
  working.roadmaps[2].folderId='another';
  removeRoadmap(working,'B');
  working.roadmaps.push({...newRoadmap('D','2026-12-21'),id:'D',folderId:'another'});
  h.refreshDirty();
  assert.equal(await h.act('save'),true);
  assert.deepEqual(parse(h.raw()).roadmaps,[working.roadmaps[0],base.roadmaps[1],base.roadmaps[2]]);
  assert.deepEqual(parse(h.raw()).folders,base.folders);
  h.syncWorkspace();
  assert.equal(h.records.at(-1).write,false);
  workspace.activeId=null;
  assert.equal(await h.act('save'),true);
  assert.deepEqual(parse(h.raw()).roadmaps,[working.roadmaps[0],{...base.roadmaps[2],folderId:'another'}]);
  assert.deepEqual(parse(h.raw()).folders,working.folders);
  h.syncWorkspace();
  assert.equal(h.records.at(-1).write,true);
  assert.equal(projectHasUnsavedChanges(working,h.durable(),'C'),true);
  assert.equal(projectHasUnsavedChanges(working,h.durable(),'D'),true);
});

test('S06 an in-flight write is coalesced only for the same target; late edits stay dirty',async()=>{
  let acknowledge,calls=0;
  const {working,h}=setup(rawLibrary('A','B'),()=>new Promise(resolve=>{calls++;acknowledge=resolve;}));
  working.roadmaps[0].name='A первый';
  working.roadmaps[1].name='B черновик';
  h.refreshDirty();
  const first=h.saveScope('A'),duplicate=h.saveScope('A');
  assert.equal(await h.saveScope('B'),false);
  assert.equal(await h.saveScope(null),false);
  working.roadmaps[0].name='A поздний';
  acknowledge();
  assert.equal(await first,true);
  assert.equal(await duplicate,true);
  assert.equal(calls,1);
  assert.deepEqual(parse(h.raw()).roadmaps.map(r=>r.name),['A первый','B']);
  assert.equal(h.dirty(),true);
});

test('S07 migration projects the parsed legacy baseline with unchanged fixed dates and apart from later drafts',()=>{
  const old={...rawLibrary('A','B'),schemaVersion:4};
  for(const project of old.roadmaps)delete project.calendar.base;
  const b=old.roadmaps[1];
  b.tasks.push({id:'task',name:'Ручные даты',team:'QA',start:null,end:'2026-12-23',color:'#b5a1d8',
    release:'2026-12-26',estimate:{start:'2026-12-20',end:'2026-12-21'},
    works:[{id:'work',name:'Фиксированная',slotId:b.slots[0].id,scheduleMode:'fixed',start:null,end:'2026-12-22'}]});
  const durable=parse(JSON.stringify(old)),working=structuredClone(durable);
  working.roadmaps[0].name='A правка';
  working.roadmaps[1].tasks[0].release='2027-01-11';
  const saved=validate(scopedSaveSnapshot(working,durable,'A'));
  assert.equal(saved.schemaVersion,VERSION);
  assert.equal(saved.roadmaps[1].calendar.base.kind,'legacy-weekdays-v1');
  assert.deepEqual(saved.roadmaps[1],durable.roadmaps[1]);
  assert.equal(saved.roadmaps[1].tasks[0].start,null);
});

test('S07 a valid v5 baseline is read as written: saving A does not write recalculated dates of B',()=>{
  const base=rawLibrary('A','B'),b=base.roadmaps[1];
  b.tasks.push({id:'task',name:'Границы',team:'QA',start:null,end:null,color:'#b5a1d8',release:null,estimate:null,
    works:[{id:'work',name:'Работа',slotId:b.slots[0].id,scheduleMode:'working',requestedStart:'2026-12-21',
      durationDays:2,start:'2026-12-22',end:'2026-12-23'}]});
  const raw=JSON.stringify(base),storage={getItem:key=>key===STORAGE_KEY?raw:null};
  const initialize=new Function('emptyLibrary','storage','STORAGE_KEY','WORKSPACE_KEY','load','VERSION','ensureDesignSlots',
    'const native=null;function refreshDirty(){}'+source('let savedLibrary=','const projectIds=')+
    'return {state,savedLibrary,loadError};');
  const data=initialize(emptyLibrary,storage,STORAGE_KEY,'workspace',load,VERSION,ensureDesignSlots);
  assert.equal(data.loadError,false);
  assert.equal(data.state.roadmaps[1].tasks[0].works[0].start,'2026-12-21');
  assert.equal(data.savedLibrary.roadmaps[1].tasks[0].works[0].start,'2026-12-22');
  data.state.roadmaps[0].name='A новая';
  const result=validate(scopedSaveSnapshot(data.state,data.savedLibrary,'A'));
  assert.deepEqual(result.roadmaps[1],b);
});

test('Teams S01–S03: both write orders preserve other drafts and catalogue Undo is isolated',async()=>{
  for(const order of [['A',null],[null,'A']]){
    const base=rawLibrary('A','B');
    const savedTeam=editCatalogTeam(null,'Платформа',[{role:'backend',count:2}],uid);
    base.teams=[savedTeam];
    const {working,workspace,h}=setup(base);
    const [a,b]=working.roadmaps;
    b.name='B черновик';
    working.roadmaps.push(newRoadmap('Новый черновик','2026-12-21'));
    const fresh=editCatalogTeam(null,'Новая команда',[{role:'qa',count:2}],uid);
    const renamed={...savedTeam,name:'Платформа · изменённая'};
    h.applyTeamCatalog([renamed,fresh]);
    await h.act('add-task');
    h.draft().apply(new Map([['name','Задача A'],['team-choice','catalog:'+fresh.id],['color',COLORS[0]]]));
    assert.equal(a.tasks[0].works.length,0);
    assert.equal(a.projectTeams[0].catalogTeamId,fresh.id);
    a.folderId='needed';
    working.folders=[{id:'needed',name:'Папка A'}];
    h.refreshDirty();

    for(const scope of order){
      assert.equal(await h.saveScope(scope),true);
      const reopened=parse(h.raw());
      assert.deepEqual(reopened.roadmaps[1],base.roadmaps[1]);
      assert.equal(reopened.roadmaps.length,2);
      assert.equal(h.projectChanged('B'),true);
      if(scope===null&&order[0]===null){
        assert.equal(reopened.roadmaps[0].tasks.length,0);
        assert.deepEqual(reopened.teams,[renamed,fresh]);
        assert.equal(h.projectChanged('A'),true);
      }
      if(scope==='A'&&order[0]==='A'){
        assert.deepEqual(reopened.teams,base.teams);
        assert.deepEqual(reopened.roadmaps[0].projectTeams,a.projectTeams);
        a.name='Несохранённое после записи A';
      }
    }
    assert.deepEqual(h.durable().teams,[renamed,fresh]);
    assert.equal(h.durable().roadmaps[0].name,'A');

    // This catalogue edit is the latest operation, after A and the library were saved.
    h.applyTeamCatalog([renamed]);
    workspace.activeId=null;
    await h.act('undo');
    assert.equal(h.state().roadmaps[0],a);
    assert.equal(h.state().roadmaps[1],b);
    assert.equal(h.state().roadmaps[0].name,order[0]==='A'?'Несохранённое после записи A':'A');
    assert.deepEqual(h.state().teams,[renamed,fresh]);
    assert.equal(h.projectChanged('B'),true);
  }
});

test('Teams S04–S05: only the captured scope acknowledges, including write races and failures',async()=>{
  let writes=0,release,deny=true;
  const base=rawLibrary('A','B');
  const {working,h}=setup(base,async()=>{
    writes++;
    if(deny)throw Error('backup unavailable');
    if(writes===3)await new Promise(resolve=>{release=resolve;});
  });
  const [a,b]=working.roadmaps;
  const fresh=editCatalogTeam(null,'Черновик команды',[],uid);
  h.applyTeamCatalog([fresh]);
  a.name='Первый черновик A';
  b.name='Черновик B';
  h.refreshDirty();
  const initial=h.raw(),before=structuredClone(working);
  assert.equal(await h.saveScope(null),false);
  assert.equal(await h.saveScope('A'),false);
  assert.deepEqual(working,before);
  assert.equal(h.raw(),initial);
  deny=false;
  const pending=h.saveScope('A'),duplicate=h.saveScope('A');
  assert.equal(writes,3);
  assert.equal(await h.saveScope(null),false);
  a.name='Поздний черновик A';
  b.name='Поздний черновик B';
  h.applyTeamCatalog([{...fresh,name:'Поздняя команда'}]);
  release();
  assert.deepEqual(await Promise.all([pending,duplicate]),[true,true]);
  assert.equal(h.durable().roadmaps[0].name,'Первый черновик A');
  assert.equal(h.durable().roadmaps[1].name,'B');
  assert.equal(h.durable().teams,undefined);
  assert.equal(h.projectChanged('A'),true);
  assert.equal(h.projectChanged('B'),true);
  assert.equal(libraryHasUnsavedChanges(working,h.durable()),true);

  h.setRaw(h.raw()+' ');
  assert.equal(await h.saveScope(null),false);
  assert.equal(writes,3);
  h.setRaw(JSON.stringify(h.durable()));
  assert.equal(await h.saveScope(null),true);
  assert.deepEqual(h.durable().teams,working.teams);
  assert.equal(h.projectChanged('A'),true);
  assert.equal(h.projectChanged('B'),true);
});

test('import describes distinct project/library saves and each command leaves other drafts alone',async()=>{
  const base=rawLibrary('Existing'),backup=rawLibrary('Imported one','Imported two');
  backup.teams=[editCatalogTeam(null,'Команда из копии',[],uid)];
  const {working,h}=setup(base);
  working.roadmaps[0].name='Существующий черновик';
  const initial=h.raw();
  h.confirmImportText(JSON.stringify(backup));
  assert.match(h.draft().body,/без записи на диск/);
  assert.match(h.draft().body,/Сохранить проект/);
  assert.match(h.draft().body,/Сохранить библиотеку/);
  h.draft().apply();
  assert.match(h.notices.at(-1),/каждый проект из его вкладки/);
  assert.equal(h.raw(),initial);
  assert.equal(working.roadmaps.length,3);

  assert.equal(await h.saveScope(working.roadmaps[1].id),true);
  assert.deepEqual(h.durable().roadmaps.map(r=>r.name),['Existing','Imported one (импорт)']);
  assert.equal(h.durable().teams,undefined);
  assert.equal(await h.saveScope(null),true);
  assert.deepEqual(h.durable().roadmaps.map(r=>r.name),['Existing','Imported one (импорт)']);
  assert.equal(h.durable().teams[0].name,'Команда из копии');
});

test('discard A restores its durable body, preserves folder and catalogue, and rebases every B/C Undo snapshot',async()=>{
  const base=rawLibrary('A','B','C');
  base.folders=[{id:'old',name:'Old'}];
  base.roadmaps[0].folderId='old';
  const writes=[],{h,workspace}=setup(base,async text=>writes.push(text),false,async()=> 'discard');
  const A=()=>h.state().roadmaps[0],B=()=>h.state().roadmaps[1],C=()=>h.state().roadmaps[2];
  h.mutate(()=>{A().name='A draft';A().slots[0].unavailable.push({start:'2027-01-11',end:'2027-01-11'});});
  workspace.activeId='B';
  h.mutate(()=>{B().name='B draft';});
  h.mutate(()=>{
    A().folderId='new';
    h.state().folders=[{id:'new',name:'New folder'}];
    C().name='C draft';
  });
  const catalogue=[editCatalogTeam(null,'Catalog draft',[],uid)];
  h.applyTeamCatalog(catalogue);
  const raw=h.raw(),beforeB=B(),beforeC=C(),project=A();
  const expectedLive={...base.roadmaps[0],folderId:'new'};
  assert.equal(await h.closeProject('A'),true);
  assert.deepEqual(A(),expectedLive);
  assert.notEqual(A(),project);
  assert.strictEqual(B(),beforeB);
  assert.strictEqual(C(),beforeC);
  assert.deepEqual(h.state().teams,catalogue);
  assert.deepEqual(h.state().folders,[{id:'new',name:'New folder'}]);
  assert.deepEqual(workspace.openIds,['B','C']);
  assert.equal(h.history().length,3);
  assert.ok(h.history().filter(entry=>entry.state).every(entry=>entry.state.roadmaps[0].name==='A'));
  assert.equal(h.records.at(-1).write,false);
  h.syncWorkspace();
  assert.equal(h.records.at(-1).write,false);
  assert.equal(h.raw(),raw);
  assert.equal(writes.length,0);

  await h.act('undo');
  assert.deepEqual(h.state().teams,[]);
  assert.deepEqual(A(),expectedLive);
  await h.act('undo');
  assert.deepEqual(A(),base.roadmaps[0]);
  assert.equal(B().name,'B draft');
  assert.equal(C().name,'C');
  await h.act('undo');
  assert.deepEqual(A(),base.roadmaps[0]);
  assert.equal(B().name,'B');
  assert.equal(h.history().length,0);
  assert.equal(writes.length,0);
});

test('discard of never-saved C removes its project/Undo references and keeps B dirty',async()=>{
  const {h,workspace}=setup(rawLibrary('A','B'),async()=>assert.fail('unexpected write'),false,async()=> 'discard');
  const plan={...newRoadmap('C draft','2026-12-21'),id:'C'};
  h.mutate(()=>{h.state().roadmaps.push(plan);h.state().activeId=plan.id;});
  h.mutate(()=>{h.state().roadmaps[1].name='B draft';});
  const raw=h.raw();
  assert.equal(await h.closeProject('C'),true);
  assert.deepEqual(h.state().roadmaps.map(project=>project.id),['A','B']);
  assert.equal(h.state().roadmaps[1].name,'B draft');
  assert.equal(h.state().activeId,'B');
  assert.ok(!workspace.openIds.includes('C')&&!workspace.recentIds.includes('C')&&!Object.hasOwn(workspace.views,'C'));
  assert.ok(h.history().every(entry=>!entry.state.roadmaps.some(r=>r.id==='C')&&entry.origin!=='C'));
  assert.equal(h.history().length,1);
  await h.act('undo');
  assert.deepEqual(h.state().roadmaps.map(project=>project.name),['A','B']);
  assert.equal(h.raw(),raw);
});

test('discard restores the latest saved body even in older retained undo and does not remove a saved project',async()=>{
  const {h,workspace}=setup(rawLibrary('B'));
  h.mutate(()=>{h.state().roadmaps.push({...newRoadmap('A saved','2026-12-21'),id:'A'});h.state().activeId='A';});
  workspace.activeId='B';
  h.mutate(()=>{h.state().roadmaps[0].name='B draft';});
  assert.equal(await h.saveScope('A'),true);
  h.mutate(()=>{h.state().roadmaps.find(p=>p.id==='A').name='A draft';});
  const result=discardProjectDraft(h.state(),h.durable(),h.history(),'A');
  assert.equal(result.history.length,1);
  assert.deepEqual(result.history[0].state.roadmaps.map(p=>p.name),['B','A saved']);
  assert.equal(result.state.roadmaps.find(p=>p.id==='A').name,'A saved');
});

test('discard is refused for late edits, stale storage, or an active write; explicit Save and cancel still work',async()=>{
  let pick,writeAck,writes=0;
  const choose=()=>new Promise(resolve=>{pick=resolve;});
  const {h,workspace}=setup(rawLibrary('A','B'),async()=>{
    writes++;
    if(writes===1)await new Promise(resolve=>{writeAck=resolve;});
  },false,choose);
  h.mutate(()=>{h.state().roadmaps[0].name='A edit';h.state().roadmaps[1].name='B edit';});
  let pending=h.closeProject('A');h.state().roadmaps[0].name='A late';pick('discard');
  assert.equal(await pending,false);
  assert.equal(h.state().roadmaps[0].name,'A late');
  const raw=h.raw();
  pending=h.closeProject('A');h.setRaw(raw+' ');pick('discard');
  assert.equal(await pending,false);
  h.setRaw(raw);
  const a=h.saveScope('A');
  assert.equal(await h.closeProject('A'),false);
  assert.ok(workspace.openIds.includes('A'));
  writeAck();assert.equal(await a,true);
  assert.equal(h.durable().roadmaps[0].name,'A late');
  h.mutate(()=>{h.state().roadmaps[0].name='A new edit';});
  pending=h.closeProject('A');pick('cancel');
  assert.equal(await pending,false);
  pending=h.closeProject('A');pick('save');
  assert.equal(await pending,true);
  assert.deepEqual(workspace.openIds,['B']);
  assert.deepEqual(h.durable().roadmaps.map(p=>p.name),['A new edit','B']);
  assert.equal(h.state().roadmaps[1].name,'B edit');
  assert.equal(writes,2);
});

test('a folder-only library move leaves a tab clean for closing and remains dirty in the library',async()=>{
  const {h,workspace}=setup(rawLibrary('A','B'),async()=>assert.fail('unexpected write'),false,async()=>assert.fail('unexpected prompt'));
  h.mutate(()=>{h.state().folders=[{id:'folder',name:'Folder'}];h.state().roadmaps[0].folderId='folder';});
  assert.equal(await h.closeProject('A'),true);
  assert.ok(!workspace.openIds.includes('A'));
  assert.equal(h.state().roadmaps[0].folderId,'folder');
  assert.equal(libraryHasUnsavedChanges(h.state(),h.durable()),true);
});

test('discard A keeps an Undo for creating D from A plus the independent B edit',async()=>{
  const base=rawLibrary('A','B');
  const {h,workspace}=setup(base,async()=>assert.fail('unexpected write'),false,async()=> 'discard');
  h.mutate(()=>{h.state().roadmaps[0].name='A draft';});
  assert.equal(workspace.activeId,'A');
  h.mutate(()=>{
    h.state().roadmaps.push({...newRoadmap('D','2027-01-11'),id:'D'});
    h.state().activeId='D';
  });
  assert.equal(h.history().at(-1).origin,'A');
  workspace.activeId='B';
  h.mutate(()=>{h.state().roadmaps[1].name='B draft';});
  assert.equal(await h.closeProject('A'),true);
  assert.deepEqual(h.state().roadmaps.map(p=>p.name),['A','B draft','D']);
  assert.equal(h.history().length,2);
  await h.act('undo');
  assert.deepEqual(h.state().roadmaps.map(p=>p.name),['A','B','D']);
  await h.act('undo');
  assert.deepEqual(h.state().roadmaps.map(p=>p.name),['A','B']);
  assert.equal(h.history().length,0);
});

test('task form process checkbox Apply enables slots without creating work or touching disk',async()=>{
  const {h}=setup(rawLibrary('A'),async()=>assert.fail('unexpected write'));
  const raw=h.raw();
  await h.act('add-task');
  assert.match(h.draft().body,/name="planning-process" value="integration-testing"/);
  assert.match(h.draft().body,/name="planning-process" value="load-testing"/);
  h.draft().cancel();
  assert.equal(h.state().roadmaps[0].tasks.length,0);
  await h.act('add-task');
  const form=new Map([['name','Fixture task'],['color',COLORS[0]]]);
  form.getAll=()=>['integration-testing'];
  h.draft().apply(form);
  const [task]=h.state().roadmaps[0].tasks;
  assert.deepEqual(task.planningProcesses,['integration-testing']);
  assert.deepEqual(task.works,[]);
  assert.equal(h.raw(),raw);
});

test('empty team choice ignores hidden manual text; explicit manual text survives repeat',async()=>{
  const base=rawLibrary('A');base.teams=[editCatalogTeam(null,'Каталог',[{role:'qa',count:1}],uid)];
  const {working,h}=setup(base),project=working.roadmaps[0];
  await h.act('add-task');
  assert.match(h.draft().body,/data-placeholder="Выбрать команду"/);
  assert.doesNotMatch(h.draft().body,/<option[^>]*>Выбрать команду/);
  assert.match(h.draft().body,/id="manual-team-field" inert/);
  h.draft().apply(new Map([['name','Без команды'],['team-choice',''],['team','Скрыто'],['color',COLORS[0]]]));
  assert.equal(project.tasks.at(-1).team,'');assert.equal(project.tasks.at(-1).projectTeamId,undefined);
  await h.act('add-task');
  h.draft().repeat(new Map([['name','Своя'],['team-choice','manual'],['team','Своя команда'],['color',COLORS[0]]]));
  assert.equal(project.tasks.at(-1).team,'Своя команда');
  assert.match(h.draft().body,/value="manual" selected/);
  assert.match(h.draft().body,/id="manual-team-field" data-open/);
});
test('repeat creation requires a color and carries only team identity and color through two saves',async()=>{
  const base=rawLibrary('A','B');
  const team=editCatalogTeam(null,'Команда',[{role:'qa',count:1}],uid);
  base.teams=[team];
  const {working,h}=setup(base);
  const [a,b]=working.roadmaps;
  b.name='Соседний черновик';
  const originalCount=a.tasks.length;
  await h.act('add-task');
  const draft=h.draft();
  assert.throws(()=>draft.repeat(new Map([['name','']])),/Введите название/);
  assert.equal(h.draft(),draft);
  assert.equal(a.tasks.length,originalCount);
  draft.repeat(new Map([
    ['name','Первая'],['team-choice','catalog:'+team.id],['color',COLORS[1]],['priority','high'],
    ['start','2027-01-11'],['end','2027-01-12'],['release','2027-01-13'],
  ]));
  const first=a.tasks.at(-1);
  assert.equal(first.priority,'high');
  assert.match(h.draft().body,/<option value="medium" selected>Средний/);
  assert.equal(h.repeatFocused(),true);
  assert.match(h.draft().body,new RegExp('project:'+first.projectTeamId+'" selected'));
  h.draft().repeat(new Map([['name','Вторая'],['team-choice','project:'+first.projectTeamId],['color',COLORS[1]]]));
  const second=a.tasks.at(-1);
  assert.equal(second.projectTeamId,first.projectTeamId);
  assert.equal(second.color,first.color);
  assert.deepEqual([second.start,second.end,second.release,second.estimate,second.works,second.planningProcesses,second.priority],
    [null,null,null,null,[],undefined,undefined]);
  h.draft().cancel();
  assert.equal(a.tasks.length,originalCount+2);
  assert.equal(h.history().length,2);
  assert.equal(b.name,'Соседний черновик');
  assert.deepEqual(h.durable(),base);
});

test('Apply normalizes only the edited task end and Undo restores the original project',async()=>{
  const {h}=setup(rawLibrary('A','B'),async()=>assert.fail('unexpected write'));
  const before=structuredClone(h.state()),disk=h.raw();
  await h.act('add-task');
  h.draft().apply(new Map([['name','Синтетика'],['color',COLORS[0]],['end','2027-02-21'],['release','2027-02-21']]));
  const [created]=h.state().roadmaps[0].tasks;
  assert.equal(created.end,'2027-02-24');
  assert.equal(created.release,'2027-02-21');
  assert.equal(h.history().length,1);
  await h.act('undo');
  assert.deepEqual(h.state(),before);
  assert.equal(h.raw(),disk);
});

test('resource warning after overlap does not persist and real Undo restores the previous schedule',async()=>{
  const {firstResourceConflict,moveScheduledWork}=await import('../src/model.js');
  const base=rawLibrary('A','B'),r=base.roadmaps[0],slotId=r.slots[0].id;
  const task=(id,start,end)=>({id,name:id,team:'Team',start:null,end:null,color:COLORS[0],works:[
    {id:id+'-work',name:id+' work',slotId,start,end,scheduleMode:'fixed'}]});
  r.tasks=[task('first','2027-02-17','2027-02-18'),task('second','2027-02-19','2027-02-20')];
  const {h}=setup(base,async()=>assert.fail('unexpected save'));
  const current=h.state().roadmaps[0],t=current.tasks[0],w=t.works[0],disk=h.raw();
  assert.equal(firstResourceConflict(current,t,w),null);
  h.mutate(()=>Object.assign(w,moveScheduledWork(current,w,2,'end','team')));
  assert.equal(firstResourceConflict(current,t,w).taskId,'second');
  await h.act('undo');
  assert.deepEqual(h.state(),base);
  const restored=h.state().roadmaps[0],first=restored.tasks[0];
  assert.equal(firstResourceConflict(restored,first,first.works[0]),null);
  assert.equal(h.raw(),disk);
});

test('work editor cancellation keeps typed input; confirmed deletion changes only A, one Undo restores it',async()=>{
  const base=rawLibrary('A','B'),a=base.roadmaps[0],slotId=a.slots[0].id;
  const make=(id,end)=>({id,name:'Одинаковое имя',slotId,scheduleMode:'fixed',start:'2026-12-21',end});
  a.tasks.push({id:'task',name:'План',team:'',start:'2026-12-18',end:'2026-12-22',release:'2026-12-31',
    estimate:{start:'2026-12-21',end:'2026-12-24'},color:COLORS[0],works:[make('remove','2026-12-30'),make('keep','2026-12-23')]});
  const {h,workspace}=setup(base),r=h.state().roadmaps[0],task=r.tasks[0],raw=h.raw();
  const confirm={open:false,showModal(){this.open=true;},close(){this.open=false;},querySelector:q=>buttons[q]};
  const buttons={'[data-keep-work]':{focus(){}},'[data-confirm-delete]':{}};
  const form={elements:{slotId:{value:slotId},customSlot:{},name:{value:'Неприменённое имя'}},addEventListener(){}};
  const simple={querySelectorAll:()=>[]},editor={open:true,close(){this.open=false;}},trigger={focus(){}};
  const nodes={'#editor':editor,'#editor form':form,'#delete-work':trigger,'#delete-work-confirm':confirm,'#work-preview':{},'#work-conflict':{}};
  let footer;const scope={predecessorChoices,taskTeamName,workspace,roadmap:()=>r,projectTeamForTask:()=>null,previewProjectTeamComposition:()=>null,uid,slotLabels:()=>new Map(),teamWorkSlots:()=>r.slots,
    dialog:(_title,_body,_apply,extra)=>{footer=extra;},esc:String,input:()=>'',singleDate:()=>'',datePair:()=>'',
    $:q=>nodes[q]??simple,dateFormData:()=>new Map([['slotId',slotId],['start','2026-12-21'],['end','2026-12-30']]),
    editedWorkRange,boundsLabel:()=>'Даты',resourceWarning:()=>'Пересечение загрузки',mutate:h.mutate,
    captureWorkRows:()=>()=>{},motion:{play(){}},requestAnimationFrame:()=>{}};
  const open=new Function(...Object.keys(scope),source('function predecessorField(','function availabilityTeam(')+'return workForm;')(...Object.values(scope));
  open(task);assert.equal(footer,'');
  open(task,task.works[0]);assert.match(footer,/Удалить работу «Одинаковое имя»/);
  assert.match(nodes['#work-preview'].textContent,/Даты/);assert.equal(nodes['#work-conflict'].textContent,'Пересечение загрузки');
  trigger.onclick();buttons['[data-keep-work]'].onclick();
  trigger.onclick();confirm.oncancel({preventDefault(){},stopPropagation(){}});
  assert.equal(editor.open,true);assert.equal(h.history().length,0);assert.equal(form.elements.name.value,'Неприменённое имя');
  assert.equal(taskRange(task).end,'2026-12-30');
  trigger.onclick();buttons['[data-confirm-delete]'].onclick();
  assert.equal(editor.open,false);assert.equal(h.history().length,1);assert.equal(h.raw(),raw);
  const expected=structuredClone(base);expected.roadmaps[0].tasks[0].works.shift();
  assert.deepEqual(h.state(),expected);assert.equal(taskRange(task).end,'2026-12-23');
  await h.act('undo');assert.deepEqual(h.state(),base);assert.equal(h.raw(),raw);
});

test('archive confirmation, scoped Save, cold read and Undo preserve another project draft',async()=>{
  const base=rawLibrary('A','B'),a=base.roadmaps[0];
  const sample={name:'Задача',team:'A',start:null,end:null,works:[],color:COLORS[0]};
  a.tasks=[{...sample,id:'first'},{...sample,id:'second',afterTaskId:'first'}];
  const {h,working}=setup(base);
  working.roadmaps[1].name='B unsaved';
  h.act('edit-task','first');h.openArchive();h.keepArchive();
  assert.ok(h.draft());assert.equal(h.history().length,0);assert.deepEqual(working.roadmaps[0],a);
  h.openArchive();h.confirmArchive();assert.equal(h.history().length,1);
  assert.equal(working.roadmaps[0].tasks.length,1);assert.equal(working.roadmaps[0].tasks[0].afterTaskId,undefined);
  assert.equal(working.roadmaps[0].backlog[0].id,'first');assert.deepEqual(JSON.parse(h.raw()),base);
  await h.act('save');const reopened=parse(h.raw());
  assert.equal(reopened.roadmaps[0].backlog[0].id,'first');assert.equal(reopened.roadmaps[1].name,'B');
  await h.act('undo');assert.deepEqual(h.state().roadmaps[0],a);assert.equal(h.state().roadmaps[1].name,'B unsaved');
});

test('explicit save-all on quit commits catalogue and all project drafts in one write',async()=>{
  const writes=[];
  const {working,h}=setup(rawLibrary('A','B'),async text=>writes.push(parse(text)));
  working.roadmaps[0].name='Редактирование A';
  working.roadmaps[1].name='Редактирование B';
  h.applyTeamCatalog([editCatalogTeam(null,'Тестовая команда',[{role:'qa',count:1}],uid)]);
  assert.equal(await h.saveScope(null,{all:true}),true);
  assert.equal(writes.length,1);
  assert.deepEqual(writes[0].roadmaps.map(project=>project.name),['Редактирование A','Редактирование B']);
  assert.deepEqual(writes[0].teams,working.teams);
  assert.equal(h.dirty(),false);
});

test('completion, duplicating a saved roadmap and scoped save use independent drafts',async()=>{
  const base=rawLibrary('A','B'),writes=[];
  const project=base.roadmaps[0];
  const first={id:uid(),name:'Первая',team:'',start:'2026-12-21',end:'2026-12-22',color:COLORS[0],works:[]};
  const second={...first,id:uid(),name:'Вторая',afterTaskId:first.id};
  project.tasks=[first,second];
  const {h,workspace}=setup(base,async text=>writes.push(text));
  const form=new Map(Object.entries({...first,completed:'on'}));
  await h.act('edit-task',first.id);
  assert.match(h.draft().body,/name="completed"/);
  h.draft().cancel();
  assert.equal(h.state().roadmaps[0].tasks[0].completed,undefined);
  await h.act('edit-task',first.id);
  h.draft().apply(form);
  assert.equal(h.state().roadmaps[0].tasks[0].completed,true);
  await h.act('undo');
  assert.equal(h.state().roadmaps[0].tasks[0].completed,undefined);
  await h.act('edit-task',first.id);
  h.draft().apply(form);
  await h.act('save');
  assert.equal(parse(writes[0]).roadmaps[0].tasks[0].completed,true);
  form.delete('completed');
  await h.act('edit-task',first.id);
  h.draft().apply(form);
  h.state().roadmaps[1].name='Другой проект с правками';
  workspace.activeId=null;
  h.duplicateProjectForm('A');
  h.draft().cancel();
  assert.equal(h.state().roadmaps.length,2);
  h.duplicateProjectForm('A');
  h.draft().apply(new Map([['name','Другой сценарий']]));
  const copy=h.state().roadmaps[2];
  assert.equal(workspace.activeId,copy.id);
  assert.equal(copy.tasks[0].completed,true);
  assert.equal(copy.tasks[1].afterTaskId,copy.tasks[0].id);
  assert.notEqual(copy.tasks[0].id,first.id);
  assert.equal(writes.length,1);
  await h.act('save');
  const reopened=parse(writes[1]);
  assert.equal(reopened.roadmaps.length,3);
  assert.equal(reopened.roadmaps[0].tasks[0].completed,true);
  assert.equal(h.state().roadmaps[0].tasks[0].completed,undefined);
  assert.equal(reopened.roadmaps[1].name,'B');
  assert.equal(h.state().roadmaps[1].name,'Другой проект с правками');
});

test('dependency routing stays short through intervening bars and enters at the side center',()=>{
  const route=new Function(source('function dependencyRoute(', 'function dependencyPath(')+';return dependencyRoute;')();
  const bar=(left,right,top)=>({left,right,top,bottom:top+30});
  const direct=route(bar(24,70,10),bar(120,180,210),250);
  assert.deepEqual(direct,[[66,40],[66,225],[120,225]]);
  assert.ok(direct[1][1]>100&&direct[0][1]<100);
  const tight=route(bar(24,70,110),bar(70,132,10),250);
  assert.deepEqual(tight,[[62,110],[62,25],[70,25]]);
  const overlap=route(bar(60,125,10),bar(84,150,90),250);
  assert.equal(overlap.length,5);
  assert.deepEqual(overlap.at(-1),[84,105]);
  assert.ok(overlap.at(-2)[0]<=76);
  const atOrigin=route(bar(10,36,110),bar(0,55,10),250);
  assert.deepEqual(atOrigin.at(-1),[55,25]);
  assert.ok(atOrigin.at(-2)[0]>=63);
  const atEnd=route(bar(245,248,110),bar(190,250,10),250);
  assert.deepEqual(atEnd.at(-1),[190,25]);
  assert.ok(atEnd.at(-2)[0]<=182);
});

test('work dependency is scoped to the saved plan and one Undo restores its dates and link',async()=>{
  const base=rawLibrary('A','B'),project=base.roadmaps[0];
  const common={start:null,end:null,color:COLORS[0]};
  project.tasks=[
    {...common,id:'source',name:'Опросы',team:'Исследования',works:[]},
    {...common,id:'target',name:'Запуск',team:'Платформа',works:[
      {id:'work',name:'ИТ',slotId:project.slots[0].id,scheduleMode:'fixed',start:'2026-12-10',end:'2026-12-12'}]}
  ];
  const {h,working}=setup(base);
  const current=working.roadmaps[0];
  working.roadmaps[1].name='Другой черновик';
  h.mutate(()=>{current.tasks[1].works[0].afterTaskId='source';},null,current);
  assert.deepEqual(JSON.parse(h.raw()),base);
  await h.act('save');
  const reopened=parse(h.raw());
  assert.deepEqual(reopened.roadmaps[0].tasks[1].works[0],{...project.tasks[1].works[0],afterTaskId:'source'});
  assert.equal(reopened.roadmaps[1].name,'B');
  await h.act('undo');
  assert.deepEqual(h.state().roadmaps[0],project);
  assert.equal(h.state().roadmaps[1].name,'Другой черновик');
});

test('Automatic task color is persisted and inherited on repeat',async()=>{
  const {h}=setup(rawLibrary('A','B'),async()=>assert.fail('unexpected write'));
  await h.act('add-task');
  h.draft().repeat(new Map([['name','Auto']]));
  const r=h.state().roadmaps[0],color=r.tasks.at(-1).color;
  assert.ok(COLORS.includes(color));
  h.draft().apply(new Map([['name','Same']]));
  assert.equal(r.tasks.at(-1).color,color);
  assert.equal(parse(JSON.stringify(h.state())).roadmaps[0].tasks.at(-1).color,color);
});
