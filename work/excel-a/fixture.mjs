import { readFileSync } from 'node:fs';
import { add, recalculateRoadmap } from '../../src/model.js';

const baseline = new URL('../../outputs/RM-X-0.9.0-regression.json',import.meta.url);
export const exportedAt = new Date('2026-11-29T11:00:00.000Z');

export function example() {
  const library = JSON.parse(readFileSync(baseline,'utf8'));
  const plan = library.roadmaps.find(roadmap => roadmap.name === 'Календарь РФ 0.9.0');
  const sourceLegacy = library.roadmaps.find(roadmap => roadmap.name === 'Прежний календарь');
  const christmas = structuredClone(sourceLegacy.tasks[0]);
  christmas.name = '= Новый год «Синтетика» & <план>';
  christmas.team = 'Север';
  christmas.release = '2026-12-31';
  christmas.estimate = {start:'2026-12-21',end:'2026-12-23'};
  christmas.color = '#B5A1D8';
  christmas.works[0].name = '+НТ · переход через Новый год';
  christmas.works[0].slotId = plan.slots.find(slot=>slot.name==='НТ').id;
  christmas.works[1].name = '@Фиксированная дата · незаданный старт';
  christmas.works[1].slotId = christmas.works[0].slotId;
  plan.name = 'Синтетический роадмап · календарь РФ';
  plan.anchor = '2026-12-21';
  plan.tasks.unshift(christmas);
  plan.tasks[1].name = 'Команда А · отпуск слота «Бэк»';
  plan.tasks[2].name = 'Команда А · отдельный слот «Бэк 2»';
  plan.tasks[3].name = 'Команда B · тот же слот «Бэк»';
  const slot = plan.slots.find(s=>s.id===plan.tasks[1].works[0].slotId);
  slot.unavailable.push({start:'2027-02-20',end:'2027-02-23',teamKey:'a'},{start:'2027-03-02',end:'2027-03-03'},
    {start:'2027-03-04',end:'2027-03-04',teamKey:''});
  plan.calendar.exceptions.push({date:'2027-02-28',working:true},{date:'2027-03-01',working:false});
  plan.tasks[3].release = null;
  plan.tasks[3].estimate = null;
  recalculateRoadmap(plan);
  return {library, plan, sourceLegacy};
}

export function longExample(days) {
  const {plan} = example();
  const last = add(plan.anchor,days-1);
  const task = plan.tasks[0];
  task.end = last;
  task.release = last;
  return plan;
}
