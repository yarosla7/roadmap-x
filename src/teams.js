import {createDefaultCompetenceSlots,createSystemSlot,planningProcessRole,PLANNING_PROCESS_ROLES} from './competence-labels.js';

// The template exposes only recognized system roles; authored groups have their own IDs.
export const TEAM_ROLES = createDefaultCompetenceSlots(()=>null)
  .filter(slot=>slot.systemCompetence.ordinal===undefined)
  .map(slot=>({...slot,id:slot.systemCompetence.role}));
export const TEAM_ACCENTS = [
  ['#ACBEE0','Голубой'],['#CBA8C5','Розовый'],['#A4C4AC','Зелёный'],
  ['#D5B58D','Песочный'],['#B7AEDC','Сиреневый'],['#94C3C9','Бирюзовый']
];
function validTeamColor(value){
  return typeof value==='string' && /^#[0-9a-f]{6}$/i.test(value);
}
export const TEAM_LIMIT = 200;
export const TEAM_POSITION_LIMIT = 100;
const validId = id => typeof id==='string'&&id.length>0&&id.length<200;

export function teamCatalogRoles(team){
  const historical=new Set((team?.positions??[]).map(planningProcessRole));
  return TEAM_ROLES.filter(slot=>{
    const process=planningProcessRole(slot);
    return !process||historical.has(process);
  });
}

export function editCatalogTeam(team,name,groups,makeId,color=team?.color) {
  const positions=(team?.positions??[]).map(position=>({...position,active:false}));
  for(const group of groups){
    const {role,groupId,label,count,ordinals}=group;
    if(!Number.isSafeInteger(count)||count<0||count>TEAM_POSITION_LIMIT)throw Error('Некорректное количество позиций');
    const matches=positions.filter(p=>role?p.systemCompetence?.role===role:p.customGroupId===groupId);
    const chosen=ordinals?new Set(ordinals):new Set(matches.filter(p=>team?.positions.find(previous=>previous.id===p.id)?.active).map(p=>p.ordinal));
    if(ordinals?.some(ordinal=>!matches.some(position=>position.ordinal===ordinal)))throw Error('Не найдена выбранная позиция');
    // A number change keeps selected positions, drops highest first, and uses fresh numbers for new slots.
    while(chosen.size>count)chosen.delete(Math.max(...chosen));
    let next=Math.max(0,...matches.map(p=>p.ordinal),...chosen);
    while(chosen.size<count)chosen.add(++next);
    for(const ordinal of [...chosen].sort((a,b)=>a-b)){
      let position=matches.find(p=>p.ordinal===ordinal);
      if(!position){
        if(positions.length>=TEAM_POSITION_LIMIT)throw Error('В команде слишком много позиций');
        const id=makeId();
        if(role){
          const slot=createSystemSlot(id,role,ordinal===1?undefined:ordinal);
          position={id,name:slot.name,ordinal,systemCompetence:slot.systemCompetence};
        }else position={id,name:label,ordinal,customGroupId:groupId};
        positions.push(position);
      }
      position.active=true;
    }
  }
  if(color!=null && !validTeamColor(color))throw Error('Некорректный цвет команды');
  return {id:team?.id??makeId(),name,positions,...(color?{color}:{})};
}

export function selectProjectTeam(project,catalog,makeId) {
  const teams=project.projectTeams??=[];
  let team=teams.find(item=>item.catalogTeamId===catalog.id);
  if(!team){
    team={id:makeId(),catalogTeamId:catalog.id,name:catalog.name,positions:[]};
    teams.push(team);
  }
  updateProjectTeamPositions(project,team,catalog,makeId);
  team.name=catalog.name;
  if(catalog.color)team.color=catalog.color;
  else delete team.color;
  return team;
}

function updateProjectTeamPositions(project,team,catalog,makeId){
  const accepted=new Set(catalog.positions.filter(p=>p.active).map(p=>p.id));
  for(const position of team.positions)position.active=accepted.has(position.id);
  // Unaccepted history from the catalogue needs no local slot. A previously accepted slot stays.
  for(const position of catalog.positions){
    if(!position.active||team.positions.some(p=>p.id===position.id))continue;
    const slotId=makeId();
    const {name,systemCompetence}=position;
    project.slots.push({id:slotId,name,unavailable:[],...(systemCompetence?{systemCompetence}:{})});
    team.positions.push({...structuredClone(position),slotId});
  }
}

export function previewProjectTeamComposition(project,team,catalog,makeId){
  if(!team||!catalog)return null;
  const active=new Set(catalog.positions.filter(position=>position.active).map(position=>position.id));
  const current=team.positions.filter(position=>position.active);
  if(current.length===active.size&&current.every(position=>active.has(position.id)))return null;

  const preview=structuredClone(team);
  const changes={...project,projectTeams:project.projectTeams.map(item=>item===team?preview:item),slots:[...project.slots]};
  updateProjectTeamPositions(changes,preview,catalog,makeId);
  return {project:changes,team:preview,slots:changes.slots.slice(project.slots.length)};
}

export function projectTeamForTask(project,task) {
  return project.projectTeams?.find(team=>team.id===task.projectTeamId);
}

function teamOwnedSlots(project){
  return new Set((project.projectTeams??[]).flatMap(team=>team.positions.map(position=>position.slotId)));
}

export function setTaskPlanningProcesses(project,task,roles,makeId){
  if(new Set(roles).size!==roles.length||roles.some(role=>!PLANNING_PROCESS_ROLES.includes(role)))throw Error('Неизвестный процесс задачи');
  if(!roles.length){delete task.planningProcesses;return;}
  const linked=teamOwnedSlots(project);
  for(const role of roles){
    if(!project.slots.some(slot=>!linked.has(slot.id)&&planningProcessRole(slot)===role)){
      project.slots.push(createSystemSlot(makeId(),role));
    }
  }
  task.planningProcesses=[...roles];
}

export function teamWorkSlots(project,task,editingWork) {
  const team=projectTeamForTask(project,task),linked=teamOwnedSlots(project);
  const allowed=new Set((team?.positions??[]).filter(position=>position.active).map(position=>position.slotId));
  return project.slots.filter(slot=>{
    if(slot.id===editingWork?.slotId)return true;
    const process=planningProcessRole(slot);
    if(process)return !linked.has(slot.id)&&task.planningProcesses?.includes(process);
    return team?allowed.has(slot.id):!linked.has(slot.id);
  });
}

export function validateTeamPositions(positions,assert,name) {
  assert(Array.isArray(positions)&&positions.length<=TEAM_POSITION_LIMIT,'Некорректный состав команды');
  const ids=new Set(),ranks=new Set();
  for(const position of positions){
    assert(position&&validId(position.id)&&!ids.has(position.id),'Некорректный идентификатор позиции команды');
    ids.add(position.id);
    name(position.name);
    const evidence=position.systemCompetence;
    const role=TEAM_ROLES.find(slot=>slot.systemCompetence.role===evidence?.role);
    const {ordinal,customGroupId}=position;
    assert(Number.isSafeInteger(ordinal)&&ordinal>0&&ordinal<=TEAM_POSITION_LIMIT&&typeof position.active==='boolean','Некорректный номер или статус позиции');
    if(evidence){
      assert(role&&customGroupId===undefined,'Неизвестная системная компетенция');
      const expected=createSystemSlot(position.id,evidence.role,ordinal===1?undefined:ordinal);
      assert(expected.name===position.name&&expected.systemCompetence.source===evidence.source&&expected.systemCompetence.ordinal===evidence.ordinal,'Некорректная системная компетенция');
    }else assert(validId(customGroupId),'Не найдена авторская компетенция');
    const rank=JSON.stringify([evidence?.role??null,customGroupId??null,ordinal]);
    assert(!ranks.has(rank),'Повторяющийся номер позиции');
    ranks.add(rank);
  }
}

export function validateTeamCatalog(data,assert,id,name) {
  assert(data.teams===undefined||data.schemaVersion>=6&&Array.isArray(data.teams)&&data.teams.length<=TEAM_LIMIT,'Некорректный каталог команд');
  for(const team of data.teams??[]){
    id(team.id);name(team.name);
    assert(team.color===undefined||validTeamColor(team.color),'Некорректный цвет команды');
    validateTeamPositions(team.positions,assert,name);
    for(const position of team.positions)id(position.id);
  }
}

// Ownership is local. A catalog ID outside a project is provenance, not a foreign key.
export function validateProjectTeams(project,version,assert,id,name) {
  const owners=new Map(),teamIds=new Set(),origins=new Set(),slots=new Map(project.slots.map(slot=>[slot.id,slot]));
  assert(project.projectTeams===undefined||version>=6&&Array.isArray(project.projectTeams)&&project.projectTeams.length<=TEAM_LIMIT,'Некорректные снимки команд');
  for(const team of project.projectTeams??[]){
    id(team.id);name(team.name);
    assert(team.color===undefined||validTeamColor(team.color),'Некорректный цвет команды');
    assert(validId(team.catalogTeamId)&&!origins.has(team.catalogTeamId),'Некорректное происхождение команды');
    origins.add(team.catalogTeamId);
    teamIds.add(team.id);
    validateTeamPositions(team.positions,assert,name);
    for(const position of team.positions){
      const slot=slots.get(position.slotId);
      assert(slot&&!owners.has(position.slotId)&&slot.name===position.name,'Не найден локальный слот позиции');
      const evidence=slot.systemCompetence,expected=position.systemCompetence;
      assert(evidence?.source===expected?.source&&evidence?.role===expected?.role&&evidence?.ordinal===expected?.ordinal,'Метаданные локального слота не совпадают');
      owners.set(position.slotId,team.id);
    }
  }
  return {owners,teamIds};
}

export function appendImportedLibrary(state,imported,makeId) {
  const folderIds=new Map(),catalogIds=new Map(),positionIds=new Map(),customIds=new Map();
  const mapped=(ids,old)=>{
    if(!ids.has(old))ids.set(old,makeId());
    return ids.get(old);
  };
  const copyPosition=position=>({
    ...position,
    id:mapped(positionIds,position.id),
    ...(position.customGroupId?{customGroupId:mapped(customIds,position.customGroupId)}:{})
  });
  for(const source of imported.folders??[]){
    (state.folders??=[]).push({id:mapped(folderIds,source.id),name:source.name});
  }
  for(const team of imported.teams??[]){
    (state.teams??=[]).push({id:mapped(catalogIds,team.id),name:team.name,...(team.color?{color:team.color}:{}),positions:team.positions.map(copyPosition)});
  }
  for(const source of imported.roadmaps){
    const project=copyRoadmap(source,(source.name+' (импорт)').slice(0,200),makeId,{
      catalogTeamId:id=>mapped(catalogIds,id),position:copyPosition
    });
    project.folderId=folderIds.get(project.folderId)??null;
    state.roadmaps.push(project);
    state.activeId=project.id;
  }
}

export function copyRoadmap(source,name,makeId,remapCatalog){
  const project=structuredClone(source);
  project.id=makeId();
  project.name=name;
  const slotIds=new Map(project.slots.map(slot=>[slot.id,makeId()]));
  const projectTeamIds=new Map((project.projectTeams??[]).map(team=>[team.id,makeId()]));
  for(const team of project.projectTeams??[]){
    team.id=projectTeamIds.get(team.id);
    if(remapCatalog)team.catalogTeamId=remapCatalog.catalogTeamId(team.catalogTeamId);
    team.positions=team.positions.map(position=>({
      ...(remapCatalog?remapCatalog.position(position):position),slotId:slotIds.get(position.slotId)
    }));
  }
  for(const slot of project.slots){
    slot.id=slotIds.get(slot.id);
    for(const period of slot.unavailable){
      if(period.projectTeamId)period.projectTeamId=projectTeamIds.get(period.projectTeamId);
    }
  }
  const tasks=[...project.tasks,...project.backlog??[]];
  const taskIds=new Map(tasks.map(task=>[task.id,makeId()]));
  for(const task of tasks){
    task.id=taskIds.get(task.id);
    if(task.afterTaskId!==undefined)task.afterTaskId=taskIds.get(task.afterTaskId);
    if(task.projectTeamId)task.projectTeamId=projectTeamIds.get(task.projectTeamId);
    for(const work of task.works){
      if(work.afterTaskId!==undefined)work.afterTaskId=taskIds.get(work.afterTaskId);
      work.id=makeId();
      work.slotId=slotIds.get(work.slotId);
    }
  }
  return project;
}
