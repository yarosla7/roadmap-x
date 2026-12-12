import assert from 'node:assert/strict';
import {test} from 'node:test';
import {competenceDisplayLabels} from '../src/competence-labels.js';
import {createWorkingWork, ensureDesignSlots, filteredRows, newRoadmap, parse, textKey, VERSION} from '../src/model.js';
import {projectExcelSnapshot, weeklyCellKinds} from '../src/excel-snapshot.js';
import {demoPlan, exportedAt} from '../work/excel-weekly-v5/fixture.mjs';

const planWithDefaults = () => newRoadmap('Синтетический план','2026-12-21');
const slotNamed = (plan,name) => plan.slots.find(slot=>slot.name === name);
const literalSlot = (name,id=name) => ({id,name,unavailable:[]});
const library = plan => ({schemaVersion:VERSION,activeId:plan.id,roadmaps:[plan]});
const snapshot = plan => projectExcelSnapshot(plan,{exportedAt});

test('confirmed system slots have full English labels and keep their raw names',()=>{
  const plan = planWithDefaults();
  const before = JSON.stringify(plan);
  const expected = new Map([
    ['БА','Business Analyst'],['СА','System Analyst'],['Фронт','Frontend 1'],['Бэк','Backend 1'],
    ['QA','QA 1'],['Фронт 2','Frontend 2'],['Бэк 2','Backend 2'],['QA 2','QA 2'],
    ['ИТ','Integration Testing'],['НТ','Load Testing'],['Дизайн','Design']
  ]);
  const labels = competenceDisplayLabels(plan.slots);
  assert.deepEqual(new Map(plan.slots.map(({id,name})=>[name,labels.get(id)])),expected);
  assert.equal(JSON.stringify(plan),before);
  assert.deepEqual(parse(JSON.stringify(library(plan))),library(plan));
});

test('author names and ambiguous historic roles are literal, including aliases and similar names',()=>{
  const withDefaults = planWithDefaults();
  const provedBackend = slotNamed(withDefaults,'Бэк');
  const names = ['БА','СА','Фронт','Front','Бэк','Back','Бэк №2','QA','Дизайн','Дизайнер',
    'ИТ','НТ','Иное','Бэк-офис','Front Office','  Бэк для витрины  '];
  const historic = names.map(name=>literalSlot(name));
  const renamed = {...provedBackend,id:'renamed',name:'Бэк для витрины · вечер'};
  const badSource = {...provedBackend,id:'unknown-source',name:'Backend',
    systemCompetence:{...provedBackend.systemCompetence,source:'unknown'}};
  const badRole = {...provedBackend,id:'unknown-role',name:'Frontline',
    systemCompetence:{...provedBackend.systemCompetence,role:'not-a-role'}};
  const labels = competenceDisplayLabels([...historic,renamed,badSource,badRole]);
  assert.deepEqual([...labels.values()],[...names,renamed.name,badSource.name,badRole.name]);

  withDefaults.slots = historic;
  const before = JSON.stringify(library(withDefaults));
  const restored = parse(before);
  assert.equal(ensureDesignSlots(restored),false);
  assert.equal(JSON.stringify(restored),before);
  restored.roadmaps[0].slots = historic.filter(slot=>!['Дизайн','Дизайнер'].includes(slot.name));
  assert.equal(ensureDesignSlots(restored),true);
  const slots = restored.roadmaps[0].slots;
  assert.equal(competenceDisplayLabels(slots).get(slots.at(-1).id),'Design');
  assert.equal(competenceDisplayLabels(slots).get('Бэк'),'Бэк');
});

test('numbering reserves explicit ordinals and uses the complete catalogue for filtered rows',()=>{
  const plan = planWithDefaults();
  for (const [initial,second,alias,english] of [
    ['Бэк','Бэк 2','Back','Backend'],['Фронт','Фронт 2','Front','Frontend'],['QA','QA 2','QA','QA']
  ]) {
    const first = {...slotNamed(plan,initial),name:alias};
    const explicit = {...slotNamed(plan,second),name:`${alias} №2`};
    const implicit = {...first,id:`${first.id}-third`};
    const author = literalSlot(alias,`${first.id}-author`);
    assert.equal(competenceDisplayLabels([first]).get(first.id),english);
    assert.equal(competenceDisplayLabels([explicit]).get(explicit.id),`${english} 2`);
    const crowded = competenceDisplayLabels([first,implicit,explicit,author]);
    assert.deepEqual([...crowded.values()],[`${english} 1`,`${english} 3`,`${english} 2`,alias]);
  }

  const demo = demoPlan();
  const backend = slotNamed(demo,'Бэк');
  const shown = filteredRows(demo,{slotFilters:[backend.id]}).filter(row=>row.work);
  assert.equal(shown.length,1);
  const filtered = {...demo,tasks:[{...demo.tasks[0],works:shown.map(row=>row.work)}]};
  assert.equal(snapshot(filtered).tasks[0].rows[0].competence,'Backend 1');
  assert.equal(snapshot(demo).tasks[0].rows.find(row=>row.slotId === backend.id).competence,'Backend 1');
});

test('identical raw or display names retain distinct slot IDs and unique author text stays literal',()=>{
  const plan = demoPlan();
  const trusted = slotNamed(plan,'Бэк');
  const sameRaw = literalSlot('Бэк','author-backend');
  const sameDisplay = literalSlot('Backend 1','author-english-backend');
  plan.slots.push(sameRaw,sameDisplay);
  const task = plan.tasks[0];
  for (const slot of [sameRaw,sameDisplay]) {
    task.works.push(createWorkingWork(plan,{
      name:'Одинаковое название работы',slotId:slot.id,requestedStart:'2027-01-18',durationDays:4
    },textKey(task.team)));
  }
  const rows = snapshot(plan).tasks[0].rows;
  const displayed = id => rows.find(row=>row.slotId === id).competence;
  assert.equal(displayed(trusted.id),'Backend 1 (слот 1)');
  assert.equal(displayed(sameRaw.id),'Бэк');
  assert.equal(displayed(sameDisplay.id),'Backend 1');
  assert.equal(new Set(rows.map(row=>row.slotId)).size,rows.length);
  assert.notEqual(JSON.stringify(rows.find(row=>row.slotId === trusted.id).vacations),
    JSON.stringify(rows.find(row=>row.slotId === sameRaw.id).vacations));
});

test('translation is the only change to the Excel snapshot, including scoped leave and release',()=>{
  const plan = demoPlan();
  const task = plan.tasks[0], backend = slotNamed(plan,'Бэк');
  const otherTeam = {...structuredClone(task),id:'other-team-task',team:'Команда 2',works:[
    createWorkingWork(plan,{name:'Работа другой команды',slotId:backend.id,requestedStart:'2027-01-18',durationDays:4},'команда 2')
  ]};
  plan.tasks.push(otherTeam);
  const raw = JSON.stringify(library(plan));
  const reopened = parse(raw).roadmaps[0];
  const unmarked = structuredClone(reopened);
  for (const slot of unmarked.slots) delete slot.systemCompetence;
  const before = snapshot(unmarked), after = snapshot(reopened);
  assert.ok(weeklyCellKinds(after.tasks[0].rows.find(row=>row.slotId===backend.id),after.weeks).includes('workVacation'));
  assert.deepEqual(after.tasks[1].rows[0].vacations,[]);
  for (const plan of [before,after]) {
    for (const task of plan.tasks) for (const row of task.rows) delete row.competence;
  }
  assert.deepEqual(after,before);
  assert.equal(JSON.stringify(library(reopened)),raw);
  assert.equal(JSON.stringify(library(plan)),raw);
});
