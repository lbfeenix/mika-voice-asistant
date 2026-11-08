import {CLICK_AREAS} from './avatar-clicks.mjs';
import {systemAnimations} from './avatar-system.mjs';
import {animationDurationLabel} from './avatar-gestures.mjs';

export class VRMAUI {
  constructor({document,fetch,exportGesture,loadAnimation,playAnimation,stopAnimation,playSystem}){
    Object.assign(this,{document,exportGesture,loadAnimation,playAnimation,stopAnimation,playSystem});
    this.fetch=fetch.bind(document.defaultView);this.ready=false;this.busy=false;this.items=[];this.systemRules={};this.systemItems=[];this.cache=new Map();this.playingId=null;
    this.editors=new Map();this.pendingSaves=new Map();this.saveErrors=new Set();this.saving=false;this.savePromise=Promise.resolve();
    this.el=id=>document.getElementById(id);
    document.defaultView.addEventListener('hlas:communication-language',()=>{this.flush();this.refreshSystem();this.render();document.defaultView.dispatchEvent(new document.defaultView.CustomEvent('hlas:animation-rules'));});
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
    document.defaultView.addEventListener('pagehide',()=>{void this.flush();});
    document.addEventListener('visibilitychange',()=>{if(document.hidden)void this.flush();});
  }
  note(text,error=false){const node=this.el('vrmaStatus');node.textContent=text;node.classList.toggle('error',error);}
  setReady(value){this.ready=value;this.render();}
  async request(path,options){
    const response=await this.fetch(path,options);const body=await response.json();
    if(!response.ok)throw Error(body.error||'Request failed.');return body;
  }
  async start(){
    try{const config=await this.request('/api/settings');this.systemRules=config.values?.systemAnimationRules||{};this.distributionRules=config.defaults?.systemAnimationRules;this.legacyIntensity=config.values?.avatarGestureIntensity===undefined?undefined:Number(config.values.avatarGestureIntensity);this.refreshSystem();this.items=(await this.request('/api/animations')).items;this.render();this.note('Click an animation name to configure triggers. Use the icons to play or download it.');}
    catch(error){this.note('Knihovna VRMA: '+error.message,true);}
  }
  render(){
    for(const button of this.document.querySelectorAll('[data-export-animation]'))button.disabled=!this.ready||this.busy;
    this.el('vrmaUpload').disabled=!this.ready||this.busy;
    this.el('resetSystemAnimations').disabled=this.busy||!this.systemItems.length;
    const list=this.el('vrmaItems'),active=this.document.activeElement;
    const selection=active&&typeof active.selectionStart==='number'?[active.selectionStart,active.selectionEnd]:null;
    const existing=new Map([...list.querySelectorAll('.vrma-item')].map(row=>[row.dataset.animationId,row]));
    const nodes=[],present=new Set();
    let group=null;
    const byName=new Intl.Collator(this.document.defaultView.HlasI18n?.locale||'cs',{sensitivity:'base',numeric:true});
    const sorted=items=>[...items].sort((a,b)=>byName.compare(a.name,b.name)||a.id.localeCompare(b.id));
    for(const item of [...sorted(this.systemItems),...sorted(this.items)]){
      const title=item.system?'Built-in animations':'Uploaded animations';
      if(group!==title){const heading=this.document.createElement('h4'),label=this.document.createElement('span');label.textContent=title;heading.append(label,` (${item.system?this.systemItems.length:this.items.length})`);heading.className='vrma-group-title';nodes.push(heading);group=title;}
      present.add(item.id);
      const cached=existing.get(item.id);
      if(cached&&this.editors.has(item.id)){this.editors.get(item.id).switchLanguage();nodes.push(cached);continue;}
      const row=this.document.createElement('div');row.className='vrma-item';
      const label=item.name+(Number.isFinite(item.duration)?` (${animationDurationLabel(item.duration)})`:'');
      const play=this.document.createElement('button');play.type='button';play.className='vrma-icon';this.actionIcon(play,'Play',item.name,'M8 5v14l11-7z');play.disabled=!this.ready||this.busy;
      play.dataset.playAnimation=item.id;this.playIcon(play,item);
      play.onclick=()=>{const current=this.findItem(item.id);if(!current)return;if(!current.system&&this.playingId===current.id){this.stopAnimation(true);return;}return this.play(current);};
      const download=this.document.createElement('a');download.className='vrma-icon';download.dataset.downloadAnimation=item.id;this.actionIcon(download,'Download',item.name,'M12 3v12m-5-5 5 5 5-5M5 16v5h14v-5');download.href=item.url||'#';download.download=item.name+'.vrma';if(item.system)download.onclick=event=>{event.preventDefault();const current=this.findItem(item.id)||item;this.export(current.kind,current.name);};
      const remove=this.document.createElement('button');remove.type='button';remove.className='vrma-icon';this.actionIcon(remove,'Delete',item.name,'M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7m4-7v7');remove.disabled=this.busy;
      remove.dataset.removeAnimation=item.id;remove.setAttribute('aria-label','Delete animation '+item.name);remove.onclick=()=>this.remove(this.findItem(item.id)||item);
      row.dataset.animationId=item.id;
      const heading=this.document.createElement('div');heading.className='vrma-item-heading';heading.append(play,download);if(!item.system)heading.append(remove);
      const editor=this.ruleEditor(item,label);editor.open=!!cached?.querySelector('.vrma-rules')?.open;
      row.append(editor,heading);nodes.push(row);
    }
    // Reuse editor nodes: saving, playback and language changes must preserve drafts.
    let cursor=list.firstChild;
    for(const node of nodes){if(node===cursor)cursor=cursor.nextSibling;else list.insertBefore(node,cursor);}
    const keep=new Set(nodes);for(const node of [...list.children])if(!keep.has(node))node.remove();
    for(const id of [...this.editors.keys()])if(!present.has(id))this.dropEditor(id);
    this.syncRows(true);
    if(active?.isConnected&&this.document.activeElement!==active){active.focus({preventScroll:true});if(selection)active.setSelectionRange(...selection);}
    this.document.defaultView.dispatchEvent(new this.document.defaultView.CustomEvent('hlas:local-commands-changed'));
  }
  findItem(id){return [...this.systemItems,...this.items].find(item=>item.id===id);}
  dropEditor(id){
    const editor=this.editors.get(id);if(editor)this.document.defaultView.clearTimeout(editor.timer);
    this.editors.delete(id);for(const [key,job] of this.pendingSaves)if(job.item.id===id)this.pendingSaves.delete(key);
    for(const key of this.saveErrors)if(key.startsWith(id+':'))this.saveErrors.delete(key);
  }
  syncRows(refreshNames=false){
    for(const row of this.el('vrmaItems').querySelectorAll('.vrma-item')){
      const item=this.findItem(row.dataset.animationId);if(!item)continue;
      row.querySelector('summary').textContent=item.name+(Number.isFinite(item.duration)?` (${animationDurationLabel(item.duration)})`:'');
      const play=row.querySelector('[data-play-animation]');play.disabled=!this.ready||this.busy;this.playIcon(play,item);
      const remove=row.querySelector('[data-remove-animation]');if(remove){remove.disabled=this.busy;remove.setAttribute('aria-label','Delete animation '+item.name);}
      const download=row.querySelector('[data-download-animation]');download.download=item.name+'.vrma';download.setAttribute('aria-label','Download animation '+item.name);
      const editor=this.editors.get(item.id);editor?.syncName(item,refreshNames);if(editor)editor.status(editor.statusText,editor.statusError);
    }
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
  refreshSystem(){this.systemItems=systemAnimations(this.systemRules,!!this.el('avatarAutoGestures')?.checked,this.legacyIntensity,this.document.getElementById('communicationLanguage')?.value||'cs',this.distributionRules);}
  actionIcon(node,action,name,path){
    node.title=action;node.setAttribute('aria-label',action+' animation '+name);
    node.innerHTML=`<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${path}"/></svg>`;
  }
  async buffer(url){
    const response=await this.fetch(url);if(!response.ok)throw Error('Could not load animation file.');return response.arrayBuffer();
  }
  export(kind,label,flush=true){
    if(!this.ready||this.busy)return;
    if(flush&&(this.saving||this.pendingSaves.size||[...this.editors.values()].some(editor=>editor.dirty&&editor.valid())))return this.flush().then(()=>this.export(kind,this.findItem('system-'+kind)?.name||label,false));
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
    this.busy=true;await this.flush(true);this.render();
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
      this.el('vrmaUpload').value='';this.busy=false;this.render();void this.flushSaves();
    }
  }
  async play(item,options={}){
    const automatic=!!options.automatic;
    if(this.busy||!this.ready)return false;
    if(!automatic){
      const pending=this.saving||this.pendingSaves.size||[...this.editors.values()].some(editor=>editor.dirty&&editor.valid());
      this.busy=true;if(pending)await this.flush(true);item=this.findItem(item.id)||item;this.render();
    }
    try{
      if(item.system){if(options.valid&&!options.valid())return false;this.playSystem(item,options);this.note('Playing: '+item.name+'.');return true;}
      let animation=this.cache.get(item.id);
      if(!animation){animation=await this.loadAnimation(await this.buffer(item.url));this.cache.set(item.id,animation);}
      if(options.valid&&!options.valid())return false;
      this.playAnimation(animation,{...options,item});this.setPlaying(item.id);this.note('Playing: '+item.name+'.');return true;
    }catch(error){this.note('Playback failed: '+error.message,true);return false;}
    finally{if(!automatic){this.busy=false;this.render();void this.flushSaves();}}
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
    const title=field('Name',d.createElement('input'));title.name='name';title.value=item.system?item.rules.name:item.name;title.maxLength=160;title.required=true;
    let intensity,danceEnabled,danceBpm;
    if(item.system){
      intensity=field('Gesture intensity',d.createElement('select'));intensity.name='intensity';
      for(const value of [.5,1,1.5,2]){const option=d.createElement('option');option.value=String(value);option.textContent=(value*100)+' %';intensity.append(option);}
      intensity.value=String(item.rules.intensity);
    }
    if(!item.system){
      danceEnabled=d.createElement('input');danceEnabled.type='checkbox';danceEnabled.name='danceEnabled';danceEnabled.checked=!!rules.danceEnabled;
      field('Dance animation',danceEnabled).parentElement.className='checkbox';
      danceBpm=field('Animation BPM',d.createElement('input'));danceBpm.name='danceBpm';danceBpm.type='number';danceBpm.min=30;danceBpm.max=300;danceBpm.step='any';danceBpm.value=rules.danceBpm??'';
      const row=d.createElement('div');row.className='appearance-grid animation-dance';detail.insertBefore(row,danceEnabled.parentElement);
      row.append(danceEnabled.parentElement,danceBpm.parentElement);
      const bpmControl=d.createElement('span'),bpmBeat=d.createElement('span');bpmControl.className='animation-bpm-control';bpmBeat.className='animation-bpm-beat';bpmBeat.setAttribute('aria-hidden','true');
      danceBpm.parentElement.append(bpmControl);bpmControl.append(danceBpm,bpmBeat);
      const bpmError=d.createElement('span');bpmError.className='animation-bpm-error';bpmError.id='animation-bpm-error-'+item.id;bpmError.setAttribute('role','alert');bpmError.textContent='Changes are not saved. Enter BPM between 30 and 300, or disable Dance animation.';bpmError.hidden=true;
      bpmControl.parentElement.append(bpmError);danceBpm.setAttribute('aria-describedby',bpmError.id);
      const updateBeat=()=>{
        const bpm=Number(danceBpm.value),valid=!danceBpm.disabled&&Number.isFinite(bpm)&&bpm>=30&&bpm<=300;
        bpmBeat.style.animationDuration=valid?(60/bpm)+'s':'';bpmBeat.classList.toggle('active',valid);
        bpmError.hidden=danceBpm.disabled||valid;danceBpm.setAttribute('aria-invalid',String(!bpmError.hidden));
      };
      danceBpm.addEventListener('input',updateBeat);danceBpm.addEventListener('change',updateBeat);
      danceEnabled.onchange=()=>{danceBpm.disabled=!danceEnabled.checked;danceBpm.required=danceEnabled.checked;updateBeat();};danceEnabled.onchange();
      const hint=d.createElement('p');hint.className='hint';hint.textContent='The BPM tolerance in Music analysis controls which dance animations match. The idle animation interval controls the pause between clips; minimum repeat interval also applies.';detail.append(hint);
    }
    const description=field('Popis (pro orientaci)',d.createElement('textarea'));description.name='description';description.value=rules.description;description.maxLength=1000;
    const commands=field('Voice commands (one per line)',d.createElement('textarea'));commands.name='commands';commands.rows=2;commands.maxLength=809;commands.value=(rules.commands||[]).join('\n');
    const commandHint=d.createElement('p');commandHint.className='hint';commandHint.textContent='Up to 10 commands of 80 characters each. Say the address followed by a command (e.g. Mika, bow). Commands match the whole phrase, ignoring case, accents and punctuation. Shared commands choose one animation at random. Clear the field to disable voice activation.';detail.append(commandHint);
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
    const updateEnabled=()=>{choose.disabled=!clickEnabled.checked;options.disabled=!clickEnabled.checked;if(!clickEnabled.checked){options.hidden=true;choose.setAttribute('aria-expanded','false');}};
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
    cooldown.required=true;repeats.required=true;
    const state=d.createElement('p');state.className='hint animation-save-status';state.setAttribute('role','status');state.setAttribute('aria-live','polite');state.dataset.i18nIgnore='';
    const retry=d.createElement('button');retry.type='button';retry.className='text-button';retry.textContent='Retry saving';retry.hidden=true;
    detail.append(state,retry);
    const editor={item,node:detail,title,language,timer:null,dirty:false,failed:false,saved:new Map(),queued:new Map(),drafts:new Map(),errors:new Map(),savedName:title.value};
    editor.status=(text,error=false)=>{editor.statusText=text;editor.statusError=error;const translated=d.defaultView.HlasI18n?.t(text)||text;if(state.textContent!==translated)state.textContent=translated;state.classList.toggle('error',error);retry.hidden=!error;};
    editor.read=()=>({id:item.id,name:title.value,description:description.value,idleEnabled:idle.checked,events:selected.filter(([,input])=>input.checked).map(([event])=>event),cooldown:Number(cooldown.value),repeatCount:Number(repeats.value),heightOffsetCm:height.value===''?null:Number(height.value),commandsByLanguage:{...commandsByLanguage,[editor.language]:commands.value.split(/\r?\n/).map(text=>text.trim()).filter(Boolean)},clickEnabled:clickEnabled.checked,clickParts:clickParts.filter(([,input])=>input.checked).map(([part])=>part),commands:commands.value.split(/\r?\n/).map(text=>text.trim()).filter(Boolean),...(item.system?{intensity:Number(intensity.value)}:{danceEnabled:danceEnabled.checked,danceBpm:danceBpm.value===''?null:Number(danceBpm.value)})});
    editor.signature=(body=editor.read())=>{const {commandsByLanguage,...values}=body;return JSON.stringify({...values,language:editor.language});};
    editor.valid=()=>{
      const entries=commands.value.split(/\r?\n/).map(text=>text.trim()).filter(Boolean);
      return !!title.value.trim()&&entries.length<=10&&entries.every(text=>text.length<=80&&/[\p{L}\p{N}]/u.test(text)&&!/[\u0000-\u001f]/.test(text))
        &&[...detail.querySelectorAll('input,textarea,select')].every(node=>node.checkValidity())
        &&(!danceBpm||danceBpm.value===''||Number.isFinite(Number(danceBpm.value))&&Number(danceBpm.value)>=30&&Number(danceBpm.value)<=300);
    };
    editor.save=()=>{
      d.defaultView.clearTimeout(editor.timer);editor.timer=null;
      if(!editor.dirty)return;
      if(!editor.valid()){editor.status('Complete valid values to save changes.');return;}
      const body=editor.read(),signature=editor.signature(body);editor.dirty=false;
      editor.failed=editor.errors.has(editor.language);
      if(!editor.failed&&editor.saved.get(editor.language)===signature){editor.status('Animation settings saved.');return;}
      if(!editor.failed&&editor.queued.get(editor.language)===signature)return;
      editor.failed=false;editor.queued.set(editor.language,signature);retry.hidden=true;
      return this.saveRules(item,body,{editor,language:editor.language,signature});
    };
    editor.syncName=(current,refresh)=>{
      const name=current.system?current.rules.name:current.name;
      if(refresh&&current.system&&!this.saving&&!this.pendingSaves.size&&!editor.dirty&&!editor.failed&&title.value===editor.savedName)title.value=name;
      editor.savedName=name;
    };
    editor.switchLanguage=()=>{
      const next=this.document.getElementById('communicationLanguage')?.value||'cs';
      if(next===editor.language)return;
      editor.drafts.set(editor.language,commands.value);editor.language=next;
      const current=this.findItem(item.id);
      commands.value=editor.drafts.get(next)??(current?.rules?.commandsByLanguage?.[next]||commandsByLanguage[next]||[]).join('\n');
      const signature=editor.signature();
      if(!editor.saved.has(next))editor.saved.set(next,signature);
      editor.failed=editor.errors.has(next);editor.dirty=editor.failed||!editor.valid()||signature!==editor.saved.get(next);
      if(editor.failed)editor.status('Not saved: '+editor.errors.get(next),true);
      else if(!editor.valid())editor.status('Complete valid values to save changes.');
      else if(editor.dirty){editor.status('Changes waiting to be saved.');editor.timer=d.defaultView.setTimeout(editor.save,400);}
      else editor.status('Changes are saved automatically.');
    };
    const changed=event=>{
      if(!event.target.matches('input,textarea,select'))return;
      editor.dirty=true;editor.status('Changes waiting to be saved.');d.defaultView.clearTimeout(editor.timer);
      if(event.type==='change')editor.save();else editor.timer=d.defaultView.setTimeout(editor.save,400);
    };
    detail.addEventListener('input',changed);detail.addEventListener('change',changed);
    retry.onclick=()=>{editor.dirty=true;return editor.save();};
    editor.saved.set(language,editor.signature());editor.status('Changes are saved automatically.');
    this.editors.set(item.id,editor);
    return detail;
  }
  async resetSystemRules(){
    if(this.busy||!this.systemItems.length)return;
    this.busy=true;await this.flush(true);this.el('resetSystemAnimations').disabled=true;
    try{
      const next=Object.fromEntries(this.systemItems.map(item=>[item.kind,{...item.defaults}]));
      await this.request('/api/settings',{method:'POST',headers:{'Content-Type':'application/json','X-Local-Token':this.document.defaultView.HlasSettings.csrf},body:JSON.stringify({values:{systemAnimationRules:next}})});
      this.systemRules=next;this.refreshSystem();
      for(const item of this.systemItems)this.dropEditor(item.id);
      this.note('Default assignments restored for all system animations.');
      this.document.defaultView.dispatchEvent(new this.document.defaultView.CustomEvent('hlas:animation-rules'));
      this.document.defaultView.HlasSettings.notify?.('Default assignments restored for all system animations.');
      this.busy=false;this.render();
    }catch(error){
      this.note('Reset failed: '+error.message,true);
      this.document.defaultView.HlasSettings.notify?.('Could not restore defaults.',true);
    }finally{this.busy=false;this.el('resetSystemAnimations').disabled=!this.systemItems.length;void this.flushSaves();}
  }
  saveRules(item,body,context={}){
    this.pendingSaves.set(item.id+':'+(context.language||''),{item,body,...context});
    return this.flushSaves();
  }
  flush(force=false){for(const editor of this.editors.values())editor.save();return this.flushSaves(force);}
  flushSaves(force=false){
    if(this.saving)return this.savePromise;
    if(!this.pendingSaves.size||this.busy&&!force)return Promise.resolve();
    this.saving=true;
    this.savePromise=Promise.resolve().then(async()=>{
      while(this.pendingSaves.size){
        const [key,job]=this.pendingSaves.entries().next().value;this.pendingSaves.delete(key);
        const {item,editor,signature,language}=job;
        const current=()=>editor&&editor.language===language&&!editor.dirty&&editor.signature()===signature;
        if(current())editor.status('Saving animation settings…');
        try{
          let body=job.body;
          if(language){const latest=this.findItem(item.id)?.rules||{};body={...body,commandsByLanguage:{cs:latest.commands||[],...latest.commandsByLanguage,[language]:body.commands}};}
          const options={method:'POST',keepalive:true,headers:{'Content-Type':'application/json','X-Local-Token':this.document.defaultView.HlasSettings.csrf}};
          if(item.system){
            const {id,...rule}=body,next={...this.systemRules,[item.kind]:rule};
            await this.request('/api/settings',{...options,body:JSON.stringify({values:{systemAnimationRules:next}})});
            this.systemRules=next;this.refreshSystem();
          }else this.items=(await this.request('/api/animations/update',{...options,body:JSON.stringify(body)})).items;
          const hadErrors=this.saveErrors.size>0;this.saveErrors.delete(key);
          if(editor){editor.errors.delete(language);editor.saved.set(language,signature);if(current()){editor.failed=false;editor.status('Animation settings saved.');}}
          if(hadErrors&&!this.saveErrors.size)this.note('Animation settings saved.');
          this.syncRows();
          this.document.defaultView.dispatchEvent(new this.document.defaultView.CustomEvent('hlas:animation-rules'));
          this.document.defaultView.dispatchEvent(new this.document.defaultView.CustomEvent('hlas:local-commands-changed'));
        }catch(error){
          editor?.queued.delete(language);
          this.saveErrors.add(key);editor?.errors.set(language,error.message);
          if(editor&&current()){editor.failed=true;editor.dirty=true;editor.status('Not saved: '+error.message,true);}
          this.note('Not saved: '+error.message,true);
          this.document.defaultView.HlasSettings.notify?.('Unable to save animation settings.',true);
        }
      }
    }).finally(()=>{this.saving=false;});
    return this.savePromise;
  }

  async remove(item){
    if(this.busy||item.system)return;this.busy=true;await this.flush(true);this.render();
    try{
      this.items=(await this.request('/api/animations/delete',{method:'POST',headers:{'Content-Type':'application/json','X-Local-Token':this.document.defaultView.HlasSettings.csrf},body:JSON.stringify({id:item.id})})).items;
      this.dropEditor(item.id);this.cache.delete(item.id);this.stopAnimation();this.note('Animation deleted.');
    }catch(error){this.note('Deletion failed: '+error.message,true);}
    finally{this.busy=false;this.render();void this.flushSaves();}
  }
}
