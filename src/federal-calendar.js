// Offline federal five-day calendar. A saved base is a self-contained, pinned
// JSON snapshot; importing an unknown revision never substitutes current data.
const FC_DAY = 86400000;
const FC_RULES_VERSION = 'ru-five-day-rules-v1';
const FC_DATA_VERSION = 'ru-federal-2026-2027-v1';
const FC_AS_OF = '2026-11-29';
const FC_HOLIDAYS = ['01-01','01-02','01-03','01-04','01-05','01-06','01-07','01-08','02-23','03-08','05-01','05-09','06-12','11-04'];
const FC_SOURCES = [
  {id:'TK_112',title:'Трудовой кодекс РФ, статья 112',url:'https://www.consultant.ru/document/cons_doc_LAW_34683/98ef2900507766e70ff29c0b9d8e2353ea80a1cf/',checkedAt:FC_AS_OF,verification:'Нормативный текст в КонсультантПлюс'},
  {id:'PP_1466',title:'Постановление Правительства РФ от 24.09.2025 № 1466',url:'https://www.consultant.ru/document/cons_doc_LAW_515170/',publication:'0001202509240023',publicationUrl:'https://publication.pravo.gov.ru/document/0001202509240023',checkedAt:FC_AS_OF,verification:'Нормативный текст в КонсультантПлюс; официальный портал при проверке вернул timeout'},
  {id:'PP_1187',title:'Постановление Правительства РФ от 17.09.2026 № 1187',url:'https://www.consultant.ru/document/cons_doc_LAW_544706/',publication:'0001202609180037',publicationUrl:'https://publication.pravo.gov.ru/document/0001202609180037',checkedAt:FC_AS_OF,verification:'Нормативный текст в КонсультантПлюс; официальный портал при проверке вернул timeout'}
];

function fcClone(value) { return JSON.parse(JSON.stringify(value)); }
function fcError(message) { throw Error('Календарь: '+message); }
function fcDate(value) {
  if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value))fcError('дата должна иметь формат ГГГГ-ММ-ДД');
  const stamp=Date.parse(value+'T00:00:00Z');
  if(!Number.isFinite(stamp)||new Date(stamp).toISOString().slice(0,10)!==value)fcError('некорректная дата');
  return stamp;
}
function fcYear(year) {
  if(!Number.isInteger(year)||year<0||year>9999)fcError('некорректный год');
  return String(year).padStart(4,'0');
}
function fcAdd(value,days) { return new Date(fcDate(value)+days*FC_DAY).toISOString().slice(0,10); }
function fcWeekday(value) { return new Date(fcDate(value)).getUTCDay(); }
function fcWeekend(value) { return [0,6].includes(fcWeekday(value)); }

function fcCanonical(value,parents=new Set()) {
  if(value===null||typeof value==='string'||typeof value==='boolean')return JSON.stringify(value);
  if(typeof value==='number'&&Number.isFinite(value))return JSON.stringify(value);
  if(typeof value!=='object'||parents.has(value))fcError('набор должен содержать корректные JSON-данные');
  const prototype=Object.getPrototypeOf(value);
  if(!Array.isArray(value)&&prototype!==Object.prototype&&prototype!==null)fcError('набор должен содержать корректные JSON-данные');
  parents.add(value);
  const result=Array.isArray(value)?'['+value.map(item=>fcCanonical(item,parents)).join(',')+']':'{'+Object.keys(value).sort().map(key=>JSON.stringify(key)+':'+fcCanonical(value[key],parents)).join(',')+'}';
  parents.delete(value);
  return result;
}

// Synchronous SHA-256 keeps validation identical in Node and local WKWebView,
// without requiring the asynchronous secure-context Web Crypto interface.
function fcFingerprint(value) {
  const input=new TextEncoder().encode(fcCanonical(value));
  const size=Math.ceil((input.length+9)/64)*64,bytes=new Uint8Array(size);
  bytes.set(input);bytes[input.length]=0x80;
  const view=new DataView(bytes.buffer),bits=input.length*8;
  view.setUint32(size-8,Math.floor(bits/4294967296));view.setUint32(size-4,bits>>>0);
  const constants=[0x428a2f98,0x71374491,0xb5c0fbcf,0xe9b5dba5,0x3956c25b,0x59f111f1,0x923f82a4,0xab1c5ed5,0xd807aa98,0x12835b01,0x243185be,0x550c7dc3,0x72be5d74,0x80deb1fe,0x9bdc06a7,0xc19bf174,0xe49b69c1,0xefbe4786,0x0fc19dc6,0x240ca1cc,0x2de92c6f,0x4a7484aa,0x5cb0a9dc,0x76f988da,0x983e5152,0xa831c66d,0xb00327c8,0xbf597fc7,0xc6e00bf3,0xd5a79147,0x06ca6351,0x14292967,0x27b70a85,0x2e1b2138,0x4d2c6dfc,0x53380d13,0x650a7354,0x766a0abb,0x81c2c92e,0x92722c85,0xa2bfe8a1,0xa81a664b,0xc24b8b70,0xc76c51a3,0xd192e819,0xd6990624,0xf40e3585,0x106aa070,0x19a4c116,0x1e376c08,0x2748774c,0x34b0bcb5,0x391c0cb3,0x4ed8aa4a,0x5b9cca4f,0x682e6ff3,0x748f82ee,0x78a5636f,0x84c87814,0x8cc70208,0x90befffa,0xa4506ceb,0xbef9a3f7,0xc67178f2];
  const hash=[0x6a09e667,0xbb67ae85,0x3c6ef372,0xa54ff53a,0x510e527f,0x9b05688c,0x1f83d9ab,0x5be0cd19],words=new Uint32Array(64);
  const rotate=(n,k)=>(n>>>k)|(n<<(32-k));
  for(let offset=0;offset<size;offset+=64){
    for(let i=0;i<16;i++)words[i]=view.getUint32(offset+i*4);
    for(let i=16;i<64;i++){
      const a=words[i-15],b=words[i-2],s0=rotate(a,7)^rotate(a,18)^(a>>>3),s1=rotate(b,17)^rotate(b,19)^(b>>>10);
      words[i]=(words[i-16]+s0+words[i-7]+s1)>>>0;
    }
    let [a,b,c,d,e,f,g,h]=hash;
    for(let i=0;i<64;i++){
      const s1=rotate(e,6)^rotate(e,11)^rotate(e,25),choice=(e&f)^(~e&g),t1=(h+s1+choice+constants[i]+words[i])>>>0;
      const s0=rotate(a,2)^rotate(a,13)^rotate(a,22),majority=(a&b)^(a&c)^(b&c),t2=(s0+majority)>>>0;
      h=g;g=f;f=e;e=(d+t1)>>>0;d=c;c=b;b=a;a=(t1+t2)>>>0;
    }
    for(const [i,value]of [a,b,c,d,e,f,g,h].entries())hash[i]=(hash[i]+value)>>>0;
  }
  return 'sha256:'+hash.map(value=>value.toString(16).padStart(8,'0')).join('');
}
function fcSealed(payload) { return {...payload,fingerprint:fcFingerprint(payload)}; }
const FC_FEDERAL=fcSealed({
  kind:'ru-federal-five-day',rulesVersion:FC_RULES_VERSION,dataVersion:FC_DATA_VERSION,asOf:FC_AS_OF,
  rules:{workingWeekdays:[1,2,3,4,5],fixedHolidays:FC_HOLIDAYS,januaryAutomaticTransfers:false,generalTransfer:'next-available-day-outside-january-v1'},
  sources:FC_SOURCES,
  yearData:[
    fcSealed({year:2026,status:'confirmed',sources:['TK_112','PP_1466'],transfers:[{from:'2026-01-03',to:'2026-01-09',act:'1466'},{from:'2026-01-04',to:'2026-12-31',act:'1466'}]}),
    fcSealed({year:2027,status:'confirmed',sources:['TK_112','PP_1187'],transfers:[{from:'2027-01-02',to:'2027-11-05',act:'1187'},{from:'2027-01-03',to:'2027-12-31',act:'1187'},{from:'2027-02-20',to:'2027-02-22',act:'1187'}]})
  ]
});
const FC_LEGACY=fcSealed({kind:'legacy-weekdays-v1',rulesVersion:'weekdays-v1',dataVersion:'legacy-weekdays-v1',asOf:null,rules:{workingWeekdays:[1,2,3,4,5]},sources:[],yearData:[]});
const FC_VALIDATED=new WeakMap();
const FC_COMPILED=new Map();

export function federalBase() { return fcClone(FC_FEDERAL); }
export function legacyBase() { return fcClone(FC_LEGACY); }

export function validateCalendarBase(base) {
  if(!base||typeof base!=='object'||Array.isArray(base))fcError('не задана закреплённая база');
  const expected=base.kind===FC_FEDERAL.kind?FC_FEDERAL:base.kind===FC_LEGACY.kind?FC_LEGACY:null;
  if(!expected||base.rulesVersion!==expected.rulesVersion||base.dataVersion!==expected.dataVersion)fcError('неподдерживаемая версия базы или правил');
  const {fingerprint,...payload}=base;
  if(typeof fingerprint!=='string'||fingerprint!==fcFingerprint(payload))fcError('повреждённый контрольный отпечаток набора');
  if(fingerprint!==expected.fingerprint)fcError('одна ревизия содержит разные данные');
  FC_VALIDATED.set(base,expected);
  return base;
}

// Import/normalize/preview must explicitly validate after changing a base.
// Treat a validated pinned base as read-only. Per-day lookups use its approved
// internal revision, not mutable caller-owned yearData, and do no serialization.
function fcResolve(base) {
  const approved=base&&typeof base==='object'?FC_VALIDATED.get(base):undefined;
  if(approved&&base.kind===approved.kind&&base.rulesVersion===approved.rulesVersion&&base.dataVersion===approved.dataVersion&&base.fingerprint===approved.fingerprint)return approved;
  validateCalendarBase(base);
  return FC_VALIDATED.get(base);
}

function fcCompile(base,year) {
  const key=base.kind+'|'+base.dataVersion+'|'+year;
  if(FC_COMPILED.has(key))return FC_COMPILED.get(key);
  const prefix=fcYear(year),record=base.yearData.find(item=>item.year===year);
  const holiday=new Set(base.kind===FC_FEDERAL.kind?base.rules.fixedHolidays.map(suffix=>prefix+'-'+suffix):[]);
  const transferred=new Map(),working=new Map(),automatic=new Map();
  for(const item of record?.transfers||[]){
    transferred.set(item.to,item);
    // A January holiday stays a holiday, even when its coinciding weekend moves.
    if(!holiday.has(item.from))working.set(item.from,item);
  }
  for(const value of [...holiday].sort()){
    if(value.slice(5,7)==='01'||!fcWeekend(value))continue;
    let next=fcAdd(value,1);
    while(holiday.has(next)||transferred.has(next)||automatic.has(next)||fcWeekend(next)&&!working.has(next))next=fcAdd(next,1);
    automatic.set(next,value);
  }
  const compiled={holiday,transferred,working,automatic,status:base.kind===FC_LEGACY.kind?'legacy':record?'confirmed':'preliminary',record};
  FC_COMPILED.set(key,compiled);
  return compiled;
}

export function calendarYearInfo(base,year) {
  base=fcResolve(base);fcYear(year);
  const compiled=fcCompile(base,year),sourceIds=compiled.record?.sources|| (compiled.status==='preliminary'?['TK_112']:[]);
  return {kind:base.kind,year,status:compiled.status,rulesVersion:base.rulesVersion,dataVersion:base.dataVersion,asOf:base.asOf,
    sources:fcClone(base.sources.filter(source=>sourceIds.includes(source.id))),
    fingerprint:compiled.record?.fingerprint??fcFingerprint({kind:base.kind,rulesVersion:base.rulesVersion,dataVersion:base.dataVersion,year,status:compiled.status}),
    notice:compiled.status==='preliminary'?'Переносы не включены в эту версию':compiled.status==='legacy'?'Прежний календарь плана':''};
}

export function classifyCalendarDate(base,value) {
  base=fcResolve(base);fcDate(value);
  const year=Number(value.slice(0,4)),compiled=fcCompile(base,year),reasons=[];
  const weekend=fcWeekend(value),holiday=compiled.holiday.has(value),transferred=compiled.transferred.get(value),automatic=compiled.automatic.get(value),working=compiled.working.get(value);
  if(weekend)reasons.push('WEEKEND');
  if(holiday)reasons.push('HOLIDAY_112');
  if(automatic)reasons.push('TRANSFER_112:'+automatic);
  if(transferred)reasons.push('TRANSFER_'+transferred.act+':'+transferred.from);
  if(working)reasons.push('WORK_'+working.act+':'+working.to);
  if(!reasons.length)reasons.push('WEEKDAY');
  return {baseWorking:!!working||!weekend&&!holiday&&!transferred&&!automatic,status:compiled.status,reasons,year,rulesVersion:base.rulesVersion,dataVersion:base.dataVersion};
}
