import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {VERSION,STORAGE_KEY,uid,newRoadmap,createWorkingWork,load,save,parse,validate,recalculateState,slotLabels,taskTeamScope} from '../src/model.js';
import {editCatalogTeam,selectProjectTeam,teamCatalogRoles,teamWorkSlots,setTaskPlanningProcesses,TEAM_POSITION_LIMIT} from '../src/teams.js';
import {planningProcessRole} from '../src/competence-labels.js';
import {projectExcelSnapshot} from '../src/excel-snapshot.js';

const integration='integration-testing',loadTest='load-testing';
const makeTask=(name,team)=>({id:uid(),name,team:team?.name??'Manual',
  ...(team?{projectTeamId:team.id}:{}),start:null,end:null,estimate:null,release:null,color:'#b5a1d8',works:[]});
const timeline=(r,teams)=>({schemaVersion:VERSION,activeId:r.id,roadmaps:[r],teams});
const options={exportedAt:new Date('2026-11-30T12:00:00Z')};
const plan=(r,task,slotId)=>createWorkingWork(r,{name:'Confirmed process work',slotId,requestedStart:'2027-03-01',durationDays:2},taskTeamScope(task));

test('task process options control only new work choices; old v6 catalogue, slots, dates and absences stay intact',()=>{
  const r=newRoadmap('Synthetic migration','2027-02-22');
  const catalog=editCatalogTeam(null,'Synthetic team',[{role:'qa',count:1},{role:integration,count:1}],uid);
  assert.ok(teamCatalogRoles(catalog).some(slot=>planningProcessRole(slot)===integration));
  assert.equal(teamCatalogRoles(catalog).some(slot=>planningProcessRole(slot)===loadTest),false);
  assert.ok(teamCatalogRoles().every(slot=>!planningProcessRole(slot)));
  const team=selectProjectTeam(r,catalog,uid),historical=team.positions.find(p=>planningProcessRole(p)===integration);
  const oldTask=makeTask('Historical',team);
  r.slots.find(slot=>slot.id===historical.slotId).unavailable.push({start:'2027-03-02',end:'2027-03-02',projectTeamId:team.id});
  const existing=plan(r,oldTask,historical.slotId);
  oldTask.works=[existing];
  r.tasks.push(oldTask);
  const old={...timeline(r,[catalog]),schemaVersion:6};
  const raw=JSON.stringify(old),disk=new Map([['rmx.roadmaps.v6',raw]]);
  const storage={getItem:key=>disk.get(key)??null,setItem:(key,value)=>disk.set(key,value)};
  const fresh=load(storage),project=fresh.roadmaps[0],history=project.tasks[0];
  assert.equal(fresh.schemaVersion,9);
  assert.equal(storage.getItem(STORAGE_KEY),null);
  assert.deepEqual(project,r);
  assert.deepEqual(fresh.teams,[catalog]);
  assert.ok(teamWorkSlots(project,history,history.works[0]).some(slot=>slot.id===historical.slotId));
  assert.ok(teamWorkSlots(project,history).every(slot=>!planningProcessRole(slot)));
  assert.deepEqual(history.works[0],existing);

  const activeTeam=project.projectTeams[0],target=makeTask('New task',activeTeam);
  const another=makeTask('Another task',activeTeam);
  project.tasks.push(target,another);
  const before=structuredClone(target),accepted=structuredClone(activeTeam);
  setTaskPlanningProcesses(project,target,[integration,loadTest],uid);
  assert.deepEqual(target,{...before,planningProcesses:[integration,loadTest]});
  assert.deepEqual(activeTeam,accepted);
  assert.deepEqual(fresh.teams,[catalog]);
  assert.deepEqual(teamWorkSlots(project,target).map(planningProcessRole).filter(Boolean),[integration,loadTest]);
  assert.ok(teamWorkSlots(project,another).every(slot=>!planningProcessRole(slot)));
  const selectable=teamWorkSlots(project,target).find(slot=>planningProcessRole(slot)===integration);
  assert.notEqual(selectable.id,historical.slotId);
  const work=plan(project,target,selectable.id);
  target.works.push(work);
  selectable.unavailable.push({start:'2027-03-01',end:'2027-03-01',projectTeamId:activeTeam.id});
  recalculateState(fresh);
  assert.equal(work.start,'2027-03-02');
  assert.deepEqual(history.works[0],existing);
  const savedWork=structuredClone(work);
  setTaskPlanningProcesses(project,target,[],uid);
  assert.ok(!Object.hasOwn(target,'planningProcesses'));
  assert.deepEqual(target.works,[savedWork]);
  assert.ok(teamWorkSlots(project,target).every(slot=>!planningProcessRole(slot)));
  assert.ok(teamWorkSlots(project,target,work).some(slot=>slot.id===work.slotId));
  validate(fresh);
  save(storage,fresh);
  assert.equal(storage.getItem('rmx.roadmaps.v6'),raw);
  const reopened=load(storage).roadmaps[0];
  assert.deepEqual(reopened,project);
  const projection=projectExcelSnapshot(reopened,options);
  assert.equal(projection.tasks[1].rows[0].competence,'Integration Testing');
  assert.equal(projection.tasks[1].rows[0].competence,slotLabels(reopened).get(work.slotId));
  assert.deepEqual(projection.tasks[1].rows[0].vacations,[{start:'2027-03-01',end:'2027-03-01'}]);
  assert.notEqual(projection.tasks[2].rows[0].competence,'Load Testing');
});

test('a missing typed process slot is created only as metadata; authored names never auto-bind',()=>{
  const r=newRoadmap('Synthetic custom roles','2027-02-22');
  r.slots=r.slots.filter(slot=>!planningProcessRole(slot));
  r.slots.push({id:'literal',name:'Integration Testing',unavailable:[]});
  const task=makeTask('Manual');
  r.tasks.push(task);
  setTaskPlanningProcesses(r,task,[integration],uid);
  const picked=teamWorkSlots(r,task).filter(slot=>planningProcessRole(slot));
  assert.equal(picked.length,1);
  assert.notEqual(picked[0].id,'literal');
  assert.ok(teamWorkSlots(r,task).some(slot=>slot.id==='literal'));
  assert.deepEqual(task.works,[]);
  assert.doesNotThrow(()=>parse(JSON.stringify(timeline(r))));
  assert.throws(()=>setTaskPlanningProcesses(r,task,['etl'],uid),/Неизвестный процесс/);
});

const app=readFileSync(new URL('../src/app.js',import.meta.url),'utf8');
const start=app.indexOf('function teamCompositionGroup('),end=app.indexOf('function teamEditor(');
const displayGroup=new Function('esc','TEAM_POSITION_LIMIT',app.slice(start,end)+'\nreturn teamCompositionGroup;')(String,TEAM_POSITION_LIMIT);

test('team editor shows only the count and preserves the identity of a sole active older slot',()=>{
  const label='Business Analyst',role='business-analyst';
  const zero=editCatalogTeam(null,'Fixture',[],uid);
  const two=editCatalogTeam(zero,zero.name,[{role,count:2}],uid);
  const remaining=editCatalogTeam(two,two.name,[{role,count:1,ordinals:[2]}],uid);
  const three=editCatalogTeam(two,two.name,[{role,count:3}],uid);
  const render=team=>displayGroup({label},0,team.positions);
  for(const [team,count] of [[zero,0],[remaining,1],[two,2],[three,3]]){
    const html=render(team);
    assert.equal((html.match(/<span>Business Analyst<\/span>/g)||[]).length,1);
    assert.equal((html.match(/<input /g)||[]).length,1);
    assert.match(html,new RegExp('value="'+count+'"'));
    assert.doesNotMatch(html,/<details|<summary|checkbox|positions-0/);
  }
  const original=structuredClone(remaining);
  const resaved=editCatalogTeam(remaining,remaining.name,[{role,count:1}],uid);
  assert.deepEqual(resaved,original);
  for(const count of [2,3]){
    const updated=editCatalogTeam(resaved,resaved.name,[{role,count}],uid);
    assert.equal(updated.positions.filter(p=>p.active).length,count);
    assert.equal(updated.positions[1].id,two.positions[1].id);
    assert.equal(updated.positions[0].active,false);
  }
});
