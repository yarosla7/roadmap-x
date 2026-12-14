import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {TEAM_ACCENTS} from '../src/teams.js';
import {competenceWorkFill} from '../src/competence-labels.js';
import * as model from '../src/model.js';
import {timelineDetail} from '../src/motion.js';
import {projectExcelSnapshot,weeklyCellKinds} from '../src/excel-snapshot.js';

const app=readFileSync(new URL('../src/app.js',import.meta.url),'utf8');
const readFunction=name=>{
  const start=app.indexOf('function '+name+'(');
  const next=app.slice(start+1).search(/\n(?:async )?function /);
  const end=next+start+1;
  assert.ok(start>=0&&end>start,name);
  return app.slice(start,end);
};
const {barGeometry,chartRow}=new Function('model','competenceWorkFill','TEAM_ACCENTS',
  "const {add,distance,displayRange,hasDate,completeRange,taskRange,scheduleWork,applicableUnavailable,isAvailable,taskTeamFilterKey,taskTeamScope,BAR_PALETTE}=model;"+
  app.match(/^const OPEN_TAIL_WIDTH=.*;/m)[0]+
  "const esc=String,boundsLabel=JSON.stringify; let viewWindow,zoom,plan;const roadmap=()=>plan;"+
  ['periodDate','position','barGeometry','hatchHTML','classicTaskFills','readableClassicFill','readableClassicTeam','separatedTeamFill','familyStyle','offDayShading','taskLabelStyle','teamDisplayColor','teamBarColor','chartRow'].map(readFunction).join('\n')+
  "return {barGeometry,chartRow:(row,roadmap,window,scale)=>{plan=roadmap;viewWindow=window;zoom=scale;return chartRow(row,offDayShading(plan),new Map(plan.slots.map(s=>[s.id,{fill:competenceWorkFill(s),label:model.slotLabels(plan).get(s.id)}])));}};"
)(model,competenceWorkFill,TEAM_ACCENTS);

const anchor='2026-12-07',date='2027-02-13',window={start:anchor,end:'2027-09-13'};
test('a projected tail stays beside its anchor at daily, quarterly and two-quarter zoom',()=>{
  assert.equal(timelineDetail(34,800),'days');
  assert.equal(timelineDetail(8,800),'quarter');
  for(const scale of [34,8,4]){
    const x=model.distance(window.start,date)*scale;
    const end=barGeometry({start:null,end:date},window,scale);
    const start=barGeometry({start:date,end:null},window,scale);
    assert.equal(end.left,x-160);
    assert.equal(end.left+end.width,x+scale);
    assert.equal(start.left,x);
    assert.equal(start.width,scale+160);
    assert.deepEqual(end.hatchRange,{start:date,end:date});
    assert.deepEqual(start.hatchRange,end.hatchRange);
    assert.equal(end.hatchOffset,160);
    assert.equal(start.hatchOffset,0);
  }
  assert.equal(barGeometry({start:null,end:null},window,8),null);
});
test('Fit reserves visual space for open tails and keeps real date bounds',()=>{
  const fit=new Function('model','plan','window',
    'const {distance,hasDate,taskRange,add}=model;'+app.match(/^const OPEN_TAIL_WIDTH=.*;/m)[0]+
    'let viewWindow=window,zoom,board={}; const $=()=>board,busy=()=>false,roadmap=()=>plan,timelineViewport=()=>800;'+
    'const setZoom=value=>{zoom=value},syncWorkspace=()=>{};'+readFunction('planBounds')+readFunction('fitPlan')+
    'fitPlan();return {calculated:planBounds(plan),zoom,left:board.scrollLeft};');
  const plan=model.newRoadmap('Synthetic',anchor);
  const last='2027-05-17';
  plan.tasks=[{start:null,end:date,works:[]},{start:last,end:null,works:[]}];
  const fitted=fit(model,plan,window);
  assert.deepEqual(fitted.calculated,{start:date,end:last});
  assert.equal(fitted.zoom,(800-30-320)/(model.distance(date,last)+3));
  assert.equal(fitted.left,(model.distance(window.start,date)-1)*fitted.zoom-160);
});
test('bounds near either horizon leave a finite display gutter',()=>{
  const r=model.newRoadmap('Synthetic',anchor);
  const end=model.add(model.horizonEnd(anchor),-2);
  const start=model.add(anchor,2);
  r.tasks=[{start:end,end:null,works:[]},{start:null,end:start,works:[]}];
  const padded=model.chartWindow(r);
  assert.ok(model.distance(end,padded.end)>=14);
  assert.ok(model.distance(padded.start,start)>=14);
  assert.equal(barGeometry({start:end,end:null},padded,8).width,8+Math.min(160,8*model.distance(end,padded.end)));
  assert.equal(barGeometry({start:null,end:start},padded,8).width,8+Math.min(160,8*model.distance(padded.start,start)));
});
test('actual markup isolates the fade from labels and the available handle',()=>{
  const r=model.newRoadmap('Synthetic',anchor),slot=r.slots[0].id;
  const task={id:'task',name:'Synthetic task title',team:'Example',color:model.COLORS[0],start:null,end:null,
    estimate:{start:anchor,end:date},release:date,works:[{start:null,end:date,slotId:slot}]};
  const left=chartRow({task},r,window,8);
  assert.match(left,/open-start/);
  assert.doesNotMatch(left,/data-edge="start"/);
  assert.match(left,/class="open-ink"[^>]*>.*<\/span><span class="bar-label"><span>Synthetic task title<\/span><\/span><span class="handle right"/);
  assert.match(left,/class="estimate"/);
  assert.match(left,/title="Релиз 13\.02\.2027"/);
  task.works[0]={id:'work',name:'Work title',start:date,end:null,slotId:slot};
  const right=chartRow({task,work:task.works[0]},r,window,34);
  assert.match(right,/open-end/);
  assert.match(right,/<\/span><span class="handle left"[^>]*><\/span><span class="bar-label"><\/span>/);
  assert.doesNotMatch(right,/data-edge="end"/);
  task.works[0].start=null;
  assert.doesNotMatch(chartRow({task},r,window,8),/class="bar /);
});
test('weekly export does not turn a projected tail into work or export an estimate',()=>{
  const r=model.newRoadmap('Synthetic',anchor),slot=r.slots[0].id;
  const t={id:'task',name:'Task',team:'Example',color:model.COLORS[0],start:null,end:null,
    estimate:{start:'2029-01-01',end:'2029-02-01'},release:date,works:[
      {id:'partial',name:'Partial',slotId:slot,start:date,end:null, scheduleMode:'fixed'},
      {id:'undated',name:'Undated',slotId:slot,start:null,end:null, scheduleMode:'fixed'},
    ]};
  r.tasks=[t];
  const initial=structuredClone(r);
  const snap=projectExcelSnapshot(r,{exportedAt:new Date('2026-11-29T11:00:00Z')});
  assert.equal(snap.tasks[0].release,date);
  assert.ok(snap.end<'2029-01-01');
  assert.ok(weeklyCellKinds(snap.tasks[0].rows[0],snap.weeks).every(value=>value===null||value==='closed'));
  assert.deepEqual(r,initial);
});

test('work bars have role fills independent of parent, with text confined to tooltip and accessible name',()=>{
  const plan=model.newRoadmap('Synthetic',anchor);
  const slot=plan.slots.find(s=>s.systemCompetence?.role==='backend'&&s.systemCompetence.ordinal===2);
  const work={id:'w',name:'Короткая работа',slotId:slot.id,start:anchor,end:anchor,scheduleMode:'working',requestedStart:anchor,durationDays:1};
  const task={id:'t',name:'Parent',color:'#123456',works:[work],start:null,end:null,team:''};
  const before=structuredClone(plan);
  const render=()=>chartRow({task,work},plan,window,8);
  const first=render();
  assert.match(first,/--color:#D0B9DF;/);
  assert.match(first,/title="Короткая работа · Backend 2:/);
  assert.match(first,/aria-label="Короткая работа · Backend 2:/);
  assert.match(first,/class="work-segment"/);
  assert.match(first,/class="bar-label"><\/span>/);
  assert.match(chartRow({task},plan,window,8),/--color:#123456;/);
  task.color=model.COLORS[1];assert.equal(render(),first);
  assert.deepEqual(plan,before);
});

test('parent captions render ink without chips or glyph outlines in both materials',()=>{
  const paint=new Function('BAR_PALETTE',readFunction('taskLabelStyle')+';return taskLabelStyle;')(model.BAR_PALETTE);
  const css=readFileSync(new URL('../src/style.css',import.meta.url),'utf8');
  assert.doesNotMatch(css,/\.task-bar \.bar-label > span\s*\{[^}]*background:/);
  assert.match(css,/\.native-app\[data-appearance\] \.task-bar \.bar-label\s*\{\s*background:transparent/);
  assert.doesNotMatch(css,/\.task-bar \.bar-label\s*\{[^}]*text-stroke/);
  const task=model.BAR_PALETTE.families[0].value;
  const tealGlass=paint('#65A9B2',task,false,true);
  assert.match(tealGlass,/--glass-label-dark:#fff9ff;/);
  assert.match(tealGlass,/--glass-label-shadow-dark:0 1px 3px #211a27;/);
  const softFallback=paint('#FFFFFF','#0B1020',false,true);
  assert.match(softFallback,/--glass-label-dark:#fff9ff;/);
  assert.match(softFallback,/--glass-label-shadow-dark:0 1px 3px #211a27;/);
  for(const [team] of [...TEAM_ACCENTS,['#0A1020']]){
    for(const fill of [...model.BAR_PALETTE.families.map(f=>f.value),'#0B1020','#777777','#FFFFFF']){
      for(const glass of [false,true]){
        const style=paint(team,fill,true,glass),prefix=glass?'glass-':'';
        assert.match(style,new RegExp('--'+prefix+'label-light:#[a-f0-9]{6};'));
        assert.match(style,new RegExp('--'+prefix+'label-dark:#[a-f0-9]{6};'));
        assert.doesNotMatch(style,/--(?:glass-)?edge-/);
      }
    }
  }
});

test('work chart exposes valid bounds for masking overlapping availability in Classic',()=>{
  const plan=model.newRoadmap('Synthetic',anchor);
  const slot=plan.slots[0];
  const work={id:'synthetic-work',name:'Work',slotId:slot.id,start:'2027-02-13',end:'2027-02-20'};
  slot.unavailable.push({start:'2027-02-12',end:'2027-02-16'});
  const task={id:'synthetic-task',name:'Task',team:'',works:[work]};
  const html=chartRow({task,work},plan,window,8);
  assert.match(html,/^<div style="--work-left:[0-9.]+px;--work-right:[0-9.]+px"/);
  assert.match(html,/class="vacation" style="left:[0-9.]+px;width:[0-9.]+px;--absence-left:[0-9.]+px"/);
  assert.match(html,/class="vacation-hatch"/);
});

test('Vice City keeps seven light task swatches distinct from all six team accents',()=>{
  const accent=new Function('BAR_PALETTE',readFunction('teamDisplayColor')+';return teamDisplayColor;')(model.BAR_PALETTE);
  const channels=hex=>hex.slice(1).match(/../g).map(value=>parseInt(value,16));
  const families=model.BAR_PALETTE.families;
  assert.equal(new Set(model.COLORS).size,7);
  for(const [key] of TEAM_ACCENTS){
    for(const family of families){
      const team=channels(accent(key,null,family.value));
      for(const mode of ['light','dark']){
        const task=channels(family[mode].parent);
        assert.ok(Math.hypot(...task.map((v,i)=>v-team[i]))>=45, key+' '+family.name+' '+mode);
        assert.ok(task[0]*.2126+task[1]*.7152+task[2]*.0722>=180);
      }
    }
  }
  assert.equal(accent('#123456',null,model.COLORS[0]),'#123456');
});

test('light Classic lifts similar team colours without darkening the warm edge',()=>{
  const {accent,fills,edge}=new Function('BAR_PALETTE',
    ['teamDisplayColor','classicTaskFills','readableClassicFill','readableClassicTeam'].map(readFunction).join('\n')+
    ';return {accent:teamDisplayColor,fills:classicTaskFills,edge:readableClassicTeam}')(model.BAR_PALETTE);
  for(const [key] of TEAM_ACCENTS){
    const base=accent(key,'light');
    for(const color of model.COLORS){
      const team=edge(base,fills(color)[0]);
      for(const i of [1,3,5]){
        assert.ok(parseInt(team.slice(i,i+2),16)>=parseInt(base.slice(i,i+2),16));
      }
    }
  }
  assert.equal(accent('#D5B58D','dark'),'#C69143');
  assert.equal(edge(accent('#D5B58D','light'),fills('#F7E569')[0]),'#ffefe1');
});
