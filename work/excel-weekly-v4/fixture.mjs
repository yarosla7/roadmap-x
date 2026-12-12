import {recalculateRoadmap} from '../../src/model.js';
import {samplePlan as previousSample, exportedAt} from '../excel-weekly-v3/fixture.mjs';

export {exportedAt};

export function samplePlan(days) {
  const plan=previousSample(days);
  const task=plan.tasks[1];
  const custom={id:'v4-custom-slot',name:'Архитектура данных',unavailable:[]};
  plan.slots.push(custom);
  const rows=[
    [plan.slots.find(slot=>slot.name==='ИТ').id,'2027-05-31','2027-06-18'],
    [plan.slots.find(slot=>slot.name==='Дизайн').id,'2027-01-11','2027-01-15'],
    [custom.id,'2027-04-05','2027-04-09']
  ];
  task.works.push(...rows.map(([slotId,start,end],i)=>({
    id:'v4-original-work-'+i,name:'Внутреннее имя '+i,slotId,start,end,scheduleMode:'fixed'
  })));
  plan.tasks.push({
    id:'v4-manual-only',name:'Подготовка запуска',team:'Операции',color:'#D5AE83',
    start:'2027-03-15',end:'2027-03-18',release:null,estimate:null,works:[]
  });
  recalculateRoadmap(plan);
  return plan;
}
