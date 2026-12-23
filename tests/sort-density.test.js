import {test} from 'node:test';
import assert from 'node:assert/strict';
import {cycleTaskSort,restoreWorkspace} from '../src/workspace.js';
import {filteredRows,exportTaskOrder} from '../src/model.js';
const tasks=[
 ['Бета','low',1],['Альфа','medium',2],['Альфа','high',3],
 ['Альфа','low',4],['Бета','high',5],['Бета','medium',6],['Альфа','high',7]
].map(([team,priority,id])=>({team,priority,id,start:null,end:'2027-01-0'+(8-id),works:[]}));
test('Teams A–Z with high first within each team, no implicit date ordering of ties',()=>{
 const first=cycleTaskSort([], 'team'),taskOrder=cycleTaskSort(first,'priority');
 assert.deepEqual(taskOrder,['team-asc','priority-desc']);
 assert.deepEqual(filteredRows({tasks},{taskOrder}).map(r=>r.task.id),[3,7,2,4,5,6,1]);
 assert.deepEqual(exportTaskOrder({tasks},{taskOrder}).map(t=>t.id),[3,7,2,4,5,6,1]);
 const lowFirst=cycleTaskSort(taskOrder,'priority');
 assert.deepEqual(filteredRows({tasks},{taskOrder:lowFirst}).map(r=>r.task.id),[4,2,3,7,1,6,5]);
 assert.deepEqual(cycleTaskSort(lowFirst,'priority'),first);
 assert.deepEqual(cycleTaskSort(taskOrder,'priority',true),['priority-desc','team-asc']);
 assert.deepEqual(tasks.map(t=>t.id),[1,2,3,4,5,6,7]);
});
test('Custom key order and minimum density survive workspace restore',()=>{
 const taskOrder=['priority-desc','team-asc','date-asc'];
 const view=restoreWorkspace({version:1,views:{a:{rowHeightDelta:-7,taskOrder}}},['a']).views.a;
 assert.equal(view.rowHeightDelta,-7);
 assert.deepEqual(view.taskOrder,taskOrder);
 assert.deepEqual(cycleTaskSort(view.taskOrder,'team',true),['team-asc','priority-desc','date-asc']);
});
