import {CLICK_AREAS} from './avatar-clicks.mjs';
import {systemAnimations} from './avatar-system.mjs';
import {animationDurationLabel} from './avatar-gestures.mjs';

export class VRMAUI {
  constructor({document,fetch,exportGesture,loadAnimation,playAnimation,stopAnimation,playSystem}){
    Object.assign(this,{document,exportGesture,loadAnimation,playAnimation,stopAnimation,playSystem});
    this.fetch=fetch.bind(document.defaultView);this.ready=false;this.busy=false;this.items=[];this.systemRules={};this.systemItems=[];this.cache=new Map();this.playingId=null;
    this.el=id=>document.getElementById(id);
    document.defaultView.addEventListener('hlas:communication-language',()=>{this.refreshSystem();this.render();document.defaultView.dispatchEvent(new document.defaultView.CustomEvent('hlas:animation-rules'));});
    document.defaultView.addEventListener('hlas:ui-language',()=>{this.refreshSystem();this.render();});
    document.defaultView.addEventListener('hlas:export-animation',event=>this.export(event.detail.kind,event.detail.label));
    document.addEventListener('click',event=>{
      for(const picker of this.el('vrmaItems').querySelectorAll('.animation-click-picker'))if(!picker.contains(event.target)){picker.querySelector('.animation-click-options').hidden=true;picker.querySelector('button').setAttribute('aria-expanded','false');}
    });
    document.addEventListener('keydown',event=>{
      const picker=event.target.closest?.('.animation-click-picker');if(event.key==='Escape'&&picker&&!picker.querySelector('.animation-click-options').hidden){picker.querySelector('.animation-click-options').hidden=true;picker.querySelector('button').setAttribute('aria-expanded','false');picker.querySelector('button').focus();event.preventDefault();event.stopPropagation();}
    });
    this.el('vrmaUpload').onchange=()=>this.upload();
    this.el('resetSystemAnimations').onclick=()=>this.resetSystemRules();
  }
  note(text,error=false){const node=this.el('vrmaStatus');node.textContent=text;node.classList.toggle('error',error);}
  setReady(value){this.ready=value;this.render();}
  async request(path,options){
    const response=await this.fetch(path,options);const body=await response.json();
    if(!response.ok)throw Error(body.error||'Request failed.');return body;
  }
  async start(){
    try{const config=await this.request('/api/settings');this.systemRules=config.values?.systemAnimationRules||{};this.legacyIntensity=Number(config.values?.avatarGestureIntensity)||1;this.refreshSystem();this.items=(await this.request('/api/animations')).items;this.render();this.note('Click an animation name to configure triggers. Use the icons to play or download it.');}
    catch(error){this.note('Knihovna VRMA: '+error.message,true);}
  }
  render(){
    for(const button of this.document.querySelectorAll('[data-export-animation]'))button.disabled=!this.ready||this.busy;
    this.el('vrmaUpload').disabled=!this.ready||this.busy;
    this.el('resetSystemAnimations').disabled=this.busy||!this.systemItems.length;
    const list=this.el('vrmaItems');list.replaceChildren();
    let group=null;
    const byName=new Intl.Collator(this.document.defaultView.HlasI18n?.locale||'cs',{sensitivity:'base',numeric:true});
    const sorted=items=>[...items].sort((a,b)=>byName.compare(a.name,b.name)||a.id.localeCompare(b.id));
    for(const item of [...sorted(this.systemItems),...sorted(this.items)]){
      const title=item.system?'Built-in animations':'Uploaded animations';
      if(group!==title){const heading=this.document.createElement('h4'),label=this.document.createElement('span');label.textContent=title;heading.append(label,` (${item.system?this.systemItems.length:this.items.length})`);heading.className='vrma-group-title';list.append(heading);group=title;}
      const row=this.document.createElement('div');row.className='vrma-item';
      const label=item.name+(Number.isFinite(item.duration)?` (${animationDurationLabel(item.duration)})`:'');
      const play=this.document.createElement('button');play.type='button';play.className='vrma-icon';this.actionIcon(play,'Play',item.name,'M8 5v14l11-7z');play.disabled=!this.ready||this.busy;
      play.dataset.playAnimation=item.id;this.playIcon(play,item);
      play.onclick=()=>{if(!item.system&&this.playingId===item.id){this.stopAnimation(true);return;}return this.play(item);};
      const download=this.document.createElement('a');download.className='vrma-icon';this.actionIcon(download,'Download',item.name,'M12 3v12m-5-5 5 5 5-5M5 16v5h14v-5');download.href=item.url||'#';download.download=item.name+'.vrma';if(item.system)download.onclick=event=>{event.preventDefault();this.export(item.kind,item.name);};
      const remove=this.document.createElement('button');remove.type='button';remove.className='vrma-icon';this.actionIcon(remove,'Delete',item.name,'M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7m4-7v7');remove.disabled=this.busy;
      remove.setAttribute('aria-label','Delete animation '+item.name);remove.onclick=()=>this.remove(item);
      row.dataset.animationId=item.id;
      const heading=this.document.createElement('div');heading.className='vrma-item-heading';heading.append(play,download);if(!item.system)heading.append(remove);
      row.append(this.ruleEditor(item,label),heading);list.append(row);
    }
    this.document.defaultView.dispatchEvent(new this.document.defaultView.CustomEvent('hlas:local-commands-changed'));
  }
  setPlaying(id){
    this.playingId=id;
    for(const item of [...this.systemItems,...this.items]){
      const button=[...this.el('vrmaItems').querySelectorAll('[data-play-animation]')].find(node=>node.dataset.playAnimation===item.id);
      if(button)this.playIcon(button,item);
    }
  }
  playIcon(button,item){
    const stopping=!item.system&&this.playingId===item.id;
    this.actionIcon(button,stopping?'Stop':'Play',item.name,stopping?'M6 6h12v12H6z':'M8 5v14l11-7z');
    if(!item.system)button.setAttribute('aria-pressed',String(stopping));
  }
  refreshSystem(){this.systemItems=systemAnimations(this.systemRules,!!this.el('avatarAutoGestures')?.checked,this.legacyIntensity,this.document.getElementById('communicationLanguage')?.value||'cs');}
  actionIcon(node,action,name,path){
    node.title=action;node.setAttribute('aria-label',action+' animation '+name);
    node.innerHTML=`<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${path}"/></svg>`;
  }
  async buffer(url){
    const response=await this.fetch(url);if(!response.ok)throw Error('Could not load animation file.');return response.arrayBuffer();
  }
  export(kind,label){
    if(!this.ready||this.busy)return;
    try{
      const buffer=this.exportGesture(kind);
      const window=this.document.defaultView,url=window.URL.createObjectURL(new window.Blob([buffer],{type:'model/gltf-binary'}));
      const link=this.document.createElement('a');link.href=url;link.download='mika-'+kind+'.vrma';this.document.body.append(link);link.click();link.remove();
      window.setTimeout(()=>window.URL.revokeObjectURL(url),30000);
      this.note('Exported: '+label+'. In Blender, open the same VRM avatar first, then this VRMA file.');
    }catch(error){this.note('Export failed: '+error.message,true);}
  }
  async upload(){
    const files=[...this.el('vrmaUpload').files];if(!files.length||this.busy)return;
    this.busy=true;this.render();
    try{
      for(const file of files){
        if(!/\.vrma$/i.test(file.name)||file.size>10*1024*1024)throw Error('Select VRMA up to 10 MiB.');
        this.note('Kontroluji '+file.name+'…');const data=await file.arrayBuffer();await this.loadAnimation(data);
        await this.request('/api/animations/upload?name='+encodeURIComponent(file.name),{method:'POST',headers:{'X-Local-Token':this.document.defaultView.HlasSettings.csrf},body:data});
      }
      this.note('Animations saved. Use the play icon to play them.');
    }catch(error){this.note('Import failed: '+error.message,true);}
    finally{
      try{this.items=(await this.request('/api/animations')).items;}catch{}
      this.el('vrmaUpload').value='';this.busy=false;this.render();
    }
  }
  async play(item,options={}){
    const automatic=!!options.automatic;
    if(this.busy||!this.ready)return false;
    if(!automatic){this.busy=true;this.render();}
    try{
      if(item.system){if(options.valid&&!options.valid())return false;this.playSystem(item,options);this.note('Playing: '+item.name+'.');return true;}
      let animation=this.cache.get(item.id);
      if(!animation){animation=await this.loadAnimation(await this.buffer(item.url));this.cache.set(item.id,animation);}
      if(options.valid&&!options.valid())return false;
      this.playAnimation(animation,{...options,item});this.setPlaying(item.id);this.note('Playing: '+item.name+'.');return true;
    }catch(error){this.note('Playback failed: '+error.message,true);return false;}
    finally{if(!automatic){this.busy=false;this.render();}}
  }
  ruleEditor(item,label){
    const d=this.document,detail=d.createElement('details'),summary=d.createElement('summary');
    summary.textContent=label;summary.title=this.document.defaultView.HlasI18n?.t("Edit name and automatic triggers")||'Edit name and automatic triggers';detail.className='vrma-rules';detail.append(summary);
    detail.setAttribute('name','avatar-animation-settings');
    summary.addEventListener('click',()=>{
      if(!detail.open)for(const other of this.el('vrmaItems').querySelectorAll('details[open]'))if(other!==detail)other.open=false;
    });
    const language=this.document.getElementById('communicationLanguage')?.value||'cs';
    const rules={description:'',idleEnabled:false,events:[],cooldown:30,...item.rules};
    const commandsByLanguage={cs:rules.commands||[],...rules.commandsByLanguage};
    rules.commands=commandsByLanguage[language]||[];
    const field=(title,node)=>{const label=d.createElement('label');label.textContent=title;if(node.type==='checkbox')label.prepend(node);else label.append(node);detail.append(label);return node;};
    const title=field('Name',d.createElement('input'));title.name='name';title.value=item.system?item.rules.name:item.name;title.maxLength=160;
    let intensity;
    if(item.system){
      intensity=field('Gesture intensity',d.createElement('select'));intensity.name='intensity';
      for(const value of [.5,1,1.5,2]){const option=d.createElement('option');option.value=String(value);option.textContent=(value*100)+' %';intensity.append(option);}
      intensity.value=String(item.rules.intensity);
    }
    const description=field('Popis (pro orientaci)',d.createElement('textarea'));description.name='description';description.value=rules.description;description.maxLength=1000;
    const commands=field('Voice commands (one per line)',d.createElement('textarea'));commands.name='commands';commands.rows=2;commands.maxLength=1451;commands.value=(rules.commands||[]).join('\n');
    const commandHint=d.createElement('p');commandHint.className='hint';commandHint.textContent='Up to 12 commands of 120 characters each. Say the address followed by a command (e.g. Mika, bow). Commands match the whole phrase, ignoring case, accents and punctuation. Shared commands choose one animation at random. Clear the field to disable voice activation.';detail.append(commandHint);
    const clickPicker=d.createElement('div');clickPicker.className='animation-click-picker';
    const clickRow=d.createElement('div');clickRow.className='animation-click-row';
    const clickLabel=d.createElement('label');clickLabel.className='checkbox';
    const clickEnabled=d.createElement('input');clickEnabled.type='checkbox';clickEnabled.name='clickEnabled';clickEnabled.checked=!!rules.clickEnabled;clickLabel.append(clickEnabled,' Klik na avatara');
    const choose=d.createElement('button');choose.type='button';choose.className='secondary';choose.setAttribute('aria-expanded','false');
    const options=d.createElement('fieldset');options.className='animation-click-options';options.id='animationClickParts-'+item.id;options.hidden=true;choose.setAttribute('aria-controls',options.id);
    const legend=d.createElement('legend');legend.textContent='Oblasti dvojkliku';options.append(legend);
    const bodyAreas=d.createElement('div');bodyAreas.className='animation-click-body';
    const specialAreas=d.createElement('div');specialAreas.className='animation-click-specials';
    options.append(bodyAreas,specialAreas);
    const clickParts=[];
    const updateChoice=()=>{choose.textContent='Vybrat oblasti ('+clickParts.filter(([,input])=>input.checked).length+') ▾';};
    for(const [part,text] of [...CLICK_AREAS].sort((a,b)=>(this.document.defaultView.HlasI18n?.t(a[1])||a[1]).localeCompare(this.document.defaultView.HlasI18n?.t(b[1])||b[1],this.document.defaultView.HlasI18n?.locale||'cs',{sensitivity:'base'}))){const label=d.createElement('label'),input=d.createElement('input');label.className='checkbox';input.type='checkbox';input.dataset.clickPart=part;input.checked=(rules.clickParts||[]).includes(part);input.onchange=updateChoice;label.append(input,' '+text);(['any','outside'].includes(part)?specialAreas:bodyAreas).append(label);clickParts.push([part,input]);}
    choose.onclick=()=>{options.hidden=!options.hidden;choose.setAttribute('aria-expanded',String(!options.hidden));};
    const updateEnabled=()=>{choose.disabled=!clickEnabled.checked||this.busy;options.disabled=!clickEnabled.checked||this.busy;if(!clickEnabled.checked){options.hidden=true;choose.setAttribute('aria-expanded','false');}};
    clickEnabled.onchange=updateEnabled;updateChoice();updateEnabled();clickRow.append(clickLabel,choose);clickPicker.append(clickRow,options);
    const clickHint=d.createElement('p');clickHint.className='hint';clickHint.textContent='Triggered by a left-button double-click. Anywhere means the avatar only; Outside avatar means the preview background. Selected areas are retained when disabled.';clickPicker.append(clickHint);detail.append(clickPicker);
    const idle=d.createElement('input');idle.name='idleEnabled';idle.type='checkbox';idle.checked=rules.idleEnabled;
    const idleLabel=field('Use when idle ',idle);idleLabel.parentElement.className='checkbox';
    const selected=[];
    for(const [event,text] of [['wake','After the start phrase'],['question-end','When a voice question ends'],['stop','After the stop phrase'],['thinking','While waiting for a response'],['speaking','During spoken responses']]){
      const input=d.createElement('input');input.dataset.event=event;input.type='checkbox';input.checked=rules.events.includes(event);selected.push([event,input]);
      field(text+' ',input).parentElement.className='checkbox';
    }
    const cooldown=field('Minimum repeat interval (seconds)',d.createElement('input'));cooldown.name='cooldown';cooldown.type='number';cooldown.min=0;cooldown.max=3600;cooldown.step=1;cooldown.value=rules.cooldown;
    const repeats=field('Repeat count (1–20)',d.createElement('input'));repeats.name='repeatCount';repeats.type='number';repeats.min=1;repeats.max=20;repeats.step=1;repeats.value=rules.repeatCount??1;
    const height=field('Height correction (cm)',d.createElement('input'));height.name='heightOffsetCm';height.type='number';height.min=-100;height.max=100;height.step='any';height.value=rules.heightOffsetCm??'';
    const timing=d.createElement('div');timing.className='appearance-grid animation-timing';detail.insertBefore(timing,cooldown.parentElement);timing.append(cooldown.parentElement,repeats.parentElement,height.parentElement);
    const save=d.createElement('button');save.type='button';save.className='secondary';save.textContent='Save animation';save.disabled=this.busy;
    save.onclick=()=>{if(!repeats.reportValidity()||!cooldown.reportValidity()||!height.reportValidity())return;return this.saveRules(item,{id:item.id,name:title.value,description:description.value,idleEnabled:idle.checked,events:selected.filter(([,input])=>input.checked).map(([event])=>event),cooldown:Number(cooldown.value),repeatCount:Number(repeats.value),heightOffsetCm:height.value===''?null:Number(height.value),commandsByLanguage:{...commandsByLanguage,[language]:commands.value.split(/\r?\n/).map(text=>text.trim()).filter(Boolean)},clickEnabled:clickEnabled.checked,clickParts:clickParts.filter(([,input])=>input.checked).map(([part])=>part),commands:commands.value.split(/\r?\n/).map(text=>text.trim()).filter(Boolean),...(item.system?{intensity:Number(intensity.value)}:{})});};
    detail.append(save);
    return detail;
  }
  async resetSystemRules(){
    if(this.busy||!this.systemItems.length)return;
    this.busy=true;this.el('resetSystemAnimations').disabled=true;
    try{
      const next=Object.fromEntries(this.systemItems.map(item=>[item.kind,{...item.defaults}]));
      await this.request('/api/settings',{method:'POST',headers:{'Content-Type':'application/json','X-Local-Token':this.document.defaultView.HlasSettings.csrf},body:JSON.stringify({values:{systemAnimationRules:next}})});
      this.systemRules=next;this.refreshSystem();
      this.document.defaultView.dispatchEvent(new this.document.defaultView.CustomEvent('hlas:animation-rules'));
      this.document.defaultView.HlasSettings.notify?.('Default assignments restored for all system animations.');
      this.busy=false;this.render();
    }catch(error){
      this.note('Reset failed: '+error.message,true);
      this.document.defaultView.HlasSettings.notify?.('Could not restore defaults.',true);
    }finally{this.busy=false;this.el('resetSystemAnimations').disabled=!this.systemItems.length;}
  }
  async saveRules(item,body){
    if(this.busy)return;this.busy=true;
    try{
      if(item.system){
        const {id,...rule}=body;
        const next={...this.systemRules,[item.kind]:rule};
        await this.request('/api/settings',{method:'POST',headers:{'Content-Type':'application/json','X-Local-Token':this.document.defaultView.HlasSettings.csrf},body:JSON.stringify({values:{systemAnimationRules:next}})});
        this.systemRules=next;this.refreshSystem();
      }else this.items=(await this.request('/api/animations/update',{method:'POST',headers:{'Content-Type':'application/json','X-Local-Token':this.document.defaultView.HlasSettings.csrf},body:JSON.stringify(body)})).items;
      this.document.defaultView.HlasSettings.notify?.('Animation settings saved.');
      this.document.defaultView.dispatchEvent(new this.document.defaultView.CustomEvent('hlas:animation-rules'));
      this.busy=false;this.render();
    }catch(error){this.note('Not saved: '+error.message,true);this.document.defaultView.HlasSettings.notify?.('Unable to save animation settings.',true);}
    finally{this.busy=false;}
  }

  async remove(item){
    if(this.busy||item.system)return;this.busy=true;this.render();
    try{
      this.items=(await this.request('/api/animations/delete',{method:'POST',headers:{'Content-Type':'application/json','X-Local-Token':this.document.defaultView.HlasSettings.csrf},body:JSON.stringify({id:item.id})})).items;
      this.cache.delete(item.id);this.stopAnimation();this.note('Animation deleted.');
    }catch(error){this.note('Deletion failed: '+error.message,true);}
    finally{this.busy=false;this.render();}
  }
}
