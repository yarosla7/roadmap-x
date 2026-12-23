import {setupUpdates} from './updates.js';
import {dependencyEdges,moveTaskGroup,cascadeDraft,firstResourceConflict,classifyDate,calendarInfo,previewCalendarChange,createWorkingWork,BAR_PALETTE,hasDate,completeRange,optionalRange,displayRange,applicableUnavailable,ensureDesignSlots,teamChoices,rememberTeam,taskTeamScope,taskTeamName,taskTeamFilterKey,textKey,cleanText,slotLabels,exportTaskOrder,filteredRows,moveTaskInManualOrder,VERSION,STORAGE_KEY,LEGACY_STORAGE_KEY,COLORS,uid,day,date,add,distance,range,moveRange,scheduleWork,recalculateState,moveScheduledWork,chartWindow,sprintAt,taskRange,resizeTaskRange,editedEndRange,editedWorkRange,calendarWorkday,editedTaskRange,createCalendarDraft,applyCalendarDraft,horizonEnd,isAvailable,workingDays,newRoadmap,removeRoadmap,emptyLibrary,validate,parse,save,load,archiveWorkAssignments,archivePlanTask,restorePlanTask,predecessorChoices,recalculateRoadmap} from './model.js';
import {taskSortStack,cycleTaskSort,WORKSPACE_KEY,restoreWorkspace,openWorkspaceProject,closeWorkspaceProject,reconcileWorkspace,rememberProjectWorkspace,restoreProjectWorkspace} from './workspace.js';
import {buildRoadmapXlsx} from './excel-export.js';
import {federalBase,legacyBase} from './federal-calendar.js';
import {normalizeZoom,anchoredTimelineScroll,timelineDetail,createViewMotion} from './motion.js';
import {projectHasUnsavedChanges,libraryHasUnsavedChanges,scopedSaveSnapshot,projectHasDraftChanges,discardProjectDraft,createTabCloseCoordinator} from './project-actions.js';
import {TEAM_ACCENTS,teamCatalogRoles,TEAM_POSITION_LIMIT,editCatalogTeam,selectProjectTeam,projectTeamForTask,previewProjectTeamComposition,teamWorkSlots,setTaskPlanningProcesses,appendImportedLibrary,copyRoadmap} from './teams.js';
import {wholeWords,competenceDisplayLabels,competenceWorkFill} from './competence-labels.js';
import {periodQuarters,annualSprint,localDayPosition,sprintSegments,coveredQuarters,automaticSprintStart} from './timeline-nav.js';
const $=s=>document.querySelector(s);
const native=window.rmxNative;
const motionPreference=window.matchMedia('(prefers-reduced-motion: reduce)');
const motion=createViewMotion(()=>motionPreference.matches||document.documentElement.classList.contains('reduce-motion'));
motionPreference.addEventListener('change',()=>motion.stop());
let scheme=native?.scheme||'vice';
if(!native)try{scheme=localStorage.getItem('rmx.scheme')==='classic'?'classic':'vice';}catch{}
document.documentElement.dataset.scheme=scheme;
let barMaterial=native?.barMaterial||'solid';
if(!native)try{barMaterial=localStorage.getItem('rmx.barMaterial')==='glass'?'glass':'solid';}catch{}
document.documentElement.dataset.barMaterial=barMaterial;
let appearanceMode=native?.appearanceMode||'system';
if(!native){
  try{appearanceMode=localStorage.getItem('rmx.appearance')||'system';}catch{}
  const systemDark=window.matchMedia('(prefers-color-scheme: dark)');
  const paintAppearance=()=>{
    document.documentElement.classList.add('native-app');
    document.documentElement.dataset.appearance=appearanceMode==='system'?(systemDark.matches?'dark':'light'):appearanceMode;
  };
  paintAppearance();systemDark.addEventListener('change',paintAppearance);
  window.addEventListener('rmx-web-appearance',paintAppearance);
}
const storage=native?.storage||localStorage;
let timelinePreferences=native?.timelinePreferences??{showNow:true,yearAnchors:{}};
if(!native)try{timelinePreferences=JSON.parse(localStorage.getItem('rmx.timeline.v1'))??timelinePreferences;}catch{}
function paintNow(){
  const links=$('.dependency-layer'),scroller=$('.board-scroll');
  const quarters=scroller?.querySelector?.('.overview-quarters');
  if(quarters)updateQuarterLabels(quarters,scroller);
  if(links&&scroller){
    const viewport=timelineViewport(scroller);
    links.updateBadges?.(scroller.scrollLeft,viewport);
    links.style.clipPath='inset(0 '+Math.max(0,links.clientWidth-scroller.scrollLeft-viewport)+'px 0 '+Math.max(0,scroller.scrollLeft)+'px)';
  }
  const marker=$('.now-marker');if(!marker||!viewWindow)return;
  const canvas=$('.time-content'),board=$('.board-scroll');if(canvas&&board)canvas.style.minHeight=board.clientHeight+'px';
  const now=localDayPosition(new Date());marker.hidden=!(workspace.views[workspace.activeId]?.showNow??timelinePreferences.showNow)||now.date<viewWindow.start||now.date>viewWindow.end;
  const x=(distance(viewWindow.start,now.date)+now.fraction)*(Number(canvas?.dataset.liveZoom)||zoom);
  marker.hidden=marker.hidden||!board||x<board.scrollLeft||x>board.scrollLeft+timelineViewport(board);
  marker.style.left=x+'px';
  const label=$('.now-label');
  if(label){
    label.hidden=marker.hidden;
    if(!label.hidden){
      label.style.left=x+'px';
      const body=label.firstElementChild, width=body.offsetWidth;
      const left=board.scrollLeft, right=left+timelineViewport(board);
      const bodyLeft=Math.max(left,Math.min(x-width/2,right-width));
      body.style.left=(bodyLeft-x)+'px';
    }
  }
}
function quarterControls(quarters,view){
  return quarters.length?'<div class="quarter-navigation">'+quarters.map(q=>'<button data-action="quarter" data-work="'+q.year+':'+q.quarter+'" aria-pressed="'+(view.selectedQuarter===q.year+':'+q.quarter)+'">'+'Q'+q.quarter+' '+q.year+'</button>').join('')+'</div>':'';
}
function fitQuarter(key){
  const r=roadmap(),view=workspace.views[r.id],bounds=planBounds(r),q=coveredQuarters(bounds.start,bounds.end).find(q=>q.year+':'+q.quarter===key);
  if(!q||busy())return;
  const board=$('.board-scroll'),top=board.scrollTop;
  const restoreFocus=document.activeElement?.dataset?.action==='quarter'&&document.activeElement.dataset.work===key;
  const start=q.quarter===1?(r.sprintYearAnchors?.[q.year]??automaticSprintStart(q.year)):q.start;
  const animate=setZoom(timelineViewport(board)/Math.max(1,distance(start,q.end)+1),true);
  workspace.views[r.id].selectedQuarter=key;
  const currentBoard=$('.board-scroll');
  currentBoard.scrollLeft=distance(viewWindow.start,start)*zoom;currentBoard.scrollTop=top;
  for(const button of document.querySelectorAll('[data-action="quarter"]'))button.setAttribute('aria-pressed',String(button.dataset.work===key));
  if(restoreFocus)[...document.querySelectorAll('[data-action="quarter"]')].find(button=>button.dataset.work===key)?.focus({preventScroll:true});
  paintNow();syncWorkspace();animate?.();
}
setInterval(paintNow,30000);window.addEventListener('resize',paintNow);window.addEventListener('resize',()=>{const view=workspace.views[workspace.activeId];if(!view||!$('.pane-divider')||busy())return;bindPaneDivider(workspace.activeId);if(view.selectedQuarter)fitQuarter(view.selectedQuarter);else if(view.fit)fitPlan();else syncWorkspace();});window.addEventListener('focus',paintNow);document.addEventListener('visibilitychange',paintNow);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt=s=>new Intl.DateTimeFormat('ru',{day:'numeric',month:'short',timeZone:'UTC'}).format(new Date(s+'T00:00:00Z'));
const PASTELS=COLORS;
const OPEN_TAIL_WIDTH=160;
const short=s=>hasDate(s)?s.slice(8)+'.'+s.slice(5,7):'—';
const boundsLabel=q=>hasDate(q.start)&&hasDate(q.end)?`${periodDate(q.start)} — ${periodDate(q.end)}`:hasDate(q.start)?`С ${periodDate(q.start)}, конец не задан`:hasDate(q.end)?`По ${periodDate(q.end)}, начало не задано`:'Даты не заданы';
const shortBounds=q=>completeRange(q)?`${short(q.start)}–${short(q.end)}`:hasDate(q.start)?`${short(q.start)} — …`:hasDate(q.end)?`… — ${short(q.end)}`:'Без дат';
let cancelActiveDrag=null,saveInFlight=null,tabClosePending=false;
const handledBarClicks=new WeakSet();
let lastBarGesture=null;
let workspaceSaveDeferred=false;
let savedLibrary=emptyLibrary(),pendingFormatWrite=false;
const loadErrorMessage='Сохранённые данные не удалось прочитать. Файл оставлен без изменений. Сохранение и импорт в этом сеансе отключены.';
let state=emptyLibrary(),dirty=false,loadError=false,zoom=34,collapsed=new Set(),undoStack=[],lastMutationError=null,lastSavedRaw=null,viewWindow;
let savedWorkspace;
try{
  if(native?.loadError)throw Error(native.loadError);
  lastSavedRaw=storage.getItem(STORAGE_KEY);
  savedWorkspace=storage.getItem(WORKSPACE_KEY);
  const saved=load(storage);
  if(saved){
    state=saved;
    const raw=lastSavedRaw?JSON.parse(lastSavedRaw):null;
    savedLibrary=raw?.schemaVersion===VERSION?raw:structuredClone(saved);
    pendingFormatWrite=!lastSavedRaw||!!native?.legacySource||raw?.schemaVersion!==VERSION;
    ensureDesignSlots(state);
    refreshDirty();
  }
}catch{
  state=emptyLibrary();
  loadError=true;
  dirty=false;
}
const projectIds=()=>state.roadmaps.map(r=>r.id);
let workspace=restoreWorkspace(savedWorkspace,projectIds(),state.activeId),renderedProjectId=null;
let roadmap=()=>state.roadmaps.find(r=>r.id===(workspace.activeId??state.activeId));
function captureView(){const board=$('.board-scroll');if(board&&renderedProjectId)workspace.views[renderedProjectId]={...workspace.views[renderedProjectId],zoom,scrollLeft:board.scrollLeft,scrollTop:board.scrollTop,collapsed:[...collapsed],fit:workspace.views[renderedProjectId]?.fit??false};}
const retainedRows=new Map();
let exportExcelInFlight=false;
function busy(){return tabClosePending||!!$('#editor').open||!!cancelActiveDrag;}
function syncWorkspace(){
  if(loadError)return;
  captureView();
  const ids=new Set(projectIds());
  const persistWorkspace=!workspaceSaveDeferred&&savedLibrary.roadmaps.every(project=>ids.has(project.id));
  const text=JSON.stringify(workspace);
  if(native){
    const projects=state.roadmaps.map(({id,name})=>({id,name}));
    const editor=$('#editor'),form=$('#editor form'),board=$('.board'),main=$('main');
    const layout={height:Math.ceil(main?.getBoundingClientRect().height||1),
      naturalHeight:Math.ceil(board?$('.toolbar').offsetHeight+board.scrollHeight+$('footer').offsetHeight:(main?.scrollHeight||1)),
      editorOpen:editor.open,editorHeight:form?form.scrollHeight+48+(parseFloat(editor.style.top)||0):0};
    const args=[text,projects,workspace.activeId,busy(),layout,persistWorkspace];
    const key=JSON.stringify(args);
    if(latestWorkspaceDelivery?.key===key)return;
    const delivery={key};
    latestWorkspaceDelivery=delivery;
    native.updateWorkspace(...args).catch(error=>{
      if(latestWorkspaceDelivery!==delivery)return;
      latestWorkspaceDelivery=null;
      notify('Не удалось сохранить вкладки: '+error.message,true);
    });
  }
  else if(persistWorkspace)try{storage.setItem(WORKSPACE_KEY,text);}catch{}
}
let latestWorkspaceDelivery=null;
function switchProjectView(previous,persist=true){workspaceSaveDeferred=!persist;render();if(previous!==workspace.activeId)motion.play('project',$('main'),[{opacity:.72},{opacity:1}],160);}
function openProject(id){if(busy()||id===workspace.activeId)return;const previous=workspace.activeId;captureView();if(openWorkspaceProject(workspace,id,projectIds()))switchProjectView(previous);}
function projectChanged(id){return projectHasUnsavedChanges(state,savedLibrary,id);}
function canSaveScope(id){
  return pendingFormatWrite||(id===null?libraryHasUnsavedChanges(state,savedLibrary):projectChanged(id));
}
function refreshDirty(){
  dirty=canSaveScope(null)||state.roadmaps.some(project=>projectChanged(project.id));
}
function confirmCloseProject(id){
  const name=state.roadmaps.find(project=>project.id===id)?.name||'Проект';
  if(native?.confirmCloseProject)return native.confirmCloseProject(name);
  return new Promise(resolve=>{
    const opener=document.activeElement,prompt=document.createElement('dialog');
    prompt.className='tab-close-prompt';
    prompt.innerHTML=`<div class="dialog-head"><h2>Закрыть вкладку?</h2></div><div class="dialog-body"><p>В проекте «${esc(name)}» есть несохранённые изменения.</p></div><div class="dialog-actions"><button type="button" data-choice="cancel" autofocus>Отмена</button><button type="button" data-choice="save">Сохранить и закрыть</button><button type="button" data-choice="discard">Закрыть без сохранения</button></div>`;
    let answer='cancel';
    prompt.onclose=()=>{prompt.remove();opener?.isConnected&&opener.focus({preventScroll:true});resolve(answer);};
    prompt.oncancel=()=>{answer='cancel';};
    for(const button of prompt.querySelectorAll('[data-choice]'))button.onclick=()=>{answer=button.dataset.choice;prompt.close();};
    document.body.append(prompt);prompt.showModal();prompt.querySelector('[data-choice="cancel"]').focus();
  });
}
function prepareTabClose(id){
  if(saveInFlight){notify('Дождитесь окончания текущего сохранения и повторите закрытие.',true);return null;}
  if(loadError||storage.getItem(STORAGE_KEY)!==lastSavedRaw){notify('Состояние сохранения изменилось. Вкладка оставлена открытой.',true);return null;}
  const readProject=()=>JSON.stringify(state.roadmaps.find(project=>project.id===id));
  const snapshot=readProject(),baseline=savedLibrary;
  return ()=>{
    const safe=!saveInFlight&&savedLibrary===baseline&&storage.getItem(STORAGE_KEY)===lastSavedRaw&&readProject()===snapshot;
    if(!safe)notify('Проект или версия сохранения изменились. Повторите закрытие.',true);
    return safe;
  };
}
const requestTabClose=createTabCloseCoordinator({
  exists:id=>workspace.openIds.includes(id)&&state.roadmaps.some(project=>project.id===id),
  changed:id=>projectHasDraftChanges(state,savedLibrary,id),prepare:prepareTabClose,confirm:confirmCloseProject,
  saveProject:id=>saveScope(id),
  discardProject:id=>{
    const discarded=discardProjectDraft(state,savedLibrary,undoStack,id);
    validate(discarded.state);
    state=discarded.state;undoStack=discarded.history;refreshDirty();
    return true;
  },
  close:(id,discarded)=>{
    const previous=workspace.activeId;
    captureView();closeWorkspaceProject(workspace,id);
    if(discarded)reconcileWorkspace(workspace,projectIds());
    switchProjectView(previous,!discarded);
  }
});
async function closeProject(id=workspace.activeId){
  if(busy())return false;
  tabClosePending=true;
  try{return await requestTabClose(id);}catch(error){notify('Вкладка не закрыта: '+error.message,true);return false;}
  finally{tabClosePending=false;syncWorkspace();}
}
function projectsPicker(){if(native){const rect=$('#projects-picker').getBoundingClientRect();native.showProjects({x:rect.left,y:rect.bottom});return;}const menu=$('#project-menu');menu.hidden=!menu.hidden;}
function updateSlot(manual=false){
  return native?.checkUpdate?'<span data-update-slot '+(manual?'data-update-manual':'hidden')+'><button type="button">Проверить обновления</button></span>':'';
}
function header(){return `<header class="glass"><a class="brand" href="#" aria-label="RM X главная">RM<span> X</span></a><div class="divider"></div><div class="projects-control"><button id="projects-picker" aria-haspopup="menu">Проекты <i class="chevron"></i></button>${native?'':`<div id="project-menu" class="project-menu" hidden><button data-action="new-roadmap">Новый проект…</button><div class="menu-label">Недавние</div>${workspace.recentIds.map(id=>`<button data-project="${id}">${esc(state.roadmaps.find(r=>r.id===id).name)}</button>`).join('')}<hr><button data-action="all-projects">Все проекты…</button></div>`}</div><span class="spacer"></span></header><nav class="project-tabs" aria-label="Открытые проекты"><button class="all-projects-grid" type="button" data-action="all-projects" aria-label="Все проекты" title="Все проекты"><svg width="16" height="16" viewBox="0 0 18 18" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="1.2"><rect x="1" y="1" width="6" height="6" rx="1.5"/><rect x="11" y="1" width="6" height="6" rx="1.5"/><rect x="1" y="11" width="6" height="6" rx="1.5"/><rect x="11" y="11" width="6" height="6" rx="1.5"/></g></svg></button>${workspace.openIds.map(id=>`<div class="project-tab ${id===workspace.activeId?'active':''}"><button data-project="${id}" title="${esc(state.roadmaps.find(r=>r.id===id).name)}" aria-current="${id===workspace.activeId?'page':'false'}">${esc(state.roadmaps.find(r=>r.id===id).name)}</button><button data-close-project="${id}" aria-label="Закрыть вкладку ${esc(state.roadmaps.find(r=>r.id===id).name)}" title="Закрыть вкладку; проект сохранится">×</button></div>`).join('')}</nav><input id="file" class="sr-only" type="file" accept="application/json,.json">`;}
let libraryMode='projects';
function showLibrary(){
  if(busy())return;
  const previous=workspace.activeId;
  libraryMode='projects';
  captureView();workspace.activeId=null;switchProjectView(previous);
}
function library(){return libraryMode==='teams'?teamLibrary():projectLibrary();}
function librarySidebar(folders=state.folders??[]){
  const projects=libraryMode==='projects',selected=workspace.libraryFolder;
  return `<aside>
    <button data-folder="" class="${projects&&!selected?'selected':''}">Все проекты <span class="folder-count">${state.roadmaps.length}</span></button>
    ${folders.map(folder=>`<button data-folder="${esc(folder.id)}" class="${projects&&selected===folder.id?'selected':''}">▱ ${esc(folder.name)} <span class="folder-count">${state.roadmaps.filter(r=>r.folderId===folder.id).length}</span></button>`).join('')}
    <button data-action="new-folder" class="new-folder">＋ Новая папка</button>
    <button data-action="all-teams" class="library-teams-link${projects?'':' selected'}" ${projects?'':'aria-current="page"'}>Все команды <span class="folder-count">${(state.teams??[]).length}</span></button>
    <hr class="library-settings-divider"><button data-action="preferences">Настройки</button>
  </aside>`;
}
function teamLibrary(){
  const teams=state.teams??[];
  return `<main class="project-library">${librarySidebar()}<section><div class="library-heading">${updateSlot()}<h1>Все команды</h1><span class="spacer"></span>
    ${undoStack.length?'<button data-action="undo">Отменить</button>':''}
    <button class="primary" data-action="new-team">Новая команда</button></div>
    <div class="project-list">${teams.map(team=>{
      const labels=competenceDisplayLabels(team.positions,{numberAll:true});
      const active=team.positions.filter(position=>position.active);
      return `<div class="project-list-row"><button data-edit-team="${esc(team.id)}" title="${esc(team.name)}"><strong>${esc(team.name)}</strong>
        <span>${active.length?esc(active.map(position=>labels.get(position.id)).join(', ')):'Состав пока пуст'}</span></button></div>`;
    }).join('')||`<div class="empty-list"${loadError?' role="alert"':''}>${loadError?loadErrorMessage:'Команд пока нет'}</div>`}</div></section></main>`;
}
function projectLibrary(){const folders=state.folders||[],selected=workspace.libraryFolder,query=libraryQuery.toLocaleLowerCase('ru');return `<main class="project-library">${librarySidebar(folders)}<section><div class="library-heading">${updateSlot()}<h1>${esc(folders.find(f=>f.id===selected)?.name||'Все проекты')}</h1><input id="project-search" type="search" placeholder="Найти проект" aria-label="Найти проект" value="${esc(libraryQuery)}"><span class="spacer"></span>${undoStack.length?'<button data-action="undo">Отменить</button>':''}<button class="primary" data-action="new-roadmap">Новый проект</button></div><div class="project-list">${state.roadmaps.filter(r=>(!selected||r.folderId===selected)&&r.name.toLocaleLowerCase('ru').includes(query)).map(r=>`<div class="project-list-row"><button data-project="${r.id}" title="${esc(r.name)}"><strong>${esc(r.name)}</strong><span>${r.tasks.length} задач · ${r.tasks.reduce((n,t)=>n+t.works.length,0)} работ</span></button><label class="folder-select"><span class="sr-only">Папка проекта ${esc(r.name)}</span><select data-move-project="${r.id}" aria-label="Папка проекта ${esc(r.name)}"><option value="">Без папки</option>${folders.map(f=>`<option value="${f.id}" ${r.folderId===f.id?'selected':''}>${esc(f.name)}</option>`).join('')}</select></label><button type="button" class="duplicate-project" data-duplicate-project="${esc(r.id)}" ${savedLibrary.roadmaps.some(project=>project.id===r.id)?'title="Дублировать проект"':'disabled title="Сначала сохраните проект"'} aria-label="Дублировать проект «${esc(r.name)}»"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="8" y="8" width="13" height="13" rx="3"/><path d="M5 16a3 3 0 0 1-2-3V6a3 3 0 0 1 3-3h7a3 3 0 0 1 3 2"/></svg></button><button class="delete-project" data-delete-project="${esc(r.id)}" aria-label="Удалить проект «${esc(r.name)}»" title="Удалить проект"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2M5 6l1 12a3 3 0 0 0 3 3h6a3 3 0 0 0 3-3l1-12M10 10v7m4-7v7"/></svg></button></div>`).join('')||`<div class="empty-list"${loadError?' role="alert"':''}>${loadError?loadErrorMessage:state.roadmaps.length?'Проекты не найдены':'Проектов пока нет'}</div>`}</div></section></main>`;}
let libraryQuery='';
function preferencesForm(existing=null){
  const bounds=existing?planBounds(existing):null;
  const firstYear=Number(bounds?.start.slice(0,4)??new Date().getFullYear()),lastYear=Number(bounds?.end.slice(0,4)??firstYear);
  const sprintYears=existing?Array.from({length:Math.max(1,lastYear-firstYear+1)},(_,i)=>firstYear+i).filter(y=>y>=1900&&y<=2200):[];
  const resetSprintYears=new Set();
  const initialSprintDates=new Map(sprintYears.map(year=>[year,existing.sprintYearAnchors?.[year]??automaticSprintStart(year)]));
  const sprintFields=(sprintYears.length?
      '<section class="sprint-preferences"><h3>Первый спринт года</h3>'+sprintYears.map(year=>
        '<details class="sprint-year-row"><summary><strong>'+year+'</strong><span class="sprint-summary-date">'+periodDate(initialSprintDates.get(year))+
        '</span><small class="sprint-source">'+(existing.sprintYearAnchors?.[year]?'Вручную':'Авто')+'</small></summary><div class="sprint-edit-row">'+
        singleDate('Дата начала','sprint-override-'+year,initialSprintDates.get(year),false)+'<button type="button" class="sprint-auto" data-reset-sprint="'+year+'" aria-label="Автоматическая дата для '+year+' года">Авто</button></div></details>').join('')+'</section>':'');
  dialog('Настройки',`<label class="field">Оформление<select name="appearance"><option value="system" ${appearanceMode==='system'?'selected':''}>Как в системе</option><option value="light" ${appearanceMode==='light'?'selected':''}>Светлое</option><option value="dark" ${appearanceMode==='dark'?'selected':''}>Тёмное</option></select></label><label class="field">Цветовая схема<select name="scheme"><option value="vice">Vice City</option><option value="classic" ${scheme==='classic'?'selected':''}>Классическая</option></select></label><label class="field">Полосы<select name="barMaterial"><option value="solid">Сплошные</option><option value="glass" ${barMaterial==='glass'?'selected':''}>Стекло</option></select></label>${native?.version?`<p class="form-note preferences-version">RM X ${esc(native.version)}${native.build?' · сборка '+esc(native.build):''}</p>`:''}${updateSlot(true)}`+sprintFields,f=>{
    if(!existing)return;
    const overrides={...(existing?.sprintYearAnchors??{})};
    for(const year of sprintYears){
      const value=f.get('sprint-override-'+year);
      if(resetSprintYears.has(year)||!value)delete overrides[year];
      else if(value!==initialSprintDates.get(year)||existing?.sprintYearAnchors?.[year]){day(value);annualSprint({[year]:value},year+'-12-31');overrides[year]=value;}
    }
    if(JSON.stringify(overrides)===JSON.stringify(existing.sprintYearAnchors??{}))return;
    mutate(()=>{
      if(Object.keys(overrides).length)existing.sprintYearAnchors=overrides;
      else delete existing.sprintYearAnchors;
    });
  },'',existing);
  appUpdates?.paint();
  $('#editor button[type="submit"]').textContent=sprintYears.length?'Применить':'Готово';$('#editor .cancel').hidden=!sprintYears.length;
  if(sprintYears.length)for(const button of $('#editor').querySelectorAll('[data-reset-sprint]'))button.onclick=()=>{
    const year=Number(button.dataset.resetSprint),field=$('#editor [name="sprint-override-'+year+'"]');resetSprintYears.add(year);field.value=periodDate(automaticSprintStart(year));
    const row=button.closest('.sprint-year-row');
    row.querySelector('.sprint-summary-date').textContent=field.value;row.querySelector('.sprint-source').textContent='Авто';
  };
  for(const year of sprintYears)$('#editor [name="sprint-override-'+year+'"]').addEventListener('input',event=>{
    resetSprintYears.delete(year);
    const field=event.currentTarget,row=field.closest('.sprint-year-row');
    const value=pickerDate(field.value);
    const manual=value&&(value!==initialSprintDates.get(year)||existing.sprintYearAnchors?.[year]);
    row.querySelector('.sprint-summary-date').textContent=value?periodDate(value):field.value.trim()||periodDate(automaticSprintStart(year));
    row.querySelector('.sprint-source').textContent=manual?'Вручную':value||!field.value.trim()?'Авто':'';
  });


  $('#editor [name="scheme"]').onchange=async event=>{
    const field=event.target,value=field.value;
    try{
      if(native)await native.setScheme(value);else localStorage.setItem('rmx.scheme',value);
      document.documentElement.dataset.scheme=scheme=value;
    }catch(error){
      field.value=scheme;field.dispatchEvent(new Event('rmx-value-refresh'));
      notify('Не удалось изменить цветовую схему: '+error.message,true);
    }
  };
  $('#editor [name="barMaterial"]').onchange=async event=>{
    const field=event.target,value=field.value;
    try{
      if(native)await native.setBarMaterial(value);
      else localStorage.setItem('rmx.barMaterial',value);
      document.documentElement.dataset.barMaterial=barMaterial=value;
    }catch(error){
      field.value=barMaterial;field.dispatchEvent(new Event('rmx-value-refresh'));
      notify('Не удалось изменить вид полос: '+error.message,true);
    }
  };
  $('#editor [name="appearance"]').onchange=async e=>{const mode=e.target.value;try{if(native)await native.setAppearance(mode);else localStorage.setItem('rmx.appearance',mode);appearanceMode=mode;if(!native)window.dispatchEvent(new Event('rmx-web-appearance'));}catch(error){e.target.value=appearanceMode;e.target.dispatchEvent(new Event('rmx-value-refresh'));notify('Не удалось изменить оформление: '+error.message,true);}};
}
function applyTeamCatalog(teams){
  if(JSON.stringify(teams)===JSON.stringify(state.teams??[]))return;
  validate({...state,teams});
  undoStack.push({catalogBefore:state.teams??[]});
  if(undoStack.length>30)undoStack.shift();
  state.teams=teams;workspaceSaveDeferred=false;
  refreshDirty();render();
}
function teamCompositionGroup(group,index,saved){
  const count=saved.filter(position=>position.active).length;
  return `<label class="team-composition-group">
    <span>${esc(group.label)}</span>
    <input type="number" name="count-${index}" min="0" max="${TEAM_POSITION_LIMIT}" required value="${count}"
      aria-label="Количество позиций · ${esc(group.label)}">
  </label>`;
}
function teamDisplayColor(color,theme,taskColor){
  const key=color?.toLowerCase();
  const classic={
    '#acbee0':['#8AC9FA','#4388C2'],'#cba8c5':['#FF9ECD','#C15B99'],
    '#a4c4ac':['#96E4A8','#4E9D68'],'#d5b58d':['#FFC38D','#C69143'],
    '#b7aedc':['#C5AAFA','#9467D7'],'#94c3c9':['#67E0DA','#36A6A1']
  }[key];
  if(theme&&classic)return classic[theme==='dark'?1:0];
  const accents={'#acbee0':'#79BDFF','#cba8c5':'#FF86BF','#a4c4ac':'#91ECB2',
    '#d5b58d':'#FFB563','#b7aedc':'#B69BFF','#94c3c9':'#55DEDD'};
  if(theme||!accents[key])return color;
  const accent=accents[key];
  const family=taskColor&&BAR_PALETTE.families.find(item=>item.value.toLowerCase()===taskColor.toLowerCase());
  if(!family)return accent;
  // Give adjacent hues a brighter team edge in both appearances.
  const channels=hex=>hex.slice(1).match(/../g).map(value=>parseInt(value,16));
  const start=channels(accent);
  const close=fill=>Math.hypot(...channels(fill).map((value,i)=>value-start[i]))<60;
  if(!close(family.light.parent)&&!close(family.dark.parent))return accent;
  return '#'+start.map(value=>Math.round(value+(255-value)*.73).toString(16).padStart(2,'0')).join('');
}
function teamColorField(color){
  const options=[['','Авто'],...TEAM_ACCENTS];
  if(color && !options.some(([value])=>value.toLowerCase()===color.toLowerCase()))options.push([color,'Текущий цвет']);
  return '<fieldset class="palette-field team-color-field" aria-describedby="team-color-help"><legend>Цвет команды</legend><div class="palette">'+options.map(([value,name])=>
    `<label title="${name}"><input type="radio" name="teamColor" value="${esc(value)}" ${(color??'').toLowerCase()===value.toLowerCase()?'checked':''}><i aria-hidden="true" style="--team-swatch:${teamDisplayColor(value)||'var(--panel)'};--team-swatch-light:${teamDisplayColor(value,'light')||'var(--panel)'};--team-swatch-dark:${teamDisplayColor(value,'dark')||'var(--panel)'}"></i><span class="${value?'sr-only':''}">${name}</span></label>`
  ).join('')+'</div><small id="team-color-help">Цвет слева на полосе задачи. В режиме «Авто» приложение подбирает его для команды.</small></fieldset>';
}
function teamEditor(team){
  if(loadError||busy())return;
  const positions=team?.positions??[];
  const roles=teamCatalogRoles(team),groupLabels=competenceDisplayLabels(roles);
  const groups=roles.map(slot=>({
    role:slot.systemCompetence.role,label:groupLabels.get(slot.id)
  }));
  for(const position of positions){
    if(position.customGroupId&&!groups.some(group=>group.groupId===position.customGroupId)){
      groups.push({groupId:position.customGroupId,label:position.name});
    }
  }
  const members=group=>positions.filter(position=>group.role?
    position.systemCompetence?.role===group.role:position.customGroupId===group.groupId);
  dialog(team?'Команда':'Новая команда',input('Название','name',team?.name)+teamColorField(team?.color)+
    '<div class="team-composition">'+groups.map((group,index)=>teamCompositionGroup(group,index,members(group))).join('')+'</div>'+
    input('Иная компетенция','customCompetence','','text',false),fields=>{
      const name=fields.get('name')?.trim();
      if(!name)throw Error('Введите название команды');
      const composition=groups.map((group,index)=>({
        ...group,count:Number(fields.get('count-'+index))
      }));
      const custom=fields.get('customCompetence')?.trim();
      if(custom)composition.push({groupId:uid(),label:custom,count:1});
      const updated=editCatalogTeam(team,name,composition,uid,fields.get('teamColor')||null);
      applyTeamCatalog(team?state.teams.map(item=>item.id===team.id?updated:item):[...state.teams??[],updated]);
    },team?'<button id="delete-catalog-team" type="button">Удалить команду…</button>':'');
  if(team)$('#delete-catalog-team').onclick=()=>dialog('Удалить команду?',`<p>Убрать «${esc(team.name)}» из каталога? Снимки в проектах сохранятся.</p>`,()=>{
    applyTeamCatalog(state.teams.filter(item=>item.id!==team.id));
  });
}
function folderForm(){dialog('Новая папка',input('Название папки','name',''),f=>{const name=f.get('name').trim();if(!name)throw Error('Введите название');mutate(()=>{const folder={id:uid(),name};(state.folders??=[]).push(folder);workspace.libraryFolder=folder.id;});});}
function zoomPosition(value){return Math.log2(value/0.5)/7*100;}
function zoomValue(value){return 0.5*2**(Number(value)/100*7);}
function timelineViewport(board){return Math.max(1,board.clientWidth-(board.querySelector('.task-pane')?.offsetWidth||0));}
function clearQuarterMode(){
  const view=workspace.views[workspace.activeId];if(!view?.selectedQuarter)return;
  view.selectedQuarter=null;workspaceSaveDeferred=false;
  for(const button of document.querySelectorAll('[data-action="quarter"]'))button.setAttribute('aria-pressed','false');
  syncWorkspace();
}
// Read the displayed canvas, including any interrupted transform.
function zoomGeometry(board){
  const canvas=board.querySelector('.time-content'),rect=canvas.getBoundingClientRect();
  const origin=board.querySelector('.task-pane').getBoundingClientRect().right;
  const logicalWidth=parseFloat(canvas.style.width);
  return {canvas,origin,x:rect.left,width:rect.width,dayWidth:zoom*rect.width/logicalWidth};
}
function tweenZoom(before,board){
  motion.stop('timeline-geometry');
  const after=zoomGeometry(board);
  const scale=before.width/after.width,dx=before.x-after.x;
  if(!Number.isFinite(scale)||scale<=0||Math.abs(scale-1)<0.00001&&Math.abs(dx)<0.1)return;
  motion.play('timeline-geometry',after.canvas,[
    {transform:`translateX(${dx}px) scaleX(${scale})`},{transform:'translateX(0px) scaleX(1)'}
  ],190);
}
let labelObserver;
function observeBarLabels(board){
  labelObserver?.disconnect();
  const context=document.createElement('canvas').getContext('2d');
  const names=new WeakMap();
  labelObserver=new ResizeObserver(entries=>{
    const writes=[];
    for(const entry of entries){
      const label=entry.target,text=label.lastElementChild;
      if(!text||!label.isConnected)continue;
      const mark=label.querySelector('.task-completed-mark');
      const width=entry.contentRect.width-(mark?mark.offsetWidth+parseFloat(getComputedStyle(mark).marginRight||0):0)-1;
      const style=getComputedStyle(text);
      context.font=style.font||style.fontWeight+' '+style.fontSize+' '+style.fontFamily;
      const value=wholeWords(names.get(label),width,s=>context.measureText(s).width);
      if(text.textContent!==value)writes.push([text,value]);
    }
    for(const [text,value] of writes)text.textContent=value;
  });
  for(const label of board.querySelectorAll('.task-bar .bar-label')){
    names.set(label,label.lastElementChild.textContent);
    labelObserver.observe(label);
  }
}
function bindRelease(marker,project,board){
  let suppress=false;
  marker.addEventListener('click',event=>{
    if(suppress&&event.detail){event.preventDefault();event.stopImmediatePropagation();}
    suppress=false;
  },true);
  marker.onpointerdown=event=>{
    if(event.button!==0||!event.isPrimary||busy())return;
    suppress=false;
    const task=project.tasks.find(t=>t.id===marker.dataset.task);
    const original=task.release,id=event.pointerId,x=event.clientX+board.scrollLeft;
    const tooltip=marker.title;
    let date=original;
    function move(e){
      if(e.pointerId!==id)return;
      const dx=e.clientX+board.scrollLeft-x;
      if(!suppress&&Math.abs(dx)<3)return;
      suppress=true;
      try{
        date=add(original,Math.round(dx/zoom));day(date);
        marker.style.left=(distance(viewWindow.start,date)+.5)*zoom+'px';
        marker.title='Релиз '+periodDate(date);
        marker.dataset.preview=periodDate(date);
      }catch{cancel();}
    }
    function cleanup(){
      marker.onpointermove=marker.onpointerup=marker.onpointercancel=marker.onlostpointercapture=null;
      window.removeEventListener('blur',cancel);
      if(marker.hasPointerCapture(id))marker.releasePointerCapture(id);
      cancelActiveDrag=null;delete marker.dataset.preview;
    }
    function cancel(){
      suppress=true;cleanup();
      marker.style.left=(distance(viewWindow.start,original)+.5)*zoom+'px';marker.title=tooltip;
    }
    marker.setPointerCapture(id);
    marker.onpointermove=move;
    marker.onpointerup=e=>{
      if(e.pointerId!==id)return;
      move(e);if(cancelActiveDrag!==cancel)return;
      cleanup();
      if(date!==original)mutate(()=>{task.release=date;},null,project);
    };
    marker.onpointercancel=marker.onlostpointercapture=cancel;
    cancelActiveDrag=cancel;window.addEventListener('blur',cancel);
  };
}
let rowGesture=null;
window.addEventListener('rmx-row-pinch',({detail})=>{
  const board=$('.board-scroll');
  if(!board?.onRowPinch||busy()){rowGesture=null;return;}
  if(rowGesture?.board!==board)rowGesture=null;
  if(!rowGesture){
    if(!board.contains(document.elementFromPoint(detail.x,detail.y)))return;
    rowGesture={board,scale:1};
  }
  rowGesture.scale*=Math.max(.1,1+detail.delta);
  board.onRowPinch(rowGesture.scale,detail.end);
  if(detail.end)rowGesture=null;
});
function bindRowHeight(board,view,project){
  const panel=$('.density-control'),reset=panel.querySelector('[data-density="0"]');
  let current=view.rowHeightDelta||0,target=current,frame=0;
  function paint(value){
    board.style.setProperty('--row-delta',value+'px');
    panel.querySelector('[data-density="-1"]').disabled=target<=-7;
    panel.querySelector('[data-density="1"]').disabled=target>=16;
    reset.title='Высота строк '+Math.round(49+value)+' px · сбросить';
  }
  paint(current);
  function adjust(next,live=false){
    const limited=Math.min(16,Math.max(-7,next));
    if(limited===target)return;
    target=limited;
    cancelAnimationFrame(frame);
    const list=board.querySelector('.list-rows'),center=board.getBoundingClientRect().top+(board.clientHeight+board.querySelector('.task-head').offsetHeight)/2;
    const rect=list.getBoundingClientRect();
    const row=document.elementFromPoint(rect.left+32,center)?.closest('.list-row');
    const y=row?.getBoundingClientRect().top;
    const initial=current,start=performance.now();
    const duration=live||document.hidden||motionPreference.matches||document.documentElement.classList.contains('reduce-motion')?0:140;
    function tick(now){
      if(!board.isConnected)return;
      const p=duration?Math.min(1,Math.max(0,(now-start)/duration)):1;
      current=target+(initial-target)*(1-p)**3;
      paint(current);
      if(row&&board.contains(row))board.scrollTop+=row.getBoundingClientRect().top-y;
      paintDependencies(project);paintNow();
      if(p<1)frame=requestAnimationFrame(tick);
      else if(!live)syncWorkspace();
    }
    // captureView replaces the view after each scroll. Write through to the current tab.
    workspace.views[project.id].rowHeightDelta=target;workspaceSaveDeferred=false;
    if(duration)frame=requestAnimationFrame(tick);else tick(start);
  }
  let pinchStart=null,pending=0;
  board.onRowPinch=(factor,end)=>{
    if(!board.isConnected||busy())return;
    if(pinchStart===null)pinchStart=target;
    const value=pinchStart+32*Math.log(Math.max(.1,factor));
    cancelAnimationFrame(pending);
    if(end){adjust(value,true);pinchStart=null;syncWorkspace();}
    else pending=requestAnimationFrame(()=>adjust(value,true));
  };
  let scale=null;
  board.addEventListener('gesturestart',event=>{
    if(!event.target.closest('.task-pane')||busy())return;
    event.preventDefault();scale=event.scale||1;
  },{passive:false});
  board.addEventListener('gesturechange',event=>{
    if(!scale)return;
    event.preventDefault();board.onRowPinch((event.scale||1)/scale,false);
  },{passive:false});
  board.addEventListener('gestureend',event=>{
    if(!scale)return;
    event.preventDefault();board.onRowPinch((event.scale||1)/scale,true);scale=null;
  },{passive:false});
  panel.onclick=e=>{
    const button=e.target.closest('[data-density]');
    if(!button||busy())return;
    const step=Number(button.dataset.density);
    adjust(step?target+step*4:0);
  };
  board.addEventListener('wheel',e=>{
    if(!e.altKey||e.ctrlKey||e.shiftKey||e.metaKey||!e.deltaY||Math.abs(e.deltaX)>Math.abs(e.deltaY)||busy())return;
    e.preventDefault();
    adjust(target-Math.sign(e.deltaY)*Math.min(5,Math.abs(e.deltaY)*(e.deltaMode?2:.12)));
  },{passive:false});
}
function bindTimelineWheel(board){
  let gesture=null,timer=0,frame=0,fallback=0;
  function begin(){
    const before=zoomGeometry(board),canvas=before.canvas;
    motion.stop('timeline-geometry');
    const width=parseFloat(canvas.style.width),fields=[];
    // Only the visible rows need live pixel geometry. Keep text and handles at 1:1.
    const top=board.scrollTop-80,bottom=top+board.clientHeight+160;
    const collect=root=>{
      for(const node of root.querySelectorAll('[style]')){
        const style=node.style;
        for(const key of ['left','width','--work-left','--work-right','--absence-left']){
          const v=style.getPropertyValue(key);
          if(v.endsWith('px'))fields.push([style,key,parseFloat(v)]);
        }
      }
    };
    collect(canvas.querySelector('.time-head'));
    for(const node of canvas.children)if(node.classList.contains('quarter-divider'))fields.push([node.style,'left',parseFloat(node.style.left)]);
    for(const row of canvas.querySelectorAll('.chart-row')){
      if(row.offsetTop>bottom)break;
      if(row.offsetTop+row.offsetHeight<top)continue;
      collect(row);
      for(const key of ['--work-left','--work-right'])if(row.style.getPropertyValue(key))fields.push([row.style,key,parseFloat(row.style.getPropertyValue(key))]);
    }
    const layer=canvas.querySelector('.dependency-layer');
    if(layer){
      layer.setAttribute('viewBox',`0 0 ${width} ${layer.clientHeight}`);
      layer.setAttribute('preserveAspectRatio','none');
    }
    gesture={canvas,width,fields,scale:before.dayWidth,left:before.origin-before.x};
    clearQuarterMode();workspace.views[workspace.activeId].fit=false;workspaceSaveDeferred=false;
  }
  function paint(){
    clearTimeout(fallback);cancelAnimationFrame(frame);frame=0;
    if(!gesture||!board.isConnected)return;
    const {canvas,width,scale,left,fields}=gesture,ratio=scale/zoom;
    canvas.dataset.liveZoom=scale;
    canvas.style.width=width*ratio+'px';
    canvas.style.setProperty('--day',scale+'px');
    for(const [style,key,value] of fields)style.setProperty(key,value*ratio+'px');
    board.scrollLeft=left;
    $('#zoom-label').textContent=Math.round(scale/34*100)+'%';
    $('#zoom').value=zoomPosition(scale);
    paintNow();
  }
  function finish(){
    clearTimeout(timer);clearTimeout(fallback);cancelAnimationFrame(frame);frame=0;
    if(!gesture||!board.isConnected)return;
    const {scale,left,anchor}=gesture;
    gesture=null;
    zoom=normalizeZoom(scale);
    render();
    $('.board-scroll').scrollLeft=(left+anchor)*zoom/scale-anchor;
    paintNow();syncWorkspace();
  }
  function update(event,factor){
    if(!gesture)begin();
    const width=timelineViewport(board),scale=Math.max(.5,Math.min(64,gesture.scale*factor));
    const anchor=event.clientX-board.querySelector('.task-pane').getBoundingClientRect().right;
    gesture.left=anchoredTimelineScroll({left:gesture.left,oldZoom:gesture.scale,newZoom:scale,viewport:width,
      anchor,maxScroll:Math.max(0,gesture.width*scale/zoom-width)});
    gesture.anchor=Math.max(0,Math.min(width,anchor));
    gesture.scale=scale;
    if(!frame){
      frame=requestAnimationFrame(paint);
      // WebKit can pause frame delivery while tracking a native gesture.
      fallback=setTimeout(paint,32);
    }
    clearTimeout(timer);timer=setTimeout(finish,gesture.pinch?1500:160);
  }
  board.addEventListener('wheel',event=>{
    if(!event.ctrlKey||!event.target.closest('.timeline')){
      if(gesture&&!gesture.pinch)finish();
      if(event.deltaX||event.shiftKey)clearQuarterMode();
      return;
    }
    if(!event.deltaY||busy())return;
    event.preventDefault();
    if(gesture?.pinch)return;
    const delta=event.deltaY*(event.deltaMode===1?16:event.deltaMode===2?board.clientHeight:1);
    update(event,Math.exp(-Math.max(-180,Math.min(180,delta))*.012));
  },{passive:false});
  // WebKit reports cumulative pinch scale, unlike Ctrl+wheel deltas.
  board.addEventListener('gesturestart',event=>{
    if(busy()||!event.target.closest('.timeline'))return;
    event.preventDefault();
    if(!gesture)begin();
    gesture.pinch=event.scale||1;
    update(event,1);
  },{passive:false});
  board.addEventListener('gesturechange',event=>{
    if(!gesture?.pinch||!(event.scale>0))return;
    event.preventDefault();
    const factor=event.scale/gesture.pinch;
    gesture.pinch=event.scale;update(event,factor);
  },{passive:false});
  board.addEventListener('gestureend',event=>{
    if(gesture?.pinch){event.preventDefault();finish();}
  },{passive:false});
}
function bindZoomSlider(){
  const slider=$('#zoom'),board=$('.board-scroll');
  let first=null;
  slider.oninput=()=>{
    first??=zoomGeometry(board);
    motion.stop('timeline-geometry');
    const next=normalizeZoom(zoomValue(slider.value)),width=timelineViewport(board);
    const left=anchoredTimelineScroll({left:first.origin-first.x,oldZoom:first.dayWidth,newZoom:next,viewport:width,
      maxScroll:Math.max(0,parseFloat(first.canvas.style.width)*next/zoom-width)});
    first.canvas.style.transform=`translateX(${board.scrollLeft-left}px) scaleX(${next/zoom})`;
    $('#zoom-label').textContent=Math.round(next/34*100)+'%';
  };
  slider.onchange=()=>{
    const next=zoomValue(slider.value);
    setZoom(next);
    if(first?.canvas.isConnected)first.canvas.style.removeProperty('transform');
    first=null;
  };
  const cancel=()=>{
    if(!first)return;
    first.canvas.style.removeProperty('transform');first=null;
    slider.value=zoomPosition(zoom);$('#zoom-label').textContent=Math.round(zoom/34*100)+'%';
  };
  slider.onpointercancel=cancel;
  slider.onkeydown=e=>{if(e.key==='Escape'&&first){cancel();e.preventDefault();}};
}
function setZoom(value,fit=false,anchor){
  const board=$('.board-scroll'),nextZoom=normalizeZoom(value);
  if(!board||busy()||nextZoom===null)return;
  clearQuarterMode();
  const previousView=workspace.views[workspace.activeId],before=zoomGeometry(board);
  const oldZoom=before.dayWidth,left=before.origin-before.x,viewport=timelineViewport(board);
  if(nextZoom===zoom && fit===previousView.fit)return fit?()=>tweenZoom(before,board):undefined;
  const focused=document.activeElement,action=focused?.dataset.action;
  const focusSelector=focused?.id==='zoom'?'#zoom':['zoom-in','zoom-out','fit'].includes(action)?`[data-action="${action}"]`:null;
  zoom=nextZoom;workspaceSaveDeferred=false;
  previousView.fit=fit;
  render();
  const nextBoard=$('.board-scroll');
  const maxScroll=nextBoard.scrollWidth-nextBoard.clientWidth;
  nextBoard.scrollLeft=anchoredTimelineScroll({left,oldZoom,newZoom:zoom,viewport,anchor,maxScroll});
  if(focusSelector)$(focusSelector)?.focus({preventScroll:true});
  const animate=()=>tweenZoom(before,nextBoard);
  syncWorkspace();
  if(fit)return animate;
  animate();
}
function planBounds(r){let start=null,end=null;for(const t of r.tasks){const q=taskRange(t);for(const value of [q.start,q.end,t.start,t.end,...t.works.flatMap(w=>[w.start,w.end]),t.release,t.estimate?.start,t.estimate?.end].filter(hasDate)){if(!start||value<start)start=value;if(!end||value>end)end=value;}}return {start:start||r.anchor,end:end||add(r.anchor,83)};}
function fitPlan(){
  const board=$('.board-scroll');if(!board||busy())return;
  const plan=roadmap(),bounds=planBounds(plan);
  const ranges=plan.tasks.flatMap(task=>[taskRange(task),...task.works]);
  const leftTail=ranges.some(q=>!hasDate(q.start)&&hasDate(q.end))?OPEN_TAIL_WIDTH:0;
  const rightTail=ranges.some(q=>hasDate(q.start)&&!hasDate(q.end))?OPEN_TAIL_WIDTH:0;
  const width=timelineViewport(board)-30-leftTail-rightTail;
  const animate=setZoom(width/(distance(bounds.start,bounds.end)+3),true);
  $('.board-scroll').scrollLeft=Math.max(0,(distance(viewWindow.start,bounds.start)-1)*zoom-leftTail);syncWorkspace();animate?.();
}
function bindTaskRowClicks(list){
  if(!list)return;
  let pressed=null;
  list.onpointerdown=event=>{
    pressed=event.isPrimary && event.button===0 && !event.target.closest('button,[data-action]')?
      event.target.closest('.task-row'):null;
  };
  list.onpointercancel=()=>{pressed=null;};
  list.onclick=event=>{
    const row=pressed;
    pressed=null;
    if(!row||event.defaultPrevented||event.target.closest('button,[data-action]')||event.target.closest('.task-row')!==row)return;
    const opener=row.querySelector('button.row-name');
    withDialogOpener(opener,()=>act('edit-task',opener.dataset.task));
  };
}
function bindWorkspace(){
  $('#projects-picker').onclick=projectsPicker;
  for(const el of document.querySelectorAll('[data-project]'))el.onclick=()=>openProject(el.dataset.project);
  for(const el of document.querySelectorAll('[data-close-project]'))el.onclick=()=>closeProject(el.dataset.closeProject);
  for(const el of document.querySelectorAll('[data-duplicate-project]'))el.onclick=()=>withDialogOpener(el,()=>duplicateProjectForm(el.dataset.duplicateProject));
  for(const el of document.querySelectorAll('[data-delete-project]'))el.onclick=()=>withDialogOpener(el,()=>confirmDeleteProject(el.dataset.deleteProject));
  $('#file').onchange=importFile;
  for(const el of document.querySelectorAll('[data-folder]'))el.onclick=()=>{libraryMode='projects';workspace.libraryFolder=el.dataset.folder||null;workspaceSaveDeferred=false;render();};
  for(const button of document.querySelectorAll('[data-edit-team]'))button.onclick=()=>withDialogOpener(button,()=>teamEditor(state.teams.find(team=>team.id===button.dataset.editTeam)));
  for(const el of document.querySelectorAll('[data-move-project]'))el.onchange=()=>mutate(()=>{state.roadmaps.find(r=>r.id===el.dataset.moveProject).folderId=el.value||null;});
  if($('#project-search'))$('#project-search').oninput=e=>{const position=e.target.selectionStart;libraryQuery=e.target.value;render();$('#project-search').focus();try{$('#project-search').setSelectionRange(position,position);}catch{}};
  for(const el of document.querySelectorAll('[data-action]'))if(!el.classList.contains('bar'))el.onclick=()=>withDialogOpener(el,()=>act(el.dataset.action,el.dataset.task,el.dataset.work));
  bindTaskRowClicks($('.list-rows'));
  if(native)native.setDirty(dirty,canSaveScope(workspace.activeId));
  syncWorkspace();requestAnimationFrame(syncWorkspace);
}
function notify(text,error=false){$('#notice').textContent=text;$('#notice').className=error?'show error':'show';clearTimeout(notify.timer);notify.timer=setTimeout(()=>$('#notice').className='',5500);}
function restoreInPlace(target,source){
  if(Array.isArray(target)&&Array.isArray(source)){
    const existing=new Map(target.filter(x=>x&&typeof x==='object'&&x.id).map(x=>[x.id,x]));
    const values=source.map(value=>{const item=value&&typeof value==='object'&&value.id?existing.get(value.id):null;if(item){restoreInPlace(item,value);return item;}return structuredClone(value);});
    target.splice(0,target.length,...values);return;
  }
  for(const key of Object.keys(target))if(!(key in source))delete target[key];
  for(const [key,value] of Object.entries(source)){if(value&&typeof value==='object'&&target[key]&&typeof target[key]==='object'&&Array.isArray(value)===Array.isArray(target[key]))restoreInPlace(target[key],value);else target[key]=structuredClone(value);}
}
function mutate(action,removedProject,scope){
  const backup=structuredClone(state),origin=workspace.activeId;
  try{
    lastMutationError=null;
    action();
    if(scope)recalculateRoadmap(scope);
    else if(!removedProject){ensureDesignSlots(state);recalculateState(state);}
    validate(state);
    undoStack.push({state:backup,origin,removedProject});
    if(!removedProject&&backup.activeId!==state.activeId)openWorkspaceProject(workspace,state.activeId,projectIds());
    reconcileWorkspace(workspace,projectIds());
    if(undoStack.length>30)undoStack.shift();
    workspaceSaveDeferred=false;refreshDirty();render();return true;
  }catch(error){
    restoreInPlace(state,backup);lastMutationError=error;notify(error.message,true);return false;
  }
}
function duplicateProjectForm(id){
  if(loadError||busy())return;
  const source=savedLibrary.roadmaps.find(project=>project.id===id);
  if(!source)return;
  const suffix=' (копия)';
  dialog('Дублировать проект',input('Название копии','name',source.name.slice(0,200-suffix.length)+suffix)+
    '<p>Копия создаётся из последнего сохранения. Её можно менять и сохранять отдельно.</p>',f=>{
    const name=f.get('name').trim();
    if(!name)throw Error('Введите название');
    const copy=copyRoadmap(source,name,uid);
    copy.folderId=state.roadmaps.find(project=>project.id===id)?.folderId??null;
    mutate(()=>{
      state.roadmaps.push(copy);
      state.activeId=copy.id;
    },null,copy);
  });
  $('#editor button[type="submit"]').textContent='Создать копию';
}
function confirmDeleteProject(id){
  if(loadError||busy())return;
  const project=state.roadmaps.find(roadmap=>roadmap.id===id);
  if(!project)return;
  dialog('Удалить проект?',`<p>Проект «${esc(project.name)}» будет удалён при сохранении. До сохранения удаление можно отменить.</p>`,()=>{
    if(mutate(()=>removeRoadmap(state,id),rememberProjectWorkspace(workspace,id)))notify('Проект удалён. Чтобы записать изменение, выберите «Файл → Сохранить библиотеку» или используйте команду сохранения.');
  });
  $('#editor button[type="submit"]').textContent='Удалить проект';
}
function conflict(r,w,teamKey){if(!completeRange(w))return false;return applicableUnavailable(r,w.slotId,teamKey).some(u=>u.start<=w.end&&w.start<=u.end);}
function teamIndex(){return new Map((state.teams??[]).map(team=>[team.id,team]));}
function displayView(id){return {...workspace.views[id],retained:retainedRows.get(id),catalogById:teamIndex()};}
function rowData(){return filteredRows(roadmap(),{...displayView(workspace.activeId),collapsed:[...collapsed]});}
function stats(){const r=roadmap();return `${r.tasks.length} задач · ${r.tasks.reduce((n,t)=>n+t.works.length,0)} работ`;}
function render(){
  queueMicrotask(()=>appUpdates?.paint());motion.stop();captureView();reconcileWorkspace(workspace,projectIds());if(!(state.folders||[]).some(f=>f.id===workspace.libraryFolder))workspace.libraryFolder=null;
if(!workspace.activeId){renderedProjectId=null;$('#app').innerHTML=header()+library();bindWorkspace();return;}
const r=roadmap(),view=workspace.views[r.id];view.teamFilters=pruneTeamFilters(r,view.teamFilters);zoom=Math.round(view.zoom*64)/64;view.zoom=zoom;collapsed=new Set(view.collapsed);viewWindow=chartWindow(r);const bounds=planBounds(r),navigationQuarters=coveredQuarters(bounds.start,bounds.end);if(navigationQuarters.length){viewWindow.start=viewWindow.start<navigationQuarters[0].start?viewWindow.start:navigationQuarters[0].start;viewWindow.end=viewWindow.end>navigationQuarters.at(-1).end?viewWindow.end:navigationQuarters.at(-1).end;}for(const t of r.tasks)for(const d of [t.release,t.estimate?.start,t.estimate?.end].filter(Boolean)){if(d<viewWindow.start)viewWindow.start=add(r.anchor,Math.floor(distance(r.anchor,d)/14)*14);if(d>viewWindow.end)viewWindow.end=d;}
const rows=rowData(),labels=slotLabels(r);
const catalogById=new Map((state.teams??[]).map(team=>[team.id,team]));
const workSlots=new Map(r.slots.map(slot=>[slot.id,{fill:competenceWorkFill(slot,true),label:labels.get(slot.id)}]));
const canReorder=rows.filter(row=>!row.work).length>1;
// The project-wide calendar is shared by every row in this render. Slot absences stay per work.
const availability=new Map();
const calendarAvailable=(project,date)=>{
  if(!availability.has(date))availability.set(date,isAvailable(project,date));
  return availability.get(date);
};
const calendarShading=rows.length?offDayShading(r,calendarAvailable):'';
const emptyList=r.tasks.length===0
  ? '<div class="task-list-empty"><h3>Пока нет задач</h3><p>Добавьте первую задачу кнопкой выше.</p></div>'
  : rows.length===0
    ? '<div class="task-list-empty"><h3>Нет задач по фильтрам</h3><p>Измените фильтр, чтобы увидеть задачи</p><button type="button" data-action="reset-filters">Сбросить фильтры</button></div>'
    : '';
const priorBoard=$('.board-scroll');
const detail=timelineDetail(zoom,priorBoard?timelineViewport(priorBoard):Math.max(320,window.innerWidth-450));
$('#app').innerHTML=header()+`<main class="planner"><div class="toolbar">${updateSlot()}<button data-action="undo" ${undoStack.length?'':'disabled'} title="Отменить последнее изменение" aria-label="Отменить последнее изменение"><svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="m8 7-4 4 4 4M4 11h10a6 6 0 0 1 6 6"/></svg></button><button data-action="zoom-out" title="Уменьшить масштаб" aria-label="Уменьшить масштаб">−</button><label class="zoom"><span class="sr-only">Масштаб</span><input id="zoom" type="range" min="0" max="100" step="1" value="${zoomPosition(zoom)}" aria-label="Масштаб"><output id="zoom-label">${Math.round(zoom/34*100)}%</output></label><button data-action="zoom-in" title="Увеличить масштаб" aria-label="Увеличить масштаб">＋</button><div class="density-control" role="group" aria-label="Высота строк" title="Высота строк · Option / Alt + прокрутка"><button type="button" data-density="-1" aria-label="Уменьшить высоту строк" title="Уменьшить высоту строк">−</button><button type="button" data-density="0" aria-label="Сбросить высоту строк">↕</button><button type="button" data-density="1" aria-label="Увеличить высоту строк" title="Увеличить высоту строк">+</button></div><button data-action="fit">Уместить план</button>${quarterControls(navigationQuarters,view)}<span class="spacer"></span>${native?'<button data-action="export-excel">Скачать Excel</button>':''}<button data-action="calendar" class="unavailability-action icon-action" title="Все недоступности" aria-label="Все недоступности"><svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><circle cx="9" cy="7" r="3"/><path d="M3 20v-1a6 6 0 0 1 12 0v1m3-8 4 4m0-4-4 4"/></svg></button><button data-action="save" class="icon-action project-save" title="Сохранить проект" aria-label="Сохранить проект" aria-description="${projectChanged(r.id)?'Есть несохранённые изменения':'Проект сохранён'}" data-dirty="${projectChanged(r.id)}" ${!projectChanged(r.id)||loadError?'disabled':''}><svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M5 3h12l4 4v14H3V3h2Z M7 3v6h9V3 M7 21v-8h10v8"/></svg>${projectChanged(r.id)?'<i class="project-dirty-dot" aria-hidden="true"></i>':''}</button><button data-action="settings" class="icon-action" title="Настройки роадмапа" aria-label="Настройки роадмапа"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 7h3m6 0h9M3 17h9m6 0h3"/><circle cx="9" cy="7" r="3"/><circle cx="15" cy="17" r="3"/></svg></button></div>
<div class="board-scroll" tabindex="0" role="region" aria-label="Прокрутка плана"><div class="board"><div class="task-pane"><div class="task-head"><div class="task-head-top"><div><b class="task-head-title">ЗАДАЧИ И РАБОТЫ</b><span>${r.tasks.length}</span></div><button class="add-task-button" type="button" data-action="add-task" aria-label="Добавить задачу" title="Добавить задачу"><span class="add-task-visual" aria-hidden="true"><svg viewBox="0 0 12 12" width="11" height="11"><path d="M6 2v8M2 6h8"/></svg>Задача</span></button><button data-action="filters" class="filter-button ${(view.teamFiltersNone||view.slotFiltersNone||view.teamFilters.length||view.slotFilters.length)?'filtered':''}" title="Фильтр задач" aria-label="Фильтр задач${(view.teamFiltersNone||view.slotFiltersNone||view.teamFilters.length||view.slotFilters.length)?': активен':''}"><svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M3 4h18l-7 8v7l-4 2v-9z"/></svg></button></div><div class="task-columns"><div class="name-column-head">${groupToggle(r.tasks)}<span>Название</span></div>${headerSortButton(view,'priority')}${headerSortButton(view,'team')}${headerSortButton(view,'date')}</div></div><div class="list-rows">${rows.map((row,index)=>listRow(row,index,rows,r,labels,canReorder,catalogById)).join('')}</div>${emptyList}<div class="pane-divider" role="separator" aria-label="Ширина списка задач" aria-orientation="vertical" tabindex="0"></div></div><div class="timeline ${zoom<5?'overview':''}" style="--day:${zoom}px"><div class="time-content" style="width:${(distance(viewWindow.start,viewWindow.end)+1)*zoom}px">${quarterDividers()}<i class="now-marker" aria-hidden="true"></i>${timeHeader(detail)}<div class="chart-rows">${gridLines(detail)}${rows.map(row=>chartRow(row,calendarShading,workSlots,calendarAvailable,catalogById)).join('')}</div></div></div></div></div>
<footer><div class="legend"><span><i class="swatch"></i>Работа</span><span><i class="swatch estimate-swatch"></i>Оценка</span><span><i class="diamond-small"></i>Релиз</span><span><i class="nonworking-key"></i>Нерабочий день</span><span><i class="vacation-key"></i>Недоступность</span></div><span>${stats()} · ${short(viewWindow.start)}.${viewWindow.start.slice(0,4)} — ${short(viewWindow.end)}.${viewWindow.end.slice(0,4)}</span></footer></main>`;
renderedProjectId=r.id;bindRowHeight($(".board-scroll"),view,r);bindPaneDivider(r.id);paintNow();
$('.board-scroll').scrollLeft=view.scrollLeft;$('.board-scroll').scrollTop=view.scrollTop;
const board=$('.board-scroll');
bindBoardScrollKeys(board);observeBarLabels(board);
let scrollIdle;
board.onscroll=()=>{
  paintNow();captureView();
  clearTimeout(scrollIdle);
  scrollIdle=setTimeout(()=>{if(board.isConnected)syncWorkspace();},100);
};
bindTimelineWheel(board);
bindZoomSlider();
bindWorkspace();
bindPlanSort(r);
for(const marker of board.querySelectorAll(".release"))bindRelease(marker,r,board);
paintDependencies(r);
for(const bar of document.querySelectorAll('.bar')){
  bar.onpointerdown=startDrag;
  bar.onclick=event=>{
    if(event.button===0&&!handledBarClicks.has(bar)&&!busy())activateBar(bar);
  };
}
}

function bindBoardScrollKeys(board){
  board.addEventListener('keydown',event=>{
    if(event.target!==board || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey)return;
    const max=board.scrollWidth-board.clientWidth;
    if(max<=0)return;
    const page=timelineViewport(board);
    const positions={ArrowLeft:board.scrollLeft-40,ArrowRight:board.scrollLeft+40,
      Home:0,End:max,PageUp:board.scrollLeft-page,PageDown:board.scrollLeft+page};
    if(!Object.hasOwn(positions,event.key))return;
    event.preventDefault();
    clearQuarterMode();
    board.scrollLeft=Math.max(0,Math.min(max,positions[event.key]));
  });
  board.addEventListener('pointerdown',event=>{
    const top=board.getBoundingClientRect().top+board.clientTop;
    if(event.target===board && board.scrollWidth>board.clientWidth && event.clientY>=top+board.clientHeight)clearQuarterMode();
  });
}

function dependencyRoute(source,target,chartWidth,startOnly=false,track=0){
  const down=source.top<target.top,sy=down?source.bottom:source.top;
  const ty=(target.top+target.bottom)/2,run=8;
  const inset=Math.min(4,(source.right-source.left)/2);
  const offset=track*6;
  const preferred=Math.max(source.left+inset,source.right-inset-offset);
  const minPort=Math.max(source.left+inset,preferred-run);
  const sides=[{edge:target.left,sign:-1},{edge:target.right,sign:1}]
    .filter(({edge,sign})=>(!startOnly||sign<0||target.left<run)&&edge+sign*run>=0&&edge+sign*run<=chartWidth);
  // Slide the source port a few pixels for tight gaps. Intermediate bars paint above the link.
  for(const {edge,sign} of sides){
    const corridor=edge+sign*(run+offset);
    const port=sign<0?Math.max(minPort,Math.min(preferred,corridor)):preferred;
    if((port-edge)*sign>=run)return [[port,sy],[port,ty],[edge,ty]];
  }
  const gap=down?target.top-sy:sy-target.bottom;
  if(gap<=0||!sides.length)return null;
  const channel=sy+(down?1:-1)*Math.min(run+track*3,gap/2);
  const {edge,sign}=sides[0];
  const corridor=edge+sign*run;
  const spaced=sign<0?Math.min(corridor-offset,preferred-run):Math.max(corridor+offset,preferred+run);
  const lane=spaced>=0&&spaced<=chartWidth?spaced:corridor;
  return [[preferred,sy],[preferred,channel],[lane,channel],[lane,ty],[edge,ty]];
}
function dependencyPath(points){
  const [x1,y1]=points[0],[x2,y2]=points.at(-1),[prevX,prevY]=points.at(-2);
  let path='M'+x1+' '+y1;
  for(let i=1;i<points.length-1;i++){
    const [x,y]=points[i],a=points[i-1],b=points[i+1];
    const radius=Math.min(2,Math.hypot(a[0]-x,a[1]-y)/2,Math.hypot(b[0]-x,b[1]-y)/2);
    path+='L'+(x+Math.sign(a[0]-x)*radius)+' '+(y+Math.sign(a[1]-y)*radius)+
      'Q'+x+' '+y+' '+(x+Math.sign(b[0]-x)*radius)+' '+(y+Math.sign(b[1]-y)*radius);
  }
  const dx=Math.sign(x2-prevX),dy=Math.sign(y2-prevY);
  const baseX=x2-6*dx,baseY=y2-6*dy;
  return path+'L'+x2+' '+y2+'M'+(baseX-4*dy)+' '+(baseY+4*dx)+'L'+x2+' '+y2+'L'+(baseX+4*dy)+' '+(baseY-4*dx)+'Z';

}
function hasDependencies(project){
  return project.tasks.some(task=>task.afterTaskId||task.works.some(work=>work.afterTaskId));
}
// A hidden hand-off inside an ongoing task has no truthful parent endpoint.
function internalHandoff(from,to,bars,ranges){
  if(to.afterTaskId===from||!to.works)return [];
  const parent=ranges.get(to.id),end=ranges.get(from)?.end;
  if(!parent?.start||!end||end<parent.start)return [];
  return to.works.filter(w=>w.afterTaskId===from&&!bars.has(w.id)&&w.start>parent.start);
}
// A bracket follows the starts of the two bars in timeline coordinates.
function handoffRoute(source,target,track){
  const sy=(source.top+source.bottom)/2,ty=(target.top+target.bottom)/2;
  const x=Math.max(2,Math.min(source.left,target.left)-14-track*6);
  if(Math.min(source.left,target.left)>=11)
    return [[source.left,sy],[x,sy],[x,ty],[target.left,ty]];
  // At day zero there is no space to the left. Turn into the start from the row gap.
  const down=sy<ty,edge=down?target.top:target.bottom;
  const sx=source.left+Math.min(7,(source.right-source.left)/2);
  const tx=target.left+Math.min(7,(target.right-target.left)/2);
  const y=down?source.bottom:source.top;
  if(Math.abs(sx-tx)<1)return [[tx,y],[tx,edge]];
  const gap=y+Math.sign(edge-y)*Math.min(8,Math.abs(edge-y)/2);
  return [[sx,y],[sx,gap],[tx,gap],[tx,edge]];
}
function badgeOffset(start,end,heads,left,width){
  const right=left+width,lo=Math.max(start,left),hi=Math.min(end,right);
  if(hi-lo<18||heads.every(x=>x>=left+1&&x<=right-1))return null;
  return hi-Math.min(21,(hi-lo)/2)-start;
}
function paintDependencies(project){
  if(!hasDependencies(project))return;
  const rows=$('.chart-rows'),bars=new Map();
  rows.querySelector('.dependency-layer')?.remove();
  rows.querySelector('.dependency-hint')?.remove();
  for(const el of rows.querySelectorAll('[data-link-end]'))if(el.dataset.linkEnd)delete el.dataset.linkEnd;
  for(const bar of rows.querySelectorAll('.task-bar[data-task],.work-bar[data-work]'))bars.set(bar.dataset.work??bar.dataset.task,bar);
  for(const badge of rows.querySelectorAll('.link-badge'))badge.remove?.();
  const frame=rows.getBoundingClientRect();
  const boxes=new Map();
  function box(bar){
    if(!boxes.has(bar)){
      const rect=bar.getBoundingClientRect();
      boxes.set(bar,{left:rect.left-frame.left,right:rect.right-frame.left,
        top:rect.top-frame.top,bottom:rect.bottom-frame.top});
    }
    return boxes.get(bar);
  }
  const ranges=new Map(project.tasks.map(task=>[task.id,taskRange(task)]));
  const paths=[],links=[],lanes=new Map(),names=new Map(),owners=new Map();
  for(const task of project.tasks){
    names.set(task.id,task.name);
    for(const work of task.works){owners.set(work.id,task.id);names.set(work.id,task.name+' · '+work.name);}
  }
  for(const {from,to,work} of dependencyEdges(project.tasks,bars)){
    if(!ranges.get(from)?.end||!(work?to:ranges.get(to.id))?.start)continue;
    const inside=work?[]:internalHandoff(from,to,bars,ranges);
    const source=box(bars.get(from)),target=box(bars.get(to.id));
    const key=inside.length?'start:'+Math.round(Math.min(source.left,target.left)/6):Math.round(source.right/6);
    const top=Math.min(source.top,target.top),bottom=Math.max(source.bottom,target.bottom);
    const tracks=lanes.get(key)??[];
    let track=tracks.findIndex(spans=>spans.every(([a,b])=>bottom<=a||top>=b));
    if(track<0)track=tracks.length;
    (tracks[track]??=[]).push([top,bottom]);
    lanes.set(key,tracks);
    const points=inside.length?handoffRoute(source,target,track%6):dependencyRoute(source,target,frame.width,work,track%6);
    if(!points)continue;
    const index=links.length;
    const [x1,y1]=points[0],[x2,y2]=points.at(-1),id='rmx-edge-'+index;
    paths.push(`<defs><linearGradient id="${id}-ink" gradientUnits="userSpaceOnUse" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}">
      <stop offset="0"/><stop offset=".5" stop-color="white"/><stop offset="1"/>
    </linearGradient></defs><g stroke="url(#${id}-ink)">
      <use href="#${id}" aria-hidden="true" focusable="false"/>
      <path d="${dependencyPath(points)}" tabindex="0" role="img" id="${id}"/></g>`);
    const detail=inside.length?' · '+inside.map(w=>w.name).join(', '):'';
    links.push({from,to:to.id,owner:owners.get(to.id)??to.id,head:x2,target,label:names.get(from)+' → '+names.get(to.id)+detail});
  }
  if(paths.length){
    rows.insertAdjacentHTML('beforeend','<svg class="dependency-layer">'+paths.join('')+'</svg>');
    const layer=rows.querySelector('.dependency-layer');
    if(layer?.querySelectorAll)bindDependencyFocus(layer,links,bars);
    paintNow();
  }
}
function bindDependencyFocus(layer,links,bars){
  const paths=[...layer.querySelectorAll('path')],board=layer.closest('.board-scroll');
  // Keep the task end of a two-tone bar, even when the arrow enters on the team side.
  const gradients=layer.querySelectorAll('linearGradient');
  function tint(stop,bar){
    const read=key=>bar.style.getPropertyValue('--'+key);
    const done=bar.classList.contains('completed-bar'),base=read('color');
    stop.style.setProperty('--edge-light',done?'#aacfb4':read('classic-readable-end')||base);
    stop.style.setProperty('--edge-dark',done?'#83a48d':read('parent-dark')||base);
    stop.style.setProperty('--edge-classic',done?'#83a48d':read('classic-task-dark')||base);
  }
  links.forEach(({from,to},i)=>{
    tint(gradients[i].firstElementChild,bars.get(to));
    tint(gradients[i].lastElementChild,bars.get(from));
  });

  const incoming=new Map(),outgoing=new Map();
  links.forEach(({from,owner},i)=>{
    if(!incoming.has(owner))incoming.set(owner,[]);
    if(!outgoing.has(from))outgoing.set(from,[]);
    incoming.get(owner).push(i);outgoing.get(from).push(i);
  });
  const hint=document.createElement('div');
  hint.className='dependency-hint';hint.hidden=true;
  layer.after(hint);
  const clear=()=>{
    hint.hidden=true;layer.classList.remove('inspecting');
    for(const path of paths)path.classList.remove('selected-link','related-link');
    for(const bar of bars.values())delete bar.dataset.linkEnd;
  };
  function show(i,event){
    clear();
    const link=links[i];
    layer.classList.add('inspecting');
    const trace=(start,adjacent,next)=>{
      const seen=new Set([start]);
      for(const id of seen)for(const index of adjacent.get(id)??[]){
        if(index!==i)paths[index].classList.add('related-link');
        seen.add(links[index][next]);
      }
    };
    trace(link.from,incoming,'from');trace(link.owner,outgoing,'owner');
    paths[i].classList.add('selected-link');
    bars.get(link.from).dataset.linkEnd='from';
    bars.get(link.to).dataset.linkEnd='to';
    hint.textContent=link.label;
    hint.hidden=false;
    const rect=paths[i].getBoundingClientRect(),floating=event.type==='pointerenter';
    const x=floating?event.clientX:rect.right,y=floating?event.clientY:rect.top;
    hint.style.left=Math.max(8,Math.min(innerWidth-hint.offsetWidth-8,x+12))+'px';
    hint.style.top=Math.max(8,Math.min(innerHeight-hint.offsetHeight-8,y+12))+'px';
  }
  paths.forEach((path,i)=>{
    path.setAttribute('aria-label',links[i].label);
    path.onpointerenter=path.onfocus=e=>show(i,e);
    path.onpointerleave=()=>{const focused=paths.indexOf(document.activeElement);if(focused<0)clear();else show(focused,{type:'focus'});};
    path.onblur=clear;
    path.onkeydown=e=>{if(e.key==='Escape'){clear();board.focus({preventScroll:true});}};
  });
  const targets=new Map();
  links.forEach((link,index)=>{
    if(!targets.has(link.to))targets.set(link.to,{bar:bars.get(link.to),bounds:link.target,edges:[]});
    targets.get(link.to).edges.push({index,x:link.head});
  });
  const canvas=layer.closest('.time-content');
  layer.updateBadges=(left,width)=>{
    const ratio=(Number(canvas.dataset.liveZoom)||zoom)/zoom;
    for(const entry of targets.values()){
      const {bounds,bar,edges}=entry;
      const offset=badgeOffset(bounds.left*ratio,bounds.right*ratio,edges.map(e=>e.x*ratio),left,width);
      if(offset===null){
        if(entry.icon&&!entry.icon.hidden){entry.icon.hidden=true;if(entry.active)clear();entry.active=false;}
        continue;
      }
      if(!entry.icon){
        const icon=entry.icon=document.createElement('span');
        icon.className='link-badge';icon.setAttribute('role','img');
        icon.innerHTML='<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M8 7l2-2a3.54 3.54 0 0 1 5 5l-2 2M12 13l-2 2a3.54 3.54 0 0 1-5-5l2-2M7.5 12.5l5-5"/></svg>';
        icon.onpointerenter=event=>{
          entry.active=true;show(entry.index,event);
          hint.textContent=icon.getAttribute('aria-label');
        };
        icon.onpointerleave=()=>{entry.active=false;clear();};
        bar.append(icon);
      }
      const hidden=edges.filter(e=>e.x*ratio<left+1||e.x*ratio>left+width-1);
      const label=hidden.map(e=>links[e.index].label).join(' · ');
      entry.index=hidden[0].index;
      if(entry.label!==label){entry.icon.setAttribute('aria-label',label);entry.label=label;}
      entry.icon.hidden=false;
      entry.icon.style.left=offset+'px';
    }
  };
}
function taskHandle(task,canReorder){
  const locked=!canReorder;
  const hint=locked?'Для перемещения нужны две видимые задачи':'Перетащите задачу или нажмите ↑ / ↓';
  return '<button type="button" class="task-order-handle" data-order-task="'+esc(task.id)+
    '" draggable="false" '+(locked?'aria-disabled="true" ':'')+'title="'+hint+
    '" aria-label="'+esc(task.name)+' — '+hint+'">⠿</button>';
}
const priorityGlyphs={
  high:['Высокий','M3 9l5-4 5 4M3 13l5-4 5 4'],
  medium:['Средний','M3 6h10M3 10h10'],
  low:['Низкий','M3 3l5 4 5-4M3 7l5 4 5-4']
};
function priorityMark(value){
  const key=Object.hasOwn(priorityGlyphs,value)?value:'medium',[label,path]=priorityGlyphs[key];
  return `<svg class="priority-mark ${key}" role="img" aria-label="Приоритет: ${label}" viewBox="0 0 16 16"><title>${label}</title><path d="${path}"/></svg>`;
}
function headerSortButton(view,kind){
  const stack=taskSortStack(view.taskOrder),index=stack.findIndex(entry=>entry.startsWith(kind+'-'));
  const direction=index<0?null:stack[index].split('-')[1];
  const rank=index>=0 && stack.length>1?index+1:0;
  const names={team:['Команда','от А до Я','от Я до А'],priority:['Приоритет','сначала низкий','сначала высокий'],
    date:['Начало','сначала ранние','сначала поздние']};
  const [name,asc,desc]=names[kind];
  const state=direction==='asc'?asc:direction==='desc'?desc:'выключено';
  const nextKey=cycleTaskSort(stack,kind).find(entry=>entry.startsWith(kind+'-'));
  const next=!nextKey?'выключить':nextKey.endsWith('-asc')?asc:desc;
  const label=name+' — '+state+(rank?', критерий '+rank+' из '+stack.length:'')+'. Нажать — '+next+'. Shift + нажатие — сделать первым критерием';
  const glyph=kind==='date'?calendarIcon:kind==='team'?'<span>Команда</span>':
    '<svg aria-hidden="true" viewBox="0 0 16 16"><path d="M2 13h3M2 9h6M2 5h9"/></svg>';
  return `<button type="button" class="header-sort" data-header-order="${kind}" aria-pressed="${index>=0}" aria-label="${label}" title="${label}">${glyph}<i aria-hidden="true">${direction==='desc'||(!direction&&kind==='priority')?'↓':'↑'}</i>${rank?'<sup aria-hidden="true">'+rank+'</sup>':''}</button>`;
}
function paneLimits(width){
  const max=Math.min(760,Math.max(1,width-Math.min(280,Math.floor(width/2))));
  return {min:Math.min(370,max),max};
}
function bindPaneDivider(id){
  const board=$('.board-scroll'),pane=board.querySelector('.task-pane'),divider=pane.querySelector('.pane-divider');
  const view=()=>workspace.views[id];
  function paint(value){
    const {min,max}=paneLimits(board.clientWidth);
    const width=Math.max(min,Math.min(max,Math.round(value)));
    pane.style.width=pane.style.minWidth=width+'px';
    pane.style.setProperty('--team-width',Math.min(120,Math.max(64,width-300))+'px');
    for(const [name,n] of Object.entries({min,max,now:width}))divider.setAttribute('aria-value'+name,String(n));
    return width;
  }
  function finish(width){
    view().paneWidth=width;workspaceSaveDeferred=false;
    if(view().selectedQuarter)fitQuarter(view().selectedQuarter);
    else if(view().fit)fitPlan();
    else render();
    $('.pane-divider')?.focus({preventScroll:true});syncWorkspace();
  }
  if(view().paneWidth==null){pane.style.width='';pane.style.minWidth='';}
  paint(view().paneWidth??pane.offsetWidth);
  divider.onkeydown=e=>{
    if(busy())return;
    const {min,max}=paneLimits(board.clientWidth);
    const next={ArrowLeft:pane.offsetWidth-16,ArrowRight:pane.offsetWidth+16,Home:min,End:max}[e.key];
    if(next===undefined)return;
    e.preventDefault();finish(paint(next));
  };
  divider.onpointerdown=e=>{
    if(e.button!==0||!e.isPrimary||busy())return;
    e.preventDefault();divider.focus({preventScroll:true});
    const original=pane.offsetWidth,x=e.clientX,pointer=e.pointerId;
    divider.setPointerCapture(pointer);
    function stop(){
      divider.onpointermove=divider.onpointerup=divider.onpointercancel=divider.onlostpointercapture=null;
      window.removeEventListener('blur',cancel);
      if(divider.hasPointerCapture(pointer))divider.releasePointerCapture(pointer);
      cancelActiveDrag=null;
    }
    function cancel(){stop();paint(original);paintNow();syncWorkspace();}
    cancelActiveDrag=cancel;window.addEventListener('blur',cancel);
    divider.onpointermove=event=>{
      if(event.pointerId!==pointer)return;
      paint(original+event.clientX-x);paintNow();
    };
    divider.onpointerup=event=>{
      if(event.pointerId!==pointer)return;
      const width=paint(original+event.clientX-x);stop();
      if(width!==original)finish(width);else syncWorkspace();
    };
    divider.onpointercancel=divider.onlostpointercapture=cancel;
  };
}
function bindPlanSort(project){
  const surface=$('.planner');
  let hovered=null;
  function highlight(button){
    if(hovered===button)return;
    hovered?.removeAttribute('data-pointer-hover');
    hovered=button;
    hovered?.setAttribute('data-pointer-hover','');
  }
  surface.onpointermove=event=>highlight(event.pointerType==='touch'||event.buttons?null:event.target.closest('.task-head button, .list-row button:not(.row-name), .toolbar button'));
  surface.onpointerout=event=>{
    if(hovered&&!hovered.contains(event.relatedTarget))highlight(null);
  };
  surface.onpointerleave=surface.onpointercancel=()=>highlight(null);
  surface.addEventListener('pointerdown',()=>{
    surface.dataset.pointerFocus='';
    highlight(null);
  },true);
  surface.addEventListener('keydown',()=>delete surface.dataset.pointerFocus,true);
  for(const button of document.querySelectorAll('[data-header-order]'))button.onclick=event=>{
    if(busy())return;
    const view=workspace.views[project.id];
    view.taskOrder=cycleTaskSort(view.taskOrder,button.dataset.headerOrder,event.shiftKey);
    workspaceSaveDeferred=false;renderTaskRows();
    if(event?.detail===0)$('[data-header-order="'+button.dataset.headerOrder+'"]')?.focus({preventScroll:true});
  };
  const allowed=()=>{const view=workspace.views[project.id];return !!view&&workspace.activeId===project.id&&!busy()&&!view.teamFiltersNone&&!view.slotFiltersNone;};
  const move=(id,target,after,keyboard=false)=>{
    if(!allowed())return;
    const view=workspace.views[project.id],priorOrder=taskSortStack(view.taskOrder);
    const draft={...project,tasks:[...project.tasks]};
    if(!moveTaskInManualOrder(draft,displayView(project.id),id,target,after))return;
    delete view.taskOrder;
    if(!mutate(()=>{project.tasks=draft.tasks;},undefined,project)){view.taskOrder=priorOrder;return;}
    if(priorOrder.length)undoStack.at(-1).priorTaskOrder=priorOrder;
    if(keyboard)[...document.querySelectorAll('[data-order-task]')].find(button=>button.dataset.orderTask===id)?.focus({preventScroll:true});
  };
  const list=$('.list-rows'),board=$('.board-scroll');
  for(const handle of list.querySelectorAll('[data-order-task]:not([aria-disabled="true"])')){
    handle.addEventListener('pointerdown',down=>{
      if(down.button!==0||!down.isPrimary||!allowed())return;
      down.preventDefault();
      handle.focus({preventScroll:true});
      const id=handle.dataset.orderTask,pointer=down.pointerId;
      const initialScroll=board.scrollTop;
      // Measure the resting rows once. Transformed neighbours must not become new hit targets.
      const pane=list.getBoundingClientRect();
      const chartRows=board.querySelectorAll('.chart-row');
      const groups=[];
      for(const [index,row] of list.querySelectorAll(':scope > .list-row').entries()){
        const bounds=row.getBoundingClientRect(),key=row.dataset.group;
        if(groups.at(-1)?.id!==key)
          groups.push({id:key,top:bounds.top,mid:bounds.top+bounds.height/2,rows:[]});
        const group=groups.at(-1);
        group.bottom=bounds.bottom;
        group.rows.push([row,chartRows[index]]);
      }
      const origin=groups.findIndex(group=>group.id===id);
      if(origin<0)return;
      const height=groups[origin].bottom-groups[origin].top;
      let active=false,frame=0,x=down.clientX,y=down.clientY;
      let shown=null,previousTime=null;
      function hitTest(){
        const bounds=board.getBoundingClientRect(),top=$('.task-head').getBoundingClientRect().bottom;
        if(x<pane.left||x>=pane.right||y<Math.max(top,bounds.top)||y>=bounds.bottom)return null;
        const restingY=y+board.scrollTop-initialScroll;
        const index=groups.findIndex(group=>restingY>=group.top&&restingY<group.bottom);
        if(index<0||index===origin)return null;
        const after=restingY>=groups[index].mid;
        const destination=index+Number(after)-Number(origin<index);
        return destination===origin?null:{index,after,destination};
      }
      const previews=[];
      function previewGroup(hit){
        if(!hit){
          for(const layer of previews)layer.remove();
          previews.length=0;
          return;
        }
        const target=groups[hit.destination];
        const gapTop=hit.destination>origin?target.bottom-height:target.top;
        for(const [side,original] of groups[origin].rows[0].entries()){
          let layer=previews[side];
          if(!layer){
            layer=document.createElement('div');
            layer.className='order-ghost';
            layer.inert=true;
            layer.setAttribute('aria-hidden','true');
            for(const pair of groups[origin].rows){
              const copy=pair[side].cloneNode(true);
              for(const element of copy.querySelectorAll('[id]'))element.removeAttribute('id');
              layer.append(copy);
            }
            original.parentElement.append(layer);
            previews.push(layer);
          }
          layer.style.top=(gapTop-groups[0].top)+'px';
        }
      }
      function indicate(hit){
        if(shown?.destination===hit?.destination)return;
        previewGroup(hit);
        groups.forEach((group,index)=>{
          const shift=!hit?0:index>origin&&index<=hit.destination?-height:
            index<origin&&index>=hit.destination?height:0;
          for(const [i,pair] of group.rows.entries()){
            for(const row of pair){
              if(shift)row.style.setProperty('--order-shift',shift+'px');
              else row.style.removeProperty('--order-shift');
              row.toggleAttribute('data-order-lifted',!!hit&&index===origin);
              const edge=hit&&index===hit.destination&&
                (index>origin?i===group.rows.length-1:i===0);
              if(edge)row.dataset.orderDrop=index>origin?'after':'before';
              else delete row.dataset.orderDrop;
            }
          }
        });
        shown=hit;
      }
      function edgeScroll(time){
        frame=0;
        const bounds=board.getBoundingClientRect();
        const top=Math.max(bounds.top,$('.task-head').getBoundingClientRect().bottom);
        if(x<pane.left||x>=pane.right||y<top||y>=bounds.bottom)return;
        const direction=y<top+22?-1:y>bounds.bottom-22?1:0;
        if(!direction){previousTime=null;return;}
        const elapsed=previousTime===null?16:Math.min(32,time-previousTime);
        previousTime=time;
        const previous=board.scrollTop;
        board.scrollTop+=direction*Math.max(1,Math.round(elapsed/2));
        if(board.scrollTop!==previous){indicate(hitTest());frame=requestAnimationFrame(edgeScroll);}
      }
      const activeSort=board.querySelector('.header-sort[aria-pressed="true"]');
      function update(event){
        x=event.clientX;y=event.clientY;
        if(!active&&Math.hypot(x-down.clientX,y-down.clientY)>=4){
          active=true;activeSort?.setAttribute('aria-pressed','false');
        }
      }
      function track(event){
        if(event.pointerId!==pointer)return;
        update(event);
        if(active){board.classList.add('order-preview');indicate(hitTest());if(!frame)frame=requestAnimationFrame(edgeScroll);}
      }
      function finish(event){
        if(event.pointerId!==pointer)return;
        update(event);
        const hit=active&&hitTest();
        cleanup(!!hit);
        if(hit)move(id,groups[hit.index].id,hit.after);
      }
      function interrupted(event){if(event.pointerId===pointer)cleanup();}
      function cleanup(commit=false){
        cancelActiveDrag=null;
        if(frame)cancelAnimationFrame(frame);
        activeSort?.setAttribute('aria-pressed','true');
        board.classList.remove('order-preview');
        indicate(null);
        if(commit!==true)board.scrollTop=initialScroll;
        window.removeEventListener('blur',cleanup);
        window.removeEventListener('lostpointercapture',interrupted,true);
        handle.removeEventListener('pointermove',track);
        handle.removeEventListener('pointerup',finish);
        handle.removeEventListener('pointercancel',interrupted);
        if(handle.hasPointerCapture(pointer))handle.releasePointerCapture(pointer);
        syncWorkspace();
      }
      handle.setPointerCapture(pointer);
      cancelActiveDrag=cleanup;
      handle.addEventListener('pointermove',track);
      handle.addEventListener('pointerup',finish);
      handle.addEventListener('pointercancel',interrupted);
      window.addEventListener('lostpointercapture',interrupted,true);
      window.addEventListener('blur',cleanup);
      syncWorkspace();
    });
    handle.addEventListener('keydown',event=>{
      if(!allowed()||!['ArrowUp','ArrowDown'].includes(event.key))return;
      event.preventDefault();
      const id=handle.dataset.orderTask,after=event.key==='ArrowDown';
      const visible=[...list.querySelectorAll('[data-order-task]')];
      const target=visible[visible.indexOf(handle)+(after?1:-1)];
      if(target)move(id,target.dataset.orderTask,after,true);
    });
  }

}
function groupToggle(tasks){
  const groups=tasks.filter(task=>task.works.length);
  if(!groups.length)return '';
  const closed=groups.every(task=>collapsed.has(task.id));
  const label=closed?'Раскрыть все работы':'Свернуть все работы';
  return `<button type="button" class="fold-all" data-action="collapse-all" aria-expanded="${!closed}" aria-label="${label}" title="${label}">${closed?'▸':'▾'}</button>`;
}
function toggleWorkGroups(tasks,taskId){
  const groups=tasks.filter(task=>task.works.length&&(taskId===undefined||task.id===taskId));
  if(!groups.length||busy())return;
  const open=groups.every(task=>collapsed.has(task.id));
  for(const task of groups){
    if(open)collapsed.delete(task.id);else collapsed.add(task.id);
  }
  workspaceSaveDeferred=false;renderTaskRows();
  const opener=taskId===undefined?$('[data-action="collapse-all"]'):
    [...document.querySelectorAll('[data-action="collapse"]')].find(button=>button.dataset.task===taskId);
  opener?.focus({preventScroll:true});
}
const completedMark='<span class="task-completed-mark" role="img" aria-label="Выполнено" title="Выполнено">✓</span>';
function listRow({task:t,work:w,lastVisible},index,rows,r,labels,canReorder,catalogById){const groupFirst=!w,groupLast=!rows[index+1]||rows[index+1].task.id!==t.id;const q=w||taskRange(t);return `<div class="list-row ${w?'work-row':'task-row'} ${!w&&t.estimate?'has-estimate':''} ${groupFirst?'group-first':''} ${groupLast?'group-last':''}" data-group="${t.id}" ${w?`data-work-row="${w.id}"`:''} style="--color:${t.color};${familyStyle(t.color)}">${w||!t.works.length?'<span class="collapse fold-spacer" aria-hidden="true"></span>':`<button aria-expanded="${!collapsed.has(t.id)}" type="button" class="collapse" data-action="collapse" data-task="${t.id}" aria-label="${collapsed.has(t.id)?'Развернуть':'Свернуть'} ${esc(t.name)}">${collapsed.has(t.id)?'▸':'▾'}</button>`}${w?'':taskHandle(t,canReorder)}${w?`<span class="work-line ${lastVisible?'last':''}" aria-hidden="true"></span>`:`<i class="task-dot color-swatch" style="--color:${t.color};${familyStyle(t.color)}"></i>`}<button class="row-name" ${!w&&t.afterTaskId?'aria-description="После: '+esc(r.tasks.find(task=>task.id===t.afterTaskId)?.name)+'"':''} title="${esc(w?w.name:t.name)}" ${!w&&t.completed?'aria-label="'+esc(t.name)+' · Выполнено"':''} data-action="${w?'edit-work':'edit-task'}" data-task="${t.id}" ${w?`data-work="${w.id}"`:''}><strong>${esc(w?w.name:t.name)}</strong><span>${w?esc(labels.get(w.slotId))+' · ':''} ${shortBounds(q)}${w&&completeRange(w)?` · ${w.scheduleMode==='working'?w.durationDays:'доступно '+workingDays(r,q.start,q.end,w.slotId,taskTeamScope(t))} раб. дн.${w.scheduleMode==='working'?calendarSpanLabel(r,w.requestedStart||w.start,w.end):' · сохранённые даты'+(conflict(r,w,taskTeamScope(t))?' · ⚠ отпуск':'')}`:''}</span></button><span class="priority-cell">${w?'':priorityMark(t.priority)}</span><span class="team-cell" title="${esc(w?'':taskTeamName(r,t,catalogById)||'Без команды')}">${w?'':esc(taskTeamName(r,t,catalogById)||'—')}</span>${w?`<button class="work-availability ${applicableUnavailable(r,w.slotId,taskTeamScope(t)).length?'has-periods':''}" data-action="work-availability" data-task="${t.id}" data-work="${w.id}" title="Недоступность · ${esc(taskTeamName(r,t,catalogById)||'Без команды')} · ${esc(labels.get(w.slotId))}" aria-label="Недоступность ${esc(taskTeamName(r,t,catalogById)||'Без команды')} · ${esc(labels.get(w.slotId))}">${calendarIcon}</button>`:`<button class="add-work" data-action="add-work" data-task="${t.id}" aria-label="Добавить работу в ${esc(t.name)}">＋</button>`}</div>`;}
function overviewQuarters(months,pixelsPerDay){
  const labels=[];
  let previous='';
  for(const month of months){
    const quarter=Math.ceil(Number(month.start.slice(5,7))/3);
    const start=month.start.slice(0,4)+'-'+String(quarter*3-2).padStart(2,'0')+'-01';
    if(start===previous)continue;
    previous=start;
    const next=new Date(start+'T00:00:00Z');
    next.setUTCMonth(next.getUTCMonth()+3);
    const width=(next-Date.parse(start+'T00:00:00Z'))/86400000*pixelsPerDay;
    if(width<70)continue;
    const center=distance(viewWindow.start,start)*pixelsPerDay+width/2;
    labels.push('<span class="overview-quarter" data-center="'+center+'" data-width="'+width+'" style="left:'+center+'px">Q'+quarter+'</span>');
  }
  return labels.join('');
}
function updateQuarterLabels(strip,board){
  const left=board.scrollLeft,right=Math.min(left+timelineViewport(board),strip.clientWidth);
  for(const label of strip.children){
    const ratio=(Number(strip.closest('.time-content')?.dataset.liveZoom)||zoom)/zoom;
    const center=Number(label.dataset.center)*ratio,half=Number(label.dataset.width)*ratio/2;
    const visible=Math.min(center+half,right)-Math.max(center-half,left);
    const padding=8+label.offsetWidth/2;
    const show=strip.clientHeight>=26 && visible>=56 && center>=left+padding && center<=right-padding;
    label.style.visibility=show?'visible':'hidden';
  }
}
function timeHeader(detail){
  const r=roadmap(),days=distance(viewWindow.start,viewWindow.end)+1;
  const monthFormat=new Intl.DateTimeFormat('ru',{month:detail==='days'?'long':'short',year:'numeric',timeZone:'UTC'});
  const groups=[];
  for(let i=0;i<days;i++){
    const d=add(viewWindow.start,i),key=d.slice(0,7),last=groups.at(-1);
    if(last?.key===key)last.count++;else groups.push({key,start:d,count:1});
  }
  const months=groups.map(group=>{
    const year=Number(group.start.slice(0,4)),preliminary=calendarInfo(r,year).status==='preliminary',width=group.count*zoom;
    const full=monthFormat.format(new Date(group.start+'T00:00:00Z'));
    const label=width>=76?full:full.replace(/ \d{4}.*$/,'');
    return `<div class="${preliminary?'preliminary':''} ${[3,6,9,12].includes(Number(group.start.slice(5,7)))?'quarter-end-month':''}" title="${esc(full+' · '+calendarLabel(r,year))}" style="width:${width}px">${width>=26?esc(label):''}${preliminary&&width>=105?'<span>предв.</span>':''}</div>`;
  }).join('');
  let sprints='',dates='';
  if((Number(viewWindow.start.slice(0,4))>=1900&&Number(viewWindow.end.slice(0,4))<=2200)&&detail!=='overview'){
    for(const segment of sprintSegments(viewWindow.start,viewWindow.end,r.sprintYearAnchors)){
      const width=(distance(segment.start,segment.end)+1)*zoom;
      const label=segment.number===null?(segment.reason==='before'?'До первого спринта':'Настройте спринты'):'С'+segment.number;
      sprints+='<div style="width:'+width+'px" title="'+segment.start+' — '+segment.end+' · '+segment.year+'">'+(width>=32?label:'')+'</div>';
    }
  }else if(detail!=='overview'){
    const step=Math.max(1,Math.ceil(64/(14*zoom)))*14;
    for(let i=0;i<days;i+=step){
      const d=add(viewWindow.start,i),n=sprintAt(r.anchor,d),count=Math.min(step,days-i),end=add(d,count-1);
      const label=step===14?(detail==='quarter'?'С'+n:'Спринт '+n):'С'+n+'–'+sprintAt(r.anchor,end);
      sprints+=`<div title="${d} — ${end}" style="width:${count*zoom}px">${count*zoom>=32?label:''}${detail!=='quarter'&&count*zoom>=76?`<span>${short(d)} — ${short(end)}</span>`:''}</div>`;
    }
  }
  const dateStep=detail==='days'?1:detail==='weeks'?7:0;
  if(dateStep)for(let i=0;i<days;i+=dateStep){
    const d=add(viewWindow.start,i),count=Math.min(dateStep,days-i);
    dates+=`<div class="${dateStep===1&&!isAvailable(r,d)?'nonworking':''}" title="${esc(dateTitle(r,d))}" style="width:${count*zoom}px">${dateStep===1?d.slice(8):short(d)}</div>`;
  }
  return `<div class="time-head" data-detail="${detail}" aria-hidden="true">${quarterDividers()}<div class="months">${months}</div><div class="sprints${detail==='overview'?' overview-quarters':''}">${detail==='overview'?overviewQuarters(groups,zoom):sprints}</div><div class="dates">${dates}</div><span class="now-label" hidden><span class="now-label-body"></span></span></div>`;
}
function position(start,end){const r=roadmap();return `left:${distance(viewWindow.start,start)*zoom}px;width:${(distance(start,end)+1)*zoom}px`;}
function barGeometry(actual,window,pixelsPerDay){
  const display=displayRange(actual,window);
  if(!display)return null;
  const x=d=>distance(window.start,d)*pixelsPerDay;
  if(completeRange(actual))return {left:x(actual.start),width:(distance(actual.start,actual.end)+1)*pixelsPerDay,hatchRange:actual,hatchOffset:0};
  const anchor=actual.start||actual.end,anchorLeft=x(anchor),anchorRight=anchorLeft+pixelsPerDay;
  const left=hasDate(actual.start)?anchorLeft:Math.max(x(display.start),anchorLeft-OPEN_TAIL_WIDTH);
  const right=hasDate(actual.end)?anchorRight:Math.min(x(display.end)+pixelsPerDay,anchorRight+OPEN_TAIL_WIDTH);
  return {left,width:right-left,hatchRange:{start:anchor,end:anchor},hatchOffset:anchorLeft-left};
}
function hatchHTML(r,q,slotId,teamKey,offset=0,available=isAvailable){let html='';const unavailable=applicableUnavailable(r,slotId,teamKey);for(let i=0,last=distance(q.start,q.end);i<=last;i++){const d=add(q.start,i),vacation=unavailable.some(u=>u.start<=d&&d<=u.end),off=!available(r,d);if(vacation||off)html+=`<i aria-hidden="true" class="${vacation?'vacation-hatch':'calendar-hatch task-weekend'}" style="left:${offset+i*zoom}px;width:${zoom}px"></i>`;}return html;}
function classicTaskFills(color){
  const pair={
    '#b5a1d8':['#D5B8F4','#BDA4F2'], '#d79db8':['#F4B4CC','#EF96BA'],
    '#8fbfb4':['#F9BEA5','#F7A484'], '#93b3d5':['#A4D1EF','#7ABCEA'],
    '#d5ae83':['#F8D497','#F2C16E'],
    '#65dbc9':['#89DFD2','#6ED5C4'], '#f7e569':['#F7EB94','#F5E274']
  }[color.toLowerCase()];
  return pair??[color,color];
}
// Only the team endpoint may move. Preserve its hue by mixing toward white or black.
function readableClassicFill(color,minimum=162){
  const rgb=color.slice(1).match(/../g).map(v=>parseInt(v,16));
  // Weighted sRGB is linear along a gradient. A floor of 162 also covers
  // the existing dark hatch and lens shading at caption height in light mode.
  const level=.2126*rgb[0]+.7152*rgb[1]+.0722*rgb[2];
  if(level>=minimum)return color;
  const lift=(minimum-level)/(255-level);
  return '#'+rgb.map(v=>Math.ceil(v+(255-v)*lift).toString(16).padStart(2,'0')).join('');
}
function readableClassicTeam(team,end){
  // Separate similar colours by lifting the team edge only in light Classic.
  const channels=hex=>hex.slice(1).match(/../g).map(value=>parseInt(value,16));
  const start=channels(readableClassicFill(team,185));
  const target=channels(end);
  const distance=rgb=>Math.hypot(...rgb.map((v,i)=>v-target[i]));
  const tint=start.map(v=>Math.round(v+(255-v)*.74));
  const display=distance(start)<54&&distance(tint)>distance(start)?tint:start;
  return '#'+display.map(v=>v.toString(16).padStart(2,'0')).join('');
}
function separatedTeamFill(team,end,dark=false){
  const rgb=color=>color.slice(1).match(/../g).map(v=>parseInt(v,16));
  const hex=channels=>'#'+channels.map(v=>v.toString(16).padStart(2,'0')).join('');
  const minimum=dark?184:162;
  const base=rgb(readableClassicFill(team,minimum)),target=rgb(end);
  const separation=channels=>Math.hypot(...channels.map((v,i)=>v-target[i]));
  if(separation(base)>=89)return hex(base);

  // Vary brightness and saturation along the original hue, never replacing a purple with gray.
  const source=rgb(team),low=Math.min(...source),chroma=Math.max(...source)-low;
  const hue=chroma?source.map(v=>(v-low)/chroma):[0,0,0];
  const visibleChroma=Math.min(chroma,source[2]>source[0]&&source[0]>source[1]?36:24);
  const spreads=chroma<12?[chroma]:[chroma,Math.max(chroma,85),Math.max(chroma,120),Math.max(chroma,165),Math.max(chroma,215),Math.min(chroma,40),Math.min(chroma,56)];
  let chosen=base,best=base,bestDistance=separation(base),cost=Infinity;
  for(const spread of spreads){
    for(let i=0;i<=16;i++){
      const offset=(255-spread)*i/16;
      let candidate=hue.map(v=>Math.round(offset+v*spread));
      candidate=rgb(readableClassicFill(hex(candidate),minimum));
      if(Math.max(...candidate)-Math.min(...candidate)<visibleChroma)continue;
      const distance=separation(candidate);
      if(distance>bestDistance){best=candidate;bestDistance=distance;}
      const adjustment=Math.hypot(...candidate.map((v,j)=>v-base[j]));
      if(distance>=89&&adjustment<cost){chosen=candidate;cost=adjustment;}
    }
  }
  return hex(Number.isFinite(cost)?chosen:best);
}
function familyStyle(color){const f=BAR_PALETTE.families.find(f=>f.value.toLowerCase()===color.toLowerCase());const [light,dark]=classicTaskFills(color);return f?`--classic-task-light:${light};--classic-task-dark:${dark};--parent-light:${f.light.parent};--parent-dark:${f.dark.parent};--work-light:${f.light.work};--work-dark:${f.dark.work};--stroke-light:${f.light.stroke};--stroke-dark:${f.dark.stroke}`:'';}
function quarterBoundary(date){
  return /-(01|04|07|10)-01$/.test(date);
}
function quarterDividers(){
  const start=new Date(viewWindow.start+'T00:00:00Z'),result=[];
  start.setUTCMonth(Math.floor(start.getUTCMonth()/3)*3,1);
  while(start.getTime()<=Date.parse(viewWindow.end+'T00:00:00Z')){
    const value=start.toISOString().slice(0,10);
    if(value>viewWindow.start)result.push('<i aria-hidden="true" class="quarter-divider" style="left:'+distance(viewWindow.start,value)*zoom+'px"></i>');
    start.setUTCMonth(start.getUTCMonth()+3);
  }
  return result.join('');
}
function gridLines(detail){
  const days=distance(viewWindow.start,viewWindow.end)+1,width=days*zoom,dpr=window.devicePixelRatio||1;
  const step=detail==='days'?1:detail==='weeks'?7:detail==='quarter'?14:0;
  let path='';
  const annualBoundaries=(Number(viewWindow.start.slice(0,4))>=1900&&Number(viewWindow.end.slice(0,4))<=2200)?new Set(sprintSegments(viewWindow.start,viewWindow.end,roadmap().sprintYearAnchors).map(s=>distance(viewWindow.start,s.start))):null;
  for(let i=1;i<days;i++){
    if(detail==='quarter'&&annualBoundaries?!annualBoundaries.has(i):(step ? i%step!==0 : !add(viewWindow.start,i).endsWith('-01')))continue;
    if(quarterBoundary(add(viewWindow.start,i)))continue;
    const x=(Math.round(i*zoom*dpr)-.5)/dpr;path+=`M${x} 0V1`;
  }
  return path?`<svg class="calendar-grid-lines" aria-hidden="true" viewBox="0 0 ${width} 1" preserveAspectRatio="none"><path d="${path}" fill="none" vector-effect="non-scaling-stroke" stroke-width="${1/dpr}" shape-rendering="crispEdges"/></svg>`:'';
}
function offDayShading(r,available=isAvailable){
  if(zoom<5)return '';
  const days=distance(viewWindow.start,viewWindow.end)+1;
  let shade='',run=-1;
  for(let i=0;i<=days;i++){
    const off=i<days&&!available(r,add(viewWindow.start,i));
    if(off&&run<0)run=i;
    if(!off&&run>=0){
      shade+=`<i aria-hidden="true" class="offday" style="left:${run*zoom}px;width:${(i-run)*zoom}px"></i>`;
      run=-1;
    }
  }
  return shade;
}
// Bound the whole sRGB gradient, including hatch ink and the material at label height.
function taskLabelStyle(teamColor,taskColor,open,glass=false,classic=null){
  const rgb=hex=>[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)/255);
  const mix=(a,b,f)=>a.map((v,i)=>v*(1-f)+b[i]*f);
  const luminance=channels=>channels.reduce((sum,v,i)=>
    sum+[.2126,.7152,.0722][i]*(v<=.04045?v/12.92:((v+.055)/1.055)**2.4),0);
  const family=BAR_PALETTE.families.find(item=>item.value.toLowerCase()===taskColor.toLowerCase());
  const team=rgb(teamColor);
  function paint(theme){
    const dark=theme==='dark';
    if(classic&&!dark)return glass?'--classic-glass-label-light:#211A27;':'--classic-label-light:#211A27;';
    const end=classic?rgb(classic[theme].end):family?rgb(family[theme].parent):rgb(taskColor);
    const stops=[classic?rgb(classic[theme].team):team,end];
    if(open)stops.push(rgb(dark?'#211b30':'#fffcff'));
    const low=team.map((_,i)=>Math.min(...stops.map(c=>c[i])));
    const high=team.map((_,i)=>Math.max(...stops.map(c=>c[i])));
    const surfaceLow=rgb(dark?'#201a2c':'#dfd7e8');
    const surfaceHigh=rgb(dark?'#493b56':'#fffcff');
    const fillLow=glass?mix(low,surfaceLow,.24):low;
    const fillHigh=glass?mix(high,surfaceHigh,.24):high;
    const shaded=mix(fillLow,rgb('#33273d'),.05);
    let floor=Math.min(...[shaded,mix(shaded,rgb('#3d3250'),.181),mix(shaded,rgb('#65431e'),.24)].map(luminance));
    if(classic||family){
      // Linear interpolation preserves weighted sRGB. Convex linearization gives
      // a safe lower bound without combining minima from unrelated endpoints.
      const weighted=c=>c[0]*.2126+c[1]*.7152+c[2]*.0722;
      const minimum=Math.min(...stops.map(weighted));
      const neutral=[minimum,minimum,minimum];
      const dim=mix(glass?mix(neutral,surfaceLow,.24):neutral,rgb('#33273d'),.05);
      const estimates=[dim,mix(dim,rgb('#3d3250'),.181),mix(dim,rgb('#65431e'),.24)];
      floor=Math.max(floor,Math.min(...estimates.map(c=>{
        const v=weighted(c);return v<=.04045?v/12.92:((v+.055)/1.055)**2.4;
      })));
    }
    const bright=mix(fillHigh,[1,1,1],glass ? .05 : 0);
    const ceiling=Math.max(luminance(bright),luminance(mix(bright,rgb('#f6d8af'),.161)));
    const inks=classic||family?['#403647','#302736','#211a27','#17121c','#0c1016']:['#403647','#302736','#211a27','#17121c'];
    const ink=inks.find(hex=>(floor+.05)/(luminance(rgb(hex))+.05)>=4.5);
    const pale='#fff9ff';
    const needsShadow=!ink&&(luminance(rgb(pale))+.05)/(ceiling+.05)<4.5;
    const prefix=(classic?'classic-':'')+(glass?'glass-':'');
    if(classic&&needsShadow && luminance(end)>.18){
      return '--'+prefix+'label-'+theme+':#08070a;--'+prefix+'label-shadow-'+theme+':0 1px 2px #ffffffb3;';
    }
    return '--'+prefix+'label-'+theme+':'+(ink??pale)+';'+
      (needsShadow?'--'+prefix+'label-shadow-'+theme+':0 1px 3px #211a27;':'');
  }
  return paint('light')+paint('dark');
}
function teamBarColor(plan,task,catalogById){
  const team=task.projectTeamId?plan.projectTeams?.find(team=>team.id===task.projectTeamId):null;
  const source=catalogById?.get(team?.catalogTeamId)??team;
  if(source?.color)return source.color;
  const key=team?.catalogTeamId||taskTeamFilterKey(task);
  if(!key)return '#B9B2BE';
  let hash=0;
  for(const char of key)hash=(Math.imul(hash,31)+char.codePointAt(0))>>>0;
  return TEAM_ACCENTS[hash%TEAM_ACCENTS.length][0];
}
function chartRow({task:t,work:w},calendarShading,workSlots,calendarAvailable=isAvailable,catalogById){
const r=roadmap(),actual=w||taskRange(t),geometry=barGeometry(actual,viewWindow,zoom);
let shade=calendarShading;
if(w){for(const u of applicableUnavailable(r,w.slotId,taskTeamScope(t)))shade+=`<i aria-hidden="true" class="vacation" style="${position(u.start,u.end)};--absence-left:${distance(viewWindow.start,u.start)*zoom}px" title="Недоступность слота: ${u.start} — ${u.end}"></i>`;}
const hatch=geometry?hatchHTML(r,geometry.hatchRange,w?.slotId,taskTeamScope(t),geometry.hatchOffset,calendarAvailable):'';
const slot=w?workSlots.get(w.slotId):null;
const color=w?slot.fill:t.color;
const family=w?'--work-light:var(--color);--work-dark:var(--color);--stroke-light:#837A8D;--stroke-dark:#A39AAD':familyStyle(color);
const teamKeyColor=!w&&geometry?teamBarColor(r,t,catalogById):null;
const teamColor=teamKeyColor?teamDisplayColor(teamKeyColor,null,color):null;
let labelStyle='';
if(teamColor&&!t.completed){
  const [light,dark]=classicTaskFills(color),open=!completeRange(actual);
  const classic={light:{end:readableClassicFill(light),team:readableClassicTeam(teamDisplayColor(teamKeyColor,'light'),readableClassicFill(light))},dark:{end:dark,team:separatedTeamFill(teamDisplayColor(teamKeyColor,'dark'),dark,true)}};
  labelStyle='--classic-readable-end:'+classic.light.end+';--classic-team-light:'+classic.light.team+';--classic-team-dark:'+classic.dark.team+';';
  for(const material of [false,true]){
    labelStyle+=taskLabelStyle(teamColor,color,open,material)+taskLabelStyle(teamColor,color,open,material,classic);
  }
}
const predecessor=!w&&t.afterTaskId?r.tasks.find(task=>task.id===t.afterTaskId):null;
const caption=w?w.name+' · '+slot.label:t.name+(t.completed?' · Выполнено':'')+(predecessor?' · После: '+predecessor.name:'');
const bar=geometry?`<div tabindex="0" role="button" aria-label="${esc(caption)}: ${boundsLabel(actual)}. Открыть редактирование" data-action="${w?'edit-work':'edit-task'}" data-task="${t.id}" ${w?`data-work="${w.id}"`:''} class="bar ${!w&&t.completed?'completed-bar':''} ${family?'known-family':'custom-color'} ${w?'work-bar':'task-bar'} ${w?.scheduleMode==='working'?'scheduled-bar':''} ${!hasDate(actual.start)?'open-start':''} ${!hasDate(actual.end)?'open-end':''}" style="left:${geometry.left}px;width:${geometry.width}px;--lens-phase:${-geometry.left}px;--color:${color};${w?'':'--team-base:'+teamColor+';'+labelStyle}${family}" title="${esc(caption)}: ${boundsLabel(actual)}">${completeRange(actual)?hatch:`<span class="open-ink" aria-hidden="true">${hatch}</span>`}${w?.scheduleMode==='working'?scheduleWork(r,w,taskTeamScope(t)).segments.map(segment=>`<i aria-hidden="true" class="work-segment" style="left:${distance(w.start,segment.start)*zoom}px;width:${(distance(segment.start,segment.end)+1)*zoom}px"></i>`).join(''):''}${hasDate(actual.start)?'<span class="handle left" data-edge="start" title="Изменить видимое начало"></span>':''}<span class="bar-label">${w?'':(t.completed?completedMark:'')+'<span>'+esc(t.name)+'</span>'}</span>${hasDate(actual.end)?'<span class="handle right" data-edge="end" title="Изменить видимый конец"></span>':''}</div>`:'';
const workBounds=w&&geometry?` style="--work-left:${geometry.left}px;--work-right:${geometry.left+geometry.width}px"`:'';
return `<div${workBounds} ${w?`data-group="${t.id}" data-work-row="${w.id}"`:''} class="chart-row ${w?'work-chart':'task-chart'} ${!w&&t.estimate?'has-estimate':''}">${shade}${!w&&t.estimate?`<div class="estimate" title="Внешняя оценка: ${t.estimate.start} — ${t.estimate.end}" style="${position(t.estimate.start,t.estimate.end)};--color:${t.color}"></div>`:''}${bar}${!w&&t.release?`<button class="release" data-action="edit-task" data-task="${t.id}" style="left:${(distance(viewWindow.start,t.release)+0.5)*zoom}px" title="Релиз ${periodDate(t.release)}" aria-label="Релиз ${esc(t.name)}: ${periodDate(t.release)}"><i></i></button>`:''}</div>`;}

async function saveScope(id,{all=false}={}){
  if(loadError||cancelActiveDrag)return false;
  if(saveInFlight){
    if(saveInFlight.id===id&&saveInFlight.all===all)return saveInFlight.promise;
    notify('Дождитесь окончания текущего сохранения и повторите команду.',true);
    return false;
  }
  if(id!==null&&!state.roadmaps.some(project=>project.id===id))return false;
  if(!(all?dirty:canSaveScope(id)))return true;
  const promise=(async()=>{
    try{
      if(storage.getItem(STORAGE_KEY)!==lastSavedRaw)throw Error('Данные изменены в другом окне. Экспортируйте текущие изменения и откройте приложение заново.');
      const snapshot=validate(all?structuredClone(state):scopedSaveSnapshot(state,savedLibrary,id));
      const text=JSON.stringify(snapshot);
      if(native)await native.save(text,lastSavedRaw);
      else save(storage,snapshot);
      lastSavedRaw=storage.getItem(STORAGE_KEY);
      savedLibrary=snapshot;
      pendingFormatWrite=false;workspaceSaveDeferred=false;
      refreshDirty();
      render();
      notify(all?'Все изменения сохранены':id===null?'Библиотека сохранена':'Проект сохранён');
      return true;
    }catch(error){notify('Не удалось сохранить: '+error.message,true);return false;}
  })();
  saveInFlight={id,all,promise};
  try{return await promise;}finally{saveInFlight=null;}
}
async function act(action,taskId,workId,forClose=false){
if(tabClosePending&&!(action==='save'&&forClose))return;
if(loadError&&['save','import','export','new-roadmap','new-folder'].includes(action)){
  if(!forClose)notify(loadErrorMessage,true);
  return;
}
if(action==='save'&&!forClose&&busy())return;if(cancelActiveDrag&&(action==='save'||action==='undo')){notify('Завершите перенос или нажмите Escape');return;}const t=roadmap()?.tasks.find(x=>x.id===taskId);if(action==='filters'){filterForm();}else if(action==='reset-filters'){resetFilters();}else if(action==='preferences'){preferencesForm(workspace.activeId?roadmap():null);}else if(action==='all-projects'){showLibrary();}else if(action==='all-teams'){if(!busy()){libraryMode='teams';render();}}else if(action==='new-team'){teamEditor();}else if(action==='new-folder'){folderForm();}else if(action==='fit'){fitPlan();}else if(action==='zoom-in'||action==='zoom-out'){setZoom(action==='zoom-in'?zoom*1.3:zoom/1.3,false,0);}else if(action==='collapse'||action==='collapse-all'){toggleWorkGroups(roadmap().tasks,action==='collapse'?taskId:undefined);}
else if(action==='quarter'){fitQuarter(workId);}
else if(action==='undo'){if(undoStack.length){workspaceSaveDeferred=false;captureView();const entry=undoStack.pop();if(entry.catalogBefore){state.teams=entry.catalogBefore;refreshDirty();render();notify('Последнее изменение отменено');return;}state=entry.state;
  const originView=workspace.views[entry.origin];
  if(entry.priorTaskOrder&&originView&&!taskSortStack(originView.taskOrder).length)originView.taskOrder=entry.priorTaskOrder;
  if(entry.removedProject)restoreProjectWorkspace(workspace,entry.removedProject);reconcileWorkspace(workspace,projectIds());if(entry.origin===null)workspace.activeId=null;else openWorkspaceProject(workspace,entry.origin,projectIds());refreshDirty();render();notify('Последнее изменение отменено');}}
else if(action==='export-excel'){excelExportForm();}
else if(action==='save'){return saveScope(workspace.activeId);}
else if(action==='new-roadmap')roadmapForm();else if(action==='settings')roadmapForm(roadmap());else if(action==='add-task'||action==='edit-task')taskForm(t);else if(action==='add-work'||action==='edit-work')workForm(t,t?.works.find(x=>x.id===workId));else if(action==='calendar')calendarForm();else if(action==='work-availability')workAvailabilityForm(t,t?.works.find(w=>w.id===workId));else if(action==='export')exportFile();else if(action==='import'){if(native){try{const result=await native.importFile();if(!result.cancelled)confirmImportText(result.text);}catch(error){notify('Не удалось импортировать: '+error.message,true);}}else $('#file').click();}else if(action==='start')$('.board-scroll').scrollLeft=0;else if(action==='prev'||action==='next')$('.board-scroll').scrollLeft+=(action==='prev'?-1:1)*14*zoom;else if(action==='today'){const now=new Date(),today=`${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,'0')}-${String(now.getDate()).padStart(2,'0')}`;if(today<viewWindow.start||today>viewWindow.end)notify('Сегодня вне годовой сетки этого роадмапа');else $('.board-scroll').scrollLeft=Math.max(0,distance(viewWindow.start,today)*zoom-150);}}
let dialogOpener=null,dialogOrigin=null,closeDatePopup=null,actionOpener=null;
const dialogButtonSelector='[data-action],[data-duplicate-project],[data-delete-project],[data-edit-team]';
function withDialogOpener(opener,activate){
  const previous=actionOpener;
  actionOpener=opener;
  try{return activate();}finally{actionOpener=previous;}
}
function dialogButtonIdentity(element){
  if(!element?.matches(dialogButtonSelector))return null;
  const {action,task,work,editTeam,deleteProject,duplicateProject}=element.dataset;
  const area=element.closest('#project-menu')?'menu':
    element.closest('.project-library')?'library':element.closest('main')?'planner':null;
  return JSON.stringify([element.localName,area,action,task,work,editTeam,deleteProject,duplicateProject]);
}
function canRestoreDialogFocus(element){
  return element?.isConnected&&typeof element.focus==='function'&&!element.disabled&&!element.closest('[hidden]');
}
function dialog(title,body,onSubmit,extra='',calendar=roadmap()){closeDatePopup?.(false);const el=$('#editor'),wasOpen=el.open;el.classList.remove('filter-popover','compact-availability');el.style.left='';el.style.top='';if(!wasOpen){
  const opener=actionOpener??document.activeElement;
  dialogOpener=opener===document.body||opener===document.documentElement?null:opener;
  dialogOrigin=dialogButtonIdentity(dialogOpener);
}el.classList.toggle('unavailability-dialog',title==='Недоступность'||title==='Все недоступности');el.innerHTML=`<form><div class="dialog-head"><h2 tabindex="-1" autofocus>${title}</h2><button type="button" class="close" aria-label="Закрыть">×</button></div><div class="dialog-body">${body}</div><div id="form-error" role="alert"></div><div class="dialog-actions">${extra}<span class="spacer"></span><button type="button" class="cancel">Отмена</button><button class="primary" type="submit">Применить</button></div></form>`;el.querySelector('.close').onclick=()=>el.close();el.querySelector('.cancel').onclick=()=>el.close();
const form=el.querySelector('form');
bindDateFields(form,calendar);
form.addEventListener('invalid',event=>{
  event.preventDefault();
  const field=event.target;
  if(field!==form.querySelector('input:invalid, select:invalid, textarea:invalid'))return;
  $('#form-error').textContent=field.validity.valueMissing
    ?field.name==='name'?(title==='Работа'||title==='Добавить работу'?'Введите название работы.':'Введите название.')
      :field.matches('[data-date-input]')?'Укажите дату.':'Заполните обязательное поле.'
    :field.validity.rangeUnderflow||field.validity.rangeOverflow?'Введите число в допустимом диапазоне.'
      :field.validity.stepMismatch?'Введите целое число.':'Проверьте значение поля.';
  (field.closest('.value-picker')?.querySelector('.value-trigger')??field).focus();
},true);
form.addEventListener('input',()=>{$('#form-error').textContent='';});
el.querySelector('form').onsubmit=e=>{e.preventDefault();try{lastMutationError=null;const close=onSubmit(dateFormData(e.target));if(lastMutationError)throw lastMutationError;if(close!==false){el.close();if(typeof close==='function')close();}}catch(error){$('#form-error').textContent=error.message;}};if(!el.open)el.showModal();else motion.play('dialog-content',el.querySelector('.dialog-body'),[{opacity:.88},{opacity:1}],100);el.querySelector('h2').focus({preventScroll:true});requestAnimationFrame(syncWorkspace);syncWorkspace();el.onclose=()=>{if(el.open)return;motion.stop('dialog-content');closeDatePopup?.(false);syncWorkspace();const target=canRestoreDialogFocus(dialogOpener)?dialogOpener:dialogOrigin?
  [...document.querySelectorAll(dialogButtonSelector)].find(element=>
    canRestoreDialogFocus(element)&&dialogButtonIdentity(element)===dialogOrigin):null;
dialogOpener=null;dialogOrigin=null;
if(target)target.focus({preventScroll:true});else native?.focusChrome?.();};}
const input=(label,name,value='',type='text',required=true)=>`<label class="field">${label}<input name="${name}" type="${type}" value="${esc(value)}" ${required?'required':''} ${type==='text'?'maxlength="200"':''}></label>`;
const dateField=(label,name,value='',required=true)=>`<label class="field">${label}${dateTextInput(name,value,required)}</label>`;
const singleDate=(label,name,value='',required=true)=>`<div class="date-single-field">${dateField(label,name,value,required)}${datePickerButton(name,`Выбрать дату · ${label}`)}</div>`;
const datePair=(a,b,labels=['Начало','Конец'],names=['start','end'],required=true,paired=false)=>
  `<div class="form-grid date-range-field">${dateField(labels[0],names[0],a,required)}${dateField(labels[1],names[1],b,required)}
  ${datePickerButton(names.join(' '),'Выбрать период в календаре',paired)}</div>`;
function calendarLabel(r,year){const info=calendarInfo(r,year);return info.status==='legacy'?'Прежний календарь плана':info.status==='preliminary'?`${year}: предварительно · переносы не включены в эту версию`:`${year}: календарь РФ, пятидневка`;}
function calendarSpanLabel(r,start,end){const years=[];for(let y=Number(start.slice(0,4));y<=Number(end.slice(0,4));y++)if(calendarInfo(r,y).status==='preliminary')years.push(y);return years.length?' · предварительно: '+years.join(', '):'';}
function dateTitle(r,d){const info=classifyDate(r,d),names=info.reasons.filter(reason=>!(reason==='WEEKEND'&&info.baseWorking)).map(reason=>reason==='HOLIDAY_112'?'Праздник РФ':reason==='WEEKEND'?'Выходной':reason==='WEEKDAY'?'Рабочий день':reason==='USER_WORKING'?'Исключение: рабочий день':reason==='USER_NONWORKING'?'Исключение: нерабочий день':reason==='UNAVAILABLE'?'Недоступность':reason.startsWith('WORK_')?'Рабочая суббота':'Перенесённый выходной');return `${d} · ${[...new Set(names)].join('; ')}${info.status==='preliminary'?' · предварительно':''}`;}
function roadmapForm(existing){
  const usesFederal=existing?.calendar.base.kind==='ru-federal-five-day';
  const fields=input('Название','name',existing?.name||'')+
    singleDate('Начало плана','anchor',existing?.anchor||localDayPosition(new Date()).date);
  const calendarOption=existing?`
    <label class="roadmap-calendar-toggle"><input type="checkbox" name="federal-calendar" ${usesFederal?'checked':''}>Учитывать производственный календарь</label>
    <label class="roadmap-calendar-toggle"><input type="checkbox" name="show-now" ${(workspace.views[existing.id]?.showNow??timelinePreferences.showNow)?'checked':''}>Показывать текущий момент</label>
    <div id="calendar-preview" hidden>
      <p role="status" id="calendar-preview-status"></p>
      <div class="calendar-change-list"></div>
    </div>`:'';
  const preview=(federal,anchor)=>previewCalendarChange({...existing,anchor},federal?federalBase():legacyBase());
  dialog(existing?'Настройки роадмапа':'Новый роадмап',fields+calendarOption,f=>{
    const name=f.get('name').trim();
    if(!name)throw Error('Введите название');
    const anchor=f.get('anchor');
    if(!existing){
      mutate(()=>{
        const r=newRoadmap(name,anchor);
        r.folderId=(state.folders||[]).some(f=>f.id===workspace.libraryFolder)?workspace.libraryFolder:null;
        state.roadmaps.push(r);state.activeId=r.id;
      });
      return;
    }
    const federal=f.has('federal-calendar');
    const calendarChanged=federal!==usesFederal;
    const updateMarker=()=>{
      const view=workspace.views[existing.id],show=f.has('show-now');
      if(show===(view.showNow??timelinePreferences.showNow))return;
      view.showNow=show;paintNow();syncWorkspace();
    };
    if(!calendarChanged&&name===existing.name&&anchor===existing.anchor){updateMarker();return;}
    const candidate=calendarChanged?preview(federal,anchor).roadmap:null;
    const applied=mutate(()=>{
      if(candidate)Object.assign(existing,candidate);
      existing.name=name;
      existing.anchor=anchor;
    });
    if(applied)updateMarker();
  },'',existing??freshCalendar);
  if(!existing)return;
  const checkbox=$('#editor [name="federal-calendar"]'),anchor=$('#editor [name="anchor"]');
  const box=$('#calendar-preview'),status=$('#calendar-preview-status'),list=box.querySelector('.calendar-change-list');
  const showPreview=()=>{
    box.hidden=checkbox.checked===usesFederal;
    status.textContent='';list.innerHTML='';
    if(box.hidden)return;
    try{
      const {changes,taskChanges}=preview(checkbox.checked,readPeriodDate(anchor.value));
      status.textContent=changes.length?`Предпросмотр: сроки изменятся у ${changes.length} работ`:'Сроки работ не изменятся';
      list.innerHTML=changes.map(c=>`<p><strong>${esc(c.taskName)} / ${esc(c.workName)}</strong><br>${esc(boundsLabel(c.before))} → ${esc(boundsLabel(c.after))}</p>`).join('')+
        taskChanges.map(c=>`<p>Задача ${esc(c.name)}: ${esc(boundsLabel(c.before))} → ${esc(boundsLabel(c.after))}</p>`).join('');
    }catch(error){status.textContent=error.message;}
  };
  checkbox.addEventListener('change',showPreview);
  anchor.addEventListener('change',showPreview);
}
function teamField(value){return input('Название команды вручную','team',value,'text',false);}
function filterTeamChoices(project,catalog=new Map()){
  const manual=teamChoices(project);
  const linked=(project.projectTeams??[]).map(team=>({
    key:taskTeamFilterKey({projectTeamId:team.id}), name:catalog.get(team.catalogTeamId)?.name??team.name
  }));
  const names=manual.concat(linked),keys=names.map(item=>textKey(item.name)),counts=new Map();
  for(const key of keys)counts.set(key,(counts.get(key)??0)+1);
  return names.map((item,index)=>counts.get(keys[index])>1?
    {...item,name:`${item.name} · ${index<manual.length?'вручную':'состав '+(index+1-manual.length)}`}:item);
}
function pruneTeamFilters(project,selected){
  if(!selected.length)return selected;
  const keys=new Set(filterTeamChoices(project).map(team=>team.key));
  return selected.filter(key=>key===''||keys.has(key));
}
function paletteField(value){const names=BAR_PALETTE.families.map(f=>f.name);return `<fieldset class="palette-field"><legend>Цвет задачи</legend><div class="palette">${PASTELS.map((c,i)=>`<label title="${names[i]}"><input type="radio" name="color" value="${value?.toLowerCase()===c?value:c}" ${value?.toLowerCase()===c?'checked':''}><i class="color-swatch" style="--color:${c};${familyStyle(c)}"></i><span class="sr-only">${names[i]}</span></label>`).join('')}${value&&!PASTELS.includes(value.toLowerCase())?`<label title="Сохранить текущий цвет"><input type="radio" name="color" value="${value}" checked><i style="background:${value}"></i><span>Текущий</span></label>`:''}</div></fieldset>`;}
function renderTaskRows(){
  render();
  motion.play('task-list',$('.list-rows'),[{opacity:.88},{opacity:1}],105);
  motion.play('task-chart',$('.chart-rows'),[{opacity:.92},{opacity:1}],105);
}
function resetFilters(){applyFilters(workspace.activeId,[],[]);}
function applyFilters(id,teams,slots,none={}){
  const r=state.roadmaps.find(r=>r.id===id),current=workspace.views[id];if(!r||!current)return;
  const changed=(a,b)=>a.length!==b.length||a.some(key=>!b.includes(key));
  if(changed(current.teamFilters,teams)||changed(current.slotFilters,slots)||
     !!current.teamFiltersNone!==!!none.teamFilters||!!current.slotFiltersNone!==!!none.slotFilters)retainedRows.delete(id);
  current.allTeamsSelected=none.allTeamsSelected===true;current.teamFilters=teams;current.slotFilters=slots;current.teamFiltersNone=none.teamFilters===true;current.slotFiltersNone=none.slotFilters===true;workspaceSaveDeferred=false;
  const expanded=new Set(current.collapsed);
  if(slots.length)for(const task of r.tasks)if(task.works.some(w=>slots.includes(w.slotId)))expanded.delete(task.id);
  current.collapsed=[...expanded];if(id===workspace.activeId)collapsed=expanded;
  renderTaskRows();
}
function filterForm(){
  if(busy())return;
  const r=roadmap(),view=workspace.views[r.id];
  const used=new Set([...view.teamFilters,...r.tasks.map(taskTeamFilterKey)]);
  const teams=[{key:'',name:'Без команды'},...filterTeamChoices(r,teamIndex())].filter(t=>used.has(t.key));
  const draft=cascadeDraft(r,view,teams);
  const group=(id,title,all)=>`<fieldset class="filter-group" id="${id}"><legend>${title}</legend><div class="filter-group-header"><span></span><button type="button" data-choice="all">${all}</button><button type="button" data-choice="none">Снять всё</button></div><div class="filter-options"></div></fieldset>`;
  dialog('Фильтры задач',group('filter-teams','Команды','Все команды')+group('filter-slots','Компетенции','Все компетенции'),
    ()=>{const v=draft.value();applyFilters(r.id,v.teams,v.slots,v);},
    '<button type="button" id="reset-filters">Сбросить</button>');
  $('#editor').classList.add('filter-popover');
  function paint(team,rebuild){
    const box=$(team?'#filter-teams':'#filter-slots'),items=team?teams:draft.choices;
    const list=box.querySelector('.filter-options'),head=box.querySelector('.filter-group-header');
    
    head.hidden=!items.length;
    if(rebuild)list.innerHTML=items.length?items.map((item,i)=>`<label><input type="checkbox" data-index="${i}">${esc(item.name)}</label>`).join(''):'<span class="form-note">'+(team?'В плане пока нет задач':'Сначала выберите команду')+'</span>';
    let count=0;
    for(const field of list.querySelectorAll('input')){
      field.checked=draft.checked(team,Number(field.dataset.index));
      if(field.checked)count++;
    }
    head.querySelector('span').textContent=`${count} из ${items.length}`;
    const change=(action,field)=>changeFilter(team,action,Number(field.dataset.index),field.checked);
    list.onchange=e=>change('toggle',e.target);
    for(const b of head.querySelectorAll('button'))b.onclick=()=>change(b.dataset.choice,b);
  }
  function changeFilter(team,...args){
    const slots=$('#filter-slots');
    const before=slots.getBoundingClientRect().height;
    motion.stop('filter-height');
    draft.change(team,...args);
    paint(team,false);
    if(team){
      paint(false,true);
      const after=slots.getBoundingClientRect().height;
      if(before!==after)motion.play('filter-height',slots,[{height:before+'px'},{height:after+'px'}],150);
      motion.play('filter-options',slots,[{opacity:.7},{opacity:1}],120);
    }
    requestAnimationFrame(syncWorkspace);
  }
  $('#reset-filters').onclick=()=>changeFilter(true,'reset');
  paint(true,true);paint(false,true);requestAnimationFrame(syncWorkspace);
}
function taskTeamOptions(project,task,catalog){
  const current=task&&projectTeamForTask(project,task);
  const catalogIds=new Map(catalog.map(team=>[team.id,team.name]));
  const available=(project.projectTeams??[]).filter(team=>team===current||catalogIds.has(team.catalogTeamId));
  const accepted=available.map(team=>({
    value:'project:'+team.id,team,label:catalogIds.get(team.catalogTeamId)??team.name
  }));

  const acceptedCatalogIds=new Set(available.map(team=>team.catalogTeamId));
  const picks=catalog.filter(team=>!acceptedCatalogIds.has(team.id)).map(team=>({
    value:'catalog:'+team.id,team,fromCatalog:true,label:team.name
  }));
  return [...accepted,...picks];
}
function taskForm(t,repeatDefaults,archiveId){
  const r=roadmap(),editing=Boolean(t);
  const archived=archiveId?r.backlog?.find(item=>item.id===archiveId):null;
  if(archiveId&&!archived)return;
  if(archived)t=structuredClone(archived);
  let estimate=t?.estimate??null,editingEstimate=false,addAnother=false;
  const options=taskTeamOptions(r,archived?{...t,works:[]}:t,state.teams??[]),current=t?.projectTeamId?'project:'+t.projectTeamId:repeatDefaults?.teamChoice??(t?'manual':'');
  const allowManual=Boolean(archived)||!t?.projectTeamId||!t.works.length;
  const choice=
    `<label class="field">Команда<select name="team-choice" data-placeholder="Выбрать команду">
      ${options.map(option=>`<option value="${esc(option.value)}" ${option.value===current?'selected':''}>${esc(option.label)}</option>`).join('')}
      ${allowManual?'<option value="manual" '+(current==='manual'?'selected':'')+'>Ввести вручную…</option>':''}</select></label>`;
  const manualField=`<div id="manual-team-field" ${current==='manual'?'data-open':'inert'}><div>${teamField(t?.team??repeatDefaults?.manualTeam??'')}</div></div>`;
  const taskLabel=(task,index)=>task.name+' · '+(taskTeamName(r,task)||'Без команды')+' · '+(index+1);
  const search=!editing&&!archived&&r.backlog?.length;
  const titleField=search?`<label class="field">Название задачи<input name="name" required maxlength="200" list="archive-names" autocomplete="off" aria-description="Поиск по бэклогу этого проекта"></label>
    <datalist id="archive-names">${r.backlog.map((item,index)=>`<option value="${esc(item.name)}" label="${esc(taskLabel(item,index))}" data-archive-id="${esc(item.id)}"></option>`).join('')}</datalist>`:input('Название задачи','name',t?.name);
  const afterField=predecessorField(r,t?.id,t?.afterTaskId);
  const fields='<div class="task-fields">'+titleField+
    '<div class="task-team-priority">'+choice+
    '<label class="field">Приоритет<select name="priority">'+[['low','Низкий'],['medium','Средний'],['high','Высокий']].map(([value,label])=>
      '<option value="'+value+'" '+((t?.priority??'medium')===value?'selected':'')+'>'+label+'</option>').join('')+'</select></label>'+
    '</div>'+manualField+(editing?`<label class="roadmap-calendar-toggle"><input type="checkbox" name="completed" ${t.completed?'checked':''}>Задача выполнена</label>`:'')+'<h3>Ручные границы задачи</h3>'+datePair(t?.start??'',t?.end??'',['Начало','Конец'],['start','end'],false)+
    afterField+(archived?.works.length?'<div id="archive-work-review" aria-live="polite"></div>':'')+
    '<div class="task-detail-grid">'+paletteField(t?.color??repeatDefaults?.color)+
    singleDate('Дата релиза в прод','release',t?.release||'',false)+`</div>
    <fieldset class="task-planning-processes"><legend>Процессы задачи</legend>
      <label><input type="checkbox" name="planning-process" value="integration-testing" ${t?.planningProcesses?.includes('integration-testing')?'checked':''}>Интеграционное тестирование</label>
      <label><input type="checkbox" name="planning-process" value="load-testing" ${t?.planningProcesses?.includes('load-testing')?'checked':''}>Нагрузочное тестирование</label>
    </fieldset><div id="task-estimate"></div></div>`;
  let missingIds=[];
  dialog(editing?'Задача':'Новая задача',fields,f=>{
    const {start,end}=editedEndRange(r,f.get('start')||null,f.get('end')||null,t?.end);
    let nextEstimate=estimate;
    if(editingEstimate){
      const a=f.get('estimateStart'),b=f.get('estimateEnd');
      if(Boolean(a)!==Boolean(b))throw Error('Для оценки заполните обе даты или очистите обе');
      nextEstimate=a?range(a,b):null;
    }
    const name=f.get('name').trim();
    if(!name)throw Error('Введите название');
    const color=f.get('color')||t?.color||repeatDefaults?.color||PASTELS[r.tasks.length%PASTELS.length];
    const selected=f.get('team-choice')??current,option=options.find(item=>item.value===selected);
    if(!option&&((selected!==''&&selected!=='manual')||!allowManual))throw Error('Выберите команду задачи');
    const previousTeam=editing?t.projectTeamId:undefined;
    const previousName=editing?t.team:undefined;
    let createdTask,addedPin=false;
    const applied=mutate(()=>{
      const team=option?.fromCatalog?selectProjectTeam(r,option.team,uid):option?.team;
      const manualName=selected==='manual'?(f.get('team')??''):'';
      const values={name,team:team?.name??(t&&!t.projectTeamId&&manualName===t.team?t.team:rememberTeam(r,manualName)),start,end,
        color,release:f.get('release')||null,estimate:nextEstimate};
      const task=t??{id:uid(),works:[]};
      Object.assign(task,values);
      if(editing){
        if(f.has('completed'))task.completed=true;
        else delete task.completed;
      }
      const priority=f.get('priority');
      if(priority&&priority!=='medium')task.priority=priority;else delete task.priority;
      if(team)task.projectTeamId=team.id;
      else delete task.projectTeamId;
      setTaskPlanningProcesses(r,task,f.getAll('planning-process'),uid);
      if(editing&&previousTeam!==task.projectTeamId&&task.works.length){
        const assigned=archiveWorkAssignments(r,{...task,projectTeamId:previousTeam},task);
        const missing=assigned.find(item=>!item.slotId);
        if(missing)throw Error('Для работы «'+missing.work.name+'» в новой команде нет подходящей позиции. Состав задачи не изменён.');
        for(const {work,slotId} of assigned)work.slotId=slotId;
      }
      const after=f.get('afterTask');
      if(after)task.afterTaskId=after;else delete task.afterTaskId;
      if(archived)restorePlanTask(r,archiveId,task,f.has('omit-incompatible')?missingIds:[]);
      else if(!editing)r.tasks.push(task);
      createdTask=task;
      if(editing&&(previousTeam!==task.projectTeamId||(!previousTeam&&previousName!==task.team))){
        const view=workspace.views[r.id];
        if(view?.teamFilters.length||view?.slotFilters.length){
          const pins=retainedRows.get(r.id)??new Set();
          addedPin=!pins.has(task.id);
          retainedRows.set(r.id,pins.add(task.id));
        }
      }
    },null,r);
    if(!applied&&addedPin)retainedRows.get(r.id).delete(t.id);
    if(applied&&!editing&&addAnother){
      taskForm(null,{teamChoice:createdTask.projectTeamId?'project:'+createdTask.projectTeamId:selected,manualTeam:createdTask.team,color:createdTask.color});
      $('#editor [name="name"]').focus({preventScroll:true});
      return false;
    }
  },editing?`<button type="button" class="work-delete-action" id="archive-task">Удалить задачу…</button>
    <dialog id="archive-confirm" aria-labelledby="archive-question"><h3 id="archive-question">Удалить задачу «${esc(t?.name)}»?</h3>
    <p>Задача и её работы перейдут в бэклог проекта «${esc(r.name)}». Вернуть задачу можно через «＋ Задача».</p>
    <div class="work-delete-choices"><button type="button" data-keep>Отмена</button><button type="button" class="work-delete-action" data-archive>В бэклог</button></div></dialog>`:'<button type="button" id="add-create-another">Добавить и создать ещё</button>');
  if(editing){
    const confirm=$('#archive-confirm'),trigger=$('#archive-task');
    trigger.onclick=()=>{confirm.showModal();confirm.querySelector('[data-keep]').focus({preventScroll:true});};
    const keep=()=>{confirm.close();trigger.focus({preventScroll:true});};
    confirm.oncancel=e=>{e.preventDefault();e.stopPropagation();keep();};
    confirm.querySelector('[data-keep]').onclick=keep;
    confirm.querySelector('[data-archive]').onclick=()=>{
      if(confirm.open&&workspace.activeId===r.id&&r.tasks.includes(t)&&mutate(()=>archivePlanTask(r,t),null,r)){
        confirm.close();$('#editor').close();
      }
    };
  }
  if(search)$('#editor [name="name"]').addEventListener('rmx-archive-choice',e=>{
    taskForm(null,repeatDefaults,e.detail);$('#editor [name="name"]').focus({preventScroll:true});
  });
  if(!editing)$('#add-create-another').onclick=()=>{addAnother=true;try{$('#editor form').requestSubmit();}finally{addAnother=false;}};
  const teamChoice=$('#editor [name="team-choice"]');
  if(teamChoice&&current==='')teamChoice.selectedIndex=-1;
  if(teamChoice)teamChoice.onchange=()=>{
    const field=$('#manual-team-field'),open=teamChoice.value==='manual';
    field.inert=!open;field.toggleAttribute('data-open',open);
  };
  if(archived?.works.length){
    const form=$('#editor form'),review=$('#archive-work-review'),labels=slotLabels(r);
    const refresh=()=>{
      const option=options.find(item=>item.value===teamChoice.value);
      const preview={...r,projectTeams:structuredClone(r.projectTeams??[]),slots:[...r.slots]};
      const team=option?.fromCatalog?selectProjectTeam(preview,option.team,uid):option?.team;
      const draft={...archived,projectTeamId:team?.id,planningProcesses:new FormData(form).getAll('planning-process')};
      const missing=archiveWorkAssignments(preview,archived,draft).filter(item=>!item.slotId);
      missingIds=missing.map(({work})=>work.id);
      review.innerHTML=missing.length?`<p>В выбранной команде нет подходящих позиций:</p><ul>${missing.map(({work})=>'<li>'+esc(work.name)+' · '+esc(labels.get(work.slotId))+'</li>').join('')}</ul>
        <label><input type="checkbox" name="omit-incompatible"> Вернуть задачу без перечисленных работ</label>`:
        '<p>Все работы вернутся на совместимые позиции.</p>';
    };
    form.addEventListener('change',e=>{if(['team-choice','planning-process'].includes(e.target.name))refresh();});
    refresh();
  }
  const panel=$('#task-estimate');
  const estimateButton=(action,label,icon)=>
    `<button type="button" class="period-icon" data-estimate-action="${action}" aria-label="${label}" title="${label}">${icon}</button>`;
  function paintEstimate(moveFocus=false){
    const previousHeight=moveFocus?panel.getBoundingClientRect().height:0;
    if(moveFocus)motion.stop('estimate-height');
    panel.innerHTML=editingEstimate?
      `<h3 class="estimate-editor-title">Оценка калькулятора</h3><div class="task-estimate-editor">${datePair(estimate?.start||'',estimate?.end||'',['С','По'],['estimateStart','estimateEnd'],false,true)}
      ${estimateButton('cancel','Отменить редактирование оценки',crossIcon)}</div>`:
      estimate?`<div class="task-estimate-summary"><div class="task-estimate-text"><span>Оценка калькулятора</span><strong>${periodDate(estimate.start)} — ${periodDate(estimate.end)}</strong></div>
      ${estimateButton('edit','Изменить оценку',editIcon)}
      ${estimateButton('remove','Удалить оценку',crossIcon)}</div>`:
      '<button type="button" data-estimate-action="add">＋ Добавить оценку калькулятора</button>';
    if(moveFocus){
      const nextHeight=panel.getBoundingClientRect().height;
      if(previousHeight!==nextHeight)motion.play('estimate-height',panel,[{height:previousHeight+'px'},{height:nextHeight+'px'}],160);
      const control=panel.querySelector(editingEstimate?'input':'button');
      control.focus({preventScroll:true});
      const body=panel.closest?.('.dialog-body');
      if(body&&editingEstimate){
        const bottom=panel.getBoundingClientRect().top+nextHeight;
        const overflow=bottom-body.getBoundingClientRect().bottom+8;
        if(overflow>0)body.scrollBy({top:overflow,behavior:motionPreference.matches||document.documentElement.classList.contains('reduce-motion')?'instant':'smooth'});
      }
      requestAnimationFrame(syncWorkspace);
    }
  }
  panel.onclick=event=>{
    const action=event.target.closest('[data-estimate-action]')?.dataset.estimateAction;
    if(!action)return;
    if(action==='remove')estimate=null;
    editingEstimate=action==='add'||action==='edit';
    $('#form-error').textContent='';
    paintEstimate(true);
  };
  paintEstimate();
}
function resourceWarning(r,t,work){
  const hit=firstResourceConflict(r,t,work);
  if(!hit)return '';
  const dates=hit.start===hit.end?periodDate(hit.start):periodDate(hit.start)+' — '+periodDate(hit.end);
  return 'Пересечение загрузки: «'+hit.taskName+'», '+dates+'.';
}
function captureWorkRows(taskId){
  const selector='[data-work-row][data-group="'+CSS.escape(taskId)+'"]';
  const rows=()=>Array.from(document.querySelectorAll(selector));
  const key=row=>(row.classList.contains('chart-row')?'chart:':'list:')+row.dataset.workRow;
  const first=rows();
  const top=row=>row.getBoundingClientRect().top-row.parentElement.getBoundingClientRect().top;
  const before=new Map(first.map(row=>[key(row),top(row)]));
  return ()=>{
    const last=rows();
    if(last.length===first.length&&last.every((row,index)=>key(row)===key(first[index])))return;
    for(const row of last){
      const id=key(row),delta=before.get(id)-top(row);
      if(delta)motion.play('work-position:'+id,row,[{transform:'translateY('+delta+'px)'},{transform:'translateY(0)'}],220);
    }
  };
}
function predecessorField(project,ownerId,selected){
  const choices=predecessorChoices(project,ownerId);
  return `<label class="field">После задачи<select name="afterTask"><option value="">Нет зависимости</option>
    ${choices.map((task,index)=>`<option value="${esc(task.id)}" ${task.id===selected?'selected':''}>${esc(task.name+' · '+(taskTeamName(project,task)||'Без команды')+' · '+(index+1))}</option>`).join('')}</select></label>`;
}
function workForm(t,w) {
  if(!t)return;
  const r=roadmap(),team=projectTeamForTask(r,t);
  const catalog=team&&state.teams?.find(entry=>entry.id===team.catalogTeamId);
  const updated=previewProjectTeamComposition(r,team,catalog,uid);
  const planning=updated?.project??r;
  const labels=slotLabels(planning),legacy=!!w&&w.scheduleMode!=='working',customSlotId=uid();
  const slots=teamWorkSlots(planning,t,w),allowsOther=!t.projectTeamId;
  if(!slots.length&&!allowsOther){notify('Добавьте позиции в составе команды, чтобы запланировать работу.');return;}
  let working=!legacy;
  dialog(w?'Работа':'Добавить работу',input('Название работы','name',w?.name)+`
    <label class="field">Компетенция / слот<select name="slotId">${slots.map(s=>`<option value="${esc(s.id)}" ${w?.slotId===s.id?'selected':''}>${esc(labels.get(s.id))}</option>`).join('')}${allowsOther?'<option value="__other">Иное…</option>':''}</select></label>
    <div id="other-competence" hidden>${input('Название компетенции','customSlot','','text',false)}</div>
    ${legacy?`<div id="fixed-fields"><h3>Сохранённый график</h3>${datePair(w.start??'',w.end??'',['Начало','Конец'],['start','end'],false)}</div><button type="button" id="set-working">Задать длительность</button>`:''}
    <div id="working-fields"><div class="form-grid work-date-duration">${singleDate('Начало','requestedStart',w?.scheduleMode==='working'?w.requestedStart:w?.start||t.start||r.anchor)}
    <label class="field">Длительность, раб. дн.<input name="durationDays" type="number" min="1" max="1827" step="1" required value="${w?.scheduleMode==='working'?w.durationDays:legacy?'':5}"></label></div></div>
    ${predecessorField(r,t.id,w?.afterTaskId)}
    <div class="work-calculation" role="status"><p id="work-preview"></p><p id="work-conflict" hidden></p></div>`,f=>{
      const name=f.get('name').trim();if(!name)throw Error('Введите название');const values=readWork(f,name);
      const warning=resourceWarning(planning,t,{...values,id:w?.id});
      const animateRows=w&&values.start!==w.start?captureWorkRows(t.id):null;
      const applied=mutate(()=>{
        if(updated){
          team.positions=updated.team.positions;
          r.slots.push(...updated.slots);
        }
        if(f.get('slotId')==='__other')r.slots.push({id:customSlotId,name:f.get('customSlot').trim(),unavailable:[]});
        const work=w?Object.assign(w,values):createWorkingWork(r,values,taskTeamScope(t));
        const after=f.get('afterTask');
        if(after)work.afterTaskId=after;else delete work.afterTaskId;
        if(!w)t.works.push(work);
      },null,r);
      if(applied&&warning)notify(warning);
      if(applied&&animateRows){
        const board=$('.board-scroll');
        return ()=>requestAnimationFrame(()=>{
          if(board.isConnected&&!$('#editor').open)animateRows();
        });
      }
  },w?`<button type="button" class="work-delete-action" id="delete-work">Удалить работу…</button>
    <dialog id="delete-work-confirm" aria-labelledby="delete-work-question">
      <h3 id="delete-work-question">Удалить работу «${esc(w.name)}»?</h3>
      <div class="work-delete-choices"><button type="button" data-keep-work>Отмена</button>
      <button type="button" class="work-delete-action" data-confirm-delete>Удалить работу</button></div>
    </dialog>`:'');
  if(w){
    const confirm=$('#delete-work-confirm'),trigger=$('#delete-work');
    trigger.onclick=()=>{
      confirm.showModal();
      confirm.querySelector('[data-keep-work]').focus({preventScroll:true});
      motion.play('delete-work-confirm',confirm,[{opacity:.6},{opacity:1}],110);
    };
    const keep=()=>{confirm.close();trigger.focus({preventScroll:true});};
    confirm.oncancel=event=>{event.preventDefault();event.stopPropagation();keep();};
    confirm.querySelector('[data-keep-work]').onclick=keep;
    confirm.querySelector('[data-confirm-delete]').onclick=()=>{
      const index=t.works.findIndex(item=>item.id===w.id);
      if(!confirm.open||workspace.activeId!==r.id||!r.tasks.includes(t)||index<0)return;
      const animate=captureWorkRows(t.id);
      if(mutate(()=>t.works.splice(index,1))){
        confirm.close();$('#editor').close();
        const board=$('.board-scroll');
        requestAnimationFrame(()=>{if(board.isConnected&&!$('#editor').open)animate();});
      }
    };
  }
  function readWork(f,name){
    const other=f.get('slotId')==='__other',slotId=other?customSlotId:f.get('slotId');if(other?!allowsOther:!slots.some(slot=>slot.id===slotId))throw Error('Выберите доступную позицию');if(other&&!f.get('customSlot')?.trim())throw Error('Введите название компетенции');
    if(!working)return {name,slotId,scheduleMode:'fixed',...editedWorkRange(r,f.get('start')||null,f.get('end')||null,w)};
    const requested=f.get('requestedStart');
    const requestedStart=requested===w?.requestedStart?requested:calendarWorkday(r,requested);
    const candidate={name,slotId,scheduleMode:'working',requestedStart,durationDays:Number(f.get('durationDays'))};
    const actual=scheduleWork(other?{...r,slots:[...r.slots,{id:customSlotId,name:f.get('customSlot').trim(),unavailable:[]}]}:planning,candidate,taskTeamScope(t));return {...candidate,start:actual.start,end:actual.end};
  }
  function preview(){
    const form=$('#editor form');$('#other-competence').hidden=form.elements.slotId.value!=='__other';form.elements.customSlot.required=!$('#other-competence').hidden;
    if($('#fixed-fields')){$('#fixed-fields').hidden=working;for(const field of $('#fixed-fields').querySelectorAll('input'))field.disabled=working;}
    $('#working-fields').hidden=!working;for(const field of $('#working-fields').querySelectorAll('input'))field.disabled=!working;
    try{const value=readWork(dateFormData(form),form.elements.name.value);const summary=working?`По графику: ${boundsLabel(value)} · ${value.durationDays} раб. дн.${calendarSpanLabel(r,value.requestedStart,value.end)}`:boundsLabel(value)+' · сохранённые даты';$('#work-preview').textContent=summary;const warning=resourceWarning(planning,t,{...value,id:w?.id});$('#work-conflict').textContent=warning;$('#work-conflict').hidden=!warning;}
    catch(error){$('#work-preview').textContent=error.message;$('#work-conflict').textContent='';$('#work-conflict').hidden=true;}
  }
  if($('#set-working'))$('#set-working').onclick=()=>{working=!working;$('#set-working').textContent=working?'Отменить задание длительности':'Задать длительность';if(working){const fields=$('#editor form').elements;fields.requestedStart.value=periodDate(pickerDate(fields.start.value)||w.start||r.anchor);fields.durationDays.value='';}preview();};
  $('#editor form').addEventListener('input',preview);$('#editor form').addEventListener('change',preview);preview();
}
function availabilityTeam(r,u){return u.projectTeamId?r.projectTeams.find(team=>team.id===u.projectTeamId).name:!Object.hasOwn(u,'teamKey')?'Все команды':u.teamKey===''?'Без команды':teamChoices(r).find(t=>t.key===u.teamKey)?.name||u.teamKey;}
function calendarForm(draft=createCalendarDraft(roadmap())) {
  const r=roadmap(),labels=slotLabels(r),groups=new Map();
  for(const slot of draft.slots)for(const [index,u] of slot.unavailable.entries()){
    const key=u.projectTeamId?'@TEAM:'+u.projectTeamId:Object.hasOwn(u,'teamKey')?JSON.stringify(u.teamKey):'__global';
    if(!groups.has(key))groups.set(key,{label:availabilityTeam(r,u),global:key==='__global',slots:new Map()});
    const group=groups.get(key);if(!group.slots.has(slot.id))group.slots.set(slot.id,[]);group.slots.get(slot.id).push({u,index});
  }
  const body=[...groups.values()].sort((a,b)=>Number(b.global)-Number(a.global)||a.label.localeCompare(b.label,'ru')).map(group=>`<section class="availability-group ${group.global?'legacy-availability':''}"><h3>${esc(group.label)}${group.global?' <small>Общие периоды</small>':''}</h3>${[...group.slots].map(([slotId,items])=>`<div class="availability-slot"><strong>${esc(labels.get(slotId))}</strong>${items.sort((a,b)=>a.u.start.localeCompare(b.u.start)).map(({u,index})=>`<div class="availability-period"><span>${short(u.start)}.${u.start.slice(0,4)} — ${short(u.end)}.${u.end.slice(0,4)}</span><button type="button" data-remove-unavailable="${slotId}" data-index="${index}" aria-label="Убрать недоступность ${esc(group.label)} ${esc(labels.get(slotId))} ${u.start} — ${u.end}" title="Убрать период">×</button></div>`).join('')}</div>`).join('')}</section>`).join('')||'<p class="availability-empty">Недоступности пока нет</p>';
  dialog('Все недоступности',`<div class="all-availability">${body}</div>`,()=>{
    const candidate=applyCalendarDraft(r,draft);
    if(JSON.stringify(candidate.slots)!==JSON.stringify(r.slots))mutate(()=>{r.calendar=candidate.calendar;r.slots=candidate.slots;});
  });
  $('#editor button[type="submit"]').textContent='Готово';
  for(const button of $('#editor').querySelectorAll('[data-remove-unavailable]'))button.onclick=()=>{draft.slots.find(s=>s.id===button.dataset.removeUnavailable).unavailable.splice(Number(button.dataset.index),1);calendarForm(draft);};
}
function periodDate(value){return value?`${value.slice(8)}.${value.slice(5,7)}.${value.slice(0,4)}`:'';}
function readPeriodDate(value){
  const text=value.trim(),match=/^(\d{1,2})\.(\d{1,2})\.(\d{4})$/.exec(text);
  const iso=match?`${match[3]}-${match[2].padStart(2,'0')}-${match[1].padStart(2,'0')}`:text;
  if(!/^\d{4}-\d{2}-\d{2}$/.test(iso))throw Error('Введите дату в формате ДД.ММ.ГГГГ');
  day(iso);return iso;
}
function selectCalendarDate(values,d){
  if(values.length===1)values[0]=d;
  else if(Boolean(values[0])!==Boolean(values[1])){
    const other=values[0]||values[1];
    [values[0],values[1]]=d<other?[d,other]:[other,d];
  }else{
    values[0]=d;values[1]='';
  }
}
function canApplyCalendar(values,required,paired){
  if(values.some((value,index)=>required[index]&&!value))return false;
  if(values.length===1)return true;
  const [start,end]=values;
  if(paired&&Boolean(start)!==Boolean(end))return false;
  return !start||!end||start<=end;
}
const freshCalendar={calendar:{base:federalBase(),exceptions:[]},slots:[]};
const calendarIcon='<svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true"><rect x="3" y="4.5" width="14" height="12" rx="2"/><path d="M6 2.5v4m8-4v4M3 8.5h14"/></svg>';
const editIcon='<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M21.2 8.7 8.5 21.4 3 22l.6-5.5L16.3 3.8a2 2 0 0 1 2.8 0l2.1 2.1a2 2 0 0 1 0 2.8ZM14.5 5.5l5 5"/></svg>';
const crossIcon='<svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true"><path d="m6 6 8 8m0-8-8 8"/></svg>';
function dateTextInput(name,value,required){
  const display=/^\d{4}-\d{2}-\d{2}$/.test(value)?periodDate(value):value;
  return `<input name="${name}" type="text" data-date-input value="${esc(display)}" placeholder="дд.мм.гггг" maxlength="10" autocomplete="off" spellcheck="false" ${required?'required':''}>`;
}
function datePickerButton(names,label,paired=false){
  return `<button type="button" class="period-icon date-select-button" data-date-picker="${names}" ${paired?'data-paired':''} aria-label="${esc(label)}" title="${esc(label)}" aria-haspopup="dialog" aria-expanded="false">${calendarIcon}</button>`;
}
function dateFormData(form){
  const fields=new FormData(form);
  for(const input of form.querySelectorAll('[data-date-input]:enabled')){
    const text=input.value.trim();
    if(!text&&input.required)throw Error('Укажите дату');
    fields.set(input.name,text?readPeriodDate(text):'');
  }
  return fields;
}
function pickerDate(value){
  try{return readPeriodDate(value);}catch{return '';}
}
function bindDateFields(form,calendar){
  form.addEventListener('click',event=>{
    const opener=event.target.closest('[data-date-picker]');
    if(!opener)return;
    const fields=opener.dataset.datePicker.split(' ').map(name=>form.elements.namedItem(name));
    if(fields.some(field=>!field||field.disabled))return;
    const paired=opener.hasAttribute('data-paired');
    openDatePicker({opener,calendar,values:fields.map(field=>pickerDate(field.value)),
      required:fields.map(field=>field.required),paired,action:paired?'Сохранить':'Применить',
      apply:values=>{
        const changed=fields.filter((field,index)=>{
          const value=periodDate(values[index]),changed=field.value!==value;
          field.value=value;return changed;
        });
        for(const field of changed){
          field.dispatchEvent(new Event('input',{bubbles:true}));
          field.dispatchEvent(new Event('change',{bubbles:true}));
        }
      }});
  });
}
function tabWithin(event,container,focus){
  if(event.key!=='Tab')return;
  const controls=[...container.querySelectorAll('button,input,select,textarea')].filter(el=>!el.disabled&&el.tabIndex>=0&&el.getClientRects().length);
  if(!controls.length)return;
  const current=controls.indexOf(document.activeElement),next=event.shiftKey?(current<=0?controls.length-1:current-1):(current<0||current===controls.length-1?0:current+1);
  event.preventDefault();event.stopPropagation();focus(controls[next]);
}
function openDatePicker({opener,calendar=roadmap(),values,required,paired=false,anchor,action='Применить',apply}){
  if(closeDatePopup)return;
  const single=values.length===1,picker=document.createElement('dialog');
  picker.id='date-picker';picker.className='period-picker';picker.tabIndex=-1;
  picker.setAttribute('aria-label',single?'Календарь даты':'Календарь периода');
  picker.innerHTML=`<div class="range-calendar"></div><div class="picker-range">${values.map((_,index)=>
    `<span class="picker-endpoint"><span data-picker-value="${index}" aria-live="polite"></span>${required[index]?'':`<button type="button" data-picker-clear="${index}" aria-label="${single?'Очистить дату':index?'Очистить конец периода':'Очистить начало периода'}" title="Очистить дату">×</button>`}</span>`).join('')}</div>
    <div class="picker-error" role="alert"></div><div class="picker-actions"><button type="button" data-picker-cancel>Отмена</button><button type="button" class="primary" data-picker-save>${action}</button></div>`;
  const host=picker.querySelector('.range-calendar'),saveButton=picker.querySelector('[data-picker-save]');
  const place=()=>{
    const a=opener.getBoundingClientRect(),b=picker.getBoundingClientRect();
    picker.style.left=Math.max(8,Math.min(a.right-b.width,innerWidth-b.width-8))+'px';
    const below=a.bottom+6,top=below+b.height<=innerHeight-8?below:a.top-b.height-6;
    picker.style.top=Math.max(8,Math.min(top,innerHeight-b.height-8))+'px';
  };
  closeDatePopup=(restore=true,target=opener)=>{
    closeDatePopup=null;
    motion.stop('calendar-month');
    window.removeEventListener('resize',place);
    opener.setAttribute('aria-expanded','false');
    picker.close();picker.remove();
    if(restore&&$('#editor').open&&target?.isConnected)target.focus({preventScroll:true});
  };
  const update=()=>{
    for(const [index,value]of values.entries()){
      picker.querySelector(`[data-picker-value="${index}"]`).textContent=
        (single?'':index?'По ':'С ')+(periodDate(value)||'—');
      const clear=picker.querySelector(`[data-picker-clear="${index}"]`);
      if(clear)clear.disabled=!value;
    }
    saveButton.disabled=!canApplyCalendar(values,required,paired);
    picker.querySelector('.picker-error').textContent='';
    if(picker.open)place();
  };
  const initial=values.find(Boolean)||anchor||calendar?.anchor||new Date().toISOString().slice(0,10);
  const repaint=rangeCalendar(initial,host,values,calendar??freshCalendar,update);
  for(const button of picker.querySelectorAll('[data-picker-clear]')){
    button.onclick=()=>{
      values[Number(button.dataset.pickerClear)]='';repaint();
      (saveButton.disabled?host.querySelector('[data-date][tabindex="0"]'):saveButton).focus();
    };
  }
  picker.querySelector('[data-picker-cancel]').onclick=()=>closeDatePopup();
  saveButton.onclick=()=>{
    try{const target=apply(values);closeDatePopup(true,target||opener);}
    catch(error){picker.querySelector('.picker-error').textContent=error.message;place();}
  };
  picker.addEventListener('cancel',event=>{event.preventDefault();event.stopPropagation();closeDatePopup();});
  picker.addEventListener('keydown',event=>{
    if(event.key==='Escape'){event.preventDefault();event.stopPropagation();closeDatePopup();return;}
    tabWithin(event,picker,control=>control.focus());
  });
  picker.addEventListener('click',event=>{
    if(event.target!==picker)return;
    const b=picker.getBoundingClientRect();
    if(event.clientX<b.left||event.clientX>b.right||event.clientY<b.top||event.clientY>b.bottom)closeDatePopup();
  });
  document.body.append(picker);opener.setAttribute('aria-expanded','true');
  picker.showModal();place();picker.focus({preventScroll:true});window.addEventListener('resize',place);
}
function workAvailabilityForm(task,work){
  const r=roadmap();if(!task||!work)return;
  const draft=createCalendarDraft(r),slot=draft.slots.find(s=>s.id===work.slotId);
  const scopeFields=task.projectTeamId?{projectTeamId:task.projectTeamId}:{teamKey:textKey(task.team)};
  const [scopeField]=Object.keys(scopeFields);
  const owns=u=>Object.hasOwn(u,scopeField)&&u[scopeField]===scopeFields[scopeField];
  const scope=`${taskTeamName(r,task)||'Без команды'} · ${slotLabels(r).get(work.slotId)}`;
  let editing=null;
  const checkIcon='<svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true"><path d="m4 10 4 4 8-8"/></svg>';
  function focusInside(element){
    if(!element)return;element.focus({preventScroll:true});
    const body=$('#editor .dialog-body');if(!body.contains(element))return;
    const a=element.getBoundingClientRect(),b=body.getBoundingClientRect();
    if(a.bottom>b.bottom)body.scrollTop+=a.bottom-b.bottom;else if(a.top<b.top)body.scrollTop-=b.top-a.top;
  }
  function captureEditing(){if(editing){const form=$('#editor form');for(const [name,key]of [['offStart','start'],['offEnd','end']])if(form.elements[name])editing[key]=form.elements[name].value;}}
  function dates(){
    captureEditing();if(!editing?.start.trim()||!editing?.end.trim())throw Error('Укажите обе даты периода');
    return range(readPeriodDate(editing.start),readPeriodDate(editing.end));
  }
  function stage(values=dates()){
    const index=editing.index,old=index===null?null:slot.unavailable[index];
    if(!(old&&old.start===values.start&&old.end===values.end)&&slot.unavailable.some((u,i)=>i!==index&&owns(u)&&u.start===values.start&&u.end===values.end))throw Error('Такой период уже внесён');
    if(index===null)slot.unavailable.push({...values,...scopeFields});else slot.unavailable[index]={...old,...values};
    editing=null;
  }
  function editorHTML(){return `<div class="period-editor" tabindex="-1" aria-label="Даты периода"><label>С ${dateTextInput('offStart',editing.start,false)}</label><label>По ${dateTextInput('offEnd',editing.end,false)}</label><button type="button" class="period-icon" data-confirm-period title="Подтвердить период" aria-label="Подтвердить период">${checkIcon}</button><button type="button" class="period-icon" data-open-picker title="Выбрать период в календаре" aria-label="Выбрать период в календаре" aria-haspopup="dialog" aria-expanded="false">${calendarIcon}</button></div>`;}
  function paint(){
    const rows=slot.unavailable.map((u,index)=>({u,index})).filter(({u})=>owns(u)).sort((a,b)=>a.u.start.localeCompare(b.u.start));
    $('#period-rows').innerHTML=rows.map(({u,index})=>editing?.index===index?editorHTML():`<div class="period-row" data-period-index="${index}"><span>${periodDate(u.start)} — ${periodDate(u.end)}</span><button type="button" class="period-icon" data-edit-period="${index}" ${editing?'disabled':''} title="Изменить период" aria-label="Изменить период ${u.start} — ${u.end}">${editIcon}</button><button type="button" class="period-icon period-remove" data-delete-period="${index}" ${editing?'disabled':''} title="Удалить период" aria-label="Удалить период ${u.start} — ${u.end}">×</button></div>`).join('');
    $('#period-composer').innerHTML=editing?.index===null?editorHTML():`<button type="button" class="add-period" data-add-period ${editing?'disabled':''}>＋ Добавить период</button>`;
    $('#form-error').textContent='';
    for(const button of $('#editor').querySelectorAll('[data-edit-period]'))button.onclick=()=>{const index=Number(button.dataset.editPeriod),u=slot.unavailable[index];editing={index,start:periodDate(u.start),end:periodDate(u.end)};paint();focusInside($('.period-editor'));};
    for(const button of $('#editor').querySelectorAll('[data-delete-period]'))button.onclick=()=>{slot.unavailable.splice(Number(button.dataset.deletePeriod),1);paint();focusInside($('#editor [data-add-period]'));};
    const addButton=$('#editor [data-add-period]');if(addButton)addButton.onclick=()=>{editing={index:null,start:'',end:''};paint();focusInside($('.period-editor'));};
    if(editing){
      for(const name of ['offStart','offEnd']){const field=$('#editor form').elements[name];field.oninput=field.onchange=()=>{editing[name==='offStart'?'start':'end']=field.value;$('#form-error').textContent='';};field.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();e.stopPropagation();confirm();}};}
      $('#editor [data-confirm-period]').onclick=confirm;$('#editor [data-open-picker]').onclick=openPicker;
    }
    requestAnimationFrame(syncWorkspace);
  }
  function confirm(){try{stage();paint();focusInside($('#editor [data-add-period]'));}catch(error){$('#form-error').textContent=error.message;}}
  function openPicker(){
    captureEditing();
    openDatePicker({
      opener:$('#editor [data-open-picker]'),calendar:r,values:[pickerDate(editing.start),pickerDate(editing.end)],
      required:[true,true],paired:true,anchor:work.requestedStart||work.start||r.anchor,action:'Сохранить',
      apply:([start,end])=>{stage(range(start,end));paint();return $('#editor [data-add-period]');}
    });
  }
  dialog('Недоступность',`<div class="availability-context" aria-label="Команда и слот">${esc(scope)}</div><div id="period-rows"></div><div id="period-composer"></div>`,()=>{
    captureEditing();if(editing){if(editing.start.trim()||editing.end.trim()){stage();paint();}else if(editing.index!==null)throw Error('Укажите обе даты периода');}
    const candidate=applyCalendarDraft(r,draft);
    if(JSON.stringify(candidate.slots)!==JSON.stringify(r.slots))mutate(()=>{r.calendar=candidate.calendar;r.slots=candidate.slots;});
  });
  $('#editor').classList.add('compact-availability');$('#editor button[type="submit"]').textContent='Сохранить периоды';
  const mainTab=event=>tabWithin(event,$('#editor'),focusInside);
  $('#editor').addEventListener('keydown',mainTab);
  $('#editor').addEventListener('close',()=>$('#editor').removeEventListener('keydown',mainTab),{once:true});paint();
}
function rangeCalendar(initial,host,values,calendar,onChange){
  const firstDay=day('0000-01-01'),lastDay=day('9999-12-31');
  let month=initial.slice(0,7)+'-01',cursor=initial;
  function paint(){
    const focused=host.contains(document.activeElement)?document.activeElement.dataset:null;
    const weekday=(new Date(month+'T00:00:00Z').getUTCDay()+6)%7,first=day(month)-weekday;
    const [start,end]=values;
    const days=Array.from({length:42},(_,index)=>{
      const number=first+index;
      if(number<firstDay||number>lastDay)return '<span aria-hidden="true"></span>';
      const d=date(number),selected=d===start||d===end,between=start&&end&&start<d&&d<end;
      const classes=[d.slice(0,7)!==month.slice(0,7)&&'outside-month',selected&&'selected',between&&'in-range',
        d===start&&'range-start',(d===end||d===start&&!end)&&'range-end',
        index%7===0&&'week-start',index%7===6&&'week-end',!isAvailable(calendar,d)&&'weekend'];
      if(d===end&&!start)classes.push('range-start');
      return `<button type="button" data-date="${d}" tabindex="${d===cursor?0:-1}" aria-label="${fmt(d)} ${d.slice(0,4)}" aria-pressed="${selected}" title="${esc(dateTitle(calendar,d))}" class="${classes.filter(Boolean).join(' ')}"><span class="day-number">${Number(d.slice(8))}</span></button>`;
    }).join('');
    host.innerHTML=`<div class="calendar-month"><button type="button" data-month="-1" aria-label="Предыдущий месяц" title="Предыдущий месяц" ${month==='0000-01-01'?'disabled':''}>‹</button>
    <strong>${new Intl.DateTimeFormat('ru',{month:'long',year:'numeric',timeZone:'UTC'}).format(new Date(month+'T00:00:00Z'))}</strong>
    <button type="button" data-month="1" aria-label="Следующий месяц" title="Следующий месяц" ${month==='9999-12-01'?'disabled':''}>›</button></div>
    <div class="calendar-weekdays">${['Пн','Вт','Ср','Чт','Пт','Сб','Вс'].map(d=>`<span>${d}</span>`).join('')}</div><div class="calendar-grid">${days}</div>`;
    if(focused?.month){
      const button=host.querySelector(`[data-month="${focused.month}"]:enabled`);
      (button||host.querySelector('[data-date][tabindex="0"]'))?.focus({preventScroll:true});
    }else if(focused?.date)host.querySelector('[data-date][tabindex="0"]')?.focus({preventScroll:true});
    onChange();
  }
  function paintMonth(previous){
    paint();
    if(month!==previous)motion.play('calendar-month',host.querySelector('.calendar-grid'),[{opacity:.84},{opacity:1}],105);
  }
  host.onclick=event=>{
    const button=event.target.closest('button');
    if(!button||button.disabled)return;
    const previous=month;
    if(button.dataset.month){
      const next=new Date(month+'T00:00:00Z');
      next.setUTCMonth(next.getUTCMonth()+Number(button.dataset.month));
      month=next.toISOString().slice(0,10);cursor=month;
      paintMonth(previous);return;
    }
    const d=button.dataset.date;
    if(!d)return;
    selectCalendarDate(values,d);
    cursor=d;month=d.slice(0,7)+'-01';paintMonth(previous);
  };
  host.onkeydown=event=>{
    if(!event.target.dataset.date)return;
    const delta={ArrowLeft:-1,ArrowRight:1,ArrowUp:-7,ArrowDown:7}[event.key];
    if(delta===undefined)return;
    event.preventDefault();
    const next=day(event.target.dataset.date)+delta;
    if(next<firstDay||next>lastDay)return;
    const previous=month;
    cursor=date(next);month=cursor.slice(0,7)+'-01';paintMonth(previous);
    host.querySelector('[data-date][tabindex="0"]')?.focus();
  };
  paint();return paint;
}
async function exportFile(){
  const text=JSON.stringify(state,null,2);
  if(native){try{const result=await native.saveFile(text,'rm-x-backup.json','application/json');if(!result.cancelled)notify('Экспортированы все роадмапы. Храните файл как резервную копию.');}catch(error){notify('Не удалось экспортировать: '+error.message,true);}return;}
  const blob=new Blob([text],{type:'application/json'}),url=URL.createObjectURL(blob),a=document.createElement('a');
  a.href=url;a.download='rm-x-backup.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);notify('Экспортированы все роадмапы. Храните файл как резервную копию.');
}
function excelExportForm(){
  if(!native||!workspace.activeId||exportExcelInFlight||busy())return;
  const project=roadmap(),snapshot=structuredClone({...project,tasks:exportTaskOrder(project,displayView(project.id))});
  const scales=[['day','День'],['week','Неделя'],['half','Полмесяца'],['month','Месяц']];
  const choices=scales.map(([value,label])=>`<label><input type="radio" name="excel-scale" value="${value}" ${value==='week'?'checked':''}>${label}</label>`).join('');
  dialog('Экспорт в Excel',`<fieldset class="excel-scales"><legend>Масштаб</legend>${choices}</fieldset>
    <label class="roadmap-calendar-toggle"><input type="checkbox" name="excel-detail" checked>Показывать работы по компетенциям</label>
    <p class="form-note" id="excel-detail-note" hidden>В этом масштабе каждая задача занимает одну строку.</p>`,f=>{
    const options={scale:f.get('excel-scale'),detail:f.has('excel-detail')};
    return ()=>exportExcel(snapshot,options);
  });
  const form=$('#editor form'),detail=form.elements.namedItem('excel-detail');
  let remembered=detail.checked;
  detail.onchange=()=>{remembered=detail.checked;};
  form.addEventListener('change',event=>{
    if(event.target.name!=='excel-scale')return;
    detail.disabled=['half','month'].includes(event.target.value);
    detail.checked=!detail.disabled&&remembered;
    $('#excel-detail-note').hidden=!detail.disabled;
  });
  $('#editor button[type="submit"]').textContent='Экспортировать';
}
async function exportExcel(snapshot,options){
  if(!native||!workspace.activeId||exportExcelInFlight||busy())return;
  exportExcelInFlight=true;
  try{
    if(loadError)throw Error('Откройте исправный роадмап для экспорта');
    const {bytes,filename,mime}=await buildRoadmapXlsx(snapshot,options);
    const base64=await new Promise((resolve,reject)=>{
      const reader=new FileReader();
      reader.onload=()=>resolve(reader.result.slice(reader.result.indexOf(',')+1));
      reader.onerror=()=>reject(reader.error);
      reader.readAsDataURL(new Blob([bytes],{type:mime}));
    });
    const result=await native.saveBytes(base64,filename,mime);
    if(result?.cancelled===true)return;
    if(result?.saved!==true)throw Error('Запись файла не подтверждена');
    notify('Роадмап сохранён в Excel');
  }catch(error){notify('Не удалось скачать Excel: '+error.message,true);}
  finally{exportExcelInFlight=false;}
}
async function importFile(e){const file=e.target.files[0];if(!file)return;try{if(file.size>5000000)throw Error('Файл больше 5 МБ');confirmImportText(await file.text());}catch(error){notify('Не удалось импортировать: '+error.message,true);}finally{e.target.value='';}}
function confirmImportText(text){
  if(loadError)throw Error(loadErrorMessage);
  const imported=parse(text);
  const hasProjects=imported.roadmaps.length>0;
  const hasLibrary=Boolean(imported.teams?.length||imported.folders?.length);
  const projectHelp=hasProjects?'<p>Чтобы сохранить проект, откройте его и нажмите «Сохранить проект».</p>':'';
  const libraryHelp=hasLibrary?'<p>Папки и команды можно сохранить из списка проектов через «Файл → Сохранить библиотеку».</p>':'';
  dialog('Импорт резервной копии',`<p>Проекты: ${imported.roadmaps.length}. Папки: ${(imported.folders??[]).length}. Команды: ${(imported.teams??[]).length}. Импорт добавит отдельные копии без записи на диск.</p>${projectHelp}${libraryHelp}`,()=>{
    mutate(()=>appendImportedLibrary(state,imported,uid));
    if(lastMutationError)throw lastMutationError;
    notify(hasProjects?'Копии добавлены. Сохраняйте каждый проект из его вкладки.':
      hasLibrary?'Копии добавлены. Сохраните библиотеку из списка проектов.':'В копии нет проектов, папок или команд.');
  });
}
function activateBar(bar){
  withDialogOpener(bar,()=>act(bar.dataset.action,bar.dataset.task,bar.dataset.work));
}
function startDrag(e) {
  if(e.button!==0)return;
  if(cancelActiveDrag||!e.isPrimary)return;
  e.preventDefault();
  motion.stop();
  const el=e.currentTarget,board=$('.board-scroll'),t=roadmap().tasks.find(t=>t.id===el.dataset.task);
  const target=el.dataset.work?t.works.find(w=>w.id===el.dataset.work):t;
  handledBarClicks.delete(el);
  const edge=e.target.dataset.edge,initial={start:target.start,end:target.end};
  const taskSnapshot=structuredClone(t),workSnapshot=structuredClone(target),visible=taskRange(taskSnapshot);
  const x=e.clientX,scroll=board.scrollLeft;
  let delta=0,moved=false,limited=false,dragError=null;
  const caption=native?.diagnostics?el.querySelector('.bar-label'):null;
  const diagnostic=caption?{edge:edge??'body',samples:0,calendarSteps:0,reversed:false,captionSelected:false}:null;
  let previousDirection=0;
  function sampleSelection(){
    if(!diagnostic)return;
    const selection=window.getSelection();
    diagnostic.samples++;
    if(selection&&!selection.isCollapsed&&selection.containsNode(caption,true))diagnostic.captionSelected=true;
  }
  const feedback=document.createElement('div');
  feedback.className='drag-feedback';feedback.hidden=true;feedback.setAttribute('role','status');document.body.append(feedback);
  const changedRange=()=>target===t?(edge?editedTaskRange(roadmap(),taskSnapshot,delta,edge):moveTaskGroup(roadmap(),taskSnapshot,delta)):moveScheduledWork(roadmap(),workSnapshot,delta,edge,taskTeamScope(taskSnapshot));
  el.setPointerCapture(e.pointerId);
  board.classList.add('bar-gesture');
  el.classList.add('dragging');
  let linkFrame=0;
  const hasLinks=hasDependencies(roadmap());
  function move(ev) {
    if(ev.pointerId!==e.pointerId)return;
    sampleSelection();
    const nextDelta=Math.round((ev.clientX-x+board.scrollLeft-scroll)/zoom);
    if(nextDelta===delta)return;
    if(diagnostic){
      const direction=Math.sign(nextDelta-delta);
      diagnostic.reversed ||= previousDirection!==0&&previousDirection!==direction;
      previousDirection=direction;
      diagnostic.calendarSteps++;
    }
    delta=nextDelta;
    moved=true;
    try{dragError=null;const changed=changedRange(),actual=target===t?taskRange({...taskSnapshot,...changed}):changed,geometry=barGeometry(actual,viewWindow,zoom);if(!geometry)return;
    if(target===t&&(edge==='start'||edge==='end')&&hasDate(visible[edge])){
      const unclipped=add(visible[edge],delta);
      const constrained=taskRange({...taskSnapshot,...resizeTaskRange(taskSnapshot,delta,edge)});
      limited=constrained[edge]!==unclipped;
    }
    el.style.left=`${geometry.left}px`;
    el.style.setProperty('--lens-phase',`${-geometry.left}px`);
    el.style.width=`${geometry.width}px`;
    if(target===t&&!edge&&taskSnapshot.works.length){
      const children=new Map((changed.works||taskSnapshot.works).map(w=>[w.id,w]));
      for(const child of board.querySelectorAll('.work-bar[data-work]')){
        const work=children.get(child.dataset.work);
        if(!work)continue;
        const g=barGeometry(work,viewWindow,zoom);
        if(!g)continue;
        child.style.left=g.left+'px';child.style.width=g.width+'px';
        child.parentElement.style.setProperty('--work-left',g.left+'px');
        child.parentElement.style.setProperty('--work-right',g.left+g.width+'px');
        const ink=child.querySelector('.open-ink')||child;
        for(const h of ink.querySelectorAll('.calendar-hatch,.vacation-hatch,.work-segment'))h.remove();
        ink.insertAdjacentHTML('afterbegin',hatchHTML(roadmap(),g.hatchRange,work.slotId,taskTeamScope(t),g.hatchOffset));
        if(work.scheduleMode==='working')for(const part of scheduleWork(roadmap(),work,taskTeamScope(t)).segments){
          const piece=document.createElement('i');piece.className='work-segment';piece.setAttribute('aria-hidden','true');
          piece.style.left=distance(work.start,part.start)*zoom+'px';piece.style.width=(distance(part.start,part.end)+1)*zoom+'px';child.prepend(piece);
        }
      }
    }
    if(target!==t){
      el.parentElement.style.setProperty('--work-left',`${geometry.left}px`);
      el.parentElement.style.setProperty('--work-right',`${geometry.left+geometry.width}px`);
    }
    el.title=boundsLabel(actual);
    if(hasLinks && !linkFrame)linkFrame=requestAnimationFrame(()=>{
      linkFrame=0;
      if(el.isConnected)paintDependencies(roadmap());
    });
    const paint=el.querySelector('.open-ink')||el;
    for(const hatch of paint.querySelectorAll('.calendar-hatch,.vacation-hatch'))hatch.remove();
    paint.insertAdjacentHTML('afterbegin',hatchHTML(roadmap(),geometry.hatchRange,target===t?undefined:workSnapshot.slotId,taskTeamScope(taskSnapshot),geometry.hatchOffset));
    if(target!==t&&changed.scheduleMode==='working'){
      for(const segment of el.querySelectorAll('.work-segment'))segment.remove();
      for(const segment of scheduleWork(roadmap(),changed,taskTeamScope(taskSnapshot)).segments){const part=document.createElement('i');part.className='work-segment';part.setAttribute('aria-hidden','true');part.style.left=`${distance(changed.start,segment.start)*zoom}px`;part.style.width=`${(distance(segment.start,segment.end)+1)*zoom}px`;el.prepend(part);}
    }
    feedback.hidden=false;feedback.style.left=`${Math.max(8,Math.min(ev.clientX+12,window.innerWidth-360))}px`;
    feedback.style.top=`${Math.max(8,ev.clientY-48)}px`;
    feedback.textContent=`${boundsLabel(actual)}${limited?' · ограничено работами':changed.scheduleMode==='working'?` · ${changed.durationDays} раб. дн.`:''}`;}catch(error){dragError=error;feedback.hidden=false;feedback.textContent=error.message;}
  }
  function cleanup(){
    cancelAnimationFrame(linkFrame);
    cancelActiveDrag=null;
    board.classList.remove('bar-gesture');
    el.classList.remove('dragging');
    el.removeEventListener('pointermove',move);el.removeEventListener('pointerup',up);
    el.removeEventListener('pointercancel',cancel);el.removeEventListener('lostpointercapture',cancel);
    if(el.hasPointerCapture(e.pointerId))el.releasePointerCapture(e.pointerId);
    syncWorkspace();feedback.remove();
  }
  function up(ev) {
    if(ev.pointerId!==e.pointerId)return;
    sampleSelection();
    if(diagnostic)lastBarGesture={...diagnostic,ended:'pointerup'};
    handledBarClicks.add(el);
    cleanup();
    if(dragError){render();notify(dragError.message,true);return;}
    if(moved){
      ev.preventDefault();
      const changed=changedRange();
      if((changed.works&&JSON.stringify(changed.works)!==JSON.stringify(taskSnapshot.works))||changed.start!==initial.start||changed.end!==initial.end||changed.requestedStart!==workSnapshot.requestedStart||changed.durationDays!==workSnapshot.durationDays){
        const animateRows=target!==t&&changed.start!==initial.start?captureWorkRows(t.id):null;
        if(mutate(()=>Object.assign(target,changed))){
          animateRows?.();
          const message=limited?'Граница ограничена дочерними работами. Сохраните текущий проект.':'Даты изменены. Сохраните текущий проект.';
          const warning=target===t?'':resourceWarning(roadmap(),t,target);
          notify(warning?warning+' '+message:message);
        }
      }else{render();notify(limited?'Граница ограничена дочерними работами; ручные даты не изменены.':'Даты не изменены.');}
    }else{activateBar(el);}
  }
  function cancel(ev){
    if(ev&&ev.pointerId!==e.pointerId)return;
    sampleSelection();
    if(diagnostic)lastBarGesture={...diagnostic,ended:ev?.type??'Escape'};
    handledBarClicks.add(el);
    cleanup();render();
  }
  cancelActiveDrag=cancel;syncWorkspace();
  el.addEventListener('pointermove',move);el.addEventListener('pointerup',up);
  el.addEventListener('pointercancel',cancel);el.addEventListener('lostpointercapture',cancel);
}
document.addEventListener('keydown',e=>{
  if(e.key==='Tab')delete document.documentElement.dataset.pointerEdit;
},true);
document.addEventListener('pointerdown',e=>{
  if(e.target.closest('.task-row,.work-row,.bar,.release'))document.documentElement.dataset.pointerEdit='';
},true);
document.addEventListener('keydown',e=>{if((e.metaKey||e.ctrlKey)&&e.key==='s'){e.preventDefault();act('save');}if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='z'&&!e.target.matches('input,textarea,select')&&!$('#editor').open){e.preventDefault();act('undo');}if(e.key==='Escape'&&cancelActiveDrag){e.preventDefault();cancelActiveDrag();}if((e.key==='Enter'||e.key===' ')&&e.target.classList?.contains('bar')){e.preventDefault();withDialogOpener(e.target,()=>act(e.target.dataset.action,e.target.dataset.task,e.target.dataset.work));}});
if(native){window.rmxSaveForClose=async()=>{
  if(tabClosePending)return false;
  const saved=await saveScope(null,{all:true});
  return saved&&!dirty;
};window.addEventListener('rmx-command',event=>{const c=event.detail;if(typeof c==='object'){if(busy())return;if(c.action==='diagnostic-grid'&&native.diagnostics){for(const mode of ['original','no-grid','no-offday'])document.documentElement.classList.remove('diagnostic-'+mode);if(c.mode!=='fixed')document.documentElement.classList.add('diagnostic-'+c.mode);document.documentElement.dataset.gridProbe=c.mode;}else if(c.action==='diagnostic-zoom'&&native.diagnostics)setZoom(c.value);else if(c.action==='open-project')openProject(c.id);else if(c.action==='close-project')closeProject(c.id||workspace.activeId);else if(c.action==='new-roadmap')act('new-roadmap');else if(c.action==='all-projects')showLibrary();}else if(!busy()||c==='save')act(c);});}
window.addEventListener('beforeunload',e=>{if(dirty){e.preventDefault();e.returnValue='';}});
window.addEventListener('rmx-appearance',event=>{appearanceMode=event.detail.mode||appearanceMode;document.documentElement.dataset.appearance=event.detail.dark?'dark':'light';document.documentElement.classList.toggle('reduce-transparency',event.detail.reduceTransparency);document.documentElement.classList.toggle('increase-contrast',event.detail.increaseContrast);document.documentElement.classList.toggle('reduce-motion',event.detail.reduceMotion);if(event.detail.reduceMotion)motion.stop();});
if(native){document.documentElement.classList.add('native-app');if(native.nativeChrome)document.documentElement.classList.add('native-chrome');if(native.experimentalGlass)document.documentElement.classList.add('experimental-glass');}
window.addEventListener('rmx-viewport',event=>{document.documentElement.style.setProperty('--available-height',event.detail.height+'px');requestAnimationFrame(syncWorkspace);});
window.addEventListener('resize',syncWorkspace);
new MutationObserver(()=>{syncWorkspace();requestAnimationFrame(syncWorkspace);}).observe($('#editor'),{attributes:true,attributeFilter:['open']});
const appUpdates=setupUpdates(native,document,()=>dirty||busy()||loadError,notify);
render();if(native)native.ready?.();
appUpdates?.check();
if(appUpdates)setInterval(()=>{if(!document.hidden)appUpdates.check();},6*60*60*1000);

if(native?.diagnostics)window.rmxMeasure=()=>{
  const focused=document.activeElement;
  const focus={tag:focused?.localName??null,name:focused?.getAttribute('name')??null,
    action:focused?.dataset?.action??null,hasFocus:document.hasFocus(),focusVisible:focused?.matches(':focus-visible')??false};
  const animationStates={pending:0,running:0,paused:0};
  for(const animation of document.getAnimations()){
    if(animation.pending)animationStates.pending++;
    else if(animation.playState==='running')animationStates.running++;
    else if(animation.playState==='paused')animationStates.paused++;
  }
  const reduceMotion={rootClass:document.documentElement.classList.contains('reduce-motion'),
    matchMedia:motionPreference.matches,
    activeAnimationCount:animationStates.pending+animationStates.running+animationStates.paused,animationStates};
  const rect=e=>{if(!e)return null;const q=e.getBoundingClientRect();return {x:q.x,y:q.y,width:q.width,height:q.height};};
  const measure=e=>{
    const q=rect(e),s=getComputedStyle(e);
    return {...q,centerY:q.y+q.height/2,lineHeight:s.lineHeight,background:s.backgroundColor,color:s.color};
  };
  const button=$('.task-head-top .add-task-button');
  const taskCreate=button?{
    projectId:workspace.activeId,taskCount:roadmap().tasks.length,hovered:button.matches(':hover'),
    title:measure($('.task-head-title')),visible:measure(button.querySelector('.add-task-visual')),
    hitTarget:measure(button),parentBar:rect($('.task-bar')),workBar:rect($('.work-bar'))
  }:null;
  const taskPaint=$('.task-bar')?getComputedStyle($('.task-bar')):null;
  const material={selected:document.documentElement.dataset.barMaterial,
    reduced:document.documentElement.classList.contains('reduce-transparency'),
    background:taskPaint?.backgroundImage??null,base:taskPaint?.backgroundColor??null,
    sheen:taskPaint?.getPropertyValue('--bar-sheen').trim()??null};
  return {focus,reduceMotion,material,lastBarGesture,dpr:window.devicePixelRatio,mode:document.documentElement.dataset.gridProbe||'fixed',theme:document.documentElement.dataset.appearance,zoom,scrollLeft:$('.board-scroll')?.scrollLeft,scrollTop:$('.board-scroll')?.scrollTop,firstRow:rect($('.task-row')),workRow:rect($('.work-row')),workName:rect($('.work-row .row-name')),newPlus:rect($('.new-plus')),workPlus:rect($('.task-row .add-work')),dialog:rect($('#editor').open?$('#editor'):null),dialogActions:rect($('#editor').open?$('#editor .dialog-actions'):null),periodPicker:rect($('#date-picker')?.open?$('#date-picker'):null),gridBackground:$('.chart-row')?getComputedStyle($('.chart-row')).backgroundImage:null,rowCount:document.querySelectorAll('.chart-row').length,taskCreate};
};

// Project values stay on the original form controls; only explicit picks commit.
function valuePickerPlacement(rect,viewport,contentWidth,contentHeight){
  const inset=8,gap=4,width=Math.min(viewport.width-2*inset,Math.max(rect.width,Math.min(480,contentWidth)));
  const below=Math.max(0,viewport.height-inset-rect.bottom-gap),above=Math.max(0,rect.top-gap-inset);
  const desired=Math.min(234,contentHeight),up=below<desired&&above>below;
  const height=Math.min(desired,up?above:below);
  return {width,height,up,left:Math.max(inset,Math.min(rect.left,viewport.width-width-inset)),
    top:up?rect.top-gap-height:rect.bottom+gap};
}
function installValuePickers(){
  const controls=new WeakMap();
  let open=null,fading=null,serial=0;
  const selector='select:not([multiple]),input[list]';
  const reduce=()=>window.matchMedia('(prefers-reduced-motion: reduce)').matches||document.documentElement.classList.contains('reduce-motion');
  function close(animate=true){
    if(!open)return;
    const {trigger,popup,up}=open;open=null;
    trigger.setAttribute('aria-expanded','false');
    trigger.removeAttribute('aria-controls');trigger.removeAttribute('aria-activedescendant');
    popup.inert=true;popup.style.pointerEvents='none';popup.setAttribute('aria-hidden','true');
    popup.getAnimations().forEach(a=>a.cancel());
    if(fading)fading.remove();
    if(animate&&!reduce()&&popup.isConnected){
      fading=popup;
      const animation=popup.animate([{opacity:1,transform:'none'},{opacity:0,transform:'translateY('+(up?2:-2)+'px)'}],
        {duration:90,easing:'cubic-bezier(.2,.75,.25,1)',fill:'forwards'});
      animation.onfinish=()=>{popup.remove();if(fading===popup)fading=null;};
    }else popup.remove();
  }
  function position(){
    if(!open)return;
    const {trigger,popup}=open,rect=trigger.getBoundingClientRect();
    const modal=trigger.closest('dialog'),clip=trigger.closest('.dialog-body,.board-scroll,.project-list')?.getBoundingClientRect();
    if(!trigger.isConnected||!rect.width||!rect.height||(modal&&!modal.open)||
      rect.bottom<=Math.max(0,clip?.top??0)||rect.top>=Math.min(innerHeight,clip?.bottom??innerHeight)||
      rect.right<=0||rect.left>=innerWidth){close(false);return;}
    const size={width:innerWidth,height:innerHeight};
    const width=valuePickerPlacement(rect,size,open.contentWidth,234).width;
    popup.style.width=width+'px';
    const content=Array.from(popup.children).reduce((h,row)=>h+row.offsetHeight,10);
    const p=valuePickerPlacement(rect,size,open.contentWidth,content);
    if(p.height<=0){close(false);return;}
    open.up=p.up;
    Object.assign(popup.style,{left:p.left+'px',top:p.top+'px',height:p.height+'px'});
  }
  function activate(index){
    if(!open)return;
    const {popup,trigger}=open,rows=popup.children;
    if(open.index>=0)rows[open.index]?.removeAttribute('data-active');
    open.index=index;
    if(index<0){trigger.removeAttribute('aria-activedescendant');return;}
    const row=rows[index];
    row.dataset.active='';trigger.setAttribute('aria-activedescendant',row.id);
    const top=row.offsetTop,bottom=top+row.offsetHeight;
    if(top<popup.scrollTop)popup.scrollTop=top;
    else if(bottom>popup.scrollTop+popup.clientHeight)popup.scrollTop=bottom-popup.clientHeight;
  }
  function choose(index){
    if(!open)return;
    const {field,trigger,editable,options,refresh}=open,entry=options[index];
    if(!entry||entry.disabled||field.disabled)return;
    const changed=editable?field.value!==entry.value:field.selectedIndex!==entry.index;
    close();trigger.focus({preventScroll:true});
    if(entry.archiveId){
      field.dispatchEvent(new CustomEvent('rmx-archive-choice',{detail:entry.archiveId}));
      return;
    }
    if(!changed)return;
    if(editable)field.value=entry.value;else field.selectedIndex=entry.index;
    refresh();
    if(editable)field.dispatchEvent(new Event('input',{bubbles:true}));
    field.dispatchEvent(new Event('change',{bubbles:true}));
    // Folder moves rebuild the library. Restore the corresponding new trigger by project ID.
    if(!trigger.isConnected&&field.dataset.moveProject){
      const next=Array.from(document.querySelectorAll('select[data-move-project]')).find(el=>el.dataset.moveProject===field.dataset.moveProject);
      if(next)enhance(next).trigger.focus({preventScroll:true});
    }
  }
  function show(control,filter='',last=false){
    close(false);if(fading){fading.remove();fading=null;}
    const {field,trigger,editable,list,id,accessibleName}=control;
    if(field.disabled)return;
    const options=Array.from((editable?list:field).options,(o,index)=>({
      index,archiveId:o.dataset?.archiveId,value:o.value,label:o.label||o.value,disabled:o.disabled||o.parentElement?.disabled===true,
      selected:editable?!o.dataset?.archiveId&&field.value===o.value:field.selectedIndex===index
    })).filter(o=>!filter||o.label.toLocaleLowerCase().includes(filter.toLocaleLowerCase()));
    const archive=editable&&list.id==='archive-names';
    if(!options.length&&!archive)return;
    if(!options.length)options.push({label:'Ничего не найдено',disabled:true,selected:false});
    const popup=document.createElement('div');popup.className='value-popup';if(archive)popup.classList.add('archive-options');popup.id=id+'-list';
    popup.setAttribute('role','listbox');popup.setAttribute('aria-label',accessibleName);
    for(const entry of options){
      const row=document.createElement('div'),text=document.createElement('span');
      row.id=id+'-option-'+entry.index;row.setAttribute('role','option');row.title=entry.label;
      row.setAttribute('aria-label',entry.label);row.setAttribute('aria-selected',String(entry.selected));row.setAttribute('aria-disabled',String(entry.disabled));
      text.textContent=entry.label||'—';row.append(text);popup.append(row);
    }
    const host=trigger.closest('dialog')||document.body;
    if(typeof popup.showPopover==='function')popup.setAttribute('popover','manual');
    host.append(popup);if(popup.hasAttribute('popover'))popup.showPopover();
    // WebKit can leave the dialog focused after a button click or popover presentation.
    if(document.activeElement!==trigger)trigger.focus({preventScroll:true});
    open={...control,popup,options,index:-1,prefix:'',typedAt:0,up:false,contentWidth:popup.offsetWidth};
    trigger.setAttribute('aria-expanded','true');trigger.setAttribute('aria-controls',popup.id);
    position();if(!open)return;
    const chosen=options.findIndex(o=>o.selected&&!o.disabled);
    activate(chosen>=0?chosen:last?options.findLastIndex(o=>!o.disabled):options.findIndex(o=>!o.disabled));
    if(!reduce())popup.animate([{opacity:0,transform:'translateY('+(open.up?2:-2)+'px)'},{opacity:1,transform:'none'}],{duration:120,easing:'cubic-bezier(.2,.75,.25,1)'});
    popup.addEventListener('mousedown',e=>e.preventDefault());
    popup.addEventListener('click',e=>{
      const row=e.target.closest('[role="option"]');
      if(row&&open?.popup===popup)choose(Array.prototype.indexOf.call(popup.children,row));
    });
  }
  function keydown(event,control){
    if(event.isComposing||event.altKey||event.metaKey||event.ctrlKey)return;
    const {key}=event,{editable}=control;
    const isOpen=open?.trigger===control.trigger;
    if(isOpen&&key==='Tab'){close();return;}
    const arrow=key==='ArrowDown'||key==='ArrowUp';
    const typed=!editable&&key.length===1&&key!==' ';
    const boundary=!editable&&(key==='Home'||key==='End');
    if(!(arrow||typed||isOpen&&boundary||key==='Enter'&&(isOpen||!editable)||key===' '&&!editable))return;
    event.preventDefault();event.stopPropagation();
    if(!isOpen){show(control,'',key==='ArrowUp');if(!typed||!open)return;}
    if(key==='Enter'||key===' '){if(open.index<0){close();return;}choose(open.index);return;}
    const opts=open.options;
    if(typed){
      const now=Date.now();open.prefix=(now-open.typedAt<650?open.prefix:'')+key.toLocaleLowerCase();open.typedAt=now;
      const match=opts.findIndex(o=>!o.disabled&&o.label.toLocaleLowerCase().startsWith(open.prefix));
      if(match>=0)activate(match);
    }else if(boundary)activate(key==='Home'?opts.findIndex(o=>!o.disabled):opts.findLastIndex(o=>!o.disabled));
    else{
      const increment=key==='ArrowDown'?1:-1;
      for(let i=open.index+increment;i>=0&&i<opts.length;i+=increment)if(!opts[i].disabled){activate(i);break;}
    }
  }
  function enhance(field){
    if(controls.has(field))return controls.get(field);
    const editable=field.tagName==='INPUT',list=editable?field.list:null;
    if(editable&&!list||!editable&&field.size>1)return;
    const label=field.labels?.[0],accessibleName=field.getAttribute('aria-label')||
      Array.from(label?.childNodes||[]).filter(n=>n.nodeType===3).map(n=>n.textContent.trim()).join(' ').trim()||field.name;
    const focused=document.activeElement===field;
    const id='value-picker-'+(++serial),wrap=document.createElement('span');
    wrap.className='value-picker';field.before(wrap);wrap.append(field);
    const trigger=editable?field:document.createElement('button');
    if(editable){field.removeAttribute('list');trigger.setAttribute('aria-autocomplete','list');}
    else{
      trigger.type='button';trigger.className='value-trigger';trigger.id=id;
      const current=document.createElement('span');current.className='sr-only';trigger.append(current);
      field.tabIndex=-1;field.setAttribute('aria-hidden','true');wrap.append(trigger);
      if(label)label.htmlFor=id;
      field.addEventListener('focus',()=>trigger.focus({preventScroll:true}));
    }
    trigger.setAttribute('role','combobox');trigger.setAttribute('aria-haspopup','listbox');
    trigger.setAttribute('aria-expanded','false');trigger.setAttribute('aria-label',accessibleName);
    function refresh(){
      if(editable)return;
      trigger.disabled=field.disabled;
      const placeholder=field.selectedIndex<0?field.getAttribute('data-placeholder'):'';
      if(placeholder)trigger.setAttribute('data-placeholder',placeholder);else trigger.removeAttribute('data-placeholder');
      const text=field.selectedOptions[0]?.label??placeholder??'';
      trigger.title=text;trigger.firstElementChild.textContent=text;
    }
    const control={field,trigger,editable,list,id,accessibleName,refresh};controls.set(field,control);refresh();
    trigger.addEventListener('keydown',event=>keydown(event,control));
    if(!editable)trigger.addEventListener('pointerdown',event=>{
      // Keep WebKit from moving focus to the dialog and dismissing the list before click.
      if(event.button===0&&open?.trigger===trigger)event.preventDefault();
    });
    trigger.addEventListener('click',()=>{
      if(open?.trigger!==trigger)show(control);
      else if(!editable)close(false);
    });
    if(editable)field.addEventListener('input',event=>{if(event.isTrusted&&!event.isComposing)show(control,field.value);});
    if(!editable){
      field.addEventListener('change',()=>queueMicrotask(refresh));
      field.addEventListener('rmx-value-refresh',refresh);
      trigger.addEventListener('focus',refresh);
    }
    if(focused)trigger.focus({preventScroll:true});
    return control;
  }
  function scan(node){
    if(node.nodeType!==1)return;
    if(node.matches(selector))enhance(node);
    node.querySelectorAll(selector).forEach(enhance);
  }
  function dismissPopup(event){
    event.preventDefault();event.stopPropagation();
    const {trigger}=open;
    close();
    trigger.focus({preventScroll:true});
  }
  document.addEventListener('keydown',event=>{
    if(open&&event.key==='Escape'&&!event.isComposing)dismissPopup(event);
  },true);
  // A platform close request can reach the owning dialog directly, without keydown.
  document.addEventListener('cancel',event=>{
    if(open&&event.target===open.trigger.closest('dialog'))dismissPopup(event);
  },true);
  document.addEventListener('pointerdown',e=>{if(open&&!open.popup.contains(e.target)&&!open.trigger.contains(e.target))close();},true);
  document.addEventListener('focusin',e=>{if(open&&e.target!==open.trigger)close();},true);
  document.addEventListener('scroll',e=>{if(open&&!open.popup.contains(e.target))position();},true);
  window.addEventListener('resize',position);
  window.matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change',()=>{
    if(!reduce())return;
    open?.popup.getAnimations().forEach(a=>a.cancel());
    fading?.remove();fading=null;
  });
  new MutationObserver(records=>{
    for(const record of records){
      if(record.type==='childList')record.addedNodes.forEach(scan);
      else if(record.target.matches('select'))controls.get(record.target)?.refresh();
    }
    if(open&&(!open.trigger.isConnected||open.field.disabled||open.trigger.closest('dialog:not([open])')))close(false);
  }).observe(document.body,{subtree:true,childList:true,attributes:true,attributeFilter:['disabled','open']});
  scan(document.body);
}
installValuePickers();
