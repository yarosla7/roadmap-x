export function setupUpdates(bridge,root,blocked,notify){
  if(!bridge?.checkUpdate||!bridge?.installUpdate)return;
  let next='',pending=false,status='Проверить обновления';
  function paint(){
    for(const slot of root.querySelectorAll('[data-update-slot]')){
      const check=slot.hasAttribute('data-update-manual');
      slot.hidden=!check&&!next;
      const button=slot.querySelector('button');
      button.disabled=pending;
      button.textContent=check?status:pending?'Проверяю…':'Обновить';
      button.title=next?'RM X '+next:'Проверить обновления в GitHub Releases';
    }
  }
  async function check(){
    if(pending)return;
    pending=true;status='Проверяю…';paint();
    try{
      const version=await bridge.checkUpdate();
      next=/^\d{1,8}\.\d{1,8}\.\d{1,8}$/.test(version)?version:'';
      status=next?'Доступна '+next+' · закройте настройки и нажмите «Обновить»':'Нет доступных обновлений · проверить снова';
    }catch{next='';status='Не удалось проверить · повторить';}
    finally{pending=false;paint();}
  }
  async function install(){
    if(pending||!next)return;
    const warning='Сохраните изменения и закройте открытые формы перед обновлением.';
    if(blocked())return notify(warning,true);
    pending=true;paint();
    try{
      const result=await bridge.installUpdate(next);
      if(result==='blocked')notify(warning,true);
      if(result==='changed'){next='';status='Проверить обновления';notify('Версия изменилась. Повторите проверку в настройках.',true);}
    }catch{notify('Не удалось проверить подпись или установить обновление. Проверьте подключение и разрешения.',true);}
    finally{pending=false;paint();}
  }
  root.addEventListener('click',event=>{
    const slot=event.target.closest('[data-update-slot]');
    if(!slot)return;
    event.preventDefault();event.stopPropagation();
    if(slot.hasAttribute('data-update-manual'))check();else install();
  },true);
  return {check,paint};
}
