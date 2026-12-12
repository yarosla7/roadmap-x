import {add, createWorkingWork, newRoadmap, textKey} from '../../src/model.js';
import {samplePlan as previousFixture, exportedAt} from '../excel-weekly-v4/fixture.mjs';

export {exportedAt};

export function demoPlan() {
  const plan=newRoadmap('Обновление личного кабинета','2026-12-21');
  const slots=new Map(plan.slots.map(slot=>[slot.name,slot]));
  const team='Команда продукта';
  slots.get('Бэк').unavailable.push({start:'2027-01-19',end:'2027-01-20',teamKey:textKey(team)});
  const works=[
    ['Дизайн','2026-12-21',7],
    ['Фронт','2026-12-28',14],
    ['Бэк','2026-12-28',14],
    ['Бэк 2','2027-01-11',9],
    ['QA','2027-01-18',10],
    ['ИТ','2027-01-25',4],
    ['НТ','2027-01-25',3]
  ].map(([name,requestedStart,durationDays])=>createWorkingWork(plan,
    {name,slotId:slots.get(name).id,requestedStart,durationDays},textKey(team)));
  plan.tasks.push({
    id:'personal-account-launch',name:'Запуск обновлённого личного кабинета',team,color:'#B5A1D8',
    start:'2026-12-21',end:'2027-01-29',release:'2027-01-29',estimate:null,works
  });
  return plan;
}

export function technicalPlan(days) {
  const plan=previousFixture();
  plan.tasks[0].release=days?add(plan.anchor,days-1):'2027-01-04'; // closed week, no work
  plan.tasks[1].release='2027-02-23'; // edge over work with vacation, and over originally empty roles
  plan.tasks[2].release=null; // same period and team, separate task
  plan.tasks.at(-1).release='2027-03-30'; // manual task with no roles, release outside its duration
  return plan;
}
