import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {federalBase,legacyBase} from '../src/federal-calendar.js';
import {
  VERSION,add,createWorkingWork,day,hasDate,taskRange,ensureDesignSlots,load,newRoadmap,parse,previewCalendarChange,
  recalculateState,save,validate
} from '../src/model.js';
import {annualSprint,automaticSprintStart,localDayPosition} from '../src/timeline-nav.js';
import {projectHasUnsavedChanges,scopedSaveSnapshot} from '../src/project-actions.js';
import {projectExcelSnapshot,weeklyCellKinds} from '../src/excel-snapshot.js';

const app=readFileSync(new URL('../src/app.js',import.meta.url),'utf8');
const section=(start,end)=>app.slice(app.indexOf(start),app.indexOf(end));

function library(usesFederal=false){
  const a=newRoadmap('Интеграция','2026-12-21');
  const b=newRoadmap('Отчётность','2026-12-21');
  if(!usesFederal)a.calendar.base=legacyBase();
  const slot=a.slots.find(s=>s.name==='Бэк');
  slot.unavailable=[{start:'2026-12-30',end:'2026-12-30',teamKey:'a'}];
  a.calendar.exceptions=[{date:'2026-12-29',working:false}];
  const work={name:'API <1>',slotId:slot.id,requestedStart:'2026-12-30',durationDays:3};
  const task={id:'task',name:'Выпуск API',team:'A',start:'2026-12-28',end:'2026-12-30',
    color:'#B5A1D8',release:'2027-01-01',estimate:{start:'2026-12-29',end:'2027-01-03'},
    works:[createWorkingWork(a,work,'a'),
      {id:'fixed',name:'Согласование',slotId:slot.id,scheduleMode:'fixed',start:null,end:'2027-01-01'}]};
  a.tasks.push(task);
  return {schemaVersion:VERSION,activeId:a.id,roadmaps:[a,b],folders:[]};
}

// Exercise the actual form and mutation callback with just the DOM and workspace boundary stubbed.
const createHarness=new Function('state','calendar','model','timeline',`
  const timelinePreferences={showNow:true},workspace={activeId:state.activeId,views:Object.fromEntries(state.roadmaps.map(r=>[r.id,{}]))},undoStack=[],errors=[];
  const {federalBase,legacyBase}=calendar,{add,day,hasDate,taskRange,newRoadmap,previewCalendarChange,ensureDesignSlots,recalculateState,validate}=model;
  const noop=()=>{}, periodDate=value=>value;
  const {annualSprint,automaticSprintStart,localDayPosition}=timeline;
  const reconcileWorkspace=noop,openWorkspaceProject=noop,refreshDirty=noop,render=noop,projectIds=()=>state.roadmaps.map(r=>r.id);
  const notify=text=>errors.push(text),roadmap=()=>state.roadmaps.find(r=>r.id===state.activeId);
  const input=(label,name,value)=>\`<input name="\${name}" value="\${value}">\`;
  const singleDate=input,freshCalendar={calendar:{base:federalBase(),exceptions:[]},slots:[]};
  const esc=text=>String(text).replaceAll('<','&lt;').replaceAll('>','&gt;');
  const boundsLabel=span=>[span.start,span.end].join(' / ');
  const field=value=>({value,addEventListener(type,handler){this[type]=handler;}});
  const selector='[name="federal-calendar"]';
  let form,checkbox,anchor,box,status,list,lastMutationError=null;
  let sprintInputs={};
  const $=selectorValue=>({
    '#editor':{querySelectorAll:()=>[]},...sprintInputs,['#editor '+selector]:checkbox,'#editor [name="anchor"]':anchor,
    '#calendar-preview':box,'#calendar-preview-status':status
  })[selectorValue];
  const dialog=(title,html,apply)=>{
    const attrs=html.match(/<input type="checkbox"[^>]*>/)?.[0];
    checkbox=attrs?{...field(''),checked:attrs.includes('checked')}:null;
    anchor=field(html.match(/name="anchor" value="([^"]+)"/)[1]);
    sprintInputs=Object.fromEntries([...html.matchAll(/name="(sprint-override-\\d{4})" value="([^"]*)"/g)]
      .map(([,name,value])=>['#editor [name="'+name+'"]',field(value)]));
    status={textContent:''};list={innerHTML:''};
    box={hidden:html.includes('id="calendar-preview" hidden'),querySelector:()=>list};
    form={title,html,checkbox,anchor,box,status,list,apply(values={}){
      const data=new Map(Object.entries({name:html.match(/name="name" value="([^"]*)"/)[1],
        anchor:readPeriodDate(anchor.value),...values}));
      for(const [selector,input] of Object.entries(sprintInputs)) {
        const name=selector.split('"')[1];
        if(!data.has(name))data.set(name,input.value);
      }
      if(checkbox?.checked)data.set('federal-calendar','on');
      if(html.includes('name="show-now" checked'))data.set('show-now','on');
      apply(data);
      if(lastMutationError)throw lastMutationError;
    },toggle(){checkbox.checked=!checkbox.checked;checkbox.change();},setAnchor(value){anchor.value=value;anchor.change();}};
  };
  ${section('function restoreInPlace','function confirmDeleteProject')}
  ${section('function planBounds','function fitPlan')}
  ${section('function roadmapForm','function teamField')}
  ${section('function readPeriodDate','function selectCalendarDate')}
  return {state,undoStack,errors,open(project){roadmapForm(project);return form;}};
`);
function harness(state=library(),modelOverrides={}){
  return createHarness(state,{federalBase,legacyBase}, {
    add,day,hasDate,taskRange,newRoadmap,previewCalendarChange,ensureDesignSlots,recalculateState,validate,...modelOverrides
  },{annualSprint,automaticSprintStart,localDayPosition});
}

test('C1–C3: existing project shows its saved checkbox; empty draft and round trip produce no transaction',()=>{
  for(const usesFederal of [false,true]){
    const h=harness(library(usesFederal)),a=h.state.roadmaps[0],original=structuredClone(h.state);
    let calls=0;
    const checker=harness(h.state,{previewCalendarChange(...args){calls++;return previewCalendarChange(...args);}});
    const form=checker.open(a);
    assert.match(form.html,/Учитывать производственный календарь/);
    assert.equal(form.checkbox.checked,usesFederal);
    assert.equal(form.box.hidden,true);
    assert.equal(calls,0);
    form.toggle();
    assert.equal(form.box.hidden,false);
    assert.equal(calls,1);
    assert.match(form.status.textContent,/Предпросмотр/);
    assert.match(form.list.innerHTML,/API &lt;1&gt;/);
    assert.deepEqual(h.state,original);
    form.toggle();
    assert.equal(form.box.hidden,true);
    form.apply();
    assert.equal(calls,1);
    assert.deepEqual(h.state,original);
    assert.equal(checker.undoStack.length,0);

    const newForm=checker.open();
    assert.equal(newForm.checkbox,null);
    newForm.apply({name:'Новый проект'});
    assert.deepEqual(h.state.roadmaps.at(-1).calendar.base,federalBase());
  }
});

test('C3–C6: preview follows the edited anchor; Apply is one Undo, then scoped Save and JSON reopen',()=>{
  const state=library(),a=state.roadmaps[0],b=state.roadmaps[1],durable=structuredClone(state),anchors=[];
  b.name='Черновик отчётности';
  const before=structuredClone(state);
  const h=harness(state,{previewCalendarChange(project,base){
    anchors.push(project.anchor);return previewCalendarChange(project,base);
  }});
  let form=h.open(a);
  form.toggle();
  assert.match(form.list.innerHTML,/2027-01-13/);
  assert.deepEqual(state,before); // Cancel drops the form, with no model callback.
  form=h.open(a);
  assert.equal(form.checkbox.checked,false);
  form.toggle();
  form.setAnchor('11.01.2027');
  assert.equal(anchors.at(-1),'2027-01-11');
  assert.deepEqual(state,before);
  form.anchor.value='18.01.2027'; // Apply cannot depend on delivery of the change/blur event.
  form.apply({name:'  Новая интеграция '});
  assert.equal(anchors.at(-1),'2027-01-18');
  assert.deepEqual(h.undoStack.map(entry=>entry.state),[before]);
  assert.equal(a.name,'Новая интеграция');
  assert.equal(a.anchor,'2027-01-18');
  assert.deepEqual(a.calendar.base,federalBase());
  assert.deepEqual(a.calendar.exceptions,before.roadmaps[0].calendar.exceptions);
  assert.deepEqual(a.slots,before.roadmaps[0].slots);
  assert.deepEqual(b,before.roadmaps[1]);
  assert.deepEqual(a.tasks[0],{...before.roadmaps[0].tasks[0],
    works:[{...before.roadmaps[0].tasks[0].works[0],start:'2027-01-11',end:'2027-01-13'},
      before.roadmaps[0].tasks[0].works[1]]});
  const payload=scopedSaveSnapshot(state,durable,a.id),entries=new Map();
  const storage={getItem:key=>entries.get(key)??null,setItem:(key,value)=>entries.set(key,value)};
  save(storage,payload);
  const reopened=load(storage);
  assert.deepEqual(reopened.roadmaps,[a,durable.roadmaps[1]]);
  assert.deepEqual(parse(JSON.stringify(payload)),reopened);
  assert.equal(projectHasUnsavedChanges(state,reopened,b.id),true);
  assert.equal(projectHasUnsavedChanges(state,reopened,a.id),false);

  form=h.open(a);
  assert.equal(form.checkbox.checked,true);
  form.toggle();
  assert.match(form.list.innerHTML,/2027-01-04/);
  form.apply();
  assert.deepEqual(a.calendar.base,legacyBase());
  assert.deepEqual(a.tasks,before.roadmaps[0].tasks);
  assert.equal(h.undoStack.length,2);
});

test('C3: a rejected recalculation leaves model, other draft, and Undo untouched',()=>{
  const state=library();
  const a=state.roadmaps[0];
  a.tasks[0].works[0].durationDays=1827;
  state.roadmaps[1].name='Черновик отчётности';
  const before=structuredClone(state),h=harness(state),form=h.open(a);
  form.toggle();
  assert.ok(form.status.textContent);
  assert.equal(form.list.innerHTML,'');
  assert.throws(()=>form.apply());
  assert.deepEqual(state,before);
  assert.equal(h.undoStack.length,0);
});

test('C7: exporting after Apply uses the new calendar without changing weekly layout or release',()=>{
  const h=harness(),a=h.state.roadmaps[0];
  const options={exportedAt:new Date('2026-11-29T11:00:00.000Z')};
  const before=projectExcelSnapshot(a,options);
  const form=h.open(a);
  form.toggle();
  form.apply();
  const after=projectExcelSnapshot(a,options);
  const mondays=snapshot=>snapshot.weeks.map(w=>w.monday);
  const kind=(snapshot,date)=>weeklyCellKinds(snapshot.tasks[0].rows[0],snapshot.weeks)[mondays(snapshot).indexOf(date)];
  assert.deepEqual(mondays(before),mondays(after).slice(0,-1));
  assert.equal(after.end,'2027-01-31');
  assert.equal(kind(before,'2027-01-04'),'work');
  assert.equal(kind(after,'2027-01-04'),'closed');
  assert.equal(kind(after,'2027-01-11'),'work');
  assert.equal(before.tasks[0].release,after.tasks[0].release);
  assert.equal(after.tasks[0].release,'2027-01-01');
});
