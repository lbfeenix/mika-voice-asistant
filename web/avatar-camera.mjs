// OrbitControls treats Shift + left drag as pan internally. Disable that alias
// without changing its standard left/middle/right mouse controls.
export function blockShiftLeftDrag(element){
  const block=event=>{if(event.button===0&&event.shiftKey){event.preventDefault();event.stopImmediatePropagation();}};
  element.addEventListener('pointerdown',block,true);
  return ()=>element.removeEventListener('pointerdown',block,true);
}

// OrbitControls position + target encode pan, orbit rotation and zoom. Keep
// camera state separate from the animated humanoid bones.
export class AvatarCamera {
  constructor({camera,controls,view,frame,persist,notify=()=>{},schedule=(...args)=>globalThis.setTimeout(...args),cancel=(...args)=>globalThis.clearTimeout(...args)}){
    Object.assign(this,{camera,controls,view,frame,persist,notify,schedule,cancel});
    this.interacting=false;this.lastObserved=null;this.lastView=null;this.id=null;this.cache=new Map();this.dirty=false;this.custom=false;this.timer=null;this.chain=Promise.resolve();
    controls.addEventListener('start',()=>{this.interacting=!!this.id;});
    controls.addEventListener('change',()=>{
      if(!this.id||(!this.interacting&&!this.dirty))return;
      const pose=this.capture();
      if(this.samePose(pose,this.lastObserved))return;
      this.lastObserved=pose;this.dirty=true;this.custom=true;this.defer();
    });
    controls.addEventListener('end',()=>{this.interacting=false;if(this.dirty)this.defer();});
  }
  samePose(a,b){return !!a&&!!b&&a.view===b.view&&['position','target'].every(key=>a[key].every((value,i)=>Math.abs(value-b[key][i])<=1e-6));}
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
    this.dirty=false;this.interacting=false;
    const damping=this.controls.enableDamping;this.controls.enableDamping=false;
    this.controls.update();change();this.controls.update();this.controls.enableDamping=damping;this.lastObserved=this.capture();
  }
  activate(id,saved){
    this.cancel(this.timer);this.timer=null;this.id=id;this.dirty=false;
    if(!this.cache.has(id))this.cache.set(id,saved||null);
    const pose=this.cache.get(id);this.custom=!!pose;this.lastView=pose?.view||this.view();
    this.settle(()=>{
      this.frame(this.lastView);
      if(this.custom){this.camera.position.fromArray(pose.position);this.controls.target.fromArray(pose.target);}
    });
    if(this.lastView!==this.view())this.changeView();
  }
  changeView(){
    if(!this.id||this.lastView===this.view())return this.chain;
    this.cancel(this.timer);this.timer=null;
    this.settle(()=>{
      const position=this.camera.position.clone(),target=this.controls.target.clone();
      this.frame(this.lastView);
      const pan=target.clone().sub(this.controls.target),oldDistance=this.camera.position.distanceTo(this.controls.target);
      this.frame(this.view());
      const ratio=this.camera.position.distanceTo(this.controls.target)/Math.max(1e-8,oldDistance);
      const orbit=position.sub(target).multiplyScalar(ratio);
      this.controls.target.add(pan);this.camera.position.copy(this.controls.target).add(orbit);
    });
    this.lastView=this.view();
    if(this.custom){this.dirty=true;return this.flush();}
    return this.chain;
  }
  reset(){
    if(!this.id)return;
    this.cancel(this.timer);this.timer=null;this.custom=false;this.cache.set(this.id,null);
    this.lastView=this.view();this.settle(()=>this.frame(this.lastView));return this.write(this.id,null);
  }
}
