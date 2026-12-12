import {federalBase,classifyCalendarDate} from './federal-calendar.js';
// Calendar-only navigation metadata never changes scheduling anchors or work dates.
export function quarterBounds(year,quarter){
  if(!Number.isInteger(year)||year<1900||year>2200||![1,2,3,4].includes(quarter))throw Error('Некорректный квартал');
  const month=(quarter-1)*3+1;
  const start=`${year}-${String(month).padStart(2,'0')}-01`;
  const end=new Date(Date.UTC(year,month+2,0)).toISOString().slice(0,10);
  return {start,end};
}
export function periodQuarters(period){
  if(!period)return [];
  const {year,quarterCount,firstQuarter}=period;
  if(![2,4].includes(quarterCount)||!Number.isInteger(firstQuarter)||firstQuarter<1||
    firstQuarter>4||quarterCount===4&&firstQuarter!==1)throw Error('Выберите год или два соседних квартала');
  quarterBounds(year,firstQuarter);
  return Array.from({length:quarterCount},(_,i)=>{const absolute=firstQuarter-1+i,actualYear=year+Math.floor(absolute/4),quarter=absolute%4+1;return {year:actualYear,quarter,...quarterBounds(actualYear,quarter)};});
}
export function annualSprint(anchors,date,automatic=true){
  const year=Number(date.slice(0,4)),anchor=anchors?.[year]??(automatic?automaticSprintStart(year):null);
  if(!anchor)return {year,number:null,reason:'unset'};
  if(!/^\d{4}-\d{2}-\d{2}$/.test(anchor)||Number(anchor.slice(0,4))!==year||
    new Date(anchor+'T00:00:00Z').toISOString().slice(0,10)!==anchor)throw Error('Дата первого спринта должна принадлежать выбранному году');
  const days=(Date.parse(date+'T00:00:00Z')-Date.parse(anchor+'T00:00:00Z'))/86400000;
  return {year,number:days<0?null:Math.floor(days/14)+1,reason:days<0?'before':null};
}
export function localDayPosition(now){
  const date=`${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,'0')}-${String(now.getDate()).padStart(2,'0')}`;
  return {date,fraction:(now.getHours()*3600+now.getMinutes()*60+now.getSeconds())/86400};
}

export function sprintSegments(start,end,anchors,automatic=true){
  const result=[];
  let current=start;
  while(current<=end){
    const sprint=annualSprint(anchors,current,automatic),yearEnd=String(sprint.year)+'-12-31';
    let boundary=yearEnd;
    const anchor=anchors?.[sprint.year]??(automatic?automaticSprintStart(sprint.year):null);
    if(anchor){
      const stamp=sprint.reason==='before'?Date.parse(anchor+'T00:00:00Z')-86400000:Date.parse(anchor+'T00:00:00Z')+(sprint.number*14-1)*86400000;
      boundary=new Date(stamp).toISOString().slice(0,10);
      if(boundary>yearEnd)boundary=yearEnd;
    }
    if(boundary>end)boundary=end;
    result.push({...sprint,start:current,end:boundary});
    current=new Date(Date.parse(boundary+'T00:00:00Z')+86400000).toISOString().slice(0,10);
  }
  return result;
}

export function coveredQuarters(start,end){
  if(!start||!end||start>end)return [];
  // Legacy plans retain their full supported date domain. Navigation is optional.
  if(Number(start.slice(0,4))<1900||Number(end.slice(0,4))>2200)return [];
  let year=Number(start.slice(0,4)),quarter=Math.floor((Number(start.slice(5,7))-1)/3)+1;
  const result=[];
  while(true){
    const bounds=quarterBounds(year,quarter);if(bounds.start>end)break;
    result.push({year,quarter,...bounds});
    if(bounds.end>=end)break;
    quarter++;if(quarter===5){quarter=1;year++;}
  }
  return result.length>=3?result:[];
}

export function automaticSprintStart(year){
  if(!Number.isInteger(year)||year<1900||year>2200)return null;
  const base=federalBase();
  let value=String(year).padStart(4,'0')+'-01-09';
  for(let i=0;i<31;i++){
    const stamp=Date.parse(value+'T00:00:00Z');
    if(new Date(stamp).getUTCDay()===1&&classifyCalendarDate(base,value).baseWorking)return value;
    value=new Date(stamp+86400000).toISOString().slice(0,10);
  }
  throw Error('Не удалось определить первый спринт года');
}
