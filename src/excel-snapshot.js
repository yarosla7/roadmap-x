import {
  VERSION, applicableUnavailable, classifyDate, date, day, scheduleWork, slotLabels, taskRange, taskTeamName, taskTeamScope, validate
} from './model.js';

const firstExcelDay = day('1900-01-01');
const lastExcelDay = day('9999-12-31');
export const EXPORT_LIMITS = Object.freeze({ cells: 5_000_000, columns: 16_384, rows: 1_048_576 });

export function excelSerial(value) {
  const number = day(value);
  if (number < firstExcelDay || number > lastExcelDay) throw Error(`Дата ${value} вне диапазона Excel (1900–9999)`);
  // Excel reserves serial 60 for the non-existent 29 February 1900.
  return number - firstExcelDay + 1 + Number(value >= '1900-03-01');
}

export function checkExcelText(value, context) {
  if (typeof value !== 'string') throw Error(`Поле «${context}» должно быть строкой`);
  if (/[^\u0009\u000A\u000D\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/u.test(value))
    throw Error(`Поле «${context}» содержит символ, недопустимый в Excel`);
  if (value.length > 32767) throw Error(`Поле «${context}» длиннее 32 767 символов`);
  return value;
}

const interval = (start, end) => ({start:start || null,end:end || null});
const complete = ({start,end}) => start && end;

function monday(number) {
  // The Excel range starts on a Monday, so no local weekday or timezone lookup is needed.
  return number - ((number-firstExcelDay)%7+7)%7;
}

function rowsForTask(plan, task, slotLabels) {
  // The team belongs to the task. Grouping by slot ID here cannot cross teams or task blocks.
  const teamKey = taskTeamScope(task);
  const groups = new Map();
  for (const work of task.works) {
    const bounds = interval(work.start,work.end);
    const schedule = scheduleWork(plan,work,teamKey);
    if (schedule.start !== bounds.start || schedule.end !== bounds.end)
      throw Error(`График работы «${work.name}» не согласован с календарём снимка`);
    if (work.scheduleMode === 'working' &&
        schedule.segments.reduce((sum,part)=>sum+day(part.end)-day(part.start)+1,0) !== work.durationDays)
      throw Error(`Длительность работы «${work.name}» не согласована с сегментами`);

    let row = groups.get(work.slotId);
    if (!row) {
      row = {kind:'work',competence:slotLabels.get(work.slotId),slotId:work.slotId,segments:[],
        vacations:applicableUnavailable(plan,work.slotId,teamKey).map(({start,end})=>({start,end}))};
      groups.set(work.slotId,row);
    }
    // Keep separate source intervals. The weekly projection takes their union, preserving gaps.
    row.segments.push(...schedule.segments);
  }
  const rows = [...groups.values()];
  if (!rows.length) rows.push({kind:'deadline',bounds:interval(task.start,task.end)});
  return rows;
}

function weekHits(intervals) {
  const ordered = intervals.slice().sort((a,b)=>a.start.localeCompare(b.start));
  let cursor=0;
  return week => {
    while (cursor<ordered.length && ordered[cursor].end<(week.start??week.monday)) cursor++;
    return cursor<ordered.length && ordered[cursor].start<=(week.end??week.sunday);
  };
}

export function weeklyCellKinds(row,weeks) {
  const hits = weekHits(row.kind==='work' ? row.segments : complete(row.bounds) ? [row.bounds] : []);
  const vacationHits = weekHits(row.vacations||[]);
  return weeks.map(week => {
    if (week.closed) return 'closed';
    const inside = hits(week);
    if (row.kind==='deadline') return inside?'deadline':null;
    const vacation = vacationHits(week);
    if (inside) return vacation?'workVacation':'work';
    return vacation?'vacation':null;
  });
}

export function projectExcelSnapshot(roadmap,{exportedAt=new Date(),scale='week',detail=true}={}) {
  if (!roadmap) throw Error('Откройте роадмап для экспорта');
  if(!['day','week','half','month'].includes(scale))throw Error('Неизвестный масштаб Excel');
  const detailed=Boolean(detail)&&(scale==='day'||scale==='week');
  const labelColumns=detailed?3:2;
  const input = structuredClone(roadmap);
  if (!(exportedAt instanceof Date)||!Number.isFinite(exportedAt.valueOf())) throw Error('Некорректное время снимка');
  if (Array.isArray(input.tasks)) for (const task of input.tasks) {
    if (task && typeof task === 'object') delete task.estimate;
  }
  validate({schemaVersion:VERSION,activeId:input.id,roadmaps:[{...input,folderId:null}]});
  checkExcelText(input.name,'название плана');
  excelSerial(input.anchor);
  let first=day(input.anchor), last=null, rowCount=0;
  const includeDate = value => {
    if (!value) return;
    excelSerial(value);
    const number=day(value);
    first=Math.min(first,number);
    last=last===null?number:Math.max(last,number);
  };
  for (const task of input.tasks) {
    checkExcelText(task.name,'название задачи');
    checkExcelText(taskTeamName(input,task),'команда задачи');
    rowCount+=detailed?Math.max(1,new Set(task.works.map(work=>work.slotId)).size):1;
    for (const value of [task.start,task.end,task.release]) includeDate(value);
    for (const work of task.works) {
      if (work.scheduleMode==='working') excelSerial(work.requestedStart);
      includeDate(work.start);
      includeDate(work.end);
    }
  }
  last=Math.min(lastExcelDay,(last??first)+14);
  const periods=[];
  if(scale==='week'){first=monday(first);last=monday(last)+6;}
  if(last>lastExcelDay)throw Error('Последняя неделя выгрузки выходит за 31.12.9999');
  if(scale==='month'||scale==='half'){
    const iso=date(first);first=day(iso.slice(0,8)+(scale==='half'&&iso.slice(8)>='16'?'16':'01'));
  }
  for(let n=first;n<=last;){
    const start=date(n);
    let end=n;
    if(scale==='week')end=n+6;
    if(scale==='month'||scale==='half'){
      const monthEnd=Date.UTC(Number(start.slice(0,4)),Number(start.slice(5,7)),0)/86400000;
      end=scale==='half'&&start.endsWith('-01')?n+14:monthEnd;
    }
    periods.push({start,end:date(end)});
    if(periods.length+labelColumns>EXPORT_LIMITS.columns)throw Error('Превышен предел 16 384 столбцов одного листа');
    n=end+1;
  }
  const logicalCells=(3+Math.max(1,rowCount))*(labelColumns+periods.length);
  if(rowCount+3>EXPORT_LIMITS.rows)throw Error('Превышен предел строк Excel');
  if(logicalCells>EXPORT_LIMITS.cells)throw Error('Превышен предел 5 000 000 ячеек');
  for (const slot of input.slots) {
    checkExcelText(slot.name,'название слота');
    for (const period of slot.unavailable) {excelSerial(period.start);excelSerial(period.end);}
  }
  for (const exception of input.calendar.exceptions) excelSerial(exception.date);
  const labels=slotLabels(input);
  const weeks=periods.map(({start,end})=>{
    const days=[];
    let closed=true;
    for(let n=day(start),lastDay=day(end);n<=lastDay;n++){
      const value=date(n),info=classifyDate(input,value);
      if(scale==='week')days.push({value,...info});
      if(info.effectiveWorking){closed=false;if(scale!=='week')break;}
    }
    return {start,end,...(scale==='week'?{monday:start,sunday:end,days}:{}),
      serial:excelSerial(start),month:start.slice(0,7),closed};
  });
  const tasks=input.tasks.map(task=>{
    const bounds=taskRange(task);
    const rows=detailed?rowsForTask(input,task,labels):[{kind:'deadline',bounds:interval(bounds.start??bounds.end,bounds.end??bounds.start)}];
    return {name:task.name,team:taskTeamName(input,task),color:task.color,release:task.release||null,rows};
  });
  return {name:input.name,scale,detailed,labelColumns,start:weeks[0].start,end:weeks.at(-1).end,
    exportedAt:exportedAt.toISOString().replace(/\.\d{3}Z$/,'Z'),tasks,weeks,logicalCells};
}
