import * as THREE from 'three';
import {measureMeetingSlots} from './central-meeting-slots.js';
import {createMeetingState} from './central-meeting-state.js';
import {loadMeetingActors} from './central-meeting-actors.js';
import {createMeetingScene} from './central-meeting-scenes.js';
import {createMeetingView} from './central-meeting-view.js';
import {createMeetingCreationView} from './meeting-creation-view.js';
import {createMeetingPlaceView} from './meeting-place-view.js';
import {createMeetupConsentView} from './meetup-consent-view.js';
import {meetingThumbnail} from './meeting-thumbnail.js';
import {createModuleSwipe} from './module-swipe.js';
import {createPlayableWorkbench} from './playable-activity.js';
import {runPreparationTask} from './preparation-idle.js';
const MOVE=new Set(['KeyW','KeyA','KeyS','KeyD','ArrowUp','ArrowDown','ArrowLeft','ArrowRight']);
export function createCentralMeetings({scene,camera,rig,renderer,canInteract,onPoseChange,getProfile,onModalChange,onLook=()=>{},onVoiceStop=()=>{}}){
  const canvas=renderer.domElement,root=new THREE.Group();root.name='Central_meeting_previews';root.visible=false;scene.add(root);
  const ray=new THREE.Raycaster(),eye=new THREE.Vector3(),direction=new THREE.Vector3(),point=new THREE.Vector3(),worldQ=new THREE.Quaternion();ray.firstHitOnly=true;
  const warmth=new Map(),previews=new Map(),proxies=[],groups=new Map();
  let state=null,library=null,collider=null,pointer=null,gesture=null,saved=null,transition=null,last=null,time=0,viewSlot=null,selectedSlot=null,participationOpen=false,disposed=false,uiFocused=false;
  const pointers=new Set();
  const getViewer=()=>renderer.xr.isPresenting?renderer.xr.getCamera():camera;
  const view=createMeetingView({scene,camera,getViewer,canvas,onAction:action=>activate(action),onFocus:active=>{uiFocused=active;}});
  const consent=createMeetupConsentView({scene,getViewer,canvas,onModalChange,onInteract:onPoseChange});
  const meetup=createMeetingPlaceView({scene,camera,canvas,onInteract:onPoseChange});
  const creation=createMeetingCreationView({scene,camera,getViewer,onModalChange,onCancel:()=>{state?.dismissPrompt();state?.focus(null);selectedSlot=null;},onCreate:request=>perform('create',request.slotId,request,request.expectedServerId)});
  const dirty=()=>{renderer.shadowMap.needsUpdate=true;};
  const workbench=createPlayableWorkbench({scene,camera,canvas,canInteract:()=>canInteract()&&!consent.active&&!creation.active&&!meetup.isOpen(state?.joined?.serverId),onInteract(){dirty();onPoseChange();},getImmersive:()=>renderer.xr.isPresenting});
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
  function closeParticipation(){
    if(!participationOpen)return false;participationOpen=false;selectedSlot=null;uiFocused=false;state?.focus(null);view.update(null,false);onModalChange(false);return true;
  }
  function openParticipation(id){
    const slot=state?.slots.find(s=>s.slotId===id);if(!slot||creation.active||state.joined||!near(slot))return false;
    swipe.cancel();
    state.focus(id);viewSlot=selectedSlot=id;if(!participationOpen){participationOpen=true;onModalChange(true);}return true;
  }
  function restoreExploring(){
    if(saved){rig.position.copy(saved.rig);rig.quaternion.copy(saved.rotation);if(!renderer.xr.isPresenting){camera.position.copy(saved.camera);camera.rotation.copy(saved.angles);}}
    saved=transition=null;selectedSlot=null;state.focus(null);uiFocused=false;onPoseChange();canvas.focus({preventScroll:true});view.update(null,false);
  }
  function leave(){
    consent.close();if(state?.joined)meetup.dismissCompletion(state.joined.serverId);
    if(creation.active)creation.close();closeParticipation();if(!state?.leave())return false;
    onVoiceStop();workbench.hide();restoreExploring();sync();dirty();return true;
  }
  function openCreation(id){
    const slot=state?.slots.find(s=>s.slotId===id);if(!slot||!near(slot)||state.joined||creation.active)return false;
    swipe.cancel();
    if(state.promptSlot!==id&&!state.requestPrompt(id,slot.previewServerId))return false;
    let thumbnail=null;if(slot.allowedActivities.includes('cards'))thumbnail=meetingThumbnail(renderer,scene,groups.get(id));
    closeParticipation();state.focus(null);selectedSlot=null;
    return creation.open({slotId:id,serverId:slot.previewServerId,activities:slot.allowedActivities,thumbnail});
  }
  function activate(action,id=viewSlot){
    if(!state||!canInteract()||creation.active)return false;
    if(action==='meetup'){
      if(!state.joined||meetup.isOpen(state.joined.serverId))return false;
      const key=state.joined.serverId,opened=consent.open({key,onAgree:accepted=>{
        if(!state?.joined||state.joined.serverId!==accepted)return;
        if(meetup.open({group:groups.get(state.joined.slotId),serverId:accepted})){uiFocused=false;view.update(null,renderer.xr.isPresenting);canvas.focus({preventScroll:true});}
      }});if(opened){uiFocused=false;view.update(null,renderer.xr.isPresenting);}return opened;
    }
    if(action==='cancel')return closeParticipation();
    if(action==='leave')return leave();
    if(action==='create')return openCreation(id);
    closeParticipation();return perform('join',id);
  }
  function perform(action,id,options={},expectedServerId){
    const slot=state?.slots.find(s=>s.slotId===id);if(!slot||!near(slot)||state.joined||expectedServerId&&slot.previewServerId!==expectedServerId)return false;
    const expected=slot.previewServerId,before=pose(),joined=action==='create'?state.create(id,expected,getProfile(),options):state.join(id,expected,getProfile());if(!joined)return false;
    saved=before;onPoseChange();sync();viewSlot=id;selectedSlot=null;
    const g=groups.get(id),seat=g.seats[joined.seat],target=g.root.localToWorld(new THREE.Vector3(...seat.position)),facing=new THREE.Vector3(...seat.facing).transformDirection(g.root.matrixWorld);
    const activity=state.servers.get(joined.serverId).activityType,preview=previews.get(id),matrix=new THREE.Matrix4();
    g.root.updateWorldMatrix(true,false);
    if(activity==='cards'){
      const outward=new THREE.Vector3(seat.position[0],0,seat.position[2]).normalize(),along=new THREE.Vector3(outward.z,0,-outward.x);
      const R=id==='s-curve-meeting'?1.12:id==='round-meeting'?.83:.68;
      const at=outward.clone().multiplyScalar(R*.68);at.y=.798;
      matrix.makeBasis(along,new THREE.Vector3(0,1,0),outward).setPosition(at);
    }else matrix.makeTranslation(0,(id==='grand-lounge'?.42:0)+.202,0);
    matrix.premultiply(g.root.matrixWorld);
    workbench.open({key:joined.serverId,kind:activity,matrix,opponent:state.servers.get(joined.serverId).participants.find(p=>!p.user)?.name??'NPC',hitSurfaces:activity==='cards'?[]:[preview.root.getObjectByName(activity==='fishing'?'Fishing_water':'Campfire_brazier')].filter(Boolean)});
    const yaw=Math.atan2(-facing.x,-facing.z);
    if(renderer.xr.isPresenting){
      camera.getWorldDirection(direction);rig.rotation.y+=yaw-Math.atan2(-direction.x,-direction.z);camera.getWorldPosition(eye);rig.position.add(target.clone().add(new THREE.Vector3(0,.74,0)).sub(eye));
    }else{
      const targetYaw=yaw-rig.rotation.y;transition={from:before,target:target.add(new THREE.Vector3(0,.025,0)),elapsed:0,pitch:activity==='cards'?-.48:-.30,yaw:camera.rotation.y+Math.atan2(Math.sin(targetYaw-camera.rotation.y),Math.cos(targetYaw-camera.rotation.y))};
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
    const id=pick(desktopRay(event.clientX,event.clientY));if(id)openParticipation(id);else closeParticipation();
  }
  function cancel(){gesture=null;pointer=null;pointers.clear();state?.hover(null);}
  function hidden(){if(document.hidden)cancel();}
  canvas.addEventListener('pointerdown',down);canvas.addEventListener('pointermove',move);canvas.addEventListener('pointerup',up);canvas.addEventListener('pointercancel',cancel);canvas.addEventListener('pointerleave',cancel);window.addEventListener('blur',cancel);document.addEventListener('visibilitychange',hidden);
  const canBrowse=id=>{const slot=state?.slots.find(s=>s.slotId===id);return !disposed&&Boolean(slot)&&canInteract()&&!renderer.xr.isPresenting&&!creation.active&&!participationOpen&&!state.joined&&near(slot);};
  const swipe=createModuleSwipe({canvas,onLook,
    pick(x,y){if(!state||!canInteract()||renderer.xr.isPresenting||creation.active||participationOpen||state.joined)return null;const id=pick(desktopRay(x,y));return id&&canBrowse(id)?id:null;},
    begin(id){const slot=state.slots.find(s=>s.slotId===id),started=state.beginBrowse(id,slot.previewServerId);if(started){sync();dirty();}return started;},
    finish(step){const changed=state?.endBrowse(step);sync();dirty();return changed;},
    onTap:openParticipation,onStart(){cancel();onPoseChange();canvas.focus({preventScroll:true});},onPointer(x,y){pointer=[x,y];},isValid:canBrowse,
  });
  return {
    async load({furniture,floor,collider:body}){
      collider=body;const definitions=measureMeetingSlots(furniture.groups,floor);state=createMeetingState(definitions);
      furniture.groups.forEach(g=>{groups.set(g.id,g);const proxy=new THREE.Mesh(new THREE.CylinderGeometry(g.radius+.08,g.radius+.08,1.85,48),new THREE.MeshBasicMaterial({visible:false,side:THREE.DoubleSide}));proxy.position.set(g.x,g.floorY+.925,g.z);proxy.name='Meeting_module_pick_volume';proxy.userData.slotId=g.id;scene.add(proxy);proxies.push(proxy);});
      for(const slot of definitions.filter(s=>s.levelGroup==='lower')){const g=groups.get(slot.slotId),light=new THREE.PointLight('#ffb46c',0,2.3,2);light.position.set(g.x,g.floorY+(g.id==='grand-lounge'?.42:0)+.58,g.z);scene.add(light);warmth.set(slot.slotId,light);}
      library=await loadMeetingActors(import.meta.env.BASE_URL);if(disposed){library.dispose();return;}sync();
    },
    get voiceContext(){
      const joined=state?.joined,planning=meetup.voicePlan(joined?.serverId),progress=planning?{phase:'planning'}:workbench.voiceProgress??{phase:'seated'};
      if(!joined)return null;
      const server=state.servers.get(joined.serverId);
      return {kind:'meeting',id:joined.serverId,active:true,activity:server.activityType,participants:server.participants.filter(p=>!p.user),progress,planning};
    },
    async warmup(){root.visible=true;for(const preview of previews.values())await runPreparationTask(()=>{if(!disposed)preview.update(0);});},
    get actorLibrary(){return library;},
    get modalActive(){return creation.active||participationOpen||consent.active;},
    get seated(){return Boolean(state?.joined);},
    get embodiment(){const joined=state?.joined;if(!joined||transition)return null;const g=groups.get(joined.slotId),seat=g.seats[joined.seat];return {id:joined.serverId,zone:'relationship',position:g.root.localToWorld(new THREE.Vector3(...seat.position)),facing:new THREE.Vector3(...seat.facing).transformDirection(g.root.matrixWorld),work:workbench.embodiment};},
    get suppressNotices(){return Boolean(state?.joined||participationOpen||creation.active);},
    leave,
    inspectNearest(){
      if(!state)return;camera.getWorldPosition(eye);const nearest=[...state.slots].sort((a,b)=>point.fromArray(a.center).distanceToSquared(eye)-new THREE.Vector3(...b.center).distanceToSquared(eye))[0];
      if(nearest)openParticipation(nearest.slotId);
    },
    handlePlayKey:event=>workbench.handleKey(event),
    handleKey(event){
      if(consent.active)return consent.handleKey(event);
      if(!state||creation.active||event.repeat||event.target.closest?.('.central-meeting-actions'))return false;
      if(event.code==='Escape'&&swipe.active){swipe.cancel();return true;}
      if(state.joined){if(MOVE.has(event.code)||event.code==='KeyR'){leave();return false;}if(event.code==='Escape'||event.code==='Space'){leave();return true;}}
      if(event.code==='Tab'&&event.target===canvas&&!state.joined){const available=state.slots.filter(near);if(!available.length)return false;const at=available.findIndex(s=>s.slotId===selectedSlot),index=(at+(event.shiftKey?-1:1)+available.length)%available.length;openParticipation(available[index].slotId);return true;}
      if(event.code==='Escape'){closeParticipation();return false;}
      if(event.code==='Enter'&&(selectedSlot||state.inspected))return activate('join',selectedSlot||state.inspected);
      if(event.code==='KeyN'&&(selectedSlot||state.inspected))return activate('create',selectedSlot||state.inspected);
      return false;
    },
    activateRay(source){if(consent.activateRay(source))return true;if(!canInteract())return false;if(workbench.activateRay(source))return true;if(creation.active)return creation.activateRay(source);if(meetup.activateRay(source))return true;ray.ray.copy(source.ray);ray.near=.02;ray.far=30;const action=view.rayAction(ray);if(action)return action==='blocked'||activate(action);if(participationOpen)return true;const id=pick(source);if(!id)return false;openParticipation(id);return true;},
    update(now,delta,{active,controllers=[],speakingId=null,listening=false}={}){
      if(disposed||!state||!library)return;root.visible=active;
      if(!active||document.hidden){consent.close();workbench.hide();swipe.cancel();last=null;view.update(null,false);meetup.update({active:false});return;}
      swipe.update();
      const dt=last===null?0:Math.max(0,now-last);last=now;time+=delta;
      if(canInteract()&&!creation.active){
        let hover=null;
        if(renderer.xr.isPresenting){for(const controller of controllers){if(!controller.visible)continue;controller.updateWorldMatrix(true,false);const r=new THREE.Raycaster(controller.getWorldPosition(new THREE.Vector3()),new THREE.Vector3(0,0,-1).applyQuaternion(controller.getWorldQuaternion(worldQ)));hover=pick(r);if(hover)break;}}
        else if(pointer&&!uiFocused)hover=pick(desktopRay(...pointer));
        state.hover(hover);
      }else state.hover(null);
      if(!creation.active&&!state.joined){
        camera.getWorldPosition(eye);camera.getWorldDirection(direction);let watched=null,best=Infinity;
        if(canInteract())for(const slot of state.slots){const g=groups.get(slot.slotId),d=Math.hypot(eye.x-g.x,eye.z-g.z)-g.radius;if(near(slot)&&point.set(g.x,g.floorY+.8,g.z).sub(eye).normalize().dot(direction)>.15&&d<best){best=d;watched=slot.slotId;}}
        state.watch(watched);
        if(participationOpen&&selectedSlot&&!near(state.slots.find(s=>s.slotId===selectedSlot)))closeParticipation();
      }
      state.tick(dt);sync();
      if(state.promptSlot&&!creation.active)openCreation(state.promptSlot);
      consent.update({active:active&&Boolean(state.joined),key:state.joined?.serverId,inXR:renderer.xr.isPresenting});
      creation.update(dt,renderer.xr.isPresenting);meetup.update({immersive:renderer.xr.isPresenting,active:active&&canInteract()&&!creation.active&&!participationOpen,serverIds:state.slots.map(s=>s.previewServerId),collider,delta:dt});
      for(const slot of state.slots){const preview=previews.get(slot.slotId);preview.opacity(slot.opacity);preview.update(time,state.joined?.slotId===slot.slotId?{speakingId,listening,userPosition:camera.getWorldPosition(new THREE.Vector3())}:{});if(warmth.has(slot.slotId))warmth.get(slot.slotId).intensity=preview.warmth;}
      if(transition){const t=transition;t.elapsed+=delta;const a=THREE.MathUtils.smoothstep(t.elapsed/.45,0,1);rig.position.lerpVectors(t.from.rig,t.target,a);camera.position.lerpVectors(t.from.camera,new THREE.Vector3(0,.74,0),a);camera.rotation.set(THREE.MathUtils.lerp(t.from.angles.x,t.pitch,a),THREE.MathUtils.lerp(t.from.angles.y,t.yaw,a),0);if(a===1)transition=null;}
      workbench.update(delta,Boolean(state.joined)&&!consent.active&&!transition&&!creation.active&&!meetup.isOpen(state.joined?.serverId));
      for(const [slotId,preview]of previews){const joinedHere=state.joined?.slotId===slotId;preview.root.children.filter(o=>o.userData.tabletopPreview).forEach(o=>{o.visible=!joinedHere;});preview.setHeat(joinedHere&&workbench.kind==='campfire'?workbench.heat:2);}
      const id=state.joined?.slotId??selectedSlot;viewSlot=id;
      const slot=state.slots.find(s=>s.slotId===id);
      if(!slot||!canInteract()||consent.active||creation.active||meetup.isOpen(state.joined?.serverId)){view.update(null,renderer.xr.isPresenting);return;}
      const s=state.servers.get(slot.previewServerId);
      view.update({activity:s.activityType,count:s.participants.length,capacity:s.capacity,number:slot.candidates.indexOf(s.serverId)+1,joined:Boolean(state.joined),disabled:slot.phase!=='dwell',near:near(slot)||Boolean(state.joined)},renderer.xr.isPresenting);
    },
    blocksMove(x,z,y,nx,nz){if(!state)return false;return [...previews.values()].some(p=>{const g=groups.get(state.servers.get(p.serverId).slotId),d=Math.hypot(nx-g.x,nz-g.z),old=Math.hypot(x-g.x,z-g.z);return Math.abs(y-g.floorY)<.5&&((p.activity!=='cards'&&d<p.contentRadius+.28&&d<old)||p.people.some(a=>{const at=a.root.getWorldPosition(point);return Math.hypot(nx-at.x,nz-at.z)<.4&&Math.hypot(nx-at.x,nz-at.z)<Math.hypot(x-at.x,z-at.z);}));});},
    get snapshot(){return state?{...state.snapshot,gameplay:workbench.snapshot,selectedSlot,participationOpen,consent:consent.snapshot,meetupOpen:meetup.active,placeBoards:meetup.snapshot,creation:creation.snapshot,visibleScenes:[...previews.values()].map(p=>p.diagnostics),sceneCount:previews.size}:null;},
    dispose(){if(disposed)return;disposed=true;swipe.dispose();workbench.dispose();creation.dispose();consent.dispose();meetup.dispose();leave();previews.forEach(p=>p.dispose());previews.clear();warmth.forEach(l=>l.removeFromParent());library?.dispose();state?.dispose();view.dispose();root.removeFromParent();proxies.forEach(p=>{p.removeFromParent();p.geometry.dispose();p.material.dispose();});canvas.removeEventListener('pointerdown',down);canvas.removeEventListener('pointermove',move);canvas.removeEventListener('pointerup',up);canvas.removeEventListener('pointercancel',cancel);canvas.removeEventListener('pointerleave',cancel);window.removeEventListener('blur',cancel);document.removeEventListener('visibilitychange',hidden);},
  };
}
