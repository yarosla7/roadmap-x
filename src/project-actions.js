// Project identity and unsaved edits are independent of the selected tab.
const canonical = value => JSON.stringify(value, (_key, item) =>
  item && typeof item === 'object' && !Array.isArray(item)
    ? Object.fromEntries(Object.keys(item).sort().map(key => [key, item[key]])) : item);

export function projectHasUnsavedChanges(current, saved, id) {
  const project = current.roadmaps.find(value => value.id === id);
  if (!project) return false;
  const previous = saved.roadmaps.find(value => value.id === id);
  return !previous || canonical(project) !== canonical(previous);
}

export function libraryHasUnsavedChanges(current,saved) {
  if(canonical(current.folders??[])!==canonical(saved.folders??[]))return true;
  if(canonical(current.teams??[])!==canonical(saved.teams??[]))return true;
  const working=new Map(current.roadmaps.map(project=>[project.id,project]));
  return saved.roadmaps.some(project=>{
    const live=working.get(project.id);
    return !live||(project.folderId??null)!==(live.folderId??null);
  });
}

export function scopedSaveSnapshot(current,saved,id) {
  const next=structuredClone(saved);
  if(id!==null){
    const target=current.roadmaps.find(project=>project.id===id);
    if(!target)throw Error('Проект не найден');
    const index=next.roadmaps.findIndex(project=>project.id===id);
    if(index<0)next.roadmaps.push(structuredClone(target));
    else next.roadmaps[index]=structuredClone(target);
    if(target.folderId&&!next.folders?.some(folder=>folder.id===target.folderId)){
      const dependency=current.folders?.find(folder=>folder.id===target.folderId);
      if(!dependency)throw Error('Не найдена папка проекта');
      (next.folders??=[]).push(structuredClone(dependency));
    }
  }else{
    const working=new Map(current.roadmaps.map(project=>[project.id,project]));
    next.roadmaps=next.roadmaps.filter(project=>working.has(project.id));
    for(const project of next.roadmaps){
      const folderId=working.get(project.id).folderId??null;
      if((project.folderId??null)!==folderId)project.folderId=folderId;
    }
    if(current.folders||next.folders)next.folders=structuredClone(current.folders??[]);
    if(current.teams||next.teams)next.teams=structuredClone(current.teams??[]);
  }
  if(!next.roadmaps.some(project=>project.id===next.activeId))next.activeId=id??next.roadmaps[0]?.id??null;
  return next;
}

const projectById = (library,id) => library.roadmaps.find(project=>project.id===id);
function projectBody(project){
  if(!project)return undefined;
  const {folderId,...body}=project;
  return body;
}
export function projectHasDraftChanges(current,saved,id){
  const project=projectById(current,id);
  return !!project&&canonical(projectBody(project))!==canonical(projectBody(projectById(saved,id)));
}

export function discardProjectDraft(current,saved,undoStack,id){
  const project=projectById(current,id),baseline=projectById(saved,id);
  const projectIndex=current.roadmaps.findIndex(item=>item.id===id);
  const restoredSnapshot=library=>{
    const roadmaps=[...library.roadmaps],index=roadmaps.findIndex(item=>item.id===id);
    let activeId=library.activeId;
    if(baseline){
      const target=structuredClone(baseline);
      const placement=index>=0?roadmaps[index]:project;
      const folder=placement?.folderId;
      if(folder&&!library.folders?.some(item=>item.id===folder))target.folderId=null;
      else if(placement&&Object.hasOwn(placement,'folderId'))target.folderId=folder;
      else delete target.folderId;
      roadmaps.splice(index>=0?index:Math.min(projectIndex,roadmaps.length),index>=0?1:0,target);
    }else if(index>=0){
      roadmaps.splice(index,1);
      if(activeId===id)activeId=roadmaps[index]?.id??roadmaps.at(-1)?.id??null;
    }
    return {...library,roadmaps,activeId};
  };
  const sameContent=(a,b)=>canonical([a.roadmaps,a.folders??[],a.teams??[]])===canonical([b.roadmaps,b.folders??[],b.teams??[]]);
  const state=restoredSnapshot(current),history=[];
  // Work backwards so a mixed undo step can keep the folder/catalogue or
  // another project's edit while forgetting only the discarded project body.
  let beforeDiscard=current,afterDiscard=state;
  for(let i=undoStack.length-1;i>=0;i--){
    const entry=undoStack[i];
    if(entry.catalogBefore){
      history.push(entry);
      beforeDiscard={...beforeDiscard,teams:entry.catalogBefore};
      afterDiscard={...afterDiscard,teams:entry.catalogBefore};
      continue;
    }
    const restored=restoredSnapshot(entry.state);
    const affected=canonical(projectBody(projectById(entry.state,id)))!==canonical(projectBody(projectById(beforeDiscard,id)));
    if(!affected||!sameContent(restored,afterDiscard)){
      const {removedProject,...meta}=entry;
      history.push({...meta,state:restored,origin:entry.origin===id?null:entry.origin,
        ...(removedProject&&removedProject.id!==id?{removedProject}:{})});
    }
    beforeDiscard=entry.state;
    afterDiscard=restored;
  }
  return {state,history:history.reverse()};
}

export function createTabCloseCoordinator({exists, changed, prepare, confirm, saveProject, discardProject, close}) {
  let inFlight = false;
  return async function requestClose(id) {
    if (inFlight || !exists(id)) return false;
    const stillCurrent=prepare(id);
    if(!stillCurrent)return false;
    if (!changed(id)) { close(id); return true; }
    inFlight = true;
    try {
      const choice=await confirm(id);
      if (!exists(id)||!stillCurrent())return false;
      if(choice==='save'){
        if (!await saveProject(id) || !exists(id) || changed(id)) return false;
        close(id);
        return true;
      }
      if(choice==='discard'&&discardProject(id)){
        close(id,true);
        return true;
      }
      return false;
    } finally { inFlight = false; }
  };
}
