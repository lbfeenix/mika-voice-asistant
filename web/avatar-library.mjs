// The same controls move into the conversation settings drawer.
export class AvatarLibraryUI {
  constructor({document,fetch,loadModel}){
    this.document=document;this.fetch=fetch.bind(document.defaultView);this.loadModel=loadModel;this.items=[];this.selected='builtin';this.loaded=null;this.busy=true;this.csrf='';
    this.el=id=>document.getElementById(id);
    this.el('avatarModel').onchange=()=>this.choose(this.el('avatarModel').value);
    this.el('avatarUpload').onchange=()=>this.upload();
    this.el('avatarDelete').onclick=()=>this.remove();
  }
  note(text,error=false){this.el('avatarLibraryStatus').textContent=text;this.el('avatarLibraryStatus').className=error?'hint error':'hint';}
  controls(){
    this.el('avatarModel').disabled=this.busy||!this.items.length;
    this.el('avatarUpload').disabled=this.busy;
    this.el('avatarDelete').disabled=this.busy||this.selected==='builtin';
  }
  render(){
    const select=this.el('avatarModel');select.replaceChildren();
    for(const item of this.items){const option=this.document.createElement('option');option.value=item.id;option.textContent=item.name;select.append(option);}
    select.value=this.selected;
    const item=this.items.find(item=>item.id===this.selected);
    this.el('avatarModelInfo').textContent=item?[item.title,item.author&&'Autor: '+item.author,'VRM '+item.version,
      item.size&&(item.size/1024/1024).toFixed(1)+' MiB',item.license&&'Licence: '+item.license].filter(Boolean).join(' · '):'';
    this.controls();
  }
  async api(path,body){
    const response=await this.fetch(path,body===undefined?{}:{method:'POST',headers:{'Content-Type':'application/json','X-Local-Token':this.csrf},body:JSON.stringify(body)});
    const result=await response.json();if(!response.ok)throw Error(result.error||'Požadavek na knihovnu selhal.');return result;
  }
  async refresh(){const data=await this.api('/api/avatars');this.items=data.items;this.selected=data.selected;this.csrf=data.csrf;this.render();}
  async start(){
    try{
      await this.refresh();
      try{const item=this.items.find(item=>item.id===this.selected);await this.loadModel(item.url,item);this.loaded=this.selected;this.note('Vyber postavu nebo přidej vlastní VRM.');}
      catch(error){
        if(this.selected==='builtin')throw error;
        const fallback=this.items.find(item=>item.id==='builtin');await this.loadModel(fallback.url,fallback);
        await this.api('/api/avatars/select',{id:'builtin'});this.selected=this.loaded='builtin';
        this.note('Vybraný model nelze zobrazit. Načtena záložní postava. '+error.message,true);
      }
    }catch(error){this.note(error.message,true);throw error;}
    finally{this.busy=false;this.render();}
  }
  async choose(id){
    if(this.busy)return;
    const item=this.items.find(item=>item.id===id);if(!item)return;
    const previous=this.loaded;this.busy=true;this.controls();this.note('Načítám vybranou postavu…');
    let changed=false;
    try{
      await this.loadModel(item.url,item);changed=true;
      await this.api('/api/avatars/select',{id});this.selected=this.loaded=id;this.note('Vybraná postava byla uložena.');
    }catch(error){
      if(changed&&previous){try{const old=this.items.find(item=>item.id===previous);await this.loadModel(old.url,old);}catch{}}
      this.note('Postavu se nepodařilo vybrat: '+error.message,true);
    }finally{this.busy=false;this.render();}
  }
  async upload(){
    const input=this.el('avatarUpload'),files=[...input.files];if(this.busy||!files.length)return;
    this.busy=true;this.controls();let added=0;
    try{
      for(const file of files){
        if(!/\.vrm$/i.test(file.name)||file.size>50*1024*1024)throw Error('Vyber VRM soubory do 50 MiB.');
        this.note(`Nahrávám ${file.name}…`);
        const response=await this.fetch('/api/avatars/upload?name='+encodeURIComponent(file.name),{method:'POST',headers:{'Content-Type':'model/gltf-binary','X-Local-Token':this.csrf},body:file});
        const result=await response.json();if(!response.ok)throw Error(result.error||'Nahrání selhalo.');added++;
      }
      this.note(`Přidáno postav: ${added}. Vyber je v seznamu.`);
    }catch(error){this.note(`Přidáno postav: ${added}. ${error.message}`,true);}
    finally{
      input.value='';try{await this.refresh();}catch(error){this.note(error.message,true);}
      this.busy=false;this.controls();
    }
  }
  async remove(){
    if(this.busy||this.selected==='builtin')return;
    this.busy=true;this.controls();const selected=this.selected;
    try{
      // Load the fallback before deletion; a broken renderer must not leave
      // the current model removed from disk while still selected in the UI.
      const fallback=this.items.find(item=>item.id==='builtin');await this.loadModel(fallback.url,fallback);
      await this.api('/api/avatars/delete',{id:selected});this.loaded='builtin';
      await this.refresh();this.note('Postava byla smazána. Používám záložní postavu.');
    }catch(error){
      try{await this.refresh();if(this.selected===selected){const item=this.items.find(item=>item.id===selected);await this.loadModel(item.url,item);}}catch{}
      this.note('Mazání se nepodařilo: '+error.message,true);
    }finally{this.busy=false;this.render();}
  }
}
