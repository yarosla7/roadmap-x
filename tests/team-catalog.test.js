import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {
  VERSION,STORAGE_KEY,applicableUnavailable,createWorkingWork,emptyLibrary,filteredRows,load,newRoadmap,parse,
  recalculateState,slotLabels,taskTeamFilterKey,taskTeamName,taskTeamScope,teamChoices,textKey,uid,validate
} from '../src/model.js';
import {appendImportedLibrary,copyRoadmap,editCatalogTeam,selectProjectTeam,previewProjectTeamComposition,teamWorkSlots} from '../src/teams.js';
import {competenceDisplayLabels,planningProcessRole} from '../src/competence-labels.js';
import {projectExcelSnapshot} from '../src/excel-snapshot.js';
import {buildRoadmapXlsx} from '../src/excel-export.js';

const makeTeam=()=>editCatalogTeam(null,'Платформа',[
  {role:'backend',count:2},{role:'integration-testing',count:1},
  {groupId:uid(),label:'Бэк',count:1}
],uid);
const makeTask=(team,properties={})=>({id:uid(),name:'Выпуск',team:team?.name??'Платформа',
  ...(team?{projectTeamId:team.id}:{}),start:null,end:null,release:'2027-03-11',
  estimate:{start:'2027-03-01',end:'2027-03-02'},color:'#b5a1d8',works:[],...properties});
const makeWork=(project,task,slotId)=>createWorkingWork(project,
  {name:'Работа',slotId,requestedStart:'2027-03-01',durationDays:3},taskTeamScope(task));
const catalogState=(...projects)=>({...emptyLibrary(),activeId:projects[0]?.id??null,roadmaps:projects});
const role=(snapshot,key,ordinal=1)=>snapshot.positions.find(p=>p.systemCompetence?.role===key&&p.ordinal===ordinal);
const xlsxOptions={exportedAt:new Date('2026-11-29T11:00:00Z')};

test('S06: v5 cold load with a manual namesake and existing time off does not link or rewrite',()=>{
  const project=newRoadmap('Исходный план','2027-02-22');
  const task=makeTask(null),manual=project.slots.find(slot=>slot.name==='Бэк');
  project.teamNames=[task.team];
  manual.unavailable=[{start:'2027-03-01',end:'2027-03-01',teamKey:'платформа'}];
  task.works=[makeWork(project,task,manual.id)];
  project.tasks.push(task);
  const v5={...catalogState(project),schemaVersion:5};
  const raw=JSON.stringify(v5),storage={getItem:key=>key==='rmx.roadmaps.v5'?raw:null};
  const loaded=load(storage);
  assert.equal(loaded.schemaVersion,VERSION);
  assert.deepEqual(loaded.roadmaps,[project]);
  assert.equal(storage.getItem(STORAGE_KEY),null);
  assert.equal(storage.getItem('rmx.roadmaps.v5'),raw);
  const older=structuredClone(loaded.roadmaps[0]);
  const accepted=selectProjectTeam(loaded.roadmaps[0],makeTeam(),uid);
  assert.equal(taskTeamName(loaded.roadmaps[0],task),older.tasks[0].team);
  assert.equal(loaded.roadmaps[0].tasks[0].projectTeamId,undefined);
  assert.deepEqual(loaded.roadmaps[0].tasks,older.tasks);
  assert.deepEqual(teamWorkSlots(loaded.roadmaps[0],task),older.slots.filter(slot=>!planningProcessRole(slot)));
  assert.ok(!teamWorkSlots(loaded.roadmaps[0],task).some(slot=>slot.id===role(accepted,'backend').slotId));
});

test('S07/S09: explicit adoption preserves position and slot IDs, with inactive history selectable only on its work',()=>{
  const project=newRoadmap('Личный кабинет','2027-02-22'),catalog=makeTeam();
  const snapshot=selectProjectTeam(project,catalog,uid);
  const task=makeTask(snapshot);
  project.tasks.push(task);
  assert.deepEqual(task.works,[]);
  assert.deepEqual(teamWorkSlots(project,task).map(slot=>slot.id),snapshot.positions.filter(p=>!planningProcessRole(p)).map(p=>p.slotId));
  const one=role(snapshot,'backend',1),two=role(snapshot,'backend',2);
  task.works=[makeWork(project,task,one.slotId)];
  const before=structuredClone(project),beforeTask=structuredClone(task);
  const updated=editCatalogTeam(catalog,'Платформа · новая',[
    {role:'backend',count:2,ordinals:[2]},
  ],uid);
  assert.equal(role(updated,'backend',2).id,two.id);
  assert.equal(role(updated,'backend',1).active,false);
  assert.equal(role(updated,'backend',3).active,true);
  assert.deepEqual(project,before);
  assert.equal(selectProjectTeam(project,updated,uid),snapshot);
  assert.equal(snapshot.id,before.projectTeams[0].id);
  assert.equal(role(snapshot,'backend',2).slotId,two.slotId);
  assert.equal(role(snapshot,'backend',1).slotId,one.slotId);
  assert.deepEqual(task,beforeTask);
  assert.equal(taskTeamName(project,task),'Платформа · новая');
  assert.equal(slotLabels(project).get(two.slotId),'Backend 2');
  assert.equal(slotLabels(project).get(role(snapshot,'backend',3).slotId),'Backend 3');
  assert.equal(slotLabels(project).get(snapshot.positions.find(p=>p.customGroupId).slotId),'Бэк');
  assert.deepEqual(teamWorkSlots(project,task).map(slot=>slot.id),[two.slotId,role(snapshot,'backend',3).slotId]);
  assert.ok(teamWorkSlots(project,task,task.works[0]).some(slot=>slot.id===one.slotId));
  const empty=selectProjectTeam(project,editCatalogTeam(null,'Пустая команда',[],uid),uid);
  assert.deepEqual(teamWorkSlots(project,makeTask(empty)),[]);
  const reopened=parse(JSON.stringify(catalogState(project)));
  assert.deepEqual(reopened.roadmaps[0],project); // No catalogue at all.
  assert.deepEqual(filteredRows(project,{slotFilters:[two.slotId],teamFilters:[taskTeamFilterKey(task)]}),[]);
  assert.equal(filteredRows(project,{slotFilters:[one.slotId],teamFilters:[taskTeamFilterKey(task)]}).length,2);
  assert.deepEqual(filteredRows(project,{teamFilters:['платформа']}),[]);
});

test('S08/S10: project and slot ID scope across JSON copies, availability, filter and weekly Excel',async()=>{
  const a=newRoadmap('График A','2027-02-22'),b=newRoadmap('График B','2027-02-22'),catalog=makeTeam();
  const state={...catalogState(a,b),teams:[catalog]};
  const link=(project)=>{
    const snapshot=selectProjectTeam(project,catalog,uid),task=makeTask(snapshot);
    for(const ordinal of [1,2])task.works.push(makeWork(project,task,role(snapshot,'backend',ordinal).slotId));
    project.tasks.push(task);
    return {snapshot,task};
  };
  const A=link(a),B=link(b);
  const positionA=role(A.snapshot,'backend',2),positionB=role(B.snapshot,'backend',2);
  assert.notEqual(A.snapshot.id,B.snapshot.id);
  assert.notEqual(positionA.slotId,positionB.slotId);
  a.slots.find(slot=>slot.id===positionA.slotId).unavailable.push({
    start:'2027-03-01',end:'2027-03-02',projectTeamId:A.snapshot.id
  });
  A.snapshot.name='Переименование в снимке';
  recalculateState(state);
  assert.deepEqual(A.task.works.map(w=>w.end),['2027-03-03','2027-03-05']);
  assert.deepEqual(B.task.works.map(w=>w.end),['2027-03-03','2027-03-03']);
  assert.deepEqual(applicableUnavailable(a,positionA.slotId,'платформа'),[]);
  assert.deepEqual(applicableUnavailable(b,positionB.slotId,taskTeamScope(B.task)),[]);
  assert.deepEqual(parse(JSON.stringify(state)),state);

  const sourceBefore=structuredClone(state);
  const copy=structuredClone(state);
  appendImportedLibrary(copy,state,uid);
  validate(copy);
  const imported=copy.roadmaps[2],importedTeam=imported.projectTeams[0],importedRole=role(importedTeam,'backend',2);
  assert.notEqual(importedRole.slotId,positionA.slotId);
  assert.notEqual(importedTeam.id,A.snapshot.id);
  assert.notEqual(copy.teams[1].id,catalog.id);
  assert.equal(copy.teams[1].name,catalog.name);
  assert.equal(importedTeam.catalogTeamId,copy.teams[1].id);
  assert.equal(importedRole.id,role(copy.teams[1],'backend',2).id);
  assert.equal(imported.tasks[0].works[1].slotId,importedRole.slotId);
  assert.equal(imported.tasks[0].works[1].end,'2027-03-05');
  assert.equal(imported.tasks[0].projectTeamId,importedTeam.id);
  assert.deepEqual(applicableUnavailable(imported,importedRole.slotId,taskTeamScope(imported.tasks[0])),[
    {start:'2027-03-01',end:'2027-03-02',projectTeamId:importedTeam.id}
  ]);

  const projection=projectExcelSnapshot(a,xlsxOptions);
  assert.equal(projection.tasks[0].team,A.snapshot.name);
  const liveLabels=slotLabels(a);
  assert.deepEqual(projection.tasks[0].rows.map(row=>row.competence),A.task.works.map(work=>liveLabels.get(work.slotId)));
  assert.deepEqual(projection.tasks[0].rows.map(row=>row.vacations),[[],[{start:'2027-03-01',end:'2027-03-02'}]]);
  assert.ok(projectExcelSnapshot(b,xlsxOptions).tasks[0].rows.every(row=>!row.vacations.length));
  assert.equal(projection.tasks[0].release,A.task.release);
  assert.equal((await buildRoadmapXlsx(a,xlsxOptions)).sheetCount,1);
  assert.deepEqual(state,sourceBefore);
});

test('S08/S09: an imported detached snapshot stays detached; invalid ownership fails before mutation',()=>{
  const project=newRoadmap('Самодостаточный план','2027-02-22');
  const catalog=makeTeam(),snapshot=selectProjectTeam(project,catalog,uid),task=makeTask(snapshot);
  task.works.push(makeWork(project,task,role(snapshot,'backend').slotId));
  project.tasks.push(task);
  const state=catalogState(project);
  const imported=catalogState();
  appendImportedLibrary(imported,state,uid);
  assert.equal(imported.teams,undefined);
  const accepted=imported.roadmaps[0].projectTeams[0];
  assert.notEqual(accepted.catalogTeamId,catalog.id);
  assert.deepEqual(parse(JSON.stringify(imported)),imported);
  const corrupt=structuredClone(imported);
  corrupt.roadmaps[0].tasks[0].works[0].slotId=corrupt.roadmaps[0].slots[0].id;
  assert.throws(()=>parse(JSON.stringify(corrupt)),/не принадлежит/);
});

test('team filter keeps stable IDs and identical labels for manual namesakes, snapshots and no team',()=>{
  const code=readFileSync(new URL('../src/app.js',import.meta.url),'utf8');
  const helpers=code.slice(code.indexOf('function filterTeamChoices('),code.indexOf('function paletteField('));
  const {filterTeamChoices,pruneTeamFilters}=new Function('teamChoices','taskTeamFilterKey','textKey',
    helpers+'\nreturn {filterTeamChoices,pruneTeamFilters};')(teamChoices,taskTeamFilterKey,textKey);
  const project={teamNames:['Платформа','Сервисы'],tasks:[],projectTeams:[
    {id:'one',name:'ПЛАТФОРМА'},{id:'two',name:'Платформа'},{id:'three',name:'Приложение'}
  ]};
  assert.deepEqual(filterTeamChoices(project),[
    {key:'платформа',name:'Платформа · вручную'},{key:'сервисы',name:'Сервисы'},
    {key:'@TEAM:one',name:'ПЛАТФОРМА · состав 1'},{key:'@TEAM:two',name:'Платформа · состав 2'},
    {key:'@TEAM:three',name:'Приложение'}
  ]);
  project.projectTeams[1].catalogTeamId='saved';
  const renamed=filterTeamChoices(project,new Map([['saved',{name:'Обновлённая команда'}]]));
  assert.deepEqual(renamed.find(x=>x.key==='@TEAM:two'),{key:'@TEAM:two',name:'Обновлённая команда'});
  assert.equal(project.projectTeams[1].name,'Платформа');
  assert.deepEqual(pruneTeamFilters(project,['@TEAM:two','','платформа','@TEAM:deleted','удалена']),
    ['@TEAM:two','','платформа']);
});

test('custom positions 2 and 3 keep their ordinals after excluding 1 in the UI filter and Excel',()=>{
  const label='QA команды',groupId=uid();
  const draft=editCatalogTeam(null,'Команда автора',[{groupId,label,count:2}],uid);
  const reduced=editCatalogTeam(draft,draft.name,[{groupId,label,count:1,ordinals:[2]}],uid);
  const r=newRoadmap('План тестирования','2027-02-22'),team=selectProjectTeam(r,reduced,uid);
  const task=makeTask(team),slotId=team.positions[0].slotId;
  const firstWork=makeWork(r,task,slotId);
  task.works.push(firstWork);
  r.tasks.push(task);
  assert.equal(slotLabels(r).get(slotId),`${label} (слот 2)`);

  const reviewed=editCatalogTeam(reduced,draft.name,[{groupId,label,count:2,ordinals:[2]}],uid);
  assert.deepEqual(reviewed.positions.map(p=>[p.ordinal,p.active]),[[1,false],[2,true],[3,true]]);
  assert.equal(reviewed.positions[1].id,draft.positions[1].id);
  const baseLabels=competenceDisplayLabels(reviewed.positions,{numberAll:true});
  assert.equal(selectProjectTeam(r,reviewed,uid),team);
  assert.equal(team.positions[0].slotId,slotId);
  task.works.push(makeWork(r,task,team.positions[1].slotId));
  const reopened=parse(JSON.stringify(catalogState(r))).roadmaps[0];
  assert.deepEqual(reopened.tasks[0].works[0],firstWork);
  const positions=reopened.projectTeams[0].positions,labels=slotLabels(reopened);
  assert.deepEqual(positions.map(p=>p.name),[label,label]);
  const expected=[`${label} (слот 2)`,`${label} (слот 3)`];
  assert.deepEqual(positions.map(p=>labels.get(p.slotId)),expected);
  assert.deepEqual(positions.map(p=>baseLabels.get(p.id)),expected);
  const visible=filteredRows(reopened,{teamFilters:[taskTeamFilterKey(task)],slotFilters:[positions[1].slotId]});
  assert.equal(visible.length,2);
  assert.equal(labels.get(visible[1].work.slotId),expected[1]);
  const workbook=projectExcelSnapshot(reopened,xlsxOptions);
  assert.deepEqual(workbook.tasks[0].rows.map(row=>row.competence),expected);
});

test('catalog color save, live Auto, orphan fallback, independent drafts and backup restore',async()=>{
  const {TEAM_ACCENTS}=await import('../src/teams.js');
  const {scopedSaveSnapshot}=await import('../src/project-actions.js');
  const app=readFileSync(new URL('../src/app.js',import.meta.url),'utf8');
  const resolve=new Function('TEAM_ACCENTS','taskTeamFilterKey',app.slice(app.indexOf('function teamBarColor('),app.indexOf('function chartRow('))+'return teamBarColor')(TEAM_ACCENTS,taskTeamFilterKey);
  const a=newRoadmap('A','2027-03-01'),b=newRoadmap('B','2027-03-01');
  const team=editCatalogTeam(null,'Одна команда',[{role:'backend',count:1}],uid,'#123456');
  const snapshot=selectProjectTeam(a,team,uid),task=makeTask(snapshot);
  a.tasks.push(task);task.works.push(makeWork(a,task,snapshot.positions[0].slotId));
  const saved=validate({...catalogState(a,b),teams:[team]});
  const draft=structuredClone(saved);
  draft.roadmaps[1].name='B draft';
  draft.teams[0].color='#765432';
  const after=scopedSaveSnapshot(draft,saved,null);
  assert.deepEqual(after.roadmaps,saved.roadmaps);
  assert.equal(draft.roadmaps[1].name,'B draft');
  const byId=item=>new Map([[item.id,item]]);
  assert.equal(resolve(a,task,byId(draft.teams[0])),'#765432');
  assert.equal(resolve(a,task,byId(after.teams[0])),'#765432');
  const automatic=editCatalogTeam(team,team.name,[{role:'backend',count:1}],uid,null);
  assert.ok(!Object.hasOwn(automatic,'color'));
  assert.ok(TEAM_ACCENTS.some(([value])=>value===resolve(a,task,byId(automatic))));
  assert.equal(resolve(a,task,byId({...team,id:uid()})),'#123456');
  assert.equal(resolve(a,task,new Map()),'#123456');
  const restored=parse(JSON.stringify(after));
  assert.equal(restored.teams[0].color,'#765432');
  assert.equal(restored.roadmaps[0].projectTeams[0].color,'#123456');
  const merged=emptyLibrary();appendImportedLibrary(merged,restored,uid);validate(merged);
  assert.equal(merged.teams[0].color,'#765432');
  assert.equal(merged.roadmaps[0].projectTeams[0].catalogTeamId,merged.teams[0].id);
  assert.equal(merged.roadmaps[0].projectTeams[0].color,'#123456');
  selectProjectTeam(a,automatic,uid);
  assert.ok(!Object.hasOwn(snapshot,'color'));
  for(const entry of [restored.teams[0],restored.roadmaps[0].projectTeams[0]]){
    const original=entry.color;
    for(const invalid of ['red','',123,'#123456;background:red',null]){
      entry.color=invalid;assert.throws(()=>validate(restored),/цвет команды/);
    }
    entry.color=original;
  }
});

test('team editor stages radio selection until submit, reopens saved shade and supports Auto',async()=>{
  const {TEAM_ACCENTS}=await import('../src/teams.js');
  const app=readFileSync(new URL('../src/app.js',import.meta.url),'utf8');
  const run=new Function('TEAM_ACCENTS','editCatalogTeam','uid','state',`
    const esc=String,loadError=false,busy=()=>false,teamCatalogRoles=()=>[],competenceDisplayLabels=()=>new Map();
    const input=()=>'<input name="name">',$=()=>({}),applyTeamCatalog=teams=>state.teams=teams;
    let pending;const dialog=(title,html,apply)=>pending={html,apply};
    ${app.slice(app.indexOf('function teamDisplayColor('),app.indexOf('function folderForm('))}
    return team=>{teamEditor(team);return pending};
  `);
  const state={teams:[]},open=run(TEAM_ACCENTS,editCatalogTeam,uid,state);
  const fields=color=>new Map([['name','Пример'],['teamColor',color]]);
  const empty=open(null);assert.match(empty.html,/value="" checked/);
  const chosen=TEAM_ACCENTS[3][0];empty.apply(fields(chosen));
  assert.equal(state.teams[0].color,chosen);
  const edit=open(state.teams[0]);assert.ok(edit.html.includes('value="'+chosen+'" checked'));
  // Cancel drops the dialog callback, just as dismissing the modal does.
  const snapshot=structuredClone(state);open(state.teams[0]);assert.deepEqual(state,snapshot);
  open(state.teams[0]).apply(fields(''));assert.ok(!Object.hasOwn(state.teams[0],'color'));
  assert.match(open(state.teams[0]).html,/value="" checked/);
});

test('updated catalog offers new slots to existing and new tasks without rewriting historical work',()=>{
  const project=newRoadmap('Synthetic team sync','2027-03-01');
  const before=editCatalogTeam(null,'Synthetic team',[{role:'backend',count:2}],uid);
  const local=selectProjectTeam(project,before,uid);
  const backend1=role(local,'backend'),backend2=role(local,'backend',2);
  const existing=makeTask(local),newTask=makeTask(local);
  const historical=makeWork(project,existing,backend2.slotId);
  existing.works.push(historical);
  project.tasks.push(existing,newTask);
  const original=structuredClone(project);

  const revised=editCatalogTeam(before,before.name,[{role:'backend',count:1},{role:'qa',count:1}],uid);
  const preview=previewProjectTeamComposition(project,local,revised,uid);
  assert.deepEqual(project,original);
  assert.equal(preview.slots.length,1);
  const qa=role(preview.team,'qa');
  for(const task of project.tasks){
    assert.deepEqual(teamWorkSlots(preview.project,task).map(slot=>slot.id),[backend1.slotId,qa.slotId]);
  }
  assert.ok(teamWorkSlots(preview.project,existing,historical).some(slot=>slot.id===backend2.slotId));
  assert.equal(previewProjectTeamComposition(project,local,undefined,uid),null);
  const library={schemaVersion:VERSION,activeId:project.id,roadmaps:[preview.project],teams:[revised]};
  const reopened=parse(JSON.stringify(library)).roadmaps[0];
  assert.deepEqual(reopened.tasks[0].works[0],historical);
  assert.equal(previewProjectTeamComposition(reopened,reopened.projectTeams[0],revised,uid),null);
});

test('scenario copy keeps catalog provenance and remaps all local links independently',()=>{
  const project=newRoadmap('Основной план','2027-03-01'),catalog=makeTeam();
  const team=selectProjectTeam(project,catalog,uid);
  const position=role(team,'backend');
  const first=makeTask(team,{completed:true});
  first.works.push(makeWork(project,first,position.slotId));
  project.tasks.push(first,makeTask(team,{afterTaskId:first.id}));
  project.backlog=[makeTask(team)];
  project.slots.find(slot=>slot.id===position.slotId).unavailable.push({
    start:'2027-03-08',end:'2027-03-09',projectTeamId:team.id
  });
  const original=structuredClone(project);
  const copy=copyRoadmap(project,'Сценарий',uid);
  const copyTeam=copy.projectTeams[0],slotId=role(copyTeam,'backend').slotId;
  assert.equal(copyTeam.catalogTeamId,catalog.id);
  assert.equal(role(copyTeam,'backend').id,position.id);
  assert.notEqual(slotId,position.slotId);
  assert.equal(copy.tasks[0].projectTeamId,copyTeam.id);
  assert.equal(copy.backlog[0].projectTeamId,copyTeam.id);
  assert.equal(copy.tasks[0].works[0].slotId,slotId);
  assert.equal(copy.tasks[1].afterTaskId,copy.tasks[0].id);
  assert.equal(copy.slots.find(slot=>slot.id===slotId).unavailable[0].projectTeamId,copyTeam.id);
  const library={...catalogState(project,copy),teams:[catalog]};
  assert.doesNotThrow(()=>validate(library));
  const reopened=parse(JSON.stringify(library)).roadmaps[1];
  assert.equal(reopened.tasks[0].completed,true);
  assert.equal(reopened.tasks[1].completed,undefined);
  copy.tasks[0].works[0].name='Другая работа';
  assert.deepEqual(project,original);
  copy.tasks[0].completed='yes';
  assert.throws(()=>validate(library),/Некорректная отметка выполнения/);
});
