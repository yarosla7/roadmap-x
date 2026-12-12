import { add, recalculateRoadmap } from '../../src/model.js';
import { example, exportedAt } from '../excel-a/fixture.mjs';

export { exportedAt };

export function addGapTask(plan) {
  const slot = plan.slots.find(slot=>slot.name==='Бэк');
  const gap = {
    id:'synthetic-gap-task', name:'Бэк в две недели с паузой', team:'Команда C',
    start:null,end:null,release:null,color:'#93B3D5',
    estimate:{start:'2036-07-01',end:'2036-07-14'},
    works:[
      ['Внутреннее название 1','2027-03-09',2],
      ['Внутреннее название 2','2027-03-10',2],
      ['Внутреннее название 3','2027-03-23',1]
    ].map(([name,requestedStart,durationDays],i)=>({
      id:'synthetic-gap-work-'+i,name,slotId:slot.id,
      scheduleMode:'working',requestedStart,durationDays,start:requestedStart,end:requestedStart
    }))
  };
  plan.tasks.push(gap);
  recalculateRoadmap(plan);
  return gap;
}

export function samplePlan(days) {
  const { plan } = example();
  addGapTask(plan);
  if (days) plan.tasks[0].release=add(plan.anchor,days-1);
  return plan;
}
