import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {clone as cloneSkeleton} from 'three/addons/utils/SkeletonUtils.js';
import {prepareNpcAppearance} from './npc-appearance.js';
import {meetingDistanceGeometry} from './meeting-distance-geometry.js';
import {applyNpcBow} from './social-motion.js';
import {firstPersonGeometry} from './first-person-geometry.js';
import {runPreparationTask} from './preparation-idle.js';

const NAMES=['롤리','마이','시론','뮤티'],CLOTH=['#a7b6c7','#c3ac98','#a5ad89','#d6b7a5','#8c9bb6'];
const X=new THREE.Vector3(1,0,0);
// Shared near/far GLB geometry, independent skeletons/materials per visible
// person. Hidden servers are data only; no 18-scene animation army is retained.
export async function loadMeetingActors(base,loader=new GLTFLoader()){
  const templates=await Promise.all(NAMES.map(async name=>{
    const {scene}=await loader.loadAsync(`${base}models/npcs/${encodeURIComponent(name)}.glb`);
    return runPreparationTask(()=>{
      const appearance=prepareNpcAppearance(scene);
      const lod=appearance.body.children.find(c=>c.isLOD),near=lod.levels[0].object,low=lod.levels[1].object;
      lod.levels[1].distance=4.5;
      const H=1.35/appearance.body.scale.x,minY=appearance.rig.legs[0].upper.position.y-H*.275;
      const centerX=(appearance.rig.legs[0].upper.position.x+appearance.rig.legs[1].upper.position.x)/2;
      let support=Infinity;
      low.traverse(mesh=>{
        if(!mesh.isMesh)return;const source=near.getObjectByName(mesh.name),previous=mesh.geometry;
        mesh.geometry=meetingDistanceGeometry(source.geometry,H*.009);previous.dispose();
      });
      for(const level of [near,low])level.traverse(mesh=>{
        if(!mesh.isMesh)return;
        if(!/shorts|trousers/i.test(mesh.material.name))return;
        const p=mesh.geometry.attributes.position,joints=mesh.geometry.attributes.skinIndex,weights=mesh.geometry.attributes.skinWeight;
        for(let i=0;i<p.count;i++){
          const y=(p.getY(i)-minY)/H;
          // The original standing rig keeps a narrow crotch seam on the root.
          // Below the crotch, long trouser vertices must follow the bent leg too.
          if(/trousers/i.test(mesh.material.name)&&y<.215){
            const leg=appearance.rig.legs[p.getX(i)<centerX?0:1],upper=THREE.MathUtils.smoothstep(y,.125,.17);
            joints.setXYZW(i,leg.upperIndex,leg.kneeIndex,0,0);weights.setXYZW(i,upper,1-upper,0,0);
          }
          if(joints.getX(i)===0&&weights.getX(i)>.8&&y>=.215)support=Math.min(support,(p.getY(i)-minY)*appearance.body.scale.x);
        }
      });
      appearance.body.position.y=0;
      return {root:appearance.root,scale:appearance.body.scale.x,height:1.35,support:Number.isFinite(support)?support:1.35*.225};
    });
  }));
  return {
    create(participant,seat,{firstPerson=false,size=1}={}){
      const template=templates[participant.avatar],root=cloneSkeleton(template.root),body=root.children[0],bones=new Map(),skeletons=new Set(),materials=[];
      const ownedGeometry=[];root.name=firstPerson?'User_seated_avatar':`Meeting_guest_${participant.name}`;root.userData.participantId=participant.id;
      root.traverse(m=>{
        if(m.isBone)bones.set(m.name,m);
        if(!m.isMesh)return;
        if(m.skeleton)skeletons.add(m.skeleton);
        if(firstPerson&&m.skeleton){const head=m.skeleton.bones.findIndex(b=>b.name==='NPC_head');m.geometry=firstPersonGeometry(m.geometry,head);ownedGeometry.push(m.geometry);}
        m.material=m.material.clone();materials.push(m.material);m.material.roughness=Math.max(.72,m.material.roughness??.72);m.material.metalness=0;
        if(firstPerson&&/collar/i.test(m.material.name))m.visible=false;
        if(!firstPerson&&/sweater|hoodie/i.test(m.material.name))m.material.color.set(CLOTH[participant.variant%CLOTH.length]);
        m.castShadow=true;m.receiveShadow=false;m.frustumCulled=false;
      });
      // Pelvis/thigh underside meets the existing cushion. The chibi legs bend
      // forward at the hip and down at the knee; no furniture is resized.
      body.scale.multiplyScalar(size);body.position.y=seat.position[1]-template.support*size+.004;
      if(firstPerson){const lod=body.children.find(c=>c.isLOD);lod.autoUpdate=false;lod.levels.forEach((level,i)=>{level.object.visible=i===0;});}
      root.position.set(seat.position[0],0,seat.position[2]);root.rotation.y=Math.atan2(seat.facing[0],seat.facing[2]);
      const H=template.height/template.scale;
      const hands=[-1,1].map(side=>{const socket=new THREE.Group();socket.name=`Hand_socket_${side}`;socket.position.x=side*H*.13;bones.get(`NPC_elbow_${side}`).add(socket);return {side,socket};});
      function arm(side,target){
        const upper=bones.get(`NPC_arm_${side}`),lower=bones.get(`NPC_elbow_${side}`),axis=X.clone().multiplyScalar(side);
        const shoulder=new THREE.Vector3(side*.115,.455,upper.position.z/H),goal=new THREE.Vector3(...target).sub(shoulder),distance=THREE.MathUtils.clamp(goal.length(),.02,.2549),direction=goal.normalize();
        const a=.125,b=.13,along=(a*a+distance*distance-b*b)/(2*distance),across=Math.sqrt(Math.max(0,a*a-along*along));
        const hint=firstPerson?new THREE.Vector3(side*.85,.1,-.55):new THREE.Vector3(side*.65,-1,0);
        const bend=hint.clone().addScaledVector(direction,-hint.dot(direction)).normalize();
        const elbow=direction.clone().multiplyScalar(along).addScaledVector(bend,across),wrist=direction.clone().multiplyScalar(distance).sub(elbow);
        upper.quaternion.setFromUnitVectors(axis,elbow.normalize());lower.quaternion.setFromUnitVectors(axis,wrist.normalize().applyQuaternion(upper.quaternion.clone().invert()));
      }
      function worldArm(side,target){
        const upper=bones.get(`NPC_arm_${side}`),lower=bones.get(`NPC_elbow_${side}`),axis=X.clone().multiplyScalar(side);
        const goal=upper.parent.worldToLocal(target.clone()).sub(upper.position),distance=THREE.MathUtils.clamp(goal.length(),H*.02,H*.2549),direction=goal.normalize();
        const a=H*.125,b=H*.13,along=(a*a+distance*distance-b*b)/(2*distance),across=Math.sqrt(Math.max(0,a*a-along*along));
        const hint=firstPerson?new THREE.Vector3(side*.85,.1,-.55):new THREE.Vector3(side*.65,-1,0);
        const bend=hint.clone().addScaledVector(direction,-hint.dot(direction)).normalize();
        const elbow=direction.clone().multiplyScalar(along).addScaledVector(bend,across),wrist=direction.clone().multiplyScalar(distance).sub(elbow);
        upper.quaternion.setFromUnitVectors(axis,elbow.normalize());lower.quaternion.setFromUnitVectors(axis,wrist.normalize().applyQuaternion(upper.quaternion.clone().invert()));
      }
      let socialPose=null,lastTime=null;
      function update(time,activity,{workspace=null,talking=false,greeting=0,social=null,listener=null,handTargets=null,grip=0,standing=false}={}){
        const dt=lastTime===null?0:Math.max(0,Math.min(.1,time-lastTime));lastTime=time;
        if(social){const next={...social};for(const key of ['attention','gesture','craftWeight','nod'])next[key]=THREE.MathUtils.damp(socialPose?.[key]??(key==='craftWeight'?1:0),social[key],4.5,dt);social=next;}
        const t=time+participant.phase,head=bones.get('NPC_head'),spine=bones.get('NPC_spine');
        spine.rotation.set(.018*Math.sin(t*.67),.018*Math.sin(t*.31),0);head.rotation.set(.05+.04*Math.sin(t*.9),.16*Math.sin(t*.39),0);
        if(activity==='cards'){
          if(participant.role===0){spine.rotation.x=.045;head.rotation.set(.18+.025*Math.sin(t*.7),.035*Math.sin(t*.4),0);}
          else if(participant.role===1)head.rotation.x=.12;
          else {spine.rotation.x=-.025;head.rotation.set(.015,.27*Math.sin(t*.35),0);}
        }
        for(const side of [-1,1]){
          bones.get(`NPC_thigh_${side}`).rotation.x=standing?0:-Math.PI/2;
          bones.get(`NPC_knee_${side}`).rotation.x=standing?0:Math.PI/2+.04*Math.sin(t*.8+side);
          bones.get(`NPC_ankle_${side}`).rotation.x=standing?0:-.06;
          const cycle=((t%8)+8)%8/8,play=participant.role===1?THREE.MathUtils.smoothstep(cycle,.15,.55)*(1-THREE.MathUtils.smoothstep(cycle,.6,.9)):0;
          const z=activity==='campfire'?.19+.025*Math.sin(t*.7):activity==='cards'?.19+(side===1?play*.075:0):.22;
          const y=activity==='campfire'?.365:activity==='cards'?(participant.role===2?.40:.52)-(side===1?play*.04:0):.37+.008*Math.sin(t);
          arm(side,[side*.105,y,z]);
        }
        if(!workspace&&social&&listener){
          root.updateWorldMatrix(true,true);const at=root.worldToLocal(listener.clone()),yaw=Math.atan2(at.x,at.z),attention=social.attention;
          spine.rotation.y=THREE.MathUtils.clamp(yaw,-.24,.24)*attention;
          head.rotation.y=THREE.MathUtils.clamp(yaw-spine.rotation.y,-.95,.95)*attention;
          head.rotation.x=THREE.MathUtils.lerp(head.rotation.x,.025+social.nod,attention);
          // Keep card/rod grips attached; modest free-hand gestures for the fire.
          if(talking&&activity==='campfire')arm(1,[.105+social.gesture*.035,.365+social.gesture*.09,.19]);
        }
        if(workspace){
          head.rotation.x=.19;head.rotation.y=.035*Math.sin(t*.7);spine.rotation.x=.035;
          if(talking&&social&&listener){
            root.updateWorldMatrix(true,true);const at=root.worldToLocal(listener.clone()),yaw=Math.atan2(at.x,at.z),attention=social.attention;
            spine.rotation.y=THREE.MathUtils.clamp(yaw,-.28,.28)*attention;
            head.rotation.y=THREE.MathUtils.clamp(yaw-spine.rotation.y,-1.02,1.02)*attention;
            head.rotation.x=THREE.MathUtils.lerp(.19,THREE.MathUtils.clamp(Math.atan2(1.05-(at.y-body.position.y),Math.hypot(at.x,at.z)),-.26,.22)+social.nod,attention);
          }
          root.updateWorldMatrix(true,true);
          for(const side of [-1,1]){
            const cycle=(Math.sin(t*1.8+side)+1)/2;
            const gesture=talking&&social&&side===1?social.gesture:0;
            const x=side*(activity==='knitting'?.045:.065)+gesture*.035,y=(activity==='blocks'?.055+cycle*.09:.035+.016*Math.sin(t*3+side))*(social?.craftWeight??1)+gesture*.15,z=activity==='beads'?.035*Math.sin(t+side):.018*Math.sin(t*2+side);
            worldArm(side,new THREE.Vector3(x,y,z).applyMatrix4(workspace));
          }
        }
        if(handTargets){root.updateWorldMatrix(true,true);for(const side of [-1,1]){worldArm(side,handTargets[side<0?'right':'left']);bones.get(`NPC_elbow_${side}`).rotateX(side*grip*.14);}}
        if(greeting>0){for(const side of [-1,1])arm(side,standing?[side*.135,.22,.025]:[side*.11,.31,.13]);applyNpcBow(bones,greeting,{seated:!standing});}
        socialPose=social?{...social}:null;
        root.updateWorldMatrix(true,true);skeletons.forEach(s=>s.update());
      }
      update(0,'cards');
      return {root,materials,hands,participant,seat,update,metrics:{height:template.height*size,support:template.support*size},
        dispose(){root.removeFromParent();skeletons.forEach(s=>s.dispose());materials.forEach(m=>m.dispose());ownedGeometry.forEach(g=>g.dispose());},
        get diagnostics(){const lod=body.children.find(c=>c.isLOD);return {firstPerson,social:socialPose,lod:lod?.getCurrentLevel()??0,name:participant.name,avatar:participant.avatar,role:participant.role,head:bones.get('NPC_head').rotation.toArray().slice(0,3),spine: bones.get('NPC_spine').rotation.toArray().slice(0,3),seat:participant.seat,bones:bones.size,hipsSupport:body.position.y+template.support*size,seatTop:seat.position[1],hands:hands.map(h=>h.socket.getWorldPosition(new THREE.Vector3()).toArray())};},
      };
    },
    dispose(){const geometries=new Set(),materials=new Set(),textures=new Set();templates.forEach(t=>t.root.traverse(m=>{if(m.geometry)geometries.add(m.geometry);if(m.material){materials.add(m.material);Object.values(m.material).forEach(v=>{if(v?.isTexture)textures.add(v);});}}));geometries.forEach(g=>g.dispose());materials.forEach(m=>m.dispose());textures.forEach(t=>t.dispose());},
  };
}
