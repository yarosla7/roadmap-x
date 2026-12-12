import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {add, newRoadmap, recalculateRoadmap} from '../src/model.js';
import {excelSerial, projectExcelSnapshot, weeklyCellKinds} from '../src/excel-snapshot.js';
import {buildRoadmapXlsx} from '../src/excel-export.js';
import {example, exportedAt, longExample} from '../work/excel-a/fixture.mjs';
import {addGapTask} from '../work/excel-weekly-v3/fixture.mjs';
import {samplePlan as layoutSample} from '../work/excel-weekly-v4/fixture.mjs';
import {demoPlan,technicalPlan} from '../work/excel-weekly-v5/fixture.mjs';

const project=plan=>projectExcelSnapshot(plan,{exportedAt});
function rowWeeks(snapshot,row) {
  const kinds=weeklyCellKinds(row,snapshot.weeks);
  return new Map(snapshot.weeks.map((week,i)=>[week.monday,kinds[i]]));
}
const workDates=row=>row.segments.flatMap(({start,end})=>{
  const dates=[];
  for (let value=start;value<=end;value=add(value,1)) dates.push(value);
  return dates;
});

test('W01/W11: one visible sheet, XLSX ZIP32 and safe technical filename', async()=>{
  const {plan}=example();
  const result=await buildRoadmapXlsx(plan,{exportedAt});
  assert.equal(result.sheetCount,1);
  assert.equal(result.mime,'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  assert.match(result.filename,/^rm-x-roadmap-20261129-110000\.xlsx$/);
  assert.deepEqual([...result.bytes.slice(0,4)],[80,75,3,4]);
});

test('W02: real Mondays, continuous weeks and attribution by Monday, including a five-Monday month',()=>{
  const {plan}=example();
  const snapshot=project(plan);
  const weeks=snapshot.weeks;
  assert.equal(weeks.length,12);
  assert.equal(weeks[0].monday,'2026-12-21');
  assert.equal(weeks.at(-1).sunday,'2027-03-14');
  assert.ok(weeks.every(w=>new Date(w.monday+'T00:00:00Z').getUTCDay()===1));
  assert.ok(weeks.slice(1).every((w,i)=>w.serial===weeks[i].serial+7 && w.monday===add(weeks[i].sunday,1)));
  assert.deepEqual(weeks.slice(0,4).map(w=>[w.monday,w.sunday,w.month]),[
    ['2026-12-21','2026-12-27','2026-12'],['2026-12-28','2027-01-03','2026-12'],
    ['2027-01-04','2027-01-10','2027-01'],['2027-01-11','2027-01-17','2027-01']]);
  assert.equal(project(longExample(731)).weeks.filter(w=>w.month==='2027-03').length,5);
  assert.equal(weeks.filter(w=>w.month==='2027-01').length,4);
});

test('W03/W04: selected snapshot in task order and stable slots with distinct business labels',()=>{
  const {library,plan}=example();
  const task=plan.tasks[1];
  const repeated={...task.works[0],id:'second-real-work',name:'Совместная сверка'};
  task.works.push(repeated);
  const anotherSlot=plan.slots.find(slot=>slot.name==='Бэк 2');
  anotherSlot.name='Бэк';
  task.works.push({...plan.tasks[2].works[0],id:'real-work-other-slot'});
  plan.slots.push({id:'reserved-label-slot',name:'Бэк (слот 1)',unavailable:[]});
  const raw=JSON.stringify(library);
  const snap=project(plan);
  assert.equal(JSON.stringify(library),raw);
  assert.deepEqual(snap.tasks.map(task=>task.name),plan.tasks.map(task=>task.name));
  assert.deepEqual(snap.tasks[1].rows.map(r=>r.kind),['work','work']);
  assert.equal(snap.tasks[1].rows[0].competence,'Бэк (слот 2)');
  assert.equal(snap.tasks[1].rows[1].competence,'Бэк (слот 3)');
  assert.equal(snap.tasks[2].team,'A');
  assert.equal(snap.tasks[2].rows[0].competence,'Бэк (слот 3)');
  assert.equal(snap.tasks[3].team,'B');
  assert.equal(snap.tasks[3].rows[0].competence,'Бэк (слот 2)');
  assert.equal(snap.tasks[1].rows[0].slotId,task.works[1].slotId);
  assert.ok(!JSON.stringify(snap).includes('Совместная сверка'));
  assert.ok(!JSON.stringify(snap).includes('Прежний календарь'));
  plan.tasks[0].name='Поздняя правка';
  assert.notEqual(snap.tasks[0].name,plan.tasks[0].name);
});

test('W05/W07: closed New Year week is clear, partial weeks keep work and exceptions override closures',()=>{
  const {plan}=example();
  const snap=project(plan), row=snap.tasks[0].rows[0];
  assert.deepEqual(workDates(row),['2026-12-30','2027-01-11','2027-01-12']);
  const bands=rowWeeks(snap,row);
  assert.equal(bands.get('2026-12-28'),'work');
  assert.equal(bands.get('2027-01-04'),'closed');
  assert.equal(bands.get('2027-01-11'),'work');
  assert.equal(snap.weeks.find(w=>w.monday==='2027-01-04').closed,true);
  const source=JSON.stringify(plan);
  plan.calendar.exceptions.push({date:'2027-01-09',working:true});
  recalculateRoadmap(plan);
  const changed=project(plan);
  assert.equal(changed.weeks.find(w=>w.monday==='2027-01-04').closed,false);
  assert.equal(rowWeeks(changed,changed.tasks[0].rows[0]).get('2027-01-04'),'work');
  assert.equal(JSON.parse(source).tasks[0].works[0].end,'2027-01-12');
});

test('W06/W08: team and slot scope, grey-only week, mixed week and real working Saturday',()=>{
  const {plan}=example();
  const snap=project(plan);
  const [affected,otherSlot,otherTeam]=snap.tasks.slice(1).map(task=>task.rows[0]);
  assert.deepEqual(workDates(affected),['2027-02-19','2027-02-24','2027-02-25']);
  for (const row of [otherSlot,otherTeam]) assert.deepEqual(workDates(row),['2027-02-19','2027-02-20','2027-02-24']);
  for (const monday of ['2027-02-15','2027-02-22']) {
    assert.equal(rowWeeks(snap,affected).get(monday),'workVacation');
    assert.equal(rowWeeks(snap,otherSlot).get(monday),'work');
    assert.equal(rowWeeks(snap,otherTeam).get(monday),'work');
  }
  assert.equal(rowWeeks(snap,affected).get('2027-03-01'),'vacation');
  assert.equal(rowWeeks(snap,otherTeam).get('2027-03-01'),'vacation'); // historical global scope
  assert.equal(rowWeeks(snap,otherSlot).get('2027-03-01'),null);
  assert.equal(snap.weeks.find(w=>w.monday==='2027-02-15').days[5].effectiveWorking,true);
});

test('W09: pinned legacy/federal, fixed unchanged, incomplete ranges and preliminary calendar',()=>{
  const {plan,sourceLegacy}=example();
  const originalFixed=plan.tasks[0].works[1];
  originalFixed.slotId=plan.slots.find(slot=>slot.name==='ИТ').id;
  const before=structuredClone(originalFixed);
  const snap=project(plan);
  const fixed=snap.tasks[0].rows[1];
  assert.deepEqual(originalFixed,before);
  assert.equal(originalFixed.start,null);
  assert.equal(originalFixed.end,'2027-01-01');
  assert.deepEqual(fixed.segments,[]);
  assert.ok(weeklyCellKinds(fixed,snap.weeks).every(x=>x===null||x==='closed'));
  const legacy=project(sourceLegacy);
  assert.deepEqual(workDates(legacy.tasks[0].rows[0]),['2026-12-30','2026-12-31','2027-01-01']);
  assert.equal(legacy.weeks.find(w=>w.monday==='2027-01-04').closed,false);
  plan.tasks[0].works[1].start='2027-01-04';
  plan.tasks[0].works[1].end='2027-01-10';
  const fixedPlan=project(plan);
  assert.equal(rowWeeks(fixedPlan,fixedPlan.tasks[0].rows[1]).get('2027-01-04'),'closed');
  const long=project(longExample(731));
  const jan=long.weeks.find(w=>w.monday==='2028-01-10');
  assert.equal(jan.days[0].status,'preliminary');
  assert.equal(jan.days[0].effectiveWorking,true);
  assert.throws(()=>project({...plan,calendar:{...plan.calendar,base:{...plan.calendar.base,dataVersion:'unknown'}}}),/версия базы/);
});

test('W10: releases remain independent and a 731-day range stays in one sheet',async()=>{
  const plan=longExample(731);
  const snap=project(plan);
  const task=snap.tasks[0];
  assert.equal(snap.weeks.length,107);
  assert.equal(task.release,add(plan.anchor,730));
  assert.ok(snap.weeks.at(-3).monday<=task.release&&task.release<=snap.weeks.at(-3).sunday);
  assert.deepEqual(snap.tasks.at(-1).rows.map(r=>r.kind),['work']);
  assert.equal((await buildRoadmapXlsx(plan,{exportedAt})).sheetCount,1);
  const {plan:normal}=example();
  const ordinary=project(normal);
  assert.equal(ordinary.tasks[0].release,'2026-12-31');
  assert.equal(ordinary.tasks[0].rows.length,1);
});

test('W11: empty plan, undated and manual tasks; serial boundary and early validation',async()=>{
  const empty=newRoadmap('Пустой','2026-12-21');
  assert.equal(project(empty).tasks.length,0);
  assert.equal((await buildRoadmapXlsx(empty,{exportedAt})).sheetCount,1);
  const {plan}=example();
  const fillPlan={...empty,tasks:[{...plan.tasks[0],works:[],estimate:null,release:null,start:null,end:null}]};
  let snap=project(fillPlan);
  assert.equal(snap.tasks[0].team,'Север');
  assert.equal(snap.tasks[0].rows[0].kind,'deadline');
  assert.equal(snap.tasks[0].rows[0].competence,undefined);
  assert.ok(weeklyCellKinds(snap.tasks[0].rows[0],snap.weeks).every(x=>x===null||x==='closed'));
  Object.assign(fillPlan.tasks[0],{start:'2026-12-23',end:'2027-01-15'});
  snap=project(fillPlan);
  assert.equal(rowWeeks(snap,snap.tasks[0].rows[0]).get('2027-01-04'),'closed');
  assert.equal(excelSerial('1900-01-01'),1);
  assert.equal(excelSerial('1900-02-28'),59);
  assert.equal(excelSerial('1900-03-01'),61);
  assert.equal(excelSerial('2027-01-01'),46388);
  assert.equal(excelSerial('2028-02-29')-excelSerial('2028-02-28'),1);
  assert.throws(()=>excelSerial('1899-12-31'),/вне диапазона/);
  assert.throws(()=>excelSerial('1900-02-29'),/Некорректная дата/);
  const distant=longExample(120_000);
  await assert.rejects(buildRoadmapXlsx(distant,{exportedAt}),/16 384 столбцов/);
  const dense=longExample(40_000), original=dense.tasks[0].works[0];
  const slots=Array.from({length:160},(_,i)=>({id:`slot-${i}`,name:`Слот ${i}`,unavailable:[]}));
  dense.slots.push(...slots);
  dense.tasks=Array.from({length:7},(_,i)=>({...dense.tasks[0],id:`dense-${i}`,
    works:slots.map((slot,j)=>({...original,id:`w-${i}-${j}`,slotId:slot.id}))}));
  await assert.rejects(buildRoadmapXlsx(dense,{exportedAt}),/5 000 000 ячеек/);
});

test('W04/W11: asynchronous build captures applied state, validates text and fails on stale calculated edges',async()=>{
  const {plan}=example();
  plan.tasks[0].name='  \t=SUM(1,2) & < > " _x005F_';
  const raw=JSON.stringify(plan);
  assert.equal(project(plan).tasks[0].name,plan.tasks[0].name);
  const pending=buildRoadmapXlsx(plan,{exportedAt});
  assert.equal(JSON.stringify(plan),raw);
  const before=structuredClone(plan);
  plan.tasks[0].name='Правка после запуска';
  assert.deepEqual((await pending).bytes,(await buildRoadmapXlsx(before,{exportedAt})).bytes);
  plan.tasks[0].name='Плохой\u0001 символ';
  assert.throws(()=>project(plan),/название задачи.*недопустимый/);
  plan.tasks[0].name='График';
  plan.tasks[0].works[0].end='2027-01-13';
  assert.throws(()=>project(plan),/не согласован/);
});

test('W05/W09: shared calendar projection equals the 730 independent matrix dates',()=>{
  const {plan}=example();
  plan.anchor='2026-01-01';
  plan.tasks[0].release='2027-12-31';
  const dates=new Map(project(plan).weeks.flatMap(w=>w.days).map(d=>[d.value,d]));
  const matrix=readFileSync(new URL('fixtures/ru-calendar-2026-2027.txt',import.meta.url),'utf8').split('\n')
    .flatMap(line=>{const m=line.match(/^(\d{4}-\d{2}-\d{2})\s*\|\s*\d\s*\|\s*([01])/);return m?[[m[1],m[2]==='1']]:[];});
  assert.equal(matrix.length,730);
  for (const [day,working] of matrix) assert.equal(dates.get(day).baseWorking,working,day);
  assert.equal(dates.get('2027-02-28').effectiveWorking,true);
  assert.equal(dates.get('2027-03-01').effectiveWorking,false);
});

test('v3: three Back works give one role row, two occupied weeks and one empty week between',()=>{
  const {plan}=example();
  const gap=addGapTask(plan);
  assert.equal(gap.works.length,3);
  const before=JSON.stringify(plan);
  const snap=project(plan);
  const rows=snap.tasks.at(-1).rows;
  assert.equal(rows.length,1);
  const [row]=rows;
  assert.equal(snap.tasks.at(-1).team,'Команда C');
  assert.equal(row.competence,'Бэк');
  assert.deepEqual([...new Set(workDates(row))],['2027-03-09','2027-03-10','2027-03-11','2027-03-23']);
  const bands=rowWeeks(snap,row);
  assert.equal(bands.get('2027-03-08'),'work');
  assert.equal(bands.get('2027-03-15'),null);
  assert.equal(bands.get('2027-03-22'),'work');
  assert.equal([...bands.values()].filter(kind=>kind==='work'||kind==='workVacation').length,2);
  assert.equal(JSON.stringify(plan),before);
});

test('v3: estimates outside either edge and different work titles leave the entire workbook byte-identical',async()=>{
  const {plan}=example();
  const original=await buildRoadmapXlsx(plan,{exportedAt});
  const baseline=project(plan);
  plan.tasks[0].estimate={start:'1885-05-01',end:'1885-05-12'};
  plan.tasks[1].estimate={start:'2090-02-01',end:'2090-02-11'};
  plan.tasks[0].works[0].name='Не должно печататься \u0001';
  const raw=JSON.stringify(plan);
  const changed=await buildRoadmapXlsx(plan,{exportedAt});
  const snapshot=project(plan);
  assert.deepEqual(changed.bytes,original.bytes);
  assert.deepEqual(baseline,snapshot);
  assert.equal(JSON.stringify(plan),raw);
  assert.ok(snapshot.tasks.every(task=>task.rows.every(r=>r.kind!=='estimate')));
});

test('v4: business columns preserve the team and arbitrary used competences separately',()=>{
  const plan=layoutSample();
  const before=JSON.stringify(plan);
  const snap=project(plan);
  assert.equal(snap.tasks[1].team,'A');
  assert.deepEqual(snap.tasks[1].rows.map(row=>row.competence),['Бэк','ИТ','Дизайн','Архитектура данных']);
  assert.equal(snap.tasks[1].release,plan.tasks[1].release);
  assert.equal(snap.tasks[0].rows[0].competence,'НТ');
  assert.equal(snap.tasks[2].rows[0].competence,'Бэк 2');
  assert.equal(snap.tasks[3].team,'B');
  assert.equal(snap.tasks[3].rows[0].competence,'Бэк');
  assert.equal(snap.tasks.at(-1).rows[0].competence,undefined);
  assert.equal(snap.tasks.at(-1).rows[0].kind,'deadline');
  assert.ok(!JSON.stringify(snap).includes('Внутреннее имя'));
  assert.equal(JSON.stringify(plan),before);
});

test('v5: clean demo has one task, one team and only its seven different competences',()=>{
  const plan=demoPlan();
  for (const slot of plan.slots) delete slot.systemCompetence; // The already delivered demo predates provenance.
  const snap=project(plan);
  assert.equal(snap.tasks.length,1);
  const [task]=snap.tasks;
  assert.equal(task.name,'Запуск обновлённого личного кабинета');
  assert.equal(task.team,'Команда продукта');
  assert.deepEqual(task.rows.map(r=>r.competence),['Дизайн','Фронт','Бэк','Бэк 2','QA','ИТ','НТ']);
  assert.ok(task.rows.every(row=>row.kind==='work'));
  assert.equal(task.release,'2027-01-29');
});

test('v5: releases cannot create a row or change weekly status in the scope of any task',()=>{
  const plan=technicalPlan();
  const before=JSON.stringify(plan);
  const snap=project(plan);
  const releaseDates=snap.tasks.map(task=>task.release);
  assert.deepEqual(releaseDates,['2027-01-04','2027-02-23',null,null,null,'2027-03-30']);
  const noRelease=structuredClone(plan);
  noRelease.tasks.forEach(t=>delete t.release);
  const other=project(noRelease);
  assert.equal(other.logicalCells,snap.logicalCells);
  for (const [i,t] of snap.tasks.entries()) {
    assert.deepEqual(t.rows,other.tasks[i].rows);
    for (const row of t.rows) assert.equal(rowWeeks(snap,row).get('2027-01-04'),'closed');
  }
  assert.equal(snap.tasks.at(-1).rows.length,1);
  assert.equal(snap.tasks.at(-1).rows[0].competence,undefined);
  assert.equal(JSON.stringify(plan),before);
});
