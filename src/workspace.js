export const WORKSPACE_KEY='rmx.workspace.v1';
export function taskSortStack(order){
  const entries=Array.isArray(order)?order:[order];
  const result=[];
  for(const entry of entries){
    if(typeof entry!=='string'||!/^(team|priority|date)-(asc|desc)$/.test(entry))continue;
    const prefix=entry.split('-')[0]+'-';
    if(!result.some(key=>key.startsWith(prefix)))result.push(entry);
  }
  return result;
}
export function cycleTaskSort(order,kind,promote=false){
  const stack=taskSortStack(order),index=stack.findIndex(key=>key.startsWith(kind+'-'));
  const first=kind==='priority'?'desc':'asc';
  if(promote){
    const value=index<0?kind+'-'+first:stack.splice(index,1)[0];
    stack.unshift(value);
  }else if(index<0)stack.push(kind+'-'+first);
  else if(stack[index]===kind+'-'+first)stack[index]=kind+'-'+(first==='asc'?'desc':'asc');
  else stack.splice(index,1);
  return stack;
}
const workspaceView=()=>({zoom:34,scrollLeft:0,scrollTop:0,collapsed:[],fit:false,teamFilters:[],slotFilters:[]});
export function restoreWorkspace(raw,ids,fallback){
  let source;try{source=typeof raw==='string'?JSON.parse(raw):raw;}catch{}
  const valid=source?.version===1;
  const openIds=valid&&Array.isArray(source.openIds)?[...new Set(source.openIds.filter(id=>ids.includes(id)))]:ids.includes(fallback)?[fallback]:ids.slice(0,1);
  const activeId=valid?(source.activeId===null?null:openIds.includes(source.activeId)?source.activeId:openIds[0]??null):openIds[0]??null;
  const views={};
  for(const id of ids){const v=valid?source.views?.[id]:null,sort=taskSortStack(v?.taskOrder);views[id]={...(Number.isFinite(v?.rowHeightDelta)&&v.rowHeightDelta>=-7&&v.rowHeightDelta<=16?{rowHeightDelta:v.rowHeightDelta}:{}),...(typeof v?.showNow==='boolean'?{showNow:v.showNow}:{}),...(Number.isFinite(v?.paneWidth)&&v.paneWidth>=1&&v.paneWidth<=760?{paneWidth:Math.round(v.paneWidth)}:{}),zoom:Number.isFinite(v?.zoom)&&v.zoom>=0.5&&v.zoom<=64?v.zoom:34,scrollLeft:Number.isFinite(v?.scrollLeft)?Math.max(0,v.scrollLeft):0,scrollTop:Number.isFinite(v?.scrollTop)?Math.max(0,v.scrollTop):0,selectedQuarter:typeof v?.selectedQuarter==='string'?v.selectedQuarter:null,fit:v?.fit===true,...(v?.allTeamsSelected===true?{allTeamsSelected:true}:{}),teamFiltersNone:v?.teamFiltersNone===true,slotFiltersNone:v?.slotFiltersNone===true,teamFilters:Array.isArray(v?.teamFilters)?[...new Set(v.teamFilters.filter(x=>typeof x==='string'))]:[],slotFilters:Array.isArray(v?.slotFilters)?[...new Set(v.slotFilters.filter(x=>typeof x==='string'))]:[],...(sort.length?{taskOrder:sort}:{}),...(['date-asc','date-desc'].includes(v?.workOrder)?{workOrder:v.workOrder}:{}),collapsed:Array.isArray(v?.collapsed)?[...new Set(v.collapsed.filter(x=>typeof x==='string'))]:[]};}
  return {version:1,openIds,activeId,views,recentIds:valid&&Array.isArray(source.recentIds)?[...new Set(source.recentIds.filter(id=>ids.includes(id)))].slice(0,8):openIds.slice(),libraryFolder:typeof source?.libraryFolder==='string'?source.libraryFolder:null};
}
export function openWorkspaceProject(workspace,id,ids){
  if(!ids.includes(id))return false;
  if(!workspace.openIds.includes(id))workspace.openIds.push(id);
  workspace.activeId=id;workspace.recentIds=[id,...(workspace.recentIds||[]).filter(x=>x!==id)].slice(0,8);workspace.views[id]??=workspaceView();return true;
}
export function closeWorkspaceProject(workspace,id){
  const index=workspace.openIds.indexOf(id);if(index<0)return;
  workspace.openIds.splice(index,1);
  if(workspace.activeId===id)workspace.activeId=workspace.openIds[Math.min(index,workspace.openIds.length-1)]??null;
}
export function reconcileWorkspace(workspace,ids){
  const restored=restoreWorkspace(workspace,ids,null);Object.assign(workspace,restored);return workspace;
}
export function rememberProjectWorkspace(workspace,id){
  return {id,openIndex:workspace.openIds.indexOf(id),recentIndex:workspace.recentIds.indexOf(id),view:workspace.views[id]};
}
export function restoreProjectWorkspace(workspace,{id,openIndex,recentIndex,view}){
  if(openIndex>=0)workspace.openIds.splice(openIndex,0,id);
  if(recentIndex>=0)workspace.recentIds.splice(recentIndex,0,id);
  if(view)workspace.views[id]=view;
}
