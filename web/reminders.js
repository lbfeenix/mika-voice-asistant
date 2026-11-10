(() => {
  'use strict';
  const el=id=>document.getElementById(id),list=el('reminderItems'),status=el('reminderStatus');
  if(!list)return;
  let csrf='',items=[],polling=false;
  const t=value=>window.HlasI18n?.t(value)||value;
  const api=async(body)=>{
    const response=await fetch('/api/reminders',body?{method:'POST',headers:{'Content-Type':'application/json','X-Local-Token':csrf},body:JSON.stringify(body)}:{});
    const result=await response.json();if(!response.ok)throw Error(result.error||'Could not update reminders.');return result;
  };
  const render=()=>{
    list.replaceChildren();
    for(const item of items){
      const row=document.createElement('div');row.className='event-row';
      const detail=document.createElement('div'),title=document.createElement('strong'),time=document.createElement('p');
      title.textContent=item.text;time.className='hint';time.textContent=`${new Intl.DateTimeFormat(window.HlasSettings.get('uiLanguage')||'cs',{dateStyle:'medium',timeStyle:'short'}).format(new Date(item.dueAt))} · ${t(item.status==='pending'?'Upcoming':'Already reminded')}`;detail.append(title,time);
      const remove=document.createElement('button');remove.type='button';remove.className='secondary';remove.textContent=t('Remove');
      remove.onclick=async()=>{try{const result=await api({action:'delete',id:item.id});items=items.filter(entry=>entry.id!==result.item.id);render();status.textContent='Reminder removed.';}catch(error){status.textContent=error.message;}};
      row.append(detail,remove);list.append(row);
    }
  };
  el('addReminder').onclick=async()=>{
    const text=el('reminderText').value.trim(),raw=el('reminderDueAt').value;
    if(!text||!raw){status.textContent=t('Enter a reminder and its due time.');return;}
    const date=new Date(raw);if(!Number.isFinite(date.getTime())||date.getTime()<=Date.now()){status.textContent=t('Choose a future time.');return;}
    try{const result=await api({action:'create',text,dueAt:date.toISOString()});items.push(result.item);render();el('reminderText').value='';status.textContent=t('Reminder saved.');}
    catch(error){status.textContent=error.message;}
  };
  async function poll(){
    if(polling)return;polling=true;
    try{
      const result=await fetch('/api/reminders/events',{headers:{'X-Local-Token':csrf}}).then(response=>response.json());
      for(const item of result.events||[]){
        if(item.event==='reminder-fired'){
          status.textContent=`Reminder: ${item.reminder.text}`;
          window.dispatchEvent(new CustomEvent('hlas:local-event-completed',{detail:{event:item.event,text:item.reminder.text}}));
          window.dispatchEvent(new CustomEvent('hlas:reminder-fired',{detail:item.reminder}));
          if(!window.HlasReactions?.definition('reminder-fired')?.enabled)window.HlasSpeech?.previewRemark({text:item.reminder.text,reaction:true});
        }else window.HlasReactions?.request(item.event);
      }
      const current=await api();items=current.items;render();
    }catch{/* The next poll retries when the backend is available. */}
    finally{polling=false;setTimeout(poll,1500);}
  }
  (async()=>{try{const result=await api();csrf=result.csrf;items=result.items;render();poll();}catch(error){status.textContent=error.message;}})();
  window.addEventListener('hlas:ui-language',render);
})();
