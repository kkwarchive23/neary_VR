import * as THREE from 'three';
import {AVATARS} from './entry-state.js';
import {bowAmount} from './social-motion.js';
import {playerHandPose} from './player-embodiment-pose.js';
import {createPlayerHeldCards} from './player-held-cards.js';

// The user's selected, continuously skinned torso/sleeves/arms/hands. No
// camera-attached disembodied hand, forced HMD rotation, or new game rules.
export function createPlayerEmbodiment({scene,camera,rig,renderer,getProfile,getLibrary=()=>null}){
 let library=null,actor=null,avatar=-1,activeSeat=null,elapsed=0,disposed=false,trackedHands=0,bow=0,anchorId=null;
 const left=new THREE.Vector3(),right=new THREE.Vector3(),poseQ=new THREE.Quaternion();
 const heldCards=createPlayerHeldCards(scene);
 function remove(){actor?.dispose();actor=null;}
 function create(seat){
  const selected=Math.max(0,AVATARS.findIndex(a=>a.id===getProfile()?.avatar));
  if(actor&&avatar===selected)return;
  remove();avatar=selected;actor=library.create({id:'local-user',name:getProfile()?.nickname??'나',avatar,variant:0,phase:0,role:1,seat:seat.id},
   {position:[0,0,0],facing:[0,0,1]},{firstPerson:true});scene.add(actor.root);
 }
 return {
  configure(value){library=value;},
  update(delta,{seat=null,bowProgress=0,active=true,controllers=[]}={}){
   if(disposed)return;elapsed+=Math.max(0,delta);activeSeat=active?seat:null;bow=active?bowAmount(bowProgress):0;
   library??=getLibrary();
   if(active&&bow&&!activeSeat&&library){const viewer=renderer.xr.isPresenting?renderer.xr.getCamera():camera,p=viewer.getWorldPosition(new THREE.Vector3()),f=viewer.getWorldDirection(new THREE.Vector3()).setY(0).normalize();activeSeat={id:'standing-bow',zone:'plaza',standing:true,position:new THREE.Vector3(p.x,rig?.position.y??p.y-1.65,p.z),facing:f};seat=activeSeat;}
   if(!library||!activeSeat){if(actor)actor.root.visible=false;heldCards.update(null,actor);anchorId=null;return;}
   create(seat);actor.root.visible=true;actor.root.position.copy(seat.position).addScaledVector(seat.facing,-.13);actor.root.rotation.y=Math.atan2(seat.facing.x,seat.facing.z);
   if(seat.standing)actor.root.position.y+=actor.metrics.support;
   const pose=playerHandPose(seat,elapsed),blend=anchorId===seat.id?1-Math.exp(-14*Math.max(0,delta)):1;anchorId=seat.id;left.lerp(pose.left,blend);right.lerp(pose.right,blend);trackedHands=0;
   if(renderer.xr.isPresenting){
    const sources=renderer.xr.getSession()?.inputSources??[];
    sources.forEach((source,index)=>{const controller=controllers[index];if(!controller||!controller.visible||!['left','right'].includes(source.handedness))return;
     const target=source.handedness==='left'?left:right;controller.getWorldPosition(target);controller.getWorldQuaternion(poseQ);target.add(new THREE.Vector3(0,-.015,.035).applyQuaternion(poseQ));trackedHands++;
    });
   }
   actor.update(elapsed,seat.work?.kind??'cards',{handTargets:seat.standing?null:{left,right},grip:pose.grip,greeting:bowProgress,standing:seat.standing});
   heldCards.update(bow?null:seat.work,actor);
   // Body follows the seated anchor, while looking around leaves arms on the
   // desk. HMD pose always remains owned by the headset.
  },
  render(render){
   if(!bow||renderer.xr.isPresenting){render();return;}
   const x=camera.rotation.x,y=camera.position.y;
   try{camera.rotation.x=x-bow*.16;camera.position.y=y-bow*.025;camera.updateWorldMatrix(true,false);render();}
   finally{camera.rotation.x=x;camera.position.y=y;camera.updateWorldMatrix(true,false);}
  },
  get snapshot(){return {visible:Boolean(actor?.root.visible),avatar:avatar<0?null:AVATARS[avatar].id,zone:activeSeat?.zone??null,seatId:activeSeat?.id??null,bow,trackedHands,heldCards:heldCards.count,continuousBody:true,actor:actor?.diagnostics??null};},
  dispose(){if(disposed)return;disposed=true;heldCards.dispose();remove();library=null;},
 };
}
