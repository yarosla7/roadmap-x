import test from 'node:test';
import assert from 'node:assert/strict';
import {newRoadmap,uid,textKey,VERSION,STORAGE_KEY,applicableUnavailable,isAvailable,workingDays,scheduleWork,recalculateRoadmap,moveScheduledWork,createCalendarDraft,applyCalendarDraft,appendUnavailableRanges,normalizeState,parse,validate,load,taskRange} from '../src/model.js';

function fixture(){
 const r=newRoadmap('Командная доступность','2026-11-23'),slot=r.slots.find(s=>s.name==='Бэк');
 for(const team of ['Команда А','Команда Б',''])r.tasks.push({id:uid(),name:team||'Без команды',team,start:'2026-11-23',end:'2026-11-24',color:'#dedbfb',estimate:{start:'2026-11-23',end:'2026-11-25'},release:'2026-12-30',works:[{id:uid(),name:'API',slotId:slot.id,scheduleMode:'working',requestedStart:'2026-11-23',durationDays:5,start:'2026-11-23',end:'2026-11-27'}]});
 return {r,slot,state:{schemaVersion:VERSION,activeId:r.id,roadmaps:[r]}};
}
test('same slot/date with different teams moves only chosen team; source effort, release, estimate and anchor stay fixed',()=>{
 const {r,slot}=fixture();const before=structuredClone(r);
 slot.unavailable.push({start:'2026-11-24',end:'2026-11-26',teamKey:textKey(' Команда  А ')});recalculateRoadmap(r);
 assert.equal(r.tasks[0].works[0].end,'2026-12-02');assert.equal(taskRange(r.tasks[0]).end,'2026-12-02');
 assert.equal(r.tasks[1].works[0].end,'2026-11-27');assert.equal(r.tasks[2].works[0].end,'2026-11-27');
 for(let i=0;i<3;i++){const t=r.tasks[i],old=before.tasks[i];assert.equal(t.works[0].durationDays,5);assert.equal(t.works[0].requestedStart,old.works[0].requestedStart);assert.equal(t.release,old.release);assert.deepEqual(t.estimate,old.estimate);}
 assert.equal(r.anchor,before.anchor);
});
test('missing scope remains all teams; explicit empty scope is only unassigned; no context is calendar/global only',()=>{
 const {r,slot}=fixture();slot.unavailable=[{start:'2026-11-24',end:'2026-11-24',teamKey:''}];recalculateRoadmap(r);
 assert.deepEqual(r.tasks.map(t=>t.works[0].end),['2026-11-27','2026-11-27','2026-11-30']);
 assert.equal(isAvailable(r,'2026-11-24',slot.id),true);assert.equal(isAvailable(r,'2026-11-24',slot.id,''),false);
 slot.unavailable.push({start:'2026-11-25',end:'2026-11-25'});recalculateRoadmap(r);
 assert.deepEqual(r.tasks.map(t=>t.works[0].end),['2026-11-30','2026-11-30','2026-12-01']);
 assert.equal(Object.hasOwn(slot.unavailable[1],'teamKey'),false);
});
test('team/global overlap merges once and respects working exceptions; duplicate slot names stay independent',()=>{
 const {r,slot}=fixture();const other=r.slots.find(s=>s.id!==slot.id);other.name='Бэк';
 slot.unavailable=[{start:'2026-11-24',end:'2026-11-27'},{start:'2026-11-26',end:'2026-11-30',teamKey:'команда а'}];
 r.calendar.exceptions=[{date:'2026-11-28',working:true},{date:'2026-12-01',working:false}];
 for(const key of ['команда а','команда б','']){
  let count=0;for(let d='2026-11-23';d<='2026-12-04';){if(isAvailable(r,d,slot.id,key))count++;const date=new Date(d+'T00:00:00Z');date.setUTCDate(date.getUTCDate()+1);d=date.toISOString().slice(0,10);}
  assert.equal(workingDays(r,'2026-11-23','2026-12-04',slot.id,key),count);
 }
 assert.equal(applicableUnavailable(r,other.id,'команда а').length,0);
});
test('draft cancel/delete/undo and schema1/2/3 roundtrip retain global vs unassigned meaning, v2 storage untouched',()=>{
 const {r,slot,state}=fixture();const original=JSON.stringify(state),draft=createCalendarDraft(r);
 const candidate=applyCalendarDraft(r,draft,{offStart:'2026-11-24',offEnd:'2026-11-26',slotId:slot.id,teamKey:'команда а'});
 assert.equal(JSON.stringify(state),original);assert.equal(candidate.tasks[0].works[0].end,'2026-12-02');
 const committed={...state,roadmaps:[candidate]};assert.deepEqual(parse(JSON.stringify(committed)),committed);
 const removal=createCalendarDraft(candidate);removal.slots.find(s=>s.id===slot.id).unavailable=[];
 assert.equal(applyCalendarDraft(candidate,removal).tasks[0].works[0].end,'2026-11-27');
 const old=structuredClone(state);old.schemaVersion=2;old.roadmaps[0].slots.find(s=>s.id===slot.id).unavailable=[{start:'2026-11-24',end:'2026-11-25'}];
 const raw=JSON.stringify(old),storage={getItem:key=>key==='rmx.roadmaps.v2'?raw:null};const migrated=load(storage);
 assert.equal(migrated.schemaVersion,VERSION);assert.equal(storage.getItem('rmx.roadmaps.v2'),raw);assert.equal(STORAGE_KEY,'rmx.roadmaps.v9');
 assert.equal(Object.hasOwn(migrated.roadmaps[0].slots.find(s=>s.id===slot.id).unavailable[0],'teamKey'),false);
 const ambiguous=structuredClone(committed);ambiguous.schemaVersion=2;assert.throws(()=>validate(ambiguous),/команда/);
});
test('team changes, new work preview, slot changes and body/edge gestures use explicit parent context',()=>{
 const {r,slot}=fixture();slot.unavailable=[{start:'2026-11-24',end:'2026-11-26',teamKey:'команда а'}];recalculateRoadmap(r);
 const task=r.tasks[0],work=task.works[0],key=textKey(task.team),original=structuredClone(work);
 assert.equal(scheduleWork(r,{...work,id:undefined},key).end,'2026-12-02');
 for(const [delta,edge]of [[7,undefined],[1,'end'],[1,'start']]){const moved=moveScheduledWork(r,work,delta,edge,key),expected=scheduleWork(r,moved,key);assert.equal(moved.start,expected.start);assert.equal(moved.end,expected.end);}
 task.team='Команда Б';recalculateRoadmap(r);assert.equal(work.end,'2026-11-27');task.team=' КОМАНДА  А ';recalculateRoadmap(r);assert.equal(work.end,original.end);assert.equal(work.durationDays,5);
 work.slotId=r.slots.find(s=>s.id!==slot.id).id;recalculateRoadmap(r);assert.equal(work.end,'2026-11-27');
});
test('validation rejects invalid scopes but keeps an unused historic team key and fixed dates',()=>{
 const {r,slot,state}=fixture();slot.unavailable=[{start:'2026-11-24',end:'2026-11-26',teamKey:'историческая команда'}];validate(state);
 for(const invalid of [null,12,' Команда А ','КОМАНДА А']){slot.unavailable[0].teamKey=invalid;assert.throws(()=>validate(state));}
 slot.unavailable[0].teamKey='команда а';const work=r.tasks[0].works[0];work.scheduleMode='fixed';const before={start:work.start,end:work.end};recalculateRoadmap(r);assert.deepEqual({start:work.start,end:work.end},before);assert.equal(workingDays(r,work.start,work.end,slot.id,'команда а'),2);
});
test('empty or damaged v3 cannot fall back to valid v2 or silently open demo',()=>{
 const {state}=fixture(),old=JSON.stringify({...state,schemaVersion:2});
 for(const current of ['', '{bad'])assert.throws(()=>load({getItem:key=>key===STORAGE_KEY?current:key==='rmx.roadmaps.v2'?old:null}));
 assert.equal(load({getItem:()=>null}),null);
});

test('context availability batch is atomic, scoped, deduplicated and leaves legacy/global records intact',()=>{
 const {r,slot}=fixture();slot.unavailable=[{start:'2026-11-24',end:'2026-11-24'},{start:'2026-11-25',end:'2026-11-25',teamKey:'команда а'}];
 const before=JSON.stringify(r),draft=createCalendarDraft(r),draftBefore=JSON.stringify(draft);
 const ranges=[{start:'2026-11-25',end:'2026-11-25'},{start:'2026-11-26',end:'2026-11-27'},{start:'2026-11-26',end:'2026-11-27'}];
 const result=appendUnavailableRanges(r,draft,slot.id,'команда а',ranges),periods=result.slots.find(s=>s.id===slot.id).unavailable;
 assert.equal(periods.length,3);assert.deepEqual(periods.slice(0,2),slot.unavailable);
 assert.equal(JSON.stringify(r),before);assert.equal(JSON.stringify(draft),draftBefore);
 assert.equal(result.tasks[0].works[0].end,'2026-12-03');assert.equal(result.tasks[1].works[0].end,'2026-11-30');
 assert.throws(()=>appendUnavailableRanges(r,draft,slot.id,'команда а',[ranges[1],{start:'2026-12-02',end:'2026-12-01'}]),/раньше/);
 assert.equal(JSON.stringify(r),before);assert.equal(JSON.stringify(draft),draftBefore);
 assert.throws(()=>appendUnavailableRanges(r,draft,slot.id,'команда а',[]),/период/);
});
test('saved team-slot periods survive source-work deletion and new task/work inherit them after reopening',()=>{
 const {r,slot,state}=fixture(),old=r.tasks[0],original=structuredClone(old);
 state.roadmaps=[appendUnavailableRanges(r,createCalendarDraft(r),slot.id,'команда а',[{start:'2026-11-24',end:'2026-11-26'},{start:'2026-11-25',end:'2026-11-27'}])];
 const reopened=parse(JSON.stringify(state)),plan=reopened.roadmaps[0];plan.tasks[0].works=[];
 const copy=structuredClone(original);copy.id=uid();copy.name='Новая задача после запуска';copy.works[0].id=uid();plan.tasks.push(copy);
 const other=structuredClone(copy);other.id=uid();other.works[0].id=uid();other.works[0].slotId=plan.slots.find(s=>s.id!==slot.id).id;plan.tasks.push(other);
 recalculateRoadmap(plan);validate(reopened);
 assert.equal(copy.works[0].durationDays,5);assert.equal(copy.works[0].end,'2026-12-03');assert.equal(other.works[0].end,'2026-11-27');assert.equal(plan.tasks[1].works[0].end,'2026-11-27');
 assert.equal(plan.slots.find(s=>s.id===slot.id).unavailable.length,2);assert.equal(copy.release,original.release);assert.deepEqual(copy.estimate,original.estimate);assert.equal(plan.anchor,r.anchor);
 const fixed={...copy.works[0],id:uid(),scheduleMode:'fixed',start:'2026-11-23',end:'2026-11-27'};copy.works.push(fixed);recalculateRoadmap(plan);assert.equal(fixed.end,'2026-11-27');assert.equal(workingDays(plan,fixed.start,fixed.end,slot.id,'команда а'),1);
});
