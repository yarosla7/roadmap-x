import test from 'node:test';
import assert from 'node:assert/strict';
import {demo,newRoadmap,ensureDesignSlots,textKey,teamChoices,rememberTeam,slotLabels,filteredRows,taskRange,parse,validate} from '../src/model.js';
import {restoreWorkspace,openWorkspaceProject,closeWorkspaceProject} from '../src/workspace.js';

test('Design catalog migration is additive, idempotent and leaves historical assignments, dates and vacations intact',()=>{
 const state=demo(),r=state.roadmaps[0];r.slots=r.slots.filter(s=>textKey(s.name)!=='дизайн');
 r.slots[0].unavailable=[{start:'2026-11-25',end:'2026-11-26'}];
 const before=structuredClone(r),raw=JSON.stringify(state);assert.equal(ensureDesignSlots(state),true);
 assert.equal(r.slots.length,before.slots.length+1);assert.deepEqual(r.slots.slice(0,-1),before.slots);assert.deepEqual(r.tasks,before.tasks);
 assert.equal(ensureDesignSlots(state),false);assert.notEqual(JSON.stringify(state),raw);validate(state);
 assert.equal(newRoadmap('Новый','2026-01-01').slots.filter(s=>textKey(s.name)==='дизайн').length,1);
});
test('Design and Designer aliases use NFC/case/space without merging any existing IDs or availability',()=>{
 for(const name of ['Дизайн',' ДИЗАЙН  ','Дизайнер','\u00a0дизайнер\u00a0','ДИЗАИ\u0306Н']){
  const state=demo(),r=state.roadmaps[0];r.slots.find(s=>s.name==='Дизайн').name=name;
  const before=structuredClone(state);assert.equal(ensureDesignSlots(state),false);assert.deepEqual(state,before);
 }
 const state=demo(),r=state.roadmaps[0];r.slots.push({id:'second-designer',name:'Дизайнер',unavailable:[{start:'2026-12-01',end:'2026-12-02'}]});
 const before=structuredClone(r.slots);assert.equal(ensureDesignSlots(state),false);assert.deepEqual(r.slots,before);
});
test('old imports and formerly full 200-slot catalogs gain Design safely with new capacity',()=>{
 const state=demo(),r=state.roadmaps[0];r.slots=r.slots.filter(s=>s.name!=='Дизайн');
 while(r.slots.length<200)r.slots.push({id:'old-'+r.slots.length,name:'Слот '+r.slots.length,unavailable:[]});
 const imported=parse(JSON.stringify(state));assert.equal(ensureDesignSlots(imported),true);assert.equal(imported.roadmaps[0].slots.length,201);validate(imported);
});
test('team hints persist separately per roadmap and normalize duplicates without rewriting old task text',()=>{
 const state=demo(),r=state.roadmaps[0],old='  Команда\u00a0 А  ';r.tasks[0].team=old;
 assert.equal(rememberTeam(r,'команда а'),'Команда А');assert.equal(rememberTeam(r,' КОМАНДА   А '),'Команда А');
 assert.equal(r.tasks[0].team,old);assert.equal(r.teamNames.length,1);
 const restored=parse(JSON.stringify(state)).roadmaps[0];assert.equal(teamChoices(restored).filter(t=>t.key==='команда а').length,1);
 assert.equal(newRoadmap('Другой','2026-01-01').teamNames,undefined);assert.deepEqual(teamChoices(newRoadmap('Другой','2026-01-01')),[]);
 assert.equal(rememberTeam(r,'   '),'');assert.equal(r.teamNames.length,1);
});
function matrix(){
 const r=newRoadmap('Матрица','2026-01-05'),qa=r.slots.find(s=>s.name==='QA'),qa2=r.slots.find(s=>s.name==='QA 2'),design=r.slots.find(s=>s.name==='Дизайн');
 const work=(id,slot,end='2026-01-09')=>({id,name:id,slotId:slot.id,scheduleMode:'fixed',start:'2026-01-05',end});
 const task=(id,team,works)=>({id,name:id,team,start:'2026-01-05',end:'2026-01-09',color:'#dedbfb',release:'2026-02-01',estimate:{start:'2026-01-05',end:'2026-01-15'},works});
 r.tasks=[task('a','Команда А',[work('a-qa',qa),work('a-design',design,'2026-01-30')]),task('b','КОМАНДА  Б',[work('b-qa2',qa2)]),task('c','  команда а ',[work('c-qa2',qa2)]),task('d','',[])];
 return {r,qa,qa2,design};
}
test('multi-select filters OR within groups and AND between groups; one shared projection keeps parent context',()=>{
 const {r,qa,qa2}=matrix();const before=JSON.stringify(r),view={teamFilters:['команда а'],slotFilters:[qa.id,qa2.id]};
 const rows=filteredRows(r,view);assert.deepEqual(rows.map(x=>x.work?.id||x.task.id),['a','a-qa','c','c-qa2']);
 assert.equal(rows[0].task,r.tasks[0]);assert.equal(taskRange(rows[0].task).end,'2026-01-30');assert.equal(JSON.stringify(r),before);
 assert.deepEqual(filteredRows(r,{teamFilters:['команда а','команда б'],slotFilters:[qa2.id]}).map(x=>x.work?.id||x.task.id),['b','b-qa2','c','c-qa2']);
 assert.deepEqual(filteredRows(r,{teamFilters:[''],slotFilters:[]}).map(x=>x.task.id),['d']);assert.deepEqual(filteredRows(r,{teamFilters:[''],slotFilters:[qa.id]}),[]);
});
test('duplicate slot names stay distinct by stable ID in labels and filters',()=>{
 const {r,qa}=matrix();r.slots.push({id:'qa-another',name:' qa ',unavailable:[]});r.tasks[1].works[0].slotId='qa-another';
 const labels=slotLabels(r);assert.equal(labels.get(qa.id),'QA 1');assert.equal(labels.get('qa-another'),' qa ');
 assert.deepEqual(filteredRows(r,{slotFilters:['qa-another']}).map(x=>x.work?.id||x.task.id),['b','b-qa2']);
});
test('workspace preserves combined filters across tabs/close/reopen, without project JSON fields',()=>{
 const w=restoreWorkspace(null,['a','b'],'a');w.views.a.teamFilters=['команда а'];w.views.a.slotFilters=['slot-qa'];
 openWorkspaceProject(w,'b',['a','b']);assert.deepEqual(w.views.b.teamFilters,[]);closeWorkspaceProject(w,'a');openWorkspaceProject(w,'a',['a','b']);
 const reopened=restoreWorkspace(JSON.stringify(w),['a','b'],'a');assert.deepEqual(reopened.views.a.teamFilters,['команда а']);assert.deepEqual(reopened.views.a.slotFilters,['slot-qa']);
 assert.equal(JSON.stringify(demo()).includes('teamFilters'),false);
});

test('tree junction follows the last visible work after filters and collapse',()=>{
 const {r,qa,qa2}=matrix();
 const all=filteredRows(r,{}).filter(x=>x.task.id==='a'&&x.work);assert.deepEqual(all.map(x=>x.lastVisible),[false,true]);
 const filtered=filteredRows(r,{slotFilters:[qa.id]}).filter(x=>x.work);assert.equal(filtered.length,1);assert.equal(filtered[0].work.id,'a-qa');assert.equal(filtered[0].lastVisible,true);
 assert.equal(filteredRows(r,{collapsed:['a'],slotFilters:[qa.id]}).filter(x=>x.work).length,0);
});

test('generated slot labels keep literal names available and ignore coincident ID prefixes',()=>{
 const {r,qa}=matrix();r.slots.push({id:'same-prefix-a',name:'QA 1',unavailable:[]},{id:'same-prefix-b',name:'QA 1 (слот 1)',unavailable:[]},{id:'same-prefix-c',name:'QA 1 (слот 2)',unavailable:[]});
 const before=JSON.stringify(r.slots),labels=slotLabels(r);
 assert.equal(labels.get(qa.id),'QA 1 (слот 3)');assert.equal(labels.get('same-prefix-a'),'QA 1');
 assert.equal(new Set([...labels.values()].map(textKey)).size,labels.size);assert.equal(JSON.stringify(r.slots),before);
});
