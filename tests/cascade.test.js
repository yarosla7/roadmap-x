import {test} from 'node:test';
import assert from 'node:assert/strict';
import {cascadeDraft,filteredRows} from '../src/model.js';
const teams=['Альфа','Бета','Гамма'].map((name,i)=>({name,key:'@TEAM:'+i}));
const r={slots:['QA','Frontend','QA','Design'].map((name,i)=>({name,id:'s'+i})),
 projectTeams:[[0,1],[2],[3]].map((ids,i)=>({id:String(i),positions:ids.map(n=>({active:true,slotId:'s'+n}))})),
 tasks:[{id:'empty',projectTeamId:'0',works:[]},{id:'parent',projectTeamId:'0',works:[{slotId:'s0',id:'qa'},{slotId:'s1',id:'fe'}]}]};
const initial={teamFilters:[],slotFilters:[]};
test('Альфа — сброс ограничения возвращает задачу без работ',()=>{
 const d=cascadeDraft(r,initial,teams);
 const view=()=>({teamFilters:d.value().teams,slotFilters:d.value().slots,slotFiltersNone:d.value().slotFilters});
 const ids=()=>filteredRows(r,view()).map(row=>row.work?.id||row.task.id);
 assert.deepEqual(d.choices,[]);
 d.change(true,'toggle',0,true);assert.deepEqual(ids(),['empty','parent','qa','fe']);
 d.change(false,'toggle',0,true);assert.deepEqual(ids(),['parent','qa']);
 d.change(false,'all');assert.deepEqual(ids(),['empty','parent','qa','fe']);
 assert.deepEqual(cascadeDraft(r,view(),teams).value().slots,[]);
 d.change(false,'toggle',2,true);assert.deepEqual(ids(),['empty']);
 d.change(true,'all');assert.equal(d.choices.length,4);
 assert.ok(teams.every((_,i)=>d.checked(true,i)));
 assert.deepEqual(d.value().teams,[]);
 d.change(true,'reset');assert.deepEqual(d.choices,[]);
});
test('Объединение ролей без дублей и смена команды',()=>{
 const d=cascadeDraft(r,initial,teams);
 d.change(true,'toggle',0,true);d.change(false,'toggle',0,true);d.change(true,'toggle',1,true);
 assert.deepEqual(d.value().slots,['s0','s2']);assert.equal(d.choices.length,3);
 d.change(true,'toggle',0,false);assert.deepEqual(d.value().slots,['s2']);
 d.change(true,'toggle',2,true);d.change(true,'toggle',1,false);assert.deepEqual(d.value().slots,[]);
 assert.deepEqual(d.choices.map(c=>c.name),['Design','Без компетенции']);
});
test('all teams stay visibly selected on reopen, none is distinct and checks can be removed',()=>{
 const d=cascadeDraft(r,initial,teams);
 d.change(true,'none');assert.ok(d.value().teamFilters);
 d.change(true,'all');
 const next=cascadeDraft(r,{...initial,allTeamsSelected:d.value().allTeamsSelected},teams);
 assert.ok(teams.every((_,i)=>next.checked(true,i)));
 next.change(true,'toggle',1,false);
 assert.deepEqual(next.value().teams,[teams[0].key,teams[2].key]);
 next.change(false,'all');
 assert.ok(next.choices.every((_,i)=>next.checked(false,i)));
 next.change(false,'toggle',0,false);
 assert.equal(next.checked(false,0),false);
 assert.equal(next.checked(false,1),true);
 next.change(true,'none');assert.equal(next.choices.length,0);
});
