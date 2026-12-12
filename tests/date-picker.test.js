import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {predecessorChoices,day,date,isAvailable,newRoadmap,editedEndRange,optionalRange,range} from '../src/model.js';

// app.js is an entry point. Load the actual date and binding helpers without
// starting the planner or replacing the production date model.
const app=readFileSync(new URL('../src/app.js',import.meta.url),'utf8');
function section(start,end){
  const a=app.indexOf(start),b=app.indexOf(end,a);
  assert.ok(a>=0&&b>a);
  return app.slice(a,b);
}
const core=section('function periodDate','const freshCalendar');
const {readPeriodDate,selectCalendarDate,canApplyCalendar}=new Function('day',
  core+'; return {readPeriodDate,selectCalendarDate,canApplyCalendar};')(day);

test('manual dates accept both display and ISO formats, with actual date validation',()=>{
  assert.equal(readPeriodDate('9.2.2028'),'2028-02-09');
  assert.equal(readPeriodDate('29.02.2028'),'2028-02-29');
  assert.equal(readPeriodDate('2026-12-21'),'2026-12-21');
  for(const invalid of ['','31.02.2027','29.02.2027','2026-1-02','12/21/2026'])assert.throws(()=>readPeriodDate(invalid));
});

test('the calendar supports singles, open bounds, paired estimates and required availability',()=>{
  const single=[''];
  assert.equal(canApplyCalendar(single,[true],false),false);
  assert.equal(canApplyCalendar(single,[false],false),true);
  selectCalendarDate(single,'2027-01-04');
  assert.deepEqual(single,['2027-01-04']);
  assert.equal(canApplyCalendar(single,[true],false),true);
  const bounds=['',''];
  selectCalendarDate(bounds,'2027-01-10');
  assert.deepEqual(bounds,['2027-01-10','']);
  assert.equal(canApplyCalendar(bounds,[false,false],false),true);
  assert.equal(canApplyCalendar(bounds,[false,false],true),false);
  assert.equal(canApplyCalendar(bounds,[true,true],true),false);
  selectCalendarDate(bounds,'2027-01-08');
  assert.deepEqual(bounds,['2027-01-08','2027-01-10']);
  assert.equal(canApplyCalendar(bounds,[true,true],true),true);
  bounds[0]='';
  assert.equal(canApplyCalendar(bounds,[false,false],false),true);
  selectCalendarDate(bounds,'2027-01-09');
  assert.deepEqual(bounds,['2027-01-09','2027-01-10']);
  assert.equal(canApplyCalendar(['',''],[false,false],true),true);
  assert.equal(canApplyCalendar(['',''],[true,true],true),false);
  assert.equal(canApplyCalendar(bounds.toReversed(),[false,false],false),false);
});

test('all normal form entry points delegate to the common binding; availability shares the popup',()=>{
  const inventory=[
    ['roadmapForm','function teamField',[/singleDate\('Начало плана','anchor'/,/existing\?\?freshCalendar/]],
    ['taskForm','function workForm',[/datePair\(t\?\.start/,/singleDate\('Дата релиза в прод','release'/,/\['estimateStart','estimateEnd'\],false,true/]],
    ['workForm','function availabilityTeam',[/datePair\(w\.start/,/singleDate\('Начало','requestedStart'/]],
    ['workAvailabilityForm','function rangeCalendar',[/dateTextInput\('offStart'/,/dateTextInput\('offEnd'/,/openDatePicker\(\{/,/required:\[true,true\]/]]
  ];
  for(const [name,end,patterns] of inventory){
    const body=section('function '+name,end);
    for(const pattern of patterns)assert.match(body,pattern,name);
  }
  assert.doesNotMatch(app,/type=['"]date['"]|showPicker\(/);
  assert.equal(app.split("picker.id='date-picker'").length,2);
});

test('the shared binding commits ISO-ready text only on Apply and ignores disabled fields',()=>{
  const calls=[],changes=[];
  const {bindDateFields,dateFormData}=new Function('day','FormData','openDatePicker',
    core+section('function dateFormData','function tabWithin')+
    '; return {bindDateFields,dateFormData};')(day, class extends Map {constructor(){super();}}, options=>calls.push(options));
  let click;
  const fields={
    start:{name:'start',value:'',required:false,dispatchEvent:event=>changes.push(event.type)},
    end:{name:'end',value:'30.12.2026',required:false,dispatchEvent:event=>changes.push(event.type)},
    disabled:{name:'disabled',value:'31.02.2027',disabled:true}
  };
  const form={
    addEventListener:(name,handler)=>{assert.equal(name,'click');click=handler;},
    elements:{namedItem:name=>fields[name]},
    querySelectorAll:()=>Object.values(fields).filter(field=>!field.disabled)
  };
  const calendar=newRoadmap('Синтетика','2026-12-21');
  bindDateFields(form,calendar);
  const open=(names,paired=false)=>click({target:{closest:()=>({dataset:{datePicker:names},hasAttribute:()=>paired})}});
  open('start end');
  const [options]=calls;
  assert.strictEqual(options.calendar,calendar);
  assert.deepEqual(options.values,['','2026-12-30']);
  options.values[0]='2026-12-21';
  assert.equal(fields.start.value,'');
  assert.deepEqual(changes,[]);
  options.apply(options.values);
  assert.equal(fields.start.value,'21.12.2026');
  assert.deepEqual(changes,['input','change']);
  assert.deepEqual([...dateFormData(form)],[['start','2026-12-21'],['end','2026-12-30']]);
  options.apply(['','']);
  assert.deepEqual([...dateFormData(form)],[['start',''],['end','']]);
  open('disabled');
  assert.equal(calls.length,1);
  open('start end',true);
  assert.equal(calls[1].action,'Сохранить');
  assert.equal(calls[1].paired,true);
});

test('the calendar grid keeps weekends, transfers, weekly ranges and keyboard cursor without selecting a date',()=>{
  const effects=[];
  const render=new Function('day','date','isAvailable','dateTitle','fmt','esc','document','motion',
    core+section('function rangeCalendar','async function exportFile')+';return rangeCalendar;')(
    day,date,isAvailable,(_,value)=>value,value=>value,value=>value,{activeElement:null},{play:key=>effects.push(key)});
  const host={contains:()=>false,querySelector:()=>null},values=['2027-02-19','2027-02-23'];
  render(values[0],host,values,newRoadmap('План','2027-02-01'),()=>{});
  const cell=value=>host.innerHTML.match(new RegExp(`<button type="button" data-date="${value}"[^>]*>`))[0];
  assert.match(cell('2027-02-20'),/in-range/);
  assert.doesNotMatch(cell('2027-02-20'),/weekend/);
  assert.match(cell('2027-02-22'),/in-range week-start weekend/);
  let stopped=false;
  host.onkeydown({target:{dataset:{date:'2027-02-19'}},key:'ArrowRight',preventDefault:()=>{stopped=true;}});
  assert.equal(stopped,true);
  assert.match(cell('2027-02-20'),/tabindex="0"/);
  assert.deepEqual(values,['2027-02-19','2027-02-23']);
  host.onclick({target:{closest:()=>({dataset:{date:'2027-02-28'}})}});
  assert.deepEqual(values,['2027-02-28','']);
  assert.deepEqual(effects,[]);
  host.onclick({target:{closest:()=>({dataset:{month:'1'}})}});
  assert.deepEqual(effects,['calendar-month']);
  assert.deepEqual(values,['2027-02-28','']);
});

test('the shared popover clamps to the viewport and Escape only restores its opener',()=>{
  const events={},nodes=new Map();
  let focusCount=0,applied=0,removed=0;
  const popup={
    style:{},open:false,setAttribute(){},querySelectorAll:()=>[],
    querySelector:selector=>{
      if(!nodes.has(selector))nodes.set(selector,{});
      return nodes.get(selector);
    },
    showModal(){this.open=true;},focus(){},close(){this.open=false;},remove(){removed++;},
    getBoundingClientRect:()=>({width:292,height:298}),
    addEventListener:(name,listener)=>{events[name]=listener;}
  };
  const opener={isConnected:true,setAttribute(){},focus(){focusCount++;},
    getBoundingClientRect:()=>({left:294,right:319,top:310,bottom:340})};
  const editor={open:true};
  const effects=[];
  const open=new Function('day','document','window','innerWidth','innerHeight','rangeCalendar','$','motion',
    core+section('function openDatePicker','function workAvailabilityForm')+
    ';let closeDatePopup=null;return openDatePicker;')(
    day,{createElement:()=>popup,body:{append(){}}},{addEventListener(){},removeEventListener(){}},320,345,
    (_initial,_host,_values,_calendar,update)=>{update();return update;},()=>editor,{stop:key=>effects.push(key)});
  const options={opener,calendar:newRoadmap('План','2026-12-21'),values:['2026-12-21'],required:[true],
    apply:()=>{applied++;}};
  open(options);
  assert.equal(popup.open,true);
  assert.equal(popup.style.left,'20px');
  assert.equal(popup.style.top,'8px');
  let stopped=false,prevented=false;
  events.keydown({key:'Escape',preventDefault:()=>{prevented=true;},stopPropagation:()=>{stopped=true;}});
  assert.equal(prevented&&stopped,true);
  assert.equal(popup.open,false);
  assert.equal(editor.open,true);
  assert.equal(focusCount,1);
  assert.equal(applied,0);
  open(options);
  nodes.get('[data-picker-save]').onclick();
  assert.equal(applied,1);
  assert.equal(popup.open,false);
  assert.equal(removed,2);
  assert.deepEqual(effects,['calendar-month','calendar-month']);
});

test('the task estimate uses one paired calendar, stages its Save, and commits only on Apply',()=>{
  const calendar=newRoadmap('План','2026-12-21');
  const task={id:'task',name:'План работ',team:'QA',start:'2026-12-21',end:'2026-12-23',release:'2027-01-11',
    estimate:null,color:'#b5a1d8',works:[]};
  const fields={},error={};
  let click,submit,popup,taskMarkup,mutations=0;
  const transitions=[];
  const panel={
    getBoundingClientRect(){return {height:this.markup?.includes('estimate-editor-title')?76:32};},
    set innerHTML(markup){
      this.markup=markup;
      for(const name of Object.keys(fields))delete fields[name];
      for(const input of markup.matchAll(/<input name="(estimate\w+)" type="text" data-date-input value="([^"]*)"/g)){
        fields[input[1]]={name:input[1],value:input[2],required:false,dispatchEvent(){},focus(){}};
      }
    },
    get innerHTML(){return this.markup;},
    querySelector:()=>({focus(){}})
  };
  const form={
    entries:[['name',task.name],['team',task.team],['start',task.start],['end',task.end],['release',task.release],['color',task.color]],
    addEventListener:(_type,handler)=>{click=handler;},elements:{namedItem:name=>fields[name]},
    querySelectorAll:()=>Object.values(fields)
  };
  const param={
    predecessorChoices,motion:{stop(){},play:(...args)=>transitions.push(args)},day,editedEndRange,optionalRange,range,esc:value=>value,PASTELS:[task.color],
    roadmap:()=>calendar,state:{},projectTeamForTask:()=>null,
    $:selector=>selector==='#task-estimate'?panel:selector==='#form-error'?error:selector==='#archive-confirm'?{querySelector:()=>({})}:selector==='#archive-task'?{}:null,
    input:()=>'',teamField:()=>'',paletteField:()=>'<fieldset class="palette-field"></fieldset>',syncWorkspace(){},requestAnimationFrame(){},
    FormData:class extends Map {constructor(form){super(form.entries);}getAll(){return [];}},
    uid:()=>crypto.randomUUID(),setTaskPlanningProcesses(){},
    dialog:(_title,markup,apply)=>{taskMarkup=markup;submit=apply;},openDatePicker:options=>{popup=options;},
    mutate:action=>{mutations++;action();}
  };
  const {taskForm,bindDateFields,dateFormData}=new Function(...Object.keys(param),
    core+section('const dateField','function calendarLabel')+section('function dateTextInput','function tabWithin')+
    section('const calendarIcon','function dateTextInput')+
    section('function taskTeamOptions','function workForm')+
    ';return {taskForm,bindDateFields,dateFormData};')(...Object.values(param));
  const choose=action=>panel.onclick({target:{closest:()=>({dataset:{estimateAction:action}})}});
  const open=()=>click({target:{closest:()=>({dataset:{datePicker:'estimateStart estimateEnd'},hasAttribute:()=>true})}});
  bindDateFields(form,calendar);
  taskForm(task);
  assert.doesNotMatch(taskMarkup,/Фактический диапазон с учётом работ/);
  assert.match(taskMarkup,/class="task-detail-grid"><fieldset class="palette-field">.*<div class="date-single-field">/);
  assert.match(panel.innerHTML,/＋ Добавить оценку калькулятора/);
  assert.equal(Object.keys(fields).length,0);
  choose('add');
  assert.deepEqual(transitions.at(-1).slice(2),[[{height:'32px'},{height:'76px'}],160]);
  assert.match(panel.innerHTML,/<h3[^>]*>Оценка калькулятора<\/h3><div class="task-estimate-editor">/);
  assert.deepEqual(Object.values(fields).map(field=>field.value),['','']);
  assert.equal(panel.innerHTML.match(/data-date-picker=/g).length,1);
  assert.match(panel.innerHTML,/class="period-icon" data-estimate-action="cancel".*<svg/);
  open();
  assert.equal(popup.action,'Сохранить');
  assert.equal(popup.paired,true);
  popup.apply(['2027-02-02','2027-02-04']);
  assert.equal(task.estimate,null);
  assert.equal(mutations,0);
  submit(dateFormData(form));
  assert.deepEqual(task.estimate,{start:'2027-02-02',end:'2027-02-04'});
  assert.equal(task.release,'2027-01-11');
  assert.equal(mutations,1);

  taskForm(task);
  assert.match(panel.innerHTML,/02\.02\.2027 — 04\.02\.2027/);
  assert.match(panel.innerHTML,/class="period-icon" data-estimate-action="edit" aria-label="Изменить оценку" title="Изменить оценку"><svg/);
  assert.match(panel.innerHTML,/class="period-icon" data-estimate-action="remove".*<svg/);
  choose('edit');open();
  popup.values[0]='2027-02-03'; // changes in a subsequently cancelled popup
  assert.equal(fields.estimateStart.value,'02.02.2027');
  open();
  popup.apply(['2027-03-02','2027-03-04']);
  assert.equal(fields.estimateStart.value,'02.03.2027');
  taskForm(task); // parent cancelled without calling Apply, then reopened
  assert.match(panel.innerHTML,/02\.02\.2027 — 04\.02\.2027/);
  assert.equal(mutations,1);
});
