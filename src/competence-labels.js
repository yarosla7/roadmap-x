const systemCompetences = Object.freeze({
  'business-analyst': {name:'БА', label:'Business Analyst'},
  'system-analyst': {name:'СА', label:'System Analyst'},
  frontend: {name:'Фронт', label:'Frontend', alias:'Front'},
  backend: {name:'Бэк', label:'Backend', alias:'Back'},
  qa: {name:'QA', label:'QA'},
  'integration-testing': {name:'ИТ', label:'Integration Testing'},
  'load-testing': {name:'НТ', label:'Load Testing'},
  design: {name:'Дизайн', label:'Design'}
});
const numberedCompetences = new Set(['frontend','backend','qa']);
const competenceSource = 'rmx-default-v1';
export const PLANNING_PROCESS_ROLES = Object.freeze(['integration-testing','load-testing']);
const labelKey = value => value.normalize('NFC').trim().replace(/\s+/gu,' ').toLocaleLowerCase('ru');

export function createDesignSlot(id) {
  return createSystemSlot(id,'design');
}

export function createSystemSlot(id,role,ordinal) {
  const {name} = systemCompetences[role];
  return {
    id, name:ordinal === undefined ? name : `${name} ${ordinal}`, unavailable:[],
    systemCompetence:{source:competenceSource,role,...(ordinal === undefined ? {} : {ordinal})}
  };
}

export function createDefaultCompetenceSlots(makeId) {
  return [
    ['business-analyst'],['system-analyst'],['frontend'],['backend'],['qa'],
    ['frontend',2],['backend',2],['qa',2],['integration-testing'],['load-testing'],['design']
  ].map(([role,ordinal])=>createSystemSlot(makeId(),role,ordinal));
}

function confirmedCompetence(slot) {
  const evidence = slot.systemCompetence;
  if (evidence?.source !== competenceSource || !Object.hasOwn(systemCompetences,evidence.role)) return null;
  const {role,ordinal} = evidence;
  if (ordinal !== undefined && (!Number.isSafeInteger(ordinal) || ordinal < 1))
    return null;

  // Check the original spelling only after establishing the role. An authored rename stays literal.
  const {name,label,alias} = systemCompetences[role];
  const stems = alias ? [name,alias,label] : [name,label];
  const permitted = ordinal === undefined ? stems : stems.flatMap(stem=>[
    `${stem} ${ordinal}`,`${stem} №${ordinal}`,`${stem} № ${ordinal}`
  ]);
  return permitted.some(value=>labelKey(value) === labelKey(slot.name)) ? evidence : null;
}

const workFills = {
  'business-analyst':['#B49BCF','#D3BFE4'],
  'system-analyst':['#94AAD2','#BDCCE4'],
  frontend:['#79BBD1','#AAD5E3'],
  backend:['#A98BC3','#D0B9DF'],
  qa:['#8FBE91','#B7D6B8'],
  'integration-testing':['#D69D78','#E9C3A8'],
  'load-testing':['#C4AC67','#E0D099'],
  design:['#D493AC','#E9BBCD']
};
export function competenceWorkFill(slot,themed=false){
  const origin=confirmedCompetence(slot);
  if(!origin && /^#[0-9a-f]{6}$/i.test(slot.color))return slot.color;
  if(!origin)return '#C9C6CC';
  const rank=origin.ordinal>1?2:1,base=workFills[origin.role][rank-1];
  return themed?'var(--classic-'+origin.role+'-'+rank+','+base+')':base;
}

export function planningProcessRole(slot){
  const role=confirmedCompetence(slot)?.role;
  return PLANNING_PROCESS_ROLES.includes(role)?role:null;
}

// Use the complete catalogue in its saved order, before filtering any tasks or slots.
export function competenceDisplayLabels(slots,{numberAll=false}={}) {
  const candidates = slots.map(slot=>({slot,origin:confirmedCompetence(slot),label:slot.name}));
  const families = new Map([...(numberAll?Object.keys(systemCompetences):numberedCompetences)].map(role=>[role,[]]));
  const authored = new Map();
  for (const candidate of candidates) {
    const {slot,origin}=candidate;
    if (origin) {
      candidate.label = systemCompetences[origin.role].label;
      families.get(origin.role)?.push(candidate);
    } else if (slot.customGroupId && Number.isSafeInteger(slot.ordinal) && slot.ordinal>0) {
      if(!authored.has(slot.customGroupId))authored.set(slot.customGroupId,[]);
      authored.get(slot.customGroupId).push(candidate);
    }
  }
  for(const group of authored.values()){
    for(const candidate of group){
      if(group.length>1||candidate.slot.ordinal>1)candidate.label+=` (слот ${candidate.slot.ordinal})`;
    }
  }
  for (const family of families.values()) {
    const reserved = new Set(family.map(({origin})=>origin.ordinal));
    let implicitNumber = 1;
    for (const candidate of family) {
      const {ordinal} = candidate.origin;
      if (ordinal !== undefined) {
        candidate.label += ` ${ordinal}`;
      } else if (family.length > 1) {
        while (reserved.has(implicitNumber)) implicitNumber++;
        candidate.label += ` ${implicitNumber++}`;
      }
    }
  }

  const totals = new Map(), literalTotals = new Map();
  for (const {label,origin} of candidates) {
    const key = labelKey(label);
    totals.set(key,(totals.get(key)||0)+1);
    if (!origin) literalTotals.set(key,(literalTotals.get(key)||0)+1);
  }
  const reserved = new Set(totals.keys());
  const ranks = new Map(), result = new Map();
  for (const {slot,origin,label} of candidates) {
    const key = labelKey(label);
    let display = label;
    if (totals.get(key) > 1 && (origin || literalTotals.get(key) > 1)) {
      let rank = ranks.get(key)||0;
      do { display = `${label} (слот ${++rank})`; } while (reserved.has(labelKey(display)));
      ranks.set(key,rank);
      reserved.add(labelKey(display));
    }
    result.set(slot.id,display);
  }
  return result;
}

export function wholeWords(title,width,measure){
  const words=title.trim().split(/\s+/u);
  let result='';
  for(const word of words){
    const text=result?result+' '+word:word;
    if(measure(text)>width)return result&&measure(result+'…')<=width?result+'…':result;
    result=text;
  }
  return result;
}
