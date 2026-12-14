import {test} from 'node:test';
import assert from 'node:assert/strict';
import {predecessorChoices,taskTeamName,newRoadmap,editedEndRange,editedWorkRange,editedTaskRange,taskRange,createWorkingWork,moveScheduledWork} from '../src/model.js';
import {legacyBase} from '../src/federal-calendar.js';

const project=()=>newRoadmap('Синтетика','2027-02-01');
test('explicit end uses the active project calendar, manual exceptions take precedence',()=>{
  const r=project(),end=d=>editedEndRange(r,null,d,null).end;
  assert.equal(end('2027-02-20'),'2027-02-20');
  assert.equal(end('2027-02-21'),'2027-02-24');
  r.calendar.base=legacyBase();
  assert.equal(end('2027-02-21'),'2027-02-22');
  r.calendar.exceptions=[{date:'2027-02-22',working:false},{date:'2027-02-21',working:true}];
  assert.equal(end('2027-02-21'),'2027-02-21');
  assert.equal(end('2027-02-22'),'2027-02-23');
  assert.equal(end(null),null);
  assert.throws(()=>editedEndRange(r,'2027-02-23','2027-02-22',null));
});
test('fixed bars moving either way, start-only resize and legacy derived bounds',()=>{
  const r=project(),w={start:'2027-02-16',end:'2027-02-19',slotId:r.slots[0].id,scheduleMode:'fixed'};
  r.slots[0].unavailable=[{start:'2027-02-24',end:'2027-02-25'}];
  for(const [delta,previous] of [[2,'2027-02-19'],[-3,'2027-02-24']]){
    for(const edge of [undefined,'end']){
      assert.equal(moveScheduledWork(r,{...w,end:previous},delta,edge).end,'2027-02-24');
      assert.equal(editedTaskRange(r,{...w,end:previous,works:[]},delta,edge).end,'2027-02-24');
    }
  }
  const old={...w,end:'2027-02-21'},t={start:null,end:null,works:[old]};
  assert.equal(moveScheduledWork(r,old,1,'start').end,old.end);
  assert.equal(editedEndRange(r,null,old.end,old.end).end,old.end);
  assert.equal(taskRange(t).end,old.end);
  assert.deepEqual(editedTaskRange(r,t,-1,'end'),{start:null,end:null});
  assert.equal(editedTaskRange(r,t,1,'end').end,'2027-02-24');
  assert.equal(editedTaskRange(r,t,-1,'start').end,null);
  assert.equal(moveScheduledWork(r,{...w,end:null},1).end,null);
  assert.equal(old.end,'2027-02-21');
});
test('working effort stays fixed on move, right resize counts reachable working days',()=>{
  const r=project(),slot=r.slots[0];
  const w=createWorkingWork(r,{name:'Работа',slotId:slot.id,requestedStart:'2027-02-19',durationDays:2},'a');
  slot.unavailable=[{start:'2027-02-24',end:'2027-02-24',teamKey:'a'}];
  const resized=moveScheduledWork(r,w,1,'end','a');
  assert.deepEqual([resized.durationDays,resized.end],[3,'2027-02-25']);
  assert.deepEqual(moveScheduledWork(r,resized,-4,'end','a'),resized);
  assert.deepEqual(moveScheduledWork(r,w,4,'end','a'),w); // direct vacation target, prior policy
  assert.equal(moveScheduledWork(r,w,1,'start','a').end,w.end);
  for(const delta of [-2,2])assert.equal(moveScheduledWork(r,w,delta,undefined,'a').durationDays,w.durationDays);
});

test('fixed work form previews and applies the same end, rename preserves an old holiday',async()=>{
  const {readFileSync}=await import('node:fs');
  const js=readFileSync(new URL('../src/app.js',import.meta.url),'utf8');
  const code=js.slice(js.indexOf('function predecessorField('),js.indexOf('function availabilityTeam('));
  const r=project(),slot=r.slots[0],t={works:[]};
  const w={name:'Пример',slotId:slot.id,scheduleMode:'fixed',start:null,end:'2027-02-22'};
  const values=new Map(Object.entries({name:'Новое имя',slotId:slot.id,start:'',end:w.end}));
  const form={elements:{slotId:{value:slot.id},customSlot:{},name:{value:'Новое имя'}},addEventListener(){}};
  const element={querySelectorAll:()=>[],querySelector:()=>({})},preview={};let apply;
  const inputs={predecessorChoices,taskTeamName,resourceWarning:()=>'',roadmap:()=>r,projectTeamForTask:()=>null,previewProjectTeamComposition:()=>null,slotLabels:()=>new Map([[slot.id,'Слот']]),uid:()=> 'synthetic',teamWorkSlots:()=>[slot],
    dialog:(_title,_fields,action)=>{apply=action;},input:()=>'',esc:String,datePair:()=>'',singleDate:()=>'',editedWorkRange,
    $:s=>s==='#editor form'?form:s==='#work-preview'?preview:element,dateFormData:()=>values,
    boundsLabel:v=>v.end,mutate:f=>f()};
  const open=new Function(...Object.keys(inputs),code+';return workForm;')(...Object.values(inputs));
  open(t,w);apply(values);
  assert.equal(w.end,'2027-02-22');
  values.set('end','2027-02-21');
  open(t,w);
  assert.match(preview.textContent,/2027-02-24/);
  assert.equal(w.end,'2027-02-22');
  apply(values);assert.equal(w.end,'2027-02-24');
  values.set('end','');apply(values);assert.equal(w.end,null);
});

test('work start snaps forward to an effective working day for fixed and working bars',()=>{
  const r=project(),slotId=r.slots[0].id;
  const fixed={name:'Пример',slotId,scheduleMode:'fixed',start:'2027-02-19',end:'2027-02-25'};
  assert.equal(editedWorkRange(r,'2027-02-20',fixed.end,fixed).start,'2027-02-20');
  assert.equal(editedWorkRange(r,'2027-02-21',fixed.end,fixed).start,'2027-02-24');
  assert.equal(moveScheduledWork(r,fixed,2,'start').start,'2027-02-24');
  assert.equal(moveScheduledWork(r,fixed,2).start,'2027-02-24');
  assert.equal(moveScheduledWork(r,{...fixed,start:'2027-02-24'},-3,'start').start,'2027-02-24');
  const working=createWorkingWork(r,{name:'Работа',slotId,requestedStart:fixed.start,durationDays:3},null);
  const moved=moveScheduledWork(r,working,2);
  assert.equal(moved.start,'2027-02-24');
  assert.equal(moved.requestedStart,moved.start);
  assert.equal(moved.durationDays,working.durationDays);
});
