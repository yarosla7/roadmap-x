import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {normalizeZoom,anchoredTimelineScroll,timelineDetail,createViewMotion} from '../src/motion.js';

test('zoom uses the same finite bounds and rounding for all inputs',()=>{
  assert.equal(normalizeZoom(-5),.5);
  assert.equal(normalizeZoom(1.017),1.015625);
  assert.equal(normalizeZoom(100),64);
  assert.equal(normalizeZoom(Infinity),null);
  assert.equal(normalizeZoom(NaN),null);
});
test('zoom preserves a fractional day under the cursor or viewport midpoint',()=>{
  const left=759.7,viewport=640,oldZoom=12;
  for(const anchor of [undefined,180.33]){
    const zoomed=anchoredTimelineScroll({left,viewport,oldZoom,newZoom:18,anchor,maxScroll:9000});
    const back=anchoredTimelineScroll({left:zoomed,viewport,oldZoom:18,newZoom:oldZoom,anchor,maxScroll:9000});
    assert.ok(Math.abs(left-back)<1e-9);
  }
});
test('anchor clamps scroll at both ends and ignores points outside the timeline',()=>{
  assert.equal(anchoredTimelineScroll({left:0,viewport:500,oldZoom:20,newZoom:10,maxScroll:150}),0);
  assert.equal(anchoredTimelineScroll({left:140,viewport:500,oldZoom:10,newZoom:20,anchor:600,maxScroll:300}),300);
  assert.equal(anchoredTimelineScroll({left:4,viewport:500,oldZoom:10,newZoom:20,anchor:-20,maxScroll:300}),8);
});
test('timeline hides daily grid at quarter and two-quarter scales',()=>{
  const viewport=840;
  assert.equal(timelineDetail(34,viewport),'days');
  assert.equal(timelineDetail(12,viewport),'weeks');
  assert.equal(timelineDetail(9,viewport),'quarter');
  assert.equal(timelineDetail(4.6,viewport),'overview');
});
test('rapid transitions cancel the previous effect without clearing its replacement',async()=>{
  const animations=[];
  const target={animate(){
    let resolve,reject;
    const finished=new Promise((accept,decline)=>{resolve=accept;reject=decline;});
    const a={finished,resolve,cancelled:0,cancel(){this.cancelled++;reject(new Error('cancelled'));}};
    animations.push(a);return a;
  }};
  let reduced=false;
  const motion=createViewMotion(()=>reduced);
  motion.play('project',target,[{},{}],150);
  motion.play('project',target,[{},{}],150);
  assert.equal(animations[0].cancelled,1);
  await Promise.resolve();
  motion.play('zoom',target,[{},{}],150);
  reduced=true;
  motion.stop();
  assert.equal(animations[1].cancelled,1);
  assert.equal(animations[2].cancelled,1);
  motion.play('project',target,[{},{}],150);
  assert.equal(animations.length,3);
});

test('native accessibility and WebKit media settings drive the same reduced-motion behavior',()=>{
  const read=path=>readFileSync(new URL(path,import.meta.url),'utf8');
  const app=read('../src/app.js'),style=read('../src/style.css'),native=read('../native/App.swift');
  assert.match(native,/"reduceMotion":workspace\.accessibilityDisplayShouldReduceMotion/);
  assert.match(native,/if workspace\.accessibilityDisplayShouldReduceMotion \{ chrome\?\.cancelTabMotion\(\) \}/);
  assert.match(app,/createViewMotion\(\(\)=>motionPreference\.matches\|\|document\.documentElement\.classList\.contains\('reduce-motion'\)\)/);
  assert.match(app,/motionPreference\.addEventListener\('change',\(\)=>motion\.stop\(\)\)/);
  assert.match(app,/classList\.toggle\('reduce-motion',event\.detail\.reduceMotion\);if\(event\.detail\.reduceMotion\)motion\.stop\(\)/);
  assert.match(style,/\.reduce-motion #editor,\.reduce-motion #date-picker\{animation:none;transition:none\}/);
});

test('task group and filter effects start after the new content is rendered',()=>{
  const app=readFileSync(new URL('../src/app.js',import.meta.url),'utf8');
  const start=app.indexOf('function renderTaskRows()'),end=app.indexOf('function resetFilters()',start);
  const calls=[];
  const renderTaskRows=new Function('render','motion','$',app.slice(start,end)+'return renderTaskRows;')(
    ()=>calls.push('render'),{play:(key,target)=>calls.push([key,target])},selector=>selector);
  renderTaskRows();
  assert.deepEqual(calls,['render',['task-list','.list-rows'],['task-chart','.chart-rows']]);
  assert.match(app,/function startDrag\(e\) \{\s*if\(e.button!==0\)return;\s*if\(cancelActiveDrag\|\|!e.isPrimary\)return;\s*e.preventDefault\(\);\s*motion.stop\(\);/);
});

const app=readFileSync(new URL('../src/app.js',import.meta.url),'utf8');
const drag=app.slice(app.indexOf('function hasDependencies('),app.indexOf('function paintDependencies('))+app.slice(app.indexOf('function activateBar(bar)'),app.indexOf("document.addEventListener('keydown',e=>",app.indexOf('function startDrag(e)')));

test('bar resize blocks browser selection, paints once per date and releases a cancelled gesture',()=>{
  const flags=()=>{const values=new Set();return {add:name=>values.add(name),remove:name=>values.delete(name),has:name=>values.has(name)};};
  const listeners=new Map(),painted=[],calls=[];
  let captured=false,blocked=false;
  const task={id:'task',start:'2027-02-24',end:'2027-02-26',works:[]};
  const board={scrollLeft:0,classList:flags()};
  const bar={dataset:{task:task.id,action:'edit-task'},classList:flags(),style:{setProperty(){}},
    setPointerCapture(){captured=true;},hasPointerCapture:()=>captured,releasePointerCapture(){captured=false;},
    addEventListener:(name,fn)=>listeners.set(name,fn),removeEventListener:name=>listeners.delete(name),
    querySelector:()=>null,querySelectorAll:()=>[],insertAdjacentHTML:()=>painted.push('hatches')};
  const feedback={style:{},setAttribute(){},remove(){calls.push('remove feedback');}};
  const inputs={
    native:null,motion:{stop(){}},roadmap:()=>({tasks:[task]}),taskRange:t=>({start:t.start,end:t.end}),
    $:()=>board,document:{createElement:()=>feedback,body:{append(){}}},zoom:20,
    editedTaskRange:()=>({start:task.start,end:'2027-03-01'}),
    barGeometry:()=>({left:30,width:60,hatchRange:task,hatchOffset:0}),viewWindow:{},hasDate:()=>true,
    add:()=> '2027-03-01',resizeTaskRange:()=>({start:task.start,end:'2027-03-01'}),
    boundsLabel:()=> '24.02.2027 — 01.03.2027',hatchHTML:()=>'',taskTeamScope:()=>null,
    window:{innerWidth:1000},cancelAnimationFrame(){},syncWorkspace(){},
    withDialogOpener:(_el,callback)=>callback(),act:()=>calls.push('open'),render:()=>calls.push('render'),
    mutate:callback=>{callback();calls.push('commit');return true;},notify(){}
  };
  const open=new Function(...Object.keys(inputs),'let cancelActiveDrag=null,lastBarGesture=null;const handledBarClicks=new WeakSet();'+drag+'return startDrag;')(...Object.values(inputs));
  const down={button:0,isPrimary:true,currentTarget:bar,target:{dataset:{edge:'end'}},pointerId:1,clientX:100,preventDefault(){blocked=true;}};
  open(down);
  assert.ok(blocked&&captured&&board.classList.has('bar-gesture'));
  listeners.get('pointermove')({pointerId:1,clientX:120,clientY:100});
  listeners.get('pointermove')({pointerId:1,clientX:125,clientY:100});
  assert.equal(painted.length,1);
  listeners.get('lostpointercapture')({pointerId:1});
  assert.deepEqual(calls,['remove feedback','render']);
  assert.ok(!captured&&!board.classList.has('bar-gesture')&&!bar.classList.has('dragging'));
  assert.equal(listeners.size,0);

  open(down);
  listeners.get('pointerup')({pointerId:1,preventDefault(){}});
  assert.equal(calls.at(-1),'open');
  open(down);
  listeners.get('pointermove')({pointerId:1,clientX:120,clientY:100});
  listeners.get('pointerup')({pointerId:1,preventDefault(){}});
  assert.equal(calls.at(-1),'commit');
  assert.equal(task.end,'2027-03-01');
  assert.equal(calls.filter(value=>value==='open').length,1);
});
