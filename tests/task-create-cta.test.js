import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {chartWindow,distance,filteredRows,newRoadmap,slotLabels} from '../src/model.js';

const app=readFileSync(new URL('../src/app.js',import.meta.url),'utf8');
const css=readFileSync(new URL('../src/style.css',import.meta.url),'utf8');
const rowDataStart=app.indexOf('const rows=rowData(),labels=slotLabels(r);',app.indexOf('function render()'));
const declarations=app.slice(rowDataStart,app.indexOf('const priorBoard=',rowDataStart));
const prefix="$('#app').innerHTML=header()+";
const templateStart=app.indexOf(prefix,rowDataStart)+prefix.length;
const template=app.slice(templateStart,app.indexOf(';\nrenderedProjectId',templateStart));
const renderMarkup=new Function('r','view','model',
  'const {chartWindow,distance,filteredRows,slotLabels}=model;'+
  'const state={teams:[]},navigationQuarters=[],zoom=34,native=false,loadError=false,undoStack=[],detail="days",viewWindow=chartWindow(r);'+
  'const updateSlot=()=>"",competenceWorkFill=()=>"",headerSortButton=()=>"",quarterControls=()=>"",groupToggle=()=>"";const rowData=()=>filteredRows(r,view),projectChanged=()=>false,zoomPosition=()=>0,short=d=>d,stats=()=>"";'+
  'const listRow=()=>"<div class=task-row></div>",chartRow=()=>"<div class=chart-row></div>";'+
  'const quarterDividers=()=>"",offDayShading=()=>"",gridLines=()=>"",timeHeader=()=>"<div class=time-head></div>";'+declarations+'return '+template);

const model={chartWindow,distance,filteredRows,slotLabels};
const task={id:'first',team:'Команда',start:null,end:null,works:[]};

function checkSingleCTA(html) {
  assert.equal((html.match(/data-action="add-task"/g)||[]).length,1);
  assert.match(html,/<div class="task-head-top"><div><b class="task-head-title">ЗАДАЧИ И РАБОТЫ<\/b><span>\d+<\/span><\/div><button class="add-task-button" type="button" data-action="add-task" aria-label="Добавить задачу" title="Добавить задачу">.*<\/button><button data-action="filters"/);
  assert.match(html,/<span class="add-task-visual" aria-hidden="true"><svg [^>]*width="11" height="11">.*<\/svg>Задача<\/span>/);
  assert.doesNotMatch(html,/add-task-full|add-task-short/);
  assert.doesNotMatch(html,/add-task-row|Добавить новую задачу/);
  assert.doesNotMatch(html,/class="horizontal-scroll"/);
  assert.match(html,/class="board-scroll" tabindex="0" role="region"/);
  assert.match(html,/<footer><div class="legend">/);
}

test('one task creation control stays in the same header for empty, populated and filtered plans',()=>{
  const r=newRoadmap('Синтетика','2026-12-21');
  const view={teamFilters:[],slotFilters:[],collapsed:[]};
  const html=()=>renderMarkup(r,view,model);
  const empty=html();
  checkSingleCTA(empty);
  assert.match(empty,/<div class="list-rows"><\/div><div class="task-list-empty"><h3>Пока нет задач<\/h3><p>Добавьте первую задачу кнопкой выше\.<\/p>/);
  assert.doesNotMatch(empty,/Нет задач по фильтрам|reset-filters/);

  r.tasks.push(task);
  const filled=html();
  checkSingleCTA(filled);
  assert.match(filled,/class=task-row/);
  assert.doesNotMatch(filled,/task-list-empty/);

  view.slotFilters=[r.slots[0].id];
  const filtered=html();
  checkSingleCTA(filtered);
  assert.match(filtered,/<div class="list-rows"><\/div><div class="task-list-empty"><h3>Нет задач по фильтрам<\/h3><p>Измените фильтр, чтобы увидеть задачи<\/p>/);
  assert.match(filtered,/data-action="reset-filters">Сбросить фильтры<\/button>/);
  assert.doesNotMatch(filtered,/Пока нет задач|Добавьте первую задачу|class=task-row/);
  assert.deepEqual(view.slotFilters,[r.slots[0].id]);
});

test('CTA uses the title line height for its paint and keeps a transparent 32px target even on hover',()=>{
  assert.match(css,/\.task-head-top \.add-task-button\{[^}]*block-size:32px[^}]*font:inherit[^}]*background:transparent/);
  assert.match(css,/\.native-app\[data-appearance\] \.task-head-top \.add-task-button:hover\{\s*background:transparent/);
  assert.match(css,/\.add-task-button \.add-task-visual\{[^}]*block-size:1lh;padding:0 4px[^}]*line-height:1lh;font-weight:500[^}]*border-radius:4px[^}]*background:var\(--cta-fill\)/);
  assert.match(css,/\.add-task-button\[data-pointer-hover\] \.add-task-visual\{background:var\(--cta-hover\)\}/);
  assert.match(css,/--cta-ink:#7551ad;--cta-fill:#7551ad08;--cta-hover:#7551ad14/);
  assert.match(css,/--cta-ink:#d3b8f4;--cta-fill:#ad8be90a;--cta-hover:#ad8be91f/);
  assert.match(css,/\.task-head-top \.add-task-button:focus-visible\{outline:3px solid var\(--focus\);outline-offset:2px/);
  assert.doesNotMatch(css,/board-scroll::-webkit-scrollbar:horizontal/);
  assert.doesNotMatch(css,/add-task-row|add-task-bottom/);
});
