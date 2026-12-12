import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {federalBase,legacyBase,validateCalendarBase,classifyCalendarDate,calendarYearInfo} from '../src/federal-calendar.js';

const matrix=readFileSync(new URL('./fixtures/ru-calendar-2026-2027.txt',import.meta.url),'utf8').split(/\r?\n/).flatMap(line=>{
  const match=line.match(/^(\d{4}-\d{2}-\d{2})\s*\|\s*(\d)\s*\|\s*([01])\s*\|\s*(.+)$/);
  return match?[{date:match[1],weekday:Number(match[2]),working:match[3]==='1',reasons:match[4].split(';')}]:[];
});
const canon=value=>value===null||typeof value!=='object'?JSON.stringify(value):Array.isArray(value)?'['+value.map(canon).join(',')+']':'{'+Object.keys(value).sort().map(key=>JSON.stringify(key)+':'+canon(value[key])).join(',')+'}';
const digest=value=>'sha256:'+createHash('sha256').update(canon(value)).digest('hex');
const clone=value=>JSON.parse(JSON.stringify(value));

test('C01: all 730 independently specified dates, reasons and monthly totals match',()=>{
  assert.equal(matrix.length,730);assert.equal(new Set(matrix.map(row=>row.date)).size,730);
  const base=federalBase(),months={2026:Array(12).fill(0),2027:Array(12).fill(0)};
  for(const row of matrix){
    const result=classifyCalendarDate(base,row.date);
    assert.equal(result.baseWorking,row.working,row.date);
    assert.deepEqual(result.reasons,row.reasons,row.date+' reasons');
    assert.equal(result.status,'confirmed');
    if(result.baseWorking)months[result.year][Number(row.date.slice(5,7))-1]++;
  }
  assert.deepEqual(months[2026],[15,19,21,22,19,21,23,21,22,22,20,22]);
  assert.deepEqual(months[2027],[15,19,22,22,19,21,22,22,22,21,20,22]);
  for(const year of [2026,2027]){assert.equal(months[year].reduce((a,b)=>a+b,0),247);assert.equal(365-months[year].reduce((a,b)=>a+b,0),118);}
});

test('C03: working Saturday overrides weekend, January source holidays stay off',()=>{
  const base=federalBase();
  assert.deepEqual(classifyCalendarDate(base,'2027-02-20').reasons,['WEEKEND','WORK_1187:2027-02-22']);
  assert.equal(classifyCalendarDate(base,'2027-02-20').baseWorking,true);
  for(const value of ['2027-02-22','2027-01-02','2027-01-03','2026-01-03','2026-01-04'])assert.equal(classifyCalendarDate(base,value).baseWorking,false,value);
});

test('C05: common statutory transfers are distinguished from annual transfers',()=>{
  const base=federalBase();
  for(const [date,source]of [['2026-03-09','2026-03-08'],['2026-05-11','2026-05-09'],['2027-05-03','2027-05-01'],['2027-05-10','2027-05-09'],['2027-06-14','2027-06-12']]){
    const day=classifyCalendarDate(base,date);assert.equal(day.baseWorking,false);assert.deepEqual(day.reasons,['TRANSFER_112:'+source]);
  }
  assert.deepEqual(classifyCalendarDate(base,'2026-12-31').reasons,['TRANSFER_1466:2026-01-04']);
  assert.deepEqual(classifyCalendarDate(base,'2027-11-05').reasons,['TRANSFER_1187:2027-01-02']);
});

test('C11: uncovered 2028 uses pinned statutory rules and stays preliminary',()=>{
  const base=federalBase(),before=JSON.stringify(base);
  for(const value of ['2028-01-01','2028-01-03','2028-01-08','2028-02-23','2028-03-08','2028-05-01','2028-05-09','2028-06-12','2028-11-04','2028-11-06']){
    const day=classifyCalendarDate(base,value);assert.equal(day.status,'preliminary');assert.equal(day.baseWorking,false,value);
  }
  assert.equal(classifyCalendarDate(base,'2028-01-10').baseWorking,true,'Do not invent a January transfer');
  assert.deepEqual(classifyCalendarDate(base,'2028-11-06').reasons,['TRANSFER_112:2028-11-04']);
  assert.equal(classifyCalendarDate(base,'2028-02-29').baseWorking,true);
  assert.equal(classifyCalendarDate(base,'2025-11-01').baseWorking,false,'Do not silently install another year package');
  const info=calendarYearInfo(base,2028);assert.equal(info.status,'preliminary');assert.match(info.notice,/не включены в эту версию/);assert.equal(info.sources.length,1);
  assert.equal(JSON.stringify(base),before,'Classifying an uncovered year must not mutate the pinned snapshot');
  assert.deepEqual(classifyCalendarDate(clone(base),'2028-11-06'),classifyCalendarDate(base,'2028-11-06'));
});

test('C07/C12: legacy base keeps old weekdays in every year and is self-contained',()=>{
  const base=legacyBase();assert.equal(validateCalendarBase(base),base);
  for(const [value,available]of [['2026-12-31',true],['2027-01-01',true],['2027-02-20',false],['2027-02-22',true],['2028-01-03',true]]){
    const day=classifyCalendarDate(base,value);assert.equal(day.baseWorking,available,value);assert.equal(day.status,'legacy');
  }
  assert.equal(calendarYearInfo(base,2027).notice,'Прежний календарь плана');
  assert.deepEqual(classifyCalendarDate(clone(base),'2027-01-01'),classifyCalendarDate(base,'2027-01-01'));
});

test('C12: detached snapshots and portable SHA-256 fingerprints round-trip unchanged',()=>{
  for(const base of [federalBase(),legacyBase()]){
    const {fingerprint,...payload}=base;assert.equal(fingerprint,digest(payload));
    for(const record of base.yearData){const {fingerprint,...payload}=record;assert.equal(fingerprint,digest(payload));}
    assert.equal(validateCalendarBase(clone(base)).fingerprint,fingerprint);
    const reordered=Object.fromEntries(Object.entries(base).reverse());assert.equal(validateCalendarBase(reordered).fingerprint,fingerprint);
  }
  const first=federalBase();first.yearData[0].transfers[0].to='2026-01-12';
  assert.equal(federalBase().yearData[0].transfers[0].to,'2026-01-09');
  const info=calendarYearInfo(federalBase(),2027);info.sources[0].title='modified';assert.notEqual(calendarYearInfo(federalBase(),2027).sources[0].title,'modified');
});

test('C12/C13: unknown revisions and altered known data fail instead of falling back',()=>{
  for(const change of [b=>{b.kind='future';},b=>{b.rulesVersion='future';},b=>{b.dataVersion='future';},b=>{delete b.fingerprint;},b=>{b.asOf='2027-01-01';},b=>{b.yearData.pop();},b=>{b.yearData[0].status='preliminary';},b=>{b.yearData[1].transfers.pop();},b=>{b.rules.fixedHolidays.pop();}]){
    const base=federalBase();change(base);assert.throws(()=>validateCalendarBase(base));assert.throws(()=>classifyCalendarDate(base,'2026-01-01'));
  }
  const base=federalBase();validateCalendarBase(base);base.yearData[0].transfers[0].to='2026-01-12';
  assert.throws(()=>validateCalendarBase(base),'Mutation must be rejected at the explicit validation boundary');
  assert.equal(classifyCalendarDate(base,'2026-01-09').baseWorking,false,'Hot lookup must never use unchecked mutable yearData');
  const payload=clone(base);delete payload.fingerprint;base.fingerprint=digest(payload);
  assert.throws(()=>validateCalendarBase(base),/разные данные/,'Recomputed digest cannot silently reuse an existing revision ID');
  for(const invalid of [null,undefined,{},[],{kind:'legacy-weekdays-v1'}])assert.throws(()=>validateCalendarBase(invalid));
});

test('per-day classification of a validated snapshot does not serialize the snapshot',()=>{
  const base=federalBase();validateCalendarBase(base);
  const original=JSON.stringify;let result;
  try{JSON.stringify=()=>{throw Error('Hot-path serialization');};result=classifyCalendarDate(base,'2027-02-20');}
  finally{JSON.stringify=original;}
  assert.equal(result.baseWorking,true);
});

test('C13: strict date-only validation is independent of timezone and returns detached reasons',()=>{
  const base=federalBase();
  for(const invalid of ['',null,undefined,'2026-2-01','2026-02-29','2027-13-01','2027-01-01T00:00:00Z','2027-01-01+03:00'])assert.throws(()=>classifyCalendarDate(base,invalid));
  for(const invalid of [-1,10000,2027.5,'2027',null,undefined])assert.throws(()=>calendarYearInfo(base,invalid));
  const value=classifyCalendarDate(base,'2027-02-20'),timezone=process.env.TZ;
  try{for(const zone of ['UTC','Europe/Moscow','America/Los_Angeles','Pacific/Apia']){process.env.TZ=zone;assert.deepEqual(classifyCalendarDate(base,'2027-02-20'),value);}}
  finally{if(timezone===undefined)delete process.env.TZ;else process.env.TZ=timezone;}
  value.reasons.push('changed');assert.equal(classifyCalendarDate(base,'2027-02-20').reasons.length,2);
});
