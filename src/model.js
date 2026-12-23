import {taskSortStack} from './workspace.js';
import {periodQuarters,annualSprint} from './timeline-nav.js';
import {federalBase,legacyBase,validateCalendarBase,classifyCalendarDate,calendarYearInfo} from './federal-calendar.js';
import {competenceDisplayLabels,createDefaultCompetenceSlots,createDesignSlot,planningProcessRole,PLANNING_PROCESS_ROLES} from './competence-labels.js';
import {teamWorkSlots,projectTeamForTask,validateTeamCatalog,validateProjectTeams} from './teams.js';
export const VERSION = 9;
export const emptyLibrary = () => ({schemaVersion:VERSION,activeId:null,roadmaps:[]});
export const STORAGE_KEY = 'rmx.roadmaps.v9';
export const LEGACY_STORAGE_KEY = 'rmx.roadmaps.v1';
export const BAR_PALETTE = {
  "version": 2,
  "name": "RM X · Vice City",
  "text": {
    "parent": "#2B2336",
    "work": "#3A3047"
  },
  "surfaces": {
    "light": "#FFFCFF",
    "dark": "#211B30"
  },
  "patterns": {
    "weekend": {
      "angle": 135,
      "step": 4,
      "width": 1.25,
      "ink": "#3D3250",
      "alpha": 0.18
    },
    "unavailable": {
      "angle": 45,
      "step": 4,
      "width": 1.5,
      "ink": "#65431E",
      "alpha": 0.24,
      "wash": "#F6D8AF",
      "washAlpha": 0.16
    }
  },
  "estimate": {
    "lightStroke": "#80638D",
    "darkStroke": "#E2C5F2",
    "lightFill": "#C7B6DD22",
    "darkFill": "#C7A4E422",
    "dash": "4 3",
    "height": 7
  },
  "release": {
    "light": "#B62E4D",
    "dark": "#FF829A"
  },
  "families": [
    {
      "id": "lilac",
      "name": "Сирень",
      "value": "#B5A1D8",
      "light": {
        "parent": "#D6BAFF",
        "work": "#EADFF1",
        "stroke": "#7A5B8D"
      },
      "dark": {
        "parent": "#D2ADFF",
        "work": "#E1D1EA",
        "stroke": "#AF8FC1"
      }
    },
    {
      "id": "rose",
      "name": "Роза",
      "value": "#D79DB8",
      "light": {
        "parent": "#FFA9D7",
        "work": "#F5E0E9",
        "stroke": "#90516E"
      },
      "dark": {
        "parent": "#FFA1D4",
        "work": "#EED5E1",
        "stroke": "#C58EA9"
      }
    },
    {
      "id": "mint",
      "name": "Коралл",
      "value": "#8FBFB4",
      "light": {
        "parent": "#FFB69F",
        "work": "#F9E6DF",
        "stroke": "#A06155"
      },
      "dark": {
        "parent": "#FFAC95",
        "work": "#F0DAD2",
        "stroke": "#CB9A8D"
      }
    },
    {
      "id": "sky",
      "name": "Небо",
      "value": "#93B3D5",
      "light": {
        "parent": "#9DDFFF",
        "work": "#E8F1F7",
        "stroke": "#718EA5"
      },
      "dark": {
        "parent": "#8CDAFF",
        "work": "#DDEBF3",
        "stroke": "#9BB7CC"
      }
    },
    {
      "id": "sand",
      "name": "Абрикос",
      "value": "#D5AE83",
      "light": {
        "parent": "#FFD091",
        "work": "#FAEBDD",
        "stroke": "#9B6A3F"
      },
      "dark": {
        "parent": "#FFC580",
        "work": "#F1E1D2",
        "stroke": "#C5A17F"
      }
    },
    {
      "id": "lagoon",
      "name": "Лагуна",
      "value": "#65DBC9",
      "light": {
        "parent": "#8BEEDB",
        "work": "#D5FBF3",
        "stroke": "#36867F"
      },
      "dark": {
        "parent": "#76E8D4",
        "work": "#C4F5ED",
        "stroke": "#61C7B6"
      }
    },
    {
      "id": "lemon",
      "name": "Лимон",
      "value": "#F7E569",
      "light": {
        "parent": "#FFF28C",
        "work": "#FFF8D6",
        "stroke": "#92812A"
      },
      "dark": {
        "parent": "#FFED74",
        "work": "#FFF6BE",
        "stroke": "#D2BF56"
      }
    }
  ]
};
export const COLORS = BAR_PALETTE.families.map(f=>f.value.toLowerCase());
const DAY = 86400000;
const DEFAULT_LEGACY_BASE=legacyBase();
export function day(date) {
  if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)) throw Error('Укажите дату в формате ГГГГ-ММ-ДД');
  const value = Date.parse(date+'T00:00:00Z');
  if (!Number.isFinite(value) || new Date(value).toISOString().slice(0,10) !== date) throw Error('Некорректная дата');
  return value / DAY;
}
export const date = value => new Date(value*DAY).toISOString().slice(0,10);
export const add = (value, amount) => date(day(value)+amount);
export const distance = (a,b) => day(b)-day(a);
export function range(start,end) { if(day(start)>day(end)) throw Error('Конец не может быть раньше начала'); return {start,end}; }
export function moveRange(initial,delta,edge) {
  range(initial.start,initial.end);
  if(!Number.isInteger(delta))throw Error('Сдвиг должен быть целым числом дней');
  if(edge==='start')return {start:add(initial.start,Math.min(delta,distance(initial.start,initial.end))),end:initial.end};
  if(edge==='end')return {start:initial.start,end:add(initial.end,Math.max(delta,-distance(initial.start,initial.end)))};
  return {start:add(initial.start,delta),end:add(initial.end,delta)};
}
export const hasDate = value => typeof value==='string'&&value.length>0;
export const completeRange = value => hasDate(value.start)&&hasDate(value.end);
export function optionalRange(start,end) {
  for(const value of [start,end])if(value!=null&&value!=='')day(value);
  if(hasDate(start)&&hasDate(end))range(start,end);
  return {start:hasDate(start)?start:null,end:hasDate(end)?end:null};
}
export function moveOptionalRange(initial,delta,edge) {
  optionalRange(initial.start,initial.end);
  if(!Number.isInteger(delta))throw Error('Сдвиг должен быть целым числом дней');
  const result={start:initial.start,end:initial.end};if(!delta)return result;
  if(!edge){for(const side of ['start','end'])if(hasDate(initial[side]))result[side]=add(initial[side],delta);return result;}
  if(!hasDate(initial[edge]))return result;
  const other=edge==='start'?'end':'start';let value=add(initial[edge],delta);
  if(hasDate(initial[other]))value=edge==='start'?(value>initial.end?initial.end:value):(value<initial.start?initial.start:value);
  result[edge]=value;return result;
}
export function taskRange(task) {
  const starts=[task.start,...task.works.map(w=>w.start)].filter(hasDate);
  const ends=[task.end,...task.works.map(w=>w.end)].filter(hasDate);
  // A side needs its own date. When both sides exist, keep every real date
  // inside the envelope even if separate partial works give conflicting sides.
  const known=[...starts,...ends].sort();
  return {start:starts.length?known[0]:null,end:ends.length?known.at(-1):null};
}
export function displayRange(actual,window) {
  if(!hasDate(actual.start)&&!hasDate(actual.end))return null;
  const start=actual.start||window.start,end=actual.end||window.end;
  return {start:!hasDate(actual.start)&&start>end?end:start,end:!hasDate(actual.end)&&end<start?start:end};
}
// Missing edges remain missing; only an explicit visible resize can create a manual date.
export function resizeTaskRange(task,delta,edge) {
  if(edge!=='start'&&edge!=='end')return moveOptionalRange(task,delta,edge);
  if(!Number.isInteger(delta))throw Error('Сдвиг должен быть целым числом дней');
  const original={start:task.start,end:task.end},visible=taskRange(task);
  if(!delta||!hasDate(visible[edge]))return original;
  const requested=add(visible[edge],delta),points=[edge==='end'?task.start:task.end,...task.works.flatMap(w=>[w.start,w.end])].filter(hasDate).sort();
  const bound=edge==='end'?points.at(-1):points[0];
  const limited=!bound?requested:edge==='end'?(requested<bound?bound:requested):(requested>bound?bound:requested);
  return limited===visible[edge]?original:{...original,[edge]:limited};
}

export function createCalendarDraft(roadmap) {
  return structuredClone({calendar:roadmap.calendar,slots:roadmap.slots});
}

export function applyCalendarDraft(roadmap,draft,fields={}) {
  const candidate={...structuredClone(roadmap),...structuredClone(draft)};
  const {exceptionDate='',working='false',offStart='',offEnd='',slotId='',newSlot=''}=fields;
  if(Boolean(offStart)!==Boolean(offEnd))throw Error('Заполните обе даты недоступности');
  if(exceptionDate){
    day(exceptionDate);
    candidate.calendar.exceptions=candidate.calendar.exceptions.filter(e=>e.date!==exceptionDate);
    candidate.calendar.exceptions.push({date:exceptionDate,working:working==='true'});
  }
  if(offStart){
    range(offStart,offEnd);
    const slot=candidate.slots.find(s=>s.id===slotId);
    if(!slot)throw Error('Не найден слот работы');
    slot.unavailable.push({start:offStart,end:offEnd,...(Object.hasOwn(fields,'teamKey')?{teamKey:fields.teamKey}:{})});
  }
  if(newSlot.trim())candidate.slots.push({id:uid(),name:newSlot.trim(),unavailable:[]});
  recalculateRoadmap(candidate);
  // Folder references belong to the full library, not this detached calendar candidate.
  validate({schemaVersion:VERSION,activeId:candidate.id,roadmaps:[{...candidate,folderId:null}]});
  return candidate;
}

// Availability belongs to a project slot and team, never to a task/work ID.
// Validate the whole detached batch before the caller commits one undo step.
export function appendUnavailableRanges(roadmap,draft,slotId,teamKey,ranges) {
  if(typeof teamKey!=='string'||teamKey!==textKey(teamKey))throw Error('Некорректная команда недоступности');
  if(!Array.isArray(ranges)||!ranges.length)throw Error('Добавьте хотя бы один период');
  const next=structuredClone(draft),slot=next.slots.find(s=>s.id===slotId);
  if(!slot)throw Error('Не найден слот работы');
  for(const item of ranges){
    const dates=range(item.start,item.end);
    if(!slot.unavailable.some(u=>Object.hasOwn(u,'teamKey')&&u.teamKey===teamKey&&u.start===dates.start&&u.end===dates.end))slot.unavailable.push({...dates,teamKey});
  }
  return applyCalendarDraft(roadmap,next);
}

export function sprintAt(anchor,value) { return Math.floor(distance(anchor,value)/14)+1; }
export function horizonEnd(anchor) {
  const year = Number(anchor.slice(0,4))+1;
  let next = `${year}${anchor.slice(4)}`;
  try { day(next); } catch { next = `${year}-02-28`; }
  return add(next,-1);
}
export function applicableUnavailable(roadmap,slotId,teamKey) {
  return (roadmap.slots.find(s=>s.id===slotId)?.unavailable||[]).filter(u=>
    u.projectTeamId?u.projectTeamId===teamKey?.projectTeamId:
    !Object.hasOwn(u,'teamKey')||u.teamKey===teamKey);
}
// One classification feeds scheduling, counters, chart and future exports.
export function classifyDate(roadmap,value,slotId,teamKey) {
  const base=classifyCalendarDate(roadmap.calendar.base||DEFAULT_LEGACY_BASE,value);
  const exception=roadmap.calendar.exceptions.find(e=>e.date===value);
  const effectiveWorking=exception?exception.working:base.baseWorking;
  const unavailable=applicableUnavailable(roadmap,slotId,teamKey).some(u=>u.start<=value&&value<=u.end);
  return {...base,effectiveWorking,available:effectiveWorking&&!unavailable,reasons:[...base.reasons,...(exception?[exception.working?'USER_WORKING':'USER_NONWORKING']:[]),...(unavailable?['UNAVAILABLE']:[])]};
}
export function isAvailable(roadmap,value,slotId,teamKey){return classifyDate(roadmap,value,slotId,teamKey).available;}
export function calendarWorkday(roadmap,value){
  while(!classifyDate(roadmap,value).effectiveWorking)value=add(value,1);
  return value;
}
// Only explicit edits reach this path. Reading an old fixed date never changes it.
export function editedEndRange(roadmap,start,end,previousEnd){
  const result=optionalRange(start,end);
  if(result.end && result.end!==previousEnd)result.end=calendarWorkday(roadmap,result.end);
  return result;
}
export function editedWorkRange(roadmap,start,end,previous){
  const result=editedEndRange(roadmap,start,end,previous?.end);
  if(result.start&&result.start!==previous?.start){
    result.start=calendarWorkday(roadmap,result.start);
    if(result.end&&result.start>result.end)result.end=result.start;
  }
  return result;
}
export function editedTaskRange(roadmap,task,delta,edge){
  const moved=resizeTaskRange(task,delta,edge);
  return editedEndRange(roadmap,moved.start,moved.end,task.end);
}
export function workingDays(roadmap,start,end,slotId,teamKey) {
  range(start,end);let count=0;
  for(let i=day(start),last=day(end);i<=last;i++)if(isAvailable(roadmap,date(i),slotId,teamKey))count++;
  return count;
}
export function calendarInfo(roadmap,year){return calendarYearInfo(roadmap.calendar.base||DEFAULT_LEGACY_BASE,Number(year));}
export function previewCalendarChange(roadmap,base=federalBase()) {
  validateCalendarBase(base);
  const candidate=structuredClone(roadmap);candidate.calendar.base=structuredClone(base);
  recalculateRoadmap(candidate);
  validate({schemaVersion:VERSION,activeId:candidate.id,roadmaps:[{...candidate,folderId:null}]});
  const changes=[];
  for(let i=0;i<roadmap.tasks.length;i++){
    const before=roadmap.tasks[i],after=candidate.tasks[i];
    for(let j=0;j<before.works.length;j++)if(before.works[j].start!==after.works[j].start||before.works[j].end!==after.works[j].end)changes.push({taskId:before.id,taskName:before.name,workId:before.works[j].id,workName:before.works[j].name,before:{start:before.works[j].start,end:before.works[j].end},after:{start:after.works[j].start,end:after.works[j].end}});
  }
  const taskChanges=roadmap.tasks.flatMap((t,i)=>JSON.stringify(taskRange(t))===JSON.stringify(taskRange(candidate.tasks[i]))?[]:[{name:t.name,before:taskRange(t),after:taskRange(candidate.tasks[i])}]);
  return {roadmap:candidate,changes,taskChanges,overrides:roadmap.calendar.exceptions.filter(e=>e.working!==classifyCalendarDate(base,e.date).baseWorking)};
}
export function createWorkingWork(roadmap,values,teamKey){
  if(values.scheduleMode&&values.scheduleMode!=='working')throw Error('Новые работы планируются в рабочих днях');
  const work={...values,id:values.id||uid(),scheduleMode:'working'};
  const actual=scheduleWork(roadmap,work,teamKey);return {...work,start:actual.start,end:actual.end};
}
export const uid = () => crypto.randomUUID();
export const MAX_SLOTS = 500;
export const cleanText = value => String(value??'').normalize('NFC').trim().replace(/\s+/gu,' ');
export const textKey = value => cleanText(value).toLocaleLowerCase('ru');
export function ensureDesignSlots(state){
  let changed=false;
  for(const r of state.roadmaps)if(!r.slots.some(s=>['дизайн','дизайнер'].includes(textKey(s.name)))&&r.slots.length<MAX_SLOTS){r.slots.push(createDesignSlot(uid()));changed=true;}
  return changed;
}
export function teamChoices(r){
  const seen=new Map();for(const name of [...(r.teamNames||[]),...r.tasks.filter(t=>!t.projectTeamId).map(t=>t.team)]){const key=textKey(name);if(key&&!seen.has(key))seen.set(key,cleanText(name));}
  return [...seen].map(([key,name])=>({key,name}));
}
export function rememberTeam(r,value){const key=textKey(value);if(!key)return '';const name=teamChoices(r).find(t=>t.key===key)?.name||cleanText(value);r.teamNames??=[];if(!r.teamNames.some(x=>textKey(x)===key))r.teamNames.push(name);return name;}
export function taskTeamScope(task) {
  return task.projectTeamId?{projectTeamId:task.projectTeamId}:textKey(task.team);
}
export function taskTeamName(project,task,catalogById) {
  const local=projectTeamForTask(project,task);
  return catalogById?.get(local?.catalogTeamId)?.name??local?.name??task.team;
}
export function taskTeamFilterKey(task) {
  // Legacy filter keys are always lowercased and can never collide with this prefix.
  return task.projectTeamId?'@TEAM:'+task.projectTeamId:textKey(task.team);
}
// A scheduled work occupies every available day between its calculated bounds.
// Fixed works retain their promised bounds; availability determines occupied days there too.
export function firstResourceConflict(roadmap,task,candidate){
  const team=taskTeamFilterKey(task);
  if(!team||!completeRange(candidate))return null;
  const scope=taskTeamScope(task);
  for(const otherTask of roadmap.tasks){
    if(taskTeamFilterKey(otherTask)!==team)continue;
    for(const other of otherTask.works){
      if(other.id===candidate.id||other.slotId!==candidate.slotId||!completeRange(other))continue;
      const start=candidate.start>other.start?candidate.start:other.start;
      const end=candidate.end<other.end?candidate.end:other.end;
      if(start>end)continue;
      let first=null,last=null;
      for(let index=day(start),limit=day(end);index<=limit;index++){
        const value=date(index);
        if(isAvailable(roadmap,value,candidate.slotId,scope)){
          first??=value;
          last=value;
        }else if(first)break;
      }
      if(first)return {taskId:otherTask.id,taskName:otherTask.name,workId:other.id,start:first,end:last};
    }
  }
  return null;
}
export function slotLabels(r){
  if(!r.projectTeams?.length)return competenceDisplayLabels(r.slots);
  const linked=new Map();
  for(const team of r.projectTeams){
    const scope=team.positions.map(position=>({...position,id:position.slotId}));
    for(const [id,label] of competenceDisplayLabels(scope,{numberAll:true}))linked.set(id,label);
  }
  return new Map([...competenceDisplayLabels(r.slots.filter(slot=>!linked.has(slot.id))),...linked]);
}
const priorityRank={low:0,medium:1,high:2};
function byPlanningDate(left,right,descending){
  if(!left)return right?1:0;
  if(!right)return -1;
  return (left===right?0:left<right?-1:1)*(descending?-1:1);
}
export function hasActivePlanFilter(view){
  return Boolean(view.teamFiltersNone||view.slotFiltersNone||view.teamFilters?.length||view.slotFilters?.length);
}
export function moveTaskInManualOrder(project,view,id,targetId,after=false){
  if(id===targetId)return false;
  const tasks=visibleTasks(project,view);
  const from=tasks.findIndex(task=>task.id===id),target=tasks.findIndex(task=>task.id===targetId);
  if(from<0||target<0)return false;
  const to=target+Number(after)-Number(from<target);
  if(from===to)return false;
  tasks.splice(to,0,tasks.splice(from,1)[0]);
  const visible=new Set(tasks);
  let next=0;
  project.tasks=project.tasks.map(task=>visible.has(task)?tasks[next++]:task);
  return true;
}
const teamAlphabet=new Intl.Collator('ru',{usage:'sort',sensitivity:'base',numeric:true});
function sortedTasks(tasks,view,project){
  const stack=taskSortStack(view.taskOrder);
  if(!stack.length)return tasks;
  const teamOnly=stack.length===1&&stack[0].startsWith('team-'),groups=new Map();
  if(stack.some(key=>key.startsWith('team-'))){
    for(const task of project.tasks){
      const key=taskTeamFilterKey(task);
      if(!groups.has(key))groups.set(key,{name:(taskTeamName(project,task,view.catalogById)??'').trim(),index:groups.size});
    }
  }
  const ranges=new Map();
  if(teamOnly||stack.some(key=>key.startsWith('date-'))){
    for(const task of tasks)ranges.set(task,taskRange(task));
  }
  const criteria=stack.map(entry=>entry.split('-'));
  tasks.sort((a,b)=>{
    for(const [kind,direction] of criteria){
      const descending=direction==='desc',sign=descending?-1:1;
      let comparison=0;
      if(kind==='date')comparison=byPlanningDate(ranges.get(a).start,ranges.get(b).start,descending);
      if(kind==='priority')comparison=sign*(priorityRank[a.priority??'medium']-priorityRank[b.priority??'medium']);
      if(kind==='team'){
        const left=groups.get(taskTeamFilterKey(a)),right=groups.get(taskTeamFilterKey(b));
        comparison=Number(!left.name)-Number(!right.name)||sign*teamAlphabet.compare(left.name,right.name);
        if(!comparison)comparison=left.index-right.index;
      }
      if(comparison)return comparison;
    }
    return teamOnly?byPlanningDate(ranges.get(a).end,ranges.get(b).end,false):0;
  });
  return tasks;
}
export function cascadeChoices(r,teamKeys){
  if(!teamKeys.length)return [];
  const selected=new Set(teamKeys),ids=new Set(),roles=new Map();
  for(const team of r.projectTeams||[])if(selected.has(taskTeamFilterKey({projectTeamId:team.id}))){
    for(const p of team.positions)if(p.active)ids.add(p.slotId);
  }
  for(const t of r.tasks)if(selected.has(taskTeamFilterKey(t))){
    for(const w of t.works)ids.add(w.slotId);
  }
  for(const slot of r.slots)if(ids.has(slot.id)){
    const name=competenceDisplayLabels([slot]).get(slot.id).replace(/ \d+$/u,match=>slot.systemCompetence?'':match);
    const key=textKey(name);
    if(!roles.has(key))roles.set(key,{name,ids:[]});
    roles.get(key).ids.push(slot.id);
  }
  return [...roles.values(),{name:'Без компетенции',ids:['']}];
}
export function cascadeDraft(r,view,teams){
  const valid=new Set(teams.map(t=>t.key));
  let chosen=view.teamFilters.filter(k=>valid.has(k)),empty=!!view.teamFiltersNone;
  if(view.allTeamsSelected&&!empty)chosen=[...valid];
  let choices=cascadeChoices(r,chosen);
  let picked=choices.filter(c=>c.ids.some(id=>view.slotFilters.includes(id)));
  let none=!!view.slotFiltersNone&&chosen.length>0;
  return {
    get choices(){return choices;},
    checked(team,i){return team?chosen.includes(teams[i].key):(!none&&!picked.length)||picked.includes(choices[i]);},
    value(){
      const all=valid.size>0&&chosen.length===valid.size;
      return {teams:all?[]:chosen,allTeamsSelected:all,slots:picked.flatMap(c=>c.ids),teamFilters:empty,slotFilters:none};
    },
    change(team,action,index,on){
      if(team){
        const prev=new Set(picked.map(c=>textKey(c.name)));
        if(action==='toggle'){
          const key=teams[index].key;
          chosen=on?[...chosen,key]:chosen.filter(k=>k!==key);
        }else chosen=action==='all'?[...valid]:[];
        empty=!chosen.length&&action!=='all'&&action!=='reset';
        choices=cascadeChoices(r,chosen);
        picked=choices.filter(c=>prev.has(textKey(c.name)));
        none=false;
      }else{
        if(action==='toggle'){
          const item=choices[index];
          if(!on&&!none&&!picked.length)picked=[...choices];
          picked=on?[...picked,item]:picked.filter(c=>c!==item);
        }else picked=[];
        none=!picked.length&&action!=='all';
        if(picked.length===choices.length)picked=[];
      }
    }
  };
}
// Context and session-only rows participate in display, never in the saved filter.
function visibleTasks(r,view){
  if(view.teamFiltersNone||view.slotFiltersNone)return [];
  const teams=new Set(view.teamFilters),slots=new Set(view.slotFilters);
  if(!teams.size&&!slots.size)return sortedTasks([...r.tasks],view,r);
  const byId=new Map(r.tasks.map(t=>[t.id,t]));
  const included=new Set(r.tasks.filter(t=>view.retained?.has(t.id)||(
    (!teams.size||teams.has(taskTeamFilterKey(t)))&&
    (!slots.size||(!t.works.length&&slots.has(''))||t.works.some(w=>slots.has(w.slotId)))
  )));
  // Set iteration visits additions once, including chains shared by several tasks.
  for(const task of included){
    for(const entry of [task,...task.works]){
      const parent=byId.get(entry.afterTaskId);
      if(parent)included.add(parent);
    }
  }
  return sortedTasks(r.tasks.filter(t=>included.has(t)),view,r);
}
export function dependencyEdges(tasks,visible){
  const edges=[],seen=new Set();
  for(const task of tasks){
    if(!visible.has(task.id))continue;
    const precise=new Set(task.works.filter(w=>w.afterTaskId&&visible.has(w.id)).map(w=>w.afterTaskId));
    for(const item of [task,...task.works]){
      const from=item.afterTaskId;
      if(!from||from===task.id||!visible.has(from))continue;
      const to=visible.has(item.id)?item:task;
      if(to===task&&precise.has(from))continue;
      const key=JSON.stringify([from,to.id]);
      if(seen.has(key))continue;
      seen.add(key);
      edges.push({from,to,work:to!==task});
    }
  }
  return edges;
}
export function exportTaskOrder(project,view){
  const visible=visibleTasks(project,view),included=new Set(visible);
  return [...visible,...sortedTasks(project.tasks.filter(task=>!included.has(task)),view,project)];
}
export function filteredRows(r,view){
  const slots=view.slotFilters||[],folded=new Set(view.collapsed||[]),rows=[];
  for(const task of visibleTasks(r,view)){
    const works=task.works.filter(work=>!slots.length||slots.includes(work.slotId));
    works.sort((a,b)=>byPlanningDate(a.start,b.start,false));
    rows.push({task,work:null});
    if(!folded.has(task.id))works.forEach((work,index)=>rows.push({task,work,lastVisible:index===works.length-1}));
  }
  return rows;
}
export function newRoadmap(name,anchor) {
  day(anchor);
  return {id:uid(),name,anchor,tasks:[],slots:createDefaultCompetenceSlots(uid),calendar:{base:federalBase(),exceptions:[]}};
}
export function removeRoadmap(state,id) {
  const index=state.roadmaps.findIndex(roadmap=>roadmap.id===id);
  if(index<0)throw Error('Проект не найден');
  state.roadmaps.splice(index,1);
  if(state.activeId===id)state.activeId=state.roadmaps[index]?.id??state.roadmaps.at(-1)?.id??null;
}
export function demo() {
  const r=newRoadmap('Запуск личного кабинета','2026-11-23');
  const slots=Object.fromEntries(r.slots.map(s=>[s.name,s.id]));
  r.tasks=[{id:uid(),name:'Новый личный кабинет',team:'Команда продукта',start:'2026-11-24',end:'2026-12-11',color:COLORS[0],release:'2026-12-17',estimate:{start:'2026-11-24',end:'2026-12-08'},works:[
    {id:uid(),name:'Проработка сценариев',slotId:slots['БА'],start:'2026-11-24',end:'2026-11-27'},
    {id:uid(),name:'Интерфейс кабинета',slotId:slots['Фронт'],start:'2026-11-30',end:'2026-12-09'},
    {id:uid(),name:'API профиля',slotId:slots['Бэк'],start:'2026-11-30',end:'2026-12-08'},
    {id:uid(),name:'Проверка сценариев',slotId:slots['QA'],start:'2026-12-10',end:'2026-12-14'}]},
    {id:uid(),name:'Центр уведомлений',team:'Команда платформы',start:'2026-12-01',end:'2026-12-18',color:COLORS[1],release:'2026-12-22',estimate:null,works:[{id:uid(),name:'Сервис уведомлений',slotId:slots['Бэк 2'],start:'2026-12-01',end:'2026-12-11'},{id:uid(),name:'Проверка доставки',slotId:slots['QA 2'],start:'2026-12-10',end:'2026-12-18'}]}];
  for(const t of r.tasks)for(const w of t.works)Object.assign(w,{scheduleMode:'working',requestedStart:w.start,durationDays:workingDays(r,w.start,w.end,w.slotId,textKey(t.team))});
  return {schemaVersion:VERSION,activeId:r.id,roadmaps:[r]};
}
export function archivePlanTask(project,task){
  const index=project.tasks.indexOf(task);
  if(index<0)throw Error('Задача больше не входит в этот план');
  project.tasks.splice(index,1);
  delete task.afterTaskId;
  for(const work of task.works)delete work.afterTaskId;
  for(const other of project.tasks){
    if(other.afterTaskId===task.id)delete other.afterTaskId;
    for(const work of other.works)if(work.afterTaskId===task.id)delete work.afterTaskId;
  }
  (project.backlog??=[]).push(task);
}
export function archiveWorkAssignments(project,original,draft){
  if(original.projectTeamId===draft.projectTeamId)return original.works.map(work=>({work,slotId:work.slotId}));
  const available=teamWorkSlots(project,draft),slots=new Map(project.slots.map(slot=>[slot.id,slot]));
  const positions=new Map((project.projectTeams??[]).flatMap(team=>team.positions.map(p=>[p.slotId,p])));
  function key(slot){
    const p=positions.get(slot.id),role=slot.systemCompetence;
    if(role?.source==='rmx-default-v1')return JSON.stringify(['system',role.role,p?.ordinal??role.ordinal??1]);
    return p?.customGroupId?JSON.stringify(['custom',p.customGroupId,p.ordinal]):null;
  }
  return original.works.map(work=>{
    const same=available.find(slot=>slot.id===work.slotId);
    if(same)return {work,slotId:same.id};
    const identity=key(slots.get(work.slotId));
    const matches=identity?available.filter(slot=>key(slot)===identity):[];
    return {work,slotId:matches.length===1?matches[0].id:null};
  });
}
export function restorePlanTask(project,id,draft,confirmedOmissions=[]){
  const index=project.backlog?.findIndex(task=>task.id===id)??-1;
  if(index<0||draft.id!==id)throw Error('Задача больше не находится в бэклоге');
  const assignments=archiveWorkAssignments(project,project.backlog[index],draft);
  const missing=assignments.filter(item=>!item.slotId);
  if(missing.length!==confirmedOmissions.length||missing.some(({work})=>!confirmedOmissions.includes(work.id)))
    throw Error('Проверьте работы без подходящей позиции и подтвердите выбор.');
  draft.works=assignments.filter(item=>item.slotId).map(({work,slotId})=>({...work,slotId}));
  project.backlog.splice(index,1);
  project.tasks.push(draft);
}
// A predecessor of any work must also finish before its owner can complete.
function dependencyChildren(tasks){
  const children=new Map(tasks.map(task=>[task.id,new Set()]));
  for(const task of tasks){
    for(const item of [task,...task.works]){
      if(item.afterTaskId===undefined)continue;
      const next=children.get(item.afterTaskId);
      if(!next)throw Error('Предшественник должен быть активной задачей этого проекта');
      next.add(task.id);
    }
  }
  return children;
}
export function predecessorChoices(project,taskId){
  const children=dependencyChildren(project.tasks);
  const excluded=new Set(),pending=[taskId];
  while(pending.length){
    const id=pending.pop();
    if(excluded.has(id))continue;
    excluded.add(id);for(const child of children.get(id)??[])pending.push(child);
  }
  return project.tasks.filter(task=>!excluded.has(task.id));
}
function validateDependencies(tasks){
  const children=dependencyChildren(tasks);
  const remaining=new Map(tasks.map(task=>[task.id,0]));
  for(const next of children.values())for(const id of next)remaining.set(id,remaining.get(id)+1);
  const ready=tasks.filter(task=>remaining.get(task.id)===0).map(task=>task.id);
  let visited=0;
  while(ready.length){
    const id=ready.pop();
    visited++;
    for(const child of children.get(id)){
      const count=remaining.get(child)-1;
      remaining.set(child,count);
      if(!count)ready.push(child);
    }
  }
  if(visited!==tasks.length)throw Error('Циклическая зависимость задач');
}
export function validate(data) {
  const assert=(condition,message)=>{if(!condition)throw Error(message);};
  assert(data && [1,2,3,4,5,6,7,8,VERSION].includes(data.schemaVersion),'Неподдерживаемая версия файла');
  assert(Array.isArray(data.roadmaps)&&data.roadmaps.length<=100,'В файле должно быть не более 100 роадмапов');
  const ids=new Set(); const id=value=>{assert(typeof value==='string'&&value.length>0&&value.length<200&&!ids.has(value),'Повторяющийся или некорректный идентификатор');ids.add(value);};
  const name=value=>assert(typeof value==='string'&&value.trim().length>0&&value.length<=200,'Название должно содержать от 1 до 200 символов');
  const folderIds=new Set();
  assert(data.folders===undefined||Array.isArray(data.folders)&&data.folders.length<=200,'Некорректные папки');
  for(const folder of data.folders||[]){id(folder.id);name(folder.name);folderIds.add(folder.id);}
  validateTeamCatalog(data,assert,id,name);
  for(const r of data.roadmaps) {
    assert(r.folderId==null||folderIds.has(r.folderId),'Не найдена папка проекта');
    id(r.id);name(r.name);day(r.anchor);
    if(r.planningPeriod!==undefined){assert(data.schemaVersion>=8,'Период требует формат8');periodQuarters(r.planningPeriod);}
    if(r.sprintYearAnchors!==undefined){
      assert(data.schemaVersion>=8&&r.sprintYearAnchors&&typeof r.sprintYearAnchors==='object'&&!Array.isArray(r.sprintYearAnchors),'Некорректные годовые спринты');
      for(const [year,anchor] of Object.entries(r.sprintYearAnchors)){day(anchor);assert(String(Number(year))===year&&Number(year)>=1900&&Number(year)<=2200,'Некорректный год');annualSprint({[year]:anchor},year+'-12-31');}
    }
    assert(r.teamNames===undefined||Array.isArray(r.teamNames)&&r.teamNames.length<=500,'Некорректный каталог команд');
    const teamKeys=new Set();for(const value of r.teamNames||[]){name(value);const key=textKey(value);assert(!teamKeys.has(key),'Повторяющаяся команда');teamKeys.add(key);}
    assert(Array.isArray(r.slots)&&r.slots.length<=MAX_SLOTS,'Некорректные слоты');
    assert(r.calendar&&Array.isArray(r.calendar.exceptions)&&r.calendar.exceptions.length<=2000,'Некорректный календарь');
    if(data.schemaVersion>=5)validateCalendarBase(r.calendar.base);
    const exceptions=new Set();
    for(const e of r.calendar.exceptions){day(e.date);assert(typeof e.working==='boolean'&&!exceptions.has(e.date),'Некорректное исключение календаря');exceptions.add(e.date);}
    const {owners,teamIds}=validateProjectTeams(r,data.schemaVersion,assert,id,name);
    const processSlots=new Map();
    if(data.schemaVersion>=7)for(const slot of r.slots){
      const process=planningProcessRole(slot);
      if(process&&!owners.has(slot.id))processSlots.set(slot.id,process);
    }
    const projectProcesses=new Set(processSlots.values());
    for(const s of r.slots){
      id(s.id);name(s.name);
      assert(Array.isArray(s.unavailable)&&s.unavailable.length<=2000,'Некорректная недоступность');
      for(const u of s.unavailable){
        range(u.start,u.end);
        if(Object.hasOwn(u,'projectTeamId'))assert((owners.get(s.id)===u.projectTeamId&&owners.has(s.id)||processSlots.has(s.id)&&teamIds.has(u.projectTeamId))&&!Object.hasOwn(u,'teamKey'),'Некорректная привязка недоступности');
        if(Object.hasOwn(u,'teamKey'))assert(data.schemaVersion>=3&&typeof u.teamKey==='string'&&u.teamKey.length<=200&&u.teamKey===textKey(u.teamKey),'Некорректная команда недоступности');
      }
    }
    assert(Array.isArray(r.tasks)&&r.tasks.length<=1000,'Некорректные задачи');
    assert(r.backlog===undefined||data.schemaVersion>=9&&Array.isArray(r.backlog)&&r.backlog.length<=1000,'Некорректный бэклог проекта');
    for(const archived of r.backlog??[])assert(archived.afterTaskId===undefined&&archived.works?.every(work=>work.afterTaskId===undefined),'Архивная задача не участвует в зависимостях');
    validateDependencies(r.tasks);
    for(const t of [...r.tasks,...r.backlog??[]]){id(t.id);
      assert(t.afterTaskId===undefined||data.schemaVersion>=9,'Связь требует формат 9');name(t.name);assert(typeof t.team==='string'&&t.team.length<=200,'Некорректная команда');
      if(t.completed!==undefined)assert(typeof t.completed==='boolean','Некорректная отметка выполнения');
      if(t.priority!==undefined)assert(['low','medium','high'].includes(t.priority),'Некорректный приоритет задачи');
      if(Object.hasOwn(t,'projectTeamId'))assert(teamIds.has(t.projectTeamId),'Не найден снимок команды задачи');
      if(Object.hasOwn(t,'planningProcesses'))assert(data.schemaVersion>=7&&Array.isArray(t.planningProcesses)&&
        new Set(t.planningProcesses).size===t.planningProcesses.length&&t.planningProcesses.every(role=>
          PLANNING_PROCESS_ROLES.includes(role)&&projectProcesses.has(role)),'Некорректные процессы задачи');
      (data.schemaVersion>=4?optionalRange:range)(t.start,t.end);assert(/^#[0-9a-f]{6}$/i.test(t.color),'Некорректный цвет');if(t.release)day(t.release);if(t.estimate)range(t.estimate.start,t.estimate.end);assert(Array.isArray(t.works)&&t.works.length<=1000,'Некорректные работы');
      for(const w of t.works){assert(w.afterTaskId===undefined||data.schemaVersion>=9,'Связь требует формат 9');id(w.id);name(w.name);assert(r.slots.some(s=>s.id===w.slotId),'Не найден слот работы');
        assert(owners.get(w.slotId)===t.projectTeamId||processSlots.has(w.slotId),'Слот не принадлежит команде задачи');
        (data.schemaVersion>=4&&w.scheduleMode!=='working'?optionalRange:range)(w.start,w.end);assert(w.scheduleMode===undefined||['fixed','working'].includes(w.scheduleMode),'Неизвестный способ планирования');if(w.scheduleMode==='working'){day(w.requestedStart);assert(Number.isInteger(w.durationDays)&&w.durationDays>0&&w.durationDays<=1827,'Длительность — целое число от 1 до 1827 рабочих дней');}}
    }
  }
  assert(data.roadmaps.length?data.roadmaps.some(r=>r.id===data.activeId):data.activeId===null,'Не найден активный роадмап');
  return data;
}
export function scheduleWork(roadmap,work,teamKey) {
  if(work.scheduleMode!=='working'){const dates=optionalRange(work.start,work.end);return {...dates,segments:completeRange(dates)?[dates]:[]};}
  day(work.requestedStart);
  if(!Number.isInteger(work.durationDays)||work.durationDays<1||work.durationDays>1827)throw Error('Длительность — целое число от 1 до 1827 рабочих дней');
  if(!roadmap.slots.some(s=>s.id===work.slotId))throw Error('Не найден слот работы');
  const segments=[];
  let remaining=work.durationDays,start=null,end=null;
  // Five calendar years, independent of the displayed year or sprint window.
  const year=Number(work.requestedStart.slice(0,4))+5;
  let boundary=`${year}${work.requestedStart.slice(4)}`;
  try{day(boundary);}catch{boundary=`${year}-02-28`;day(boundary);}
  const searchDays=distance(work.requestedStart,boundary);
  for(let offset=0;offset<searchDays;offset++){
    const value=add(work.requestedStart,offset);day(value);
    if(!isAvailable(roadmap,value,work.slotId,teamKey))continue;
    if(!start)start=value;
    end=value;
    const last=segments.at(-1);
    if(last&&add(last.end,1)===value)last.end=value;else segments.push({start:value,end:value});
    if(--remaining===0)return {start,end,segments};
  }
  throw Error(`Не удалось разместить «${work.name||'работу'}» за пять лет от запрошенного начала. Уменьшите длительность или недоступность.`);
}
export function recalculateRoadmap(roadmap) {
  // Compute everything first: a failed schedule cannot partially update a plan.
  const calculated=roadmap.tasks.flatMap(t=>t.works.filter(w=>w.scheduleMode==='working').map(w=>({work:w,result:scheduleWork(roadmap,w,taskTeamScope(t))})));
  for(const {work,result} of calculated){work.start=result.start;work.end=result.end;}
  return roadmap;
}
export function recalculateState(state) {for(const roadmap of state.roadmaps)recalculateRoadmap(roadmap);return state;}
export function normalizeState(source) {
  validate(source);
  const state=structuredClone(source);
  if(state.schemaVersion<5)for(const r of state.roadmaps)r.calendar.base=legacyBase();
  if(state.schemaVersion===1){
    state.schemaVersion=VERSION;
    for(const r of state.roadmaps)for(const t of r.tasks)for(const w of t.works){
      // The original planned effort cannot be recovered from old dates/vacations.
      w.scheduleMode='fixed';delete w.requestedStart;delete w.durationDays;
    }
  }
  state.schemaVersion=VERSION;
  return validate(recalculateState(state));
}
export function moveTaskGroup(project,task,delta){
  const manual=editedTaskRange(project,task,delta);
  if(!delta||!task.works.length)return manual;
  const scope=taskTeamScope(task);
  const works=task.works.map(work=>{
    if(work.scheduleMode==='working')return moveScheduledWork(project,work,delta,undefined,scope);
    const moved=moveOptionalRange(work,delta);
    if(!moved.start&&!moved.end)return work;
    const durationDays=completeRange(work)?workingDays(project,work.start,work.end,work.slotId,scope):1;
    if(!durationDays)throw Error('Невозможно определить объём работы «'+work.name+'»');
    const actual=scheduleWork(project,{...work,scheduleMode:'working',durationDays,requestedStart:moved.start||moved.end},scope);
    return {...work,start:moved.start?actual.start:null,end:moved.end?actual.end:null};
  });
  return {...manual,works};
}
export function moveScheduledWork(roadmap,work,delta,edge,teamKey) {
  if(work.scheduleMode!=='working'){
    const moved=moveOptionalRange(work,delta,edge);
    return {...work,...editedWorkRange(roadmap,moved.start,moved.end,work)};
  }
  if(!Number.isInteger(delta))throw Error('Сдвиг должен быть целым числом дней');
  if(!delta)return {...work};
  const actual=scheduleWork(roadmap,work,teamKey),candidate={...work};
  if(edge==='end'){
    const requested=add(actual.end,Math.max(delta,-distance(actual.start,actual.end)));
    let {end}=editedEndRange(roadmap,actual.start,requested,actual.end);
    // When snapping from a calendar day off, the scheduled end must also be
    // reachable by this slot. A direct drag onto vacation keeps its old policy.
    if(end!==requested){
      end=scheduleWork(roadmap,{...work,requestedStart:end,durationDays:1},teamKey).end;
    }
    candidate.durationDays=Math.max(1,workingDays(roadmap,actual.start,end,work.slotId,teamKey));
  }else if(edge==='start'){
    candidate.requestedStart=calendarWorkday(roadmap,add(actual.start,Math.min(delta,distance(actual.start,actual.end))));
    candidate.durationDays=Math.max(1,workingDays(roadmap,candidate.requestedStart,actual.end,work.slotId,teamKey));
  }else candidate.requestedStart=calendarWorkday(roadmap,add(actual.start,delta));
  const result=scheduleWork(roadmap,candidate,teamKey);
  // A weekend/vacation cannot produce invisible source edits, like task edges in QA-02.
  if(result.start===actual.start&&result.end===actual.end&&candidate.durationDays===work.durationDays)return {...work};
  return {...candidate,start:result.start,end:result.end};
}
export function chartWindow(roadmap) {
  let start=roadmap.anchor,end=horizonEnd(roadmap.anchor);
  const ranges=roadmap.tasks.flatMap(t=>[taskRange(t),t,...t.works]);
  for(const q of ranges)for(const d of [q.start,q.end].filter(hasDate)){if(d<start)start=d;if(d>end)end=d;}
  // Finite view padding for a known point at an open edge. It never enters model dates.
  for(const q of ranges){
    if(hasDate(q.start)&&!hasDate(q.end)&&distance(q.start,end)<14)end=add(q.start,14);
    if(!hasDate(q.start)&&hasDate(q.end)&&distance(start,q.end)<14)start=add(q.end,-14);
  }
  start=add(roadmap.anchor,Math.floor(distance(roadmap.anchor,start)/14)*14);
  return {start,end};
}

export function parse(text) {if(text.length>5000000)throw Error('Файл больше 5 МБ');return normalizeState(JSON.parse(text));}
export function save(storage,state) {validate(state);storage.setItem(STORAGE_KEY,JSON.stringify(state));}
export function load(storage) {const raw=storage.getItem(STORAGE_KEY)??storage.getItem('rmx.roadmaps.v8')??storage.getItem('rmx.roadmaps.v7')??storage.getItem('rmx.roadmaps.v6')??storage.getItem('rmx.roadmaps.v5')??storage.getItem('rmx.roadmaps.v4')??storage.getItem('rmx.roadmaps.v3')??storage.getItem('rmx.roadmaps.v2')??storage.getItem(LEGACY_STORAGE_KEY);return raw==null?null:parse(raw);}
