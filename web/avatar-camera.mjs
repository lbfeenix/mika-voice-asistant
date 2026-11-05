// OrbitControls position + target encode pan, orbit rotation and zoom. Keep
// camera state separate from the animated humanoid bones.
export class AvatarCamera {
  constructor({camera,controls,view,frame,persist,notify=()=>{},schedule=(...args)=>globalThis.setTimeout(...args),cancel=(...args)=>globalThis.clearTimeout(...args)}){
    Object.assign(this,{camera,controls,view,frame,persist,notify,schedule,cancel});
    this.id=null;this.cache=new Map();this.dirty=false;this.custom=false;this.timer=null;this.chain=Promise.resolve();
    controls.addEventListener('start',()=>{if(this.id){this.dirty=true;this.custom=true;}});
    controls.addEventListener('change',()=>{if(this.dirty)this.defer();});
    controls.addEventListener('end',()=>{if(this.dirty)this.defer();});
  }
  defer(){this.cancel(this.timer);this.timer=this.schedule(()=>this.flush(),750);}
  capture(){return{view:this.view(),position:this.camera.position.toArray(),target:this.controls.target.toArray()};}
  write(id,pose){
    const request=this.chain.then(()=>this.persist(id,pose));
    this.chain=request.then(()=>{this.notify(pose?'Pohled avatara uložen.':'Pohled avatara obnoven.');},error=>{
      // Retain a failed write for retry on the next interaction/page exit,
      // without overwriting a newer pose or a reset already queued after it.
      if(this.id===id&&this.cache.get(id)===pose)this.dirty=true;
      this.notify('Pohled avatara se nepodařilo uložit: '+error.message,true);
    });
    return this.chain;
  }
  flush(){
    this.cancel(this.timer);this.timer=null;
    if(!this.dirty||!this.id)return this.chain;
    this.dirty=false;const pose=this.capture();this.cache.set(this.id,pose);
    return this.write(this.id,pose);
  }
  settle(change){
    // Drain residual orbit/pan damping before replacing the pose, so a reset
    // cannot drift back toward the previous rotation on subsequent frames.
    this.dirty=false;
    const damping=this.controls.enableDamping;this.controls.enableDamping=false;
    this.controls.update();change();this.controls.update();this.controls.enableDamping=damping;
  }
  activate(id,saved){
    this.cancel(this.timer);this.timer=null;this.id=id;this.dirty=false;
    if(!this.cache.has(id))this.cache.set(id,saved||null);
    const pose=this.cache.get(id);this.custom=!!pose&&pose.view===this.view();
    this.settle(()=>{
      this.frame();
      if(this.custom){this.camera.position.fromArray(pose.position);this.controls.target.fromArray(pose.target);}
    });
  }
  reset(){
    if(!this.id)return;
    this.cancel(this.timer);this.timer=null;this.custom=false;this.cache.set(this.id,null);
    this.settle(()=>this.frame());return this.write(this.id,null);
  }
}
