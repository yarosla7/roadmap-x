import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {PlanStore} from '../windows/store.cjs';
import {demo,parse,validate,archivePlanTask,restorePlanTask,predecessorChoices,taskRange,uid} from '../src/model.js';
import {copyRoadmap,appendImportedLibrary} from '../src/teams.js';

function fixture(){
  const state=parse(JSON.stringify(demo()));
  const project=state.roadmaps[0], [a,b]=project.tasks;
  const c={...b,id:uid(),name:'Третья',works:[]};
  project.tasks.push(c);
  return {state,project,a,b,c,work:b.works[0]};
}
test('finish of owner includes every work, including transitive and mixed cycles',()=>{
  const {state,project,a,b,c,work}=fixture();
  const dates=structuredClone(work);
  work.afterTaskId=a.id;
  c.afterTaskId=b.id;
  assert.deepEqual(predecessorChoices(project,a.id),[]);
  assert.deepEqual(predecessorChoices(project,b.id),[a]);
  assert.deepEqual(parse(JSON.stringify(state)).roadmaps[0].tasks[1].works[0],{...dates,afterTaskId:a.id});
  for(const id of [a.id,b.id,c.id,'missing',work.id]){
    a.works[0].afterTaskId=id;
    assert.throws(()=>validate(state),/Циклическая|Предшественник/);
  }
  delete a.works[0].afterTaskId;
  a.afterTaskId=b.id;
  assert.throws(()=>validate(state),/Циклическая/);
});
test('archive either endpoint clears just its links, restore never revives a dangling edge',()=>{
  for(const archiveSource of [true,false]){
    const {state,project,a,b,c,work}=fixture();
    work.afterTaskId=a.id;c.afterTaskId=a.id;
    const target=archiveSource?a:b;
    archivePlanTask(project,target);
    assert.equal(work.afterTaskId,undefined);
    assert.equal(c.afterTaskId,archiveSource?undefined:a.id);
    validate(state);
    restorePlanTask(project,target.id,structuredClone(target));
    validate(state);
    assert.equal(project.tasks.find(t=>t.id===b.id).works[0].afterTaskId,undefined);
  }
});
test('backup, Windows store and scenario/import ID remapping preserve work dependencies',t=>{
  const {state,project,a,work}=fixture();
  work.afterTaskId=a.id;
  const dir=mkdtempSync(join(tmpdir(),'rmx-synthetic-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  new PlanStore(dir).save(JSON.stringify(state),null);
  const loaded=parse(new PlanStore(dir).load().raw);
  assert.deepEqual(loaded,state);
  const copy=copyRoadmap(project,'Копия',uid);
  appendImportedLibrary(state,loaded,uid);
  for(const item of [copy,state.roadmaps.at(-1)]){
    assert.notEqual(item.tasks[0].id,a.id);
    assert.equal(item.tasks[1].works[0].afterTaskId,item.tasks[0].id);
  }
  validate(state);
});
test('same painter routes to exact visible work, through its side centre; hidden endpoint suppresses geometry only',()=>{
  const js=readFileSync(new URL('../src/app.js',import.meta.url),'utf8');
  const code=js.slice(js.indexOf('function dependencyRoute('),js.indexOf('function taskHandle('));
  const {project,a,b,work}=fixture();work.afterTaskId=a.id;
  const bar=(dataset,left,top)=>({dataset,getBoundingClientRect:()=>({left,right:left+30,top,bottom:top+12})});
  const source=bar({task:a.id},10,10),target=bar({task:b.id,work:work.id},100,60);
  const bars=[source,bar({task:b.id},120,40),target];let svg='';
  const rows={querySelectorAll:()=>bars,querySelector:()=>({remove(){svg='';}}),
    getBoundingClientRect:()=>({top:0,left:0,width:400}),insertAdjacentHTML:(_,html)=>{svg=html;}};
  const paint=new Function('$','taskRange','paintNow',code+'return paintDependencies;')(()=>rows,taskRange,()=>{});
  paint(project);assert.match(svg,/L100 66M/);
  bars.pop();paint(project);assert.equal(svg,'');assert.equal(work.afterTaskId,a.id);
  bars.push(target);bars.shift();paint(project);assert.equal(svg,'');
});
test('actual form creates a linked work, reopens with the same choice, clears on Apply only',async()=>{
  const model=await import('../src/model.js');
  const js=readFileSync(new URL('../src/app.js',import.meta.url),'utf8');
  const {project,a,b}=fixture(),slot=b.works[0].slotId;
  const values=new Map(Object.entries({name:'ИТ',slotId:slot,afterTask:a.id,requestedStart:'2026-12-10',durationDays:'2'}));
  let submit,body;
  const form={elements:{slotId:{value:slot},customSlot:{},name:{value:'ИТ'}},addEventListener(){}};
  const node={querySelectorAll:()=>[],querySelector:()=>({})};
  const scope={...model,roadmap:()=>project,projectTeamForTask:()=>null,previewProjectTeamComposition:()=>null,
    teamWorkSlots:()=>project.slots,dialog:(_,html,onApply)=>{body=html;submit=onApply;},esc:String,
    input:()=>'',singleDate:()=>'',datePair:()=>'',resourceWarning:()=>'',boundsLabel:()=>'',
    $:key=>key==='#editor form'?form:key==='#set-working'||key==='#fixed-fields'?null:node,
    dateFormData:()=>values,mutate:fn=>{fn();return true;}};
  const open=new Function(...Object.keys(scope),js.slice(js.indexOf('function predecessorField('),js.indexOf('function availabilityTeam('))+'return workForm;')(...Object.values(scope));
  const before=structuredClone(b.works);
  open(b);assert.match(body,/После задачи<select/);assert.ok(body.includes(a.name));
  assert.deepEqual(b.works,before);
  submit(values);const created=b.works.at(-1);
  assert.equal(created.afterTaskId,a.id);
  open(b,created);
  assert.ok(body.includes('value="'+a.id+'" selected'));
  values.set('afterTask','');
  assert.equal(created.afterTaskId,a.id);
  submit(values);
  assert.equal(Object.hasOwn(created,'afterTaskId'),false);
  assert.deepEqual(b.works.slice(0,-1),before);
});
