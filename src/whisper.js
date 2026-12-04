import * as THREE from 'three';
import {createWhisperState,adjacentSeats,blueEncounter,inBlueLane,GREETING_SECONDS,INCOMING_TIMEOUT_SECONDS} from './whisper-state.js';
import {createWhisperView} from './whisper-view.js';
import {createMeetingPlaceView} from './meeting-place-view.js';
import {tableWhisperAnchor,wallWhisperAnchor} from './whisper-anchor.js';
import {createPlazaInviteClock,PLAZA_INVITE_RANGE,PLAZA_TOUCH_SECONDS} from './plaza-invitations.js';

export function createWhisper({scene,camera,rig,renderer,npcs,terrace,canInteract,onModalChange,onPoseChange,onVoiceStop=()=>{},onVoiceStart=()=>{}}){
  const state=createWhisperState(),canvas=renderer.domElement,ray=new THREE.Raycaster(),eye=new THREE.Vector3(),direction=new THREE.Vector3();ray.firstHitOnly=true;
  const meetup=createMeetingPlaceView({scene,camera,canvas,onInteract:onPoseChange});
  const view=createWhisperView({scene,camera,canvas,getViewer:()=>renderer.xr.isPresenting?renderer.xr.getCamera():camera,onAction:act});
  let collider=null,wall=null,modal=false,disposed=false,lastPhase='idle',boardHost=null,remoteView=null,lastNow=null,approachOrigin=null,gesture=null;
  const invitationClock=createPlazaInviteClock(),pointers=new Set();
  let incomingTimer=null,incomingDeadline=null;
  function clearIncomingTimer(){clearTimeout(incomingTimer);incomingTimer=incomingDeadline=null;}
  function armIncomingTimer(){
    if(incomingTimer!==null)return;const session=state.sessionId;incomingDeadline=performance.now()+INCOMING_TIMEOUT_SECONDS*1000;
    incomingTimer=setTimeout(()=>{if(!disposed&&state.phase==='incoming'&&state.sessionId===session)stop();},INCOMING_TIMEOUT_SECONDS*1000);
  }
  const incomingExpired=()=>state.incomingExpired||(state.phase==='incoming'&&incomingDeadline!==null&&performance.now()>=incomingDeadline);
  const resetClock=()=>{lastNow=null;};document.addEventListener('visibilitychange',resetClock);
  const hand=new THREE.Group(),skin=new THREE.MeshPhysicalMaterial({color:'#f1ceaa',roughness:.8}),sleeve=new THREE.MeshPhysicalMaterial({color:'#FDE8DC',roughness:.9});hand.name='User_greeting_hand';hand.visible=false;scene.add(hand);
  const palm=new THREE.Mesh(new THREE.SphereGeometry(.045,24,16),skin);palm.scale.set(.75,1,.35);hand.add(palm);
  for(let i=0;i<4;i++){const f=new THREE.Mesh(new THREE.CapsuleGeometry(.009,.035,5,12),skin);f.position.set((i-1.5)*.018,.046-Math.abs(i-1.5)*.007,0);hand.add(f);}
  const thumb=new THREE.Mesh(new THREE.CapsuleGeometry(.011,.027,5,12),skin);thumb.position.set(-.039,.012,0);thumb.rotation.z=.6;hand.add(thumb);
  const cuff=new THREE.Mesh(new THREE.CapsuleGeometry(.032,.09,5,16),sleeve);cuff.position.y=-.095;hand.add(cuff);
  function setModal(next){if(next===modal)return;modal=next;onModalChange(next);if(next)view.focus();}
  function peer(){return npcs.peers.find(p=>p.id===state.partner);}
  function beginBlue(p,from){
    if(from==='npc'&&!npcs.approach(p.id,rig.position))return false;
    if(!state.begin(p.id,'blue',{from,touch:from==='npc'})){if(from==='npc')npcs.release(p.id);return false;}
    if(from==='user')npcs.hold(p.id);approachOrigin=from==='npc'?rig.position.clone():null;
    remoteView={kind:from==='user'?'idle':'approaching',partner:p.id};onPoseChange();return true;
  }
  function selectNpc(source){
    if(state.phase!=='idle'||!canInteract()||terrace.seated||!inBlueLane(rig.position))return false;
    const hit=npcs.pick(source),p=hit&&npcs.peers.find(p=>p.id===hit.id);
    return Boolean(p&&p.kind==='walker'&&blueEncounter(rig.position,p.position)&&beginBlue(p,'user'));
  }
  function down(event){
    if(disposed||!canInteract()||renderer.xr.isPresenting||(event.pointerType==='mouse'&&event.button!==0))return;
    pointers.add(event.pointerId);if(pointers.size>1){gesture=null;return;}
    gesture={id:event.pointerId,x:event.clientX,y:event.clientY,moved:false};
  }
  function move(event){if(gesture?.id===event.pointerId&&Math.hypot(event.clientX-gesture.x,event.clientY-gesture.y)>6)gesture.moved=true;}
  function up(event){
    pointers.delete(event.pointerId);const tap=gesture;gesture=null;
    if(!tap||pointers.size||tap.id!==event.pointerId||tap.moved||Math.hypot(event.clientX-tap.x,event.clientY-tap.y)>6||renderer.xr.isPresenting)return;
    const r=canvas.getBoundingClientRect();camera.updateWorldMatrix(true,false);ray.setFromCamera(new THREE.Vector2((event.clientX-r.left)/r.width*2-1,-(event.clientY-r.top)/r.height*2+1),camera);ray.near=.02;ray.far=4;selectNpc(ray);
  }
  function cancelPointer(){gesture=null;pointers.clear();}
  const pointerEvents=[['pointerdown',down],['pointermove',move],['pointerup',up],['pointercancel',cancelPointer],['lostpointercapture',cancelPointer]];
  for(const [type,fn]of pointerEvents)canvas.addEventListener(type,fn);
  window.addEventListener('blur',cancelPointer);
  function stop(){
    clearIncomingTimer();
    if(!state.end())return false;
    onVoiceStop();meetup.close(state.sessionId);npcs.greet(state.partner);remoteView={kind:'greeting',partner:state.partner};setModal(false);view.update(null);onPoseChange();return true;
  }
  function lookToward(target,amount=1){
    if(renderer.xr.isPresenting)return;
    camera.getWorldPosition(eye);const d=target.clone().sub(eye).normalize(),yaw=Math.atan2(-d.x,-d.z)-rig.rotation.y,pitch=Math.asin(THREE.MathUtils.clamp(d.y,-1,1));
    camera.rotation.y+=Math.atan2(Math.sin(yaw-camera.rotation.y),Math.cos(yaw-camera.rotation.y))*amount;camera.rotation.x+= (pitch-camera.rotation.x)*amount;
  }
  function accept(userGesture=false){
    if(incomingExpired()){stop();return false;}
    if(!state.accept())return false;clearIncomingTimer();
    npcs.setTalking(state.partner,true);remoteView={kind:'active',partner:state.partner,nodeId:'430:933'};
    setModal(false);onPoseChange();onVoiceStart({userGesture});return true;
  }
  function act(action){
    if(disposed||document.hidden)return false;
    if(action==='reject'||action==='end')return stop();
    if(action==='accept')return accept(true);
    if(action==='request'&&state.request()){remoteView={kind:'incoming',partner:state.partner,nodeId:'430:912'};return true;}
    if(action==='meetup'&&state.phase==='active'){
      const p=peer();if(!p)return false;let anchor;
      if(state.mode==='blue'){
        if(!wall)return false;
        const pair=npcs.wallPair(p.id,rig.position);if(!pair)return false;
        anchor=wallWhisperAnchor(pair.player,pair.npc,wall.radius);
        npcs.relocate(p.id,pair.npc);onPoseChange();
        const facing=anchor.position.clone().sub(pair.player).setY(0).normalize();
        if(renderer.xr.isPresenting){const viewer=renderer.xr.getCamera();viewer.getWorldDirection(direction);rig.rotation.y+=Math.atan2(-facing.x,-facing.z)-Math.atan2(-direction.x,-direction.z);viewer.getWorldPosition(eye);rig.position.add(new THREE.Vector3(pair.player.x,pair.player.y+1.6,pair.player.z).sub(eye));}
        else {rig.position.copy(pair.player);camera.rotation.set(.05,Math.atan2(-facing.x,-facing.z)-rig.rotation.y,0,'YXZ');}
        boardHost='wall';
      }else{
        if(!terrace.seat||!adjacentSeats(terrace.seat,p.seat,terrace.seats))return false;
        anchor=tableWhisperAnchor(terrace.seat,p.seat);boardHost='table';
      }
      const opened=meetup.open({group:{id:state.sessionId},serverId:state.sessionId,anchor});if(opened){onVoiceStop();lookToward(anchor.position);view.update(null);canvas.focus({preventScroll:true});}return opened;
    }return false;
  }
  return {
    configure({collider:body,digitalWall}){collider=body;wall=digitalWall;},
    get modalActive(){return modal;},get active(){return state.phase!=='idle';},get sharedActive(){return meetup.isOpen(state.sessionId);},get suppressNotices(){return state.phase!=='idle';},
    handleKey(event){
      if(event.target.closest?.('.meeting-place-face'))return true;
      if(state.phase==='idle')return false;
      if(event.code==='Escape')return stop();
      if(state.phase==='incoming'){if(event.code==='Enter')act('accept');return true;}
      if(event.target.closest?.('.whisper-card'))return false;
      if(state.phase==='offer'&&event.code==='Enter'){act('request');return true;}
      if(['KeyW','KeyA','KeyS','KeyD','ArrowUp','ArrowDown','ArrowLeft','ArrowRight','KeyR','Space'].includes(event.code)&&state.mode==='terrace')stop();
      return false;
    },
    end:stop,
    activateRay(source){if(meetup.activateRay(source))return true;if(view.activateRay(source))return true;return modal||selectNpc(source);},
    update(delta,{active}){
      if(disposed)return;
      const running=active&&!document.hidden,now=performance.now(),elapsed=running&&lastNow!==null?Math.max(0,(now-lastNow)/1000):0;lastNow=running?now:null;
      const peers=npcs.peers,nearIds=peers.filter(p=>p.position.distanceTo(rig.position)<4).map(p=>p.id);
      const previousPhase=state.phase,endingSession=state.sessionId,released=state.tick(elapsed,{active:running,nearIds});if(released){meetup.remove(endingSession);npcs.release(released);remoteView=null;boardHost=null;approachOrigin=null;}
      if(incomingExpired())stop();
      if(previousPhase==='offer'&&state.phase==='incoming'){remoteView={kind:'requesting',partner:state.partner,nodeId:'430:944'};onPoseChange();}
      const plazaReady=running&&state.phase==='idle'&&canInteract()&&!terrace.seated&&inBlueLane(rig.position);
      const invitation=invitationClock.update(elapsed,plazaReady,plazaReady?peers.filter(p=>p.kind==='walker'&&state.available(p.id)&&inBlueLane(p.position)&&p.position.distanceTo(rig.position)<=PLAZA_INVITE_RANGE):[]);
      if(running&&state.phase==='idle'&&canInteract()){
        if(terrace.seated&&terrace.choice){
          const candidate=peers.find(p=>p.kind==='seated'&&state.available(p.id,'terrace')&&adjacentSeats(terrace.seat,p.seat,terrace.seats));
          if(candidate&&state.begin(candidate.id,'terrace')){npcs.hold(candidate.id);remoteView={kind:'idle',partner:candidate.id};onPoseChange();}
        }else if(invitation)beginBlue(invitation,'npc');
      }
      const p=peer();
      if(running&&p&&state.phase!=='greeting'&&(!canInteract()||(state.mode==='terrace'?(!terrace.seated||!terrace.choice||!adjacentSeats(terrace.seat,p.seat,terrace.seats)):(!inBlueLane(rig.position)||p.position.distanceTo(rig.position)>(state.phase==='approaching'?9:4)))))stop();
      if(running&&p&&state.phase==='approaching'){
        if(!approachOrigin||approachOrigin.distanceTo(rig.position)>.65||state.elapsed>25)stop();
        else if(p.position.distanceTo(rig.position)<=1.08&&state.touch()){npcs.tap(p.id,0);remoteView={kind:'touching',partner:p.id};}
      }
      if(running&&state.phase==='touching')npcs.tap(state.partner,state.elapsed/PLAZA_TOUCH_SECONDS);
      if(previousPhase==='touching'&&state.phase==='incoming'){npcs.tap(state.partner,null);remoteView={kind:'requesting',partner:state.partner,nodeId:'430:944'};onPoseChange();}
      // NPC recipient uses the same 01 state, then responds locally; live peer/microphone transport is deferred; local NPC speech is separate.
      if(running&&state.phase==='requesting'&&state.elapsed>=1.1)accept();
      const show=running&&canInteract()&&!['idle','greeting','approaching','touching'].includes(state.phase)&&!meetup.isOpen(state.sessionId);
      view.update(show?{kind:state.phase,partner:p?.name??''}:null,renderer.xr.isPresenting);setModal(show&&state.phase==='incoming');
      if(show&&state.phase==='incoming')armIncomingTimer();else if(state.phase!=='incoming')clearIncomingTimer();
      const uiPhase=state.phase;if(uiPhase!==lastPhase){renderer.shadowMap.needsUpdate=true;lastPhase=uiPhase;}
      meetup.update({active:running,immersive:renderer.xr.isPresenting,serverIds:state.sessionId?[state.sessionId]:[],collider,delta:elapsed*1000});
      hand.visible=running&&state.phase==='greeting';if(hand.visible){
        if(p&&state.mode==='blue'&&state.elapsed<.6)lookToward(p.position.clone().add(new THREE.Vector3(0,1.05,0)),1-Math.exp(-9*delta));
        const viewer=renderer.xr.isPresenting?renderer.xr.getCamera():camera,t=Math.min(state.elapsed/GREETING_SECONDS,1);viewer.getWorldPosition(eye);const q=viewer.getWorldQuaternion(new THREE.Quaternion());
        hand.position.copy(eye).add(new THREE.Vector3(.22,-.17+Math.sin(t*Math.PI)*.07,-.48).applyQuaternion(q));hand.quaternion.copy(q).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0,0,1),.2*Math.sin(t*Math.PI*8)));hand.updateMatrixWorld(true);
      }
    },
    get voiceContext(){const p=peer();return state.phase==='active'&&!meetup.isOpen(state.sessionId)&&p?{kind:'whisper',id:state.sessionId,active:true,participants:[{id:p.id,name:p.name,gender:p.gender,age:p.age,ageGroup:p.ageGroup}]}:null;},
    get snapshot(){return {...state.snapshot,incomingRemaining:incomingDeadline===null?null:Math.max(0,(incomingDeadline-performance.now())/1000),invitationIn:invitationClock.remaining,modal,boardHost,remoteView,boards:meetup.snapshot};},
    dispose(){if(disposed)return;disposed=true;clearIncomingTimer();cancelPointer();for(const [type,fn]of pointerEvents)canvas.removeEventListener(type,fn);window.removeEventListener('blur',cancelPointer);document.removeEventListener('visibilitychange',resetClock);if(state.partner)npcs.release(state.partner);setModal(false);meetup.dispose();view.dispose();hand.removeFromParent();hand.traverse(m=>{if(m.isMesh)m.geometry.dispose();});skin.dispose();sleeve.dispose();},
  };
}
