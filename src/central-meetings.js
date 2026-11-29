import * as THREE from 'three';
import {measureMeetingSlots} from './central-meeting-slots.js';
import {createMeetingState} from './central-meeting-state.js';
import {loadMeetingActors} from './central-meeting-actors.js';
import {createMeetingScene} from './central-meeting-scenes.js';
import {createMeetingView} from './central-meeting-view.js';
const MOVE=new Set(['KeyW','KeyA','KeyS','KeyD','ArrowUp','ArrowDown','ArrowLeft','ArrowRight']);
export function createCentralMeetings({scene,camera,rig,renderer,canInteract,onPoseChange,getProfile}){
  const canvas=renderer.domElement,root=new THREE.Group();root.name='Central_meeting_previews';root.visible=false;scene.add(root);
  const ray=new THREE.Raycaster(),eye=new THREE.Vector3(),direction=new THREE.Vector3(),point=new THREE.Vector3(),worldQ=new THREE.Quaternion();ray.firstHitOnly=true;
  const warmth=new Map(),previews=new Map(),proxies=[],groups=new Map();
  let state=null,library=null,collider=null,pointer=null,gesture=null,saved=null,joinedAnchor=null,transition=null,last=null,time=0,viewSlot=null,disposed=false,uiFocused=false;
  const pointers=new Set();
  const view=createMeetingView({scene,camera,canvas,onAction:action=>activate(action),onFocus:active=>{uiFocused=active;if(state)state.focus(active?viewSlot:null);}});
  const dirty=()=>{renderer.shadowMap.needsUpdate=true;};
  const pose=()=>({rig:rig.position.clone(),rotation:rig.quaternion.clone(),camera:camera.position.clone(),angles:camera.rotation.clone()});
  function sync(){
    if(!state||!library)return;
    for(const slot of state.slots){
      const server=state.servers.get(slot.previewServerId),old=previews.get(slot.slotId);
      if(old?.serverId===server.serverId)continue;
      old?.dispose();const next=createMeetingScene(slot,server,groups.get(slot.slotId),library);previews.set(slot.slotId,next);root.add(next.root);next.opacity(slot.opacity);dirty();
    }
  }
  function near(slot){camera.getWorldPosition(eye);const g=groups.get(slot.slotId);return Math.hypot(eye.x-g.x,eye.z-g.z)<g.radius+2&&Math.abs(rig.position.y-g.floorY-.025)<.4;}
  function leave(){
    if(!state?.leave())return false;
    if(saved){rig.position.copy(saved.rig);rig.quaternion.copy(saved.rotation);if(!renderer.xr.isPresenting){camera.position.copy(saved.camera);camera.rotation.copy(saved.angles);}}
    saved=transition=joinedAnchor=null;state.focus(null);uiFocused=false;onPoseChange();canvas.focus({preventScroll:true});dirty();return true;
  }
  function activate(action,id=viewSlot){
    if(!state||!canInteract())return false;
    if(action==='leave')return leave();
    const slot=state.slots.find(s=>s.slotId===id);if(!slot||!near(slot)||state.joined)return false;
    const expected=slot.previewServerId,before=pose(),joined=action==='create'?state.create(id,expected,getProfile()):state.join(id,expected,getProfile());if(!joined)return false;
    saved=before;onPoseChange();sync();viewSlot=id;
    const g=groups.get(id),seat=g.seats[joined.seat],target=g.root.localToWorld(new THREE.Vector3(...seat.position)),facing=new THREE.Vector3(...seat.facing).transformDirection(g.root.matrixWorld);
    const yaw=Math.atan2(-facing.x,-facing.z);
    joinedAnchor=target.clone().add(new THREE.Vector3(0,.4,0)).addScaledVector(facing,1.5).addScaledVector(new THREE.Vector3().crossVectors(facing,new THREE.Vector3(0,1,0)),.8);
    if(renderer.xr.isPresenting){
      camera.getWorldDirection(direction);rig.rotation.y+=yaw-Math.atan2(-direction.x,-direction.z);camera.getWorldPosition(eye);rig.position.add(target.clone().add(new THREE.Vector3(0,.74,0)).sub(eye));
    }else{
      const targetYaw=yaw-rig.rotation.y;transition={from:before,target:target.add(new THREE.Vector3(0,.025,0)),elapsed:0,yaw:camera.rotation.y+Math.atan2(Math.sin(targetYaw-camera.rotation.y),Math.cos(targetYaw-camera.rotation.y))};
    }
    canvas.focus({preventScroll:true});dirty();return true;
  }
  function pick(source){
    if(!state)return null;ray.ray.copy(source.ray);ray.near=.02;ray.far=30;
    const hit=ray.intersectObjects(proxies,false)[0];if(!hit)return null;
    const obstruction=ray.intersectObject(collider,false)[0];if(obstruction&&obstruction.distance<hit.distance-.08)return null;
    return hit.object.userData.slotId;
  }
  function desktopRay(x,y){const r=canvas.getBoundingClientRect();camera.updateWorldMatrix(true,false);ray.setFromCamera(new THREE.Vector2((x-r.left)/r.width*2-1,-(y-r.top)/r.height*2+1),camera);ray.near=.02;ray.far=30;return ray;}
  function down(event){if(!canInteract()||event.button!==0)return;pointers.add(event.pointerId);if(pointers.size>1){gesture=null;return;}gesture={id:event.pointerId,x:event.clientX,y:event.clientY,moved:false};}
  function move(event){pointer=[event.clientX,event.clientY];if(gesture&&Math.hypot(event.clientX-gesture.x,event.clientY-gesture.y)>6)gesture.moved=true;}
  function up(event){
    pointers.delete(event.pointerId);const tap=gesture;gesture=null;if(pointers.size||!tap||tap.id!==event.pointerId||tap.moved||!canInteract()||renderer.xr.isPresenting)return;
    const id=pick(desktopRay(event.clientX,event.clientY));if(id){state.focus(id);viewSlot=id;activate('join',id);}else{state?.focus(null);}
  }
  function cancel(){gesture=null;pointer=null;pointers.clear();state?.hover(null);}
  function hidden(){if(document.hidden)cancel();}
  canvas.addEventListener('pointerdown',down);canvas.addEventListener('pointermove',move);canvas.addEventListener('pointerup',up);canvas.addEventListener('pointercancel',cancel);canvas.addEventListener('pointerleave',cancel);window.addEventListener('blur',cancel);document.addEventListener('visibilitychange',hidden);
  return {
    async load({furniture,floor,collider:body}){
      collider=body;const definitions=measureMeetingSlots(furniture.groups,floor);state=createMeetingState(definitions);
      furniture.groups.forEach(g=>{groups.set(g.id,g);const proxy=new THREE.Mesh(new THREE.CylinderGeometry(g.radius+.08,g.radius+.08,1.85,48),new THREE.MeshBasicMaterial({visible:false,side:THREE.DoubleSide}));proxy.position.set(g.x,g.floorY+.925,g.z);proxy.name='Meeting_module_pick_volume';proxy.userData.slotId=g.id;scene.add(proxy);proxies.push(proxy);});
      for(const slot of definitions.filter(s=>s.levelGroup==='lower')){const g=groups.get(slot.slotId),light=new THREE.PointLight('#ffb46c',0,2.3,2);light.position.set(g.x,g.floorY+(g.id==='grand-lounge'?.42:0)+.58,g.z);scene.add(light);warmth.set(slot.slotId,light);}
      library=await loadMeetingActors(import.meta.env.BASE_URL);if(disposed){library.dispose();return;}sync();
    },
    get seated(){return Boolean(state?.joined);},
    get suppressNotices(){return Boolean(state?.joined||state?.inspected);},
    leave,
    inspectNearest(){
      if(!state)return;camera.getWorldPosition(eye);const nearest=[...state.slots].sort((a,b)=>point.fromArray(a.center).distanceToSquared(eye)-new THREE.Vector3(...b.center).distanceToSquared(eye))[0];
      if(nearest){state.focus(nearest.slotId);viewSlot=nearest.slotId;}
    },
    handleKey(event){
      if(!state||event.repeat||event.target.closest?.('.central-meeting-actions'))return false;
      if(state.joined){if(MOVE.has(event.code)||event.code==='KeyR'){leave();return false;}if(event.code==='Escape'||event.code==='Space'){leave();return true;}}
      if(event.code==='Tab'&&event.target===canvas){const at=state.slots.findIndex(s=>s.slotId===state.inspected),index=(at+(event.shiftKey?-1:1)+state.slots.length)%state.slots.length;state.focus(state.slots[index].slotId);viewSlot=state.slots[index].slotId;return true;}
      if(event.code==='Escape'){state.focus(null);return false;}
      if(event.code==='Enter'&&state.inspected)return activate('join',state.inspected);
      if(event.code==='KeyN'&&state.inspected)return activate('create',state.inspected);
      return false;
    },
    activateRay(source){if(!canInteract())return false;ray.ray.copy(source.ray);ray.near=.02;ray.far=30;const action=view.rayAction(ray);if(action)return action==='blocked'||activate(action);const id=pick(source);if(!id)return false;state.focus(id);viewSlot=id;activate('join',id);return true;},
    update(now,delta,{active,controllers=[]}={}){
      if(disposed||!state||!library)return;root.visible=active;
      if(!active||document.hidden){last=null;view.update(null,false);return;}
      const dt=last===null?0:Math.max(0,now-last);last=now;time+=delta;
      if(canInteract()){
        let hover=null;
        if(renderer.xr.isPresenting){for(const controller of controllers){if(!controller.visible)continue;controller.updateWorldMatrix(true,false);const r=new THREE.Raycaster(controller.getWorldPosition(new THREE.Vector3()),new THREE.Vector3(0,0,-1).applyQuaternion(controller.getWorldQuaternion(worldQ)));hover=pick(r);if(hover)break;}}
        else if(pointer&&!uiFocused)hover=pick(desktopRay(...pointer));
        state.hover(hover);
      }else state.hover(null);
      state.tick(dt);sync();
      for(const slot of state.slots){const preview=previews.get(slot.slotId);preview.opacity(slot.opacity);preview.update(time);if(warmth.has(slot.slotId))warmth.get(slot.slotId).intensity=preview.warmth;}
      if(transition){const t=transition;t.elapsed+=delta;const a=THREE.MathUtils.smoothstep(t.elapsed/.45,0,1);rig.position.lerpVectors(t.from.rig,t.target,a);camera.position.lerpVectors(t.from.camera,new THREE.Vector3(0,.74,0),a);camera.rotation.set(THREE.MathUtils.lerp(t.from.angles.x,-.12,a),THREE.MathUtils.lerp(t.from.angles.y,t.yaw,a),0);if(a===1)transition=null;}
      const id=state.joined?.slotId??state.inspected;viewSlot=id;
      const slot=state.slots.find(s=>s.slotId===id);
      if(!slot||!canInteract()){view.update(null,renderer.xr.isPresenting);return;}
      const g=groups.get(id),s=state.servers.get(slot.previewServerId),angle=g.root.rotation.y+(g.opening??0),anchor=new THREE.Vector3(Math.sin(angle)*(g.radius+.25),1.16,Math.cos(angle)*(g.radius+.25)).add(g.root.position);
      if(state.joined&&joinedAnchor)anchor.copy(joinedAnchor);
      view.update({activity:s.activityType,count:s.participants.length,capacity:s.capacity,joined:Boolean(state.joined),disabled:slot.phase!=='dwell',near:near(slot)||Boolean(state.joined),anchor},renderer.xr.isPresenting);
    },
    blocksMove(x,z,y,nx,nz){if(!state)return false;return [...previews.values()].some(p=>{const g=groups.get(state.servers.get(p.serverId).slotId),d=Math.hypot(nx-g.x,nz-g.z),old=Math.hypot(x-g.x,z-g.z);return Math.abs(y-g.floorY)<.5&&((p.activity!=='cards'&&d<p.contentRadius+.28&&d<old)||p.people.some(a=>{const at=a.root.getWorldPosition(point);return Math.hypot(nx-at.x,nz-at.z)<.4&&Math.hypot(nx-at.x,nz-at.z)<Math.hypot(x-at.x,z-at.z);}));});},
    get snapshot(){return state?{...state.snapshot,visibleScenes:[...previews.values()].map(p=>p.diagnostics),sceneCount:previews.size}:null;},
    dispose(){if(disposed)return;disposed=true;leave();previews.forEach(p=>p.dispose());previews.clear();warmth.forEach(l=>l.removeFromParent());library?.dispose();state?.dispose();view.dispose();root.removeFromParent();proxies.forEach(p=>{p.removeFromParent();p.geometry.dispose();p.material.dispose();});canvas.removeEventListener('pointerdown',down);canvas.removeEventListener('pointermove',move);canvas.removeEventListener('pointerup',up);canvas.removeEventListener('pointercancel',cancel);canvas.removeEventListener('pointerleave',cancel);window.removeEventListener('blur',cancel);document.removeEventListener('visibilitychange',hidden);},
  };
}
