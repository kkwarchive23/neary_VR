import * as THREE from 'three';
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js';
import {roundedCylinder} from './clay-gatherings.js';
import {conversationPose} from './social-motion.js';
const Y=new THREE.Vector3(0,1,0);
const clay=(name,color,extra={})=>new THREE.MeshStandardMaterial({name,color,roughness:.8,metalness:0,...extra});
export function createMeetingScene(slot,server,group,actors){
  const root=new THREE.Group();root.name='Central_server_scene';root.userData.serverId=server.serverId;root.position.copy(group.root.position);root.quaternion.copy(group.root.quaternion);
  const people=[],ownedMaterials=[],ownedGeometries=[],animated=[],fishing=[],lights=[];
  const material=(name,color,extra)=>{const m=clay(name,color,extra);ownedMaterials.push(m);return m;};
  const ivory=material('Meeting ceramic','#eee5da'),wood=material('Meeting logs','#75604f'),water=material('Meeting water','#80bcc6',{roughness:.47}),ripples=material('Meeting ripples','#c0dfdf');
  function mesh(parent,name,geometry,mat,pos=[0,0,0]){ownedGeometries.push(geometry);const m=new THREE.Mesh(geometry,mat);m.name=name;m.position.fromArray(pos);m.castShadow=true;m.receiveShadow=true;parent.add(m);return m;}
  const base=slot.slotId==='grand-lounge'?.42:0;
  const radius=slot.slotId==='tiered-forum'?.88:slot.slotId==='grand-lounge'?.63:.56;
  let waterY=base+.19,contentRadius=radius,interactionHeat=2;
  if(server.activityType==='fishing'){
    mesh(root,'Fishing_basin',roundedCylinder(radius+.065,.18,.05),ivory,[0,base+.005,0]);
    mesh(root,'Fishing_rim',new THREE.TorusGeometry(radius+.015,.035,12,80),ivory,[0,base+.19,0]).rotation.x=Math.PI/2;
    const surface=mesh(root,'Fishing_water',new THREE.CircleGeometry(radius-.02,80),water,[0,waterY,0]);surface.rotation.x=-Math.PI/2;surface.castShadow=false;
    for(let i=0;i<4;i++){
      const r=mesh(root,'Water_ripple',new THREE.TorusGeometry(.1+i*.13,.0045,5,64),ripples,[.03,waterY+.005,0]);r.rotation.x=Math.PI/2;r.castShadow=false;
      animated.push(t=>{r.scale.setScalar(1+.09*Math.sin(t*.9+i));});
    }
  }else if(server.activityType==='campfire'){
    contentRadius=radius*.68;
    const profile=[[0,0],[contentRadius*.83,0],[contentRadius,.1],[contentRadius,.19],[contentRadius-.045,.2],[contentRadius-.08,.11],[0,.07]].map(p=>new THREE.Vector2(...p));
    mesh(root,'Campfire_brazier',new THREE.LatheGeometry(profile,64),ivory,[0,base+.035,0]);
    for(let i=0;i<4;i++){
      const log=mesh(root,'Campfire_log',new THREE.CapsuleGeometry(.045,contentRadius*.95,6,12),wood,[0,base+.15+i*.018,0]);log.rotation.z=Math.PI/2;log.rotation.y=i*Math.PI/4;
    }
    for(let i=0;i<7;i++){
      const flameMat=material('Clay flame',i%2?'#f2bd5d':'#ec8060',{emissive:i%2?'#ce7023':'#bc3d1e',emissiveIntensity:.24});
      const profile=[[0,0],[.09,.025],[.12,.12],[.09,.24],[.035,.36],[0,.45]].map(p=>new THREE.Vector2(...p));
      const a=i*2.4,r=i===0?0:contentRadius*.4;
      const flame=mesh(root,'Clay_flame',new THREE.LatheGeometry(profile,32),flameMat,[Math.sin(a)*r,base+.2,Math.cos(a)*r]);flame.rotation.z=Math.sin(a)*.18;
      animated.push(t=>{flame.scale.set(1+.05*Math.sin(t*2.1+i),(.75+.17*Math.sin(t*2.6+i*.8))*(.7+interactionHeat*.15),1+.04*Math.cos(t*2+i));});
    }
    const light={intensity:.8,visible:true};lights.push(light);animated.push(t=>{light.intensity=.76+.045*Math.sin(t*2.3);});
  }
  const cream=material('Cards paper','#f3eee3'),ink=material('Cards ink','#203D85'),coral=material('Cards coral','#d16d59');
  function card(parent,pos,angle=0,face=true){
    const g=new THREE.Group();g.position.fromArray(pos);g.rotation.y=angle;parent.add(g);
    mesh(g,'Playing_card',new RoundedBoxGeometry(.12,.006,.175,3,.007),cream);
    for(let k=0;k<(face?3:1);k++){
      const pip=mesh(g,'Card_pip',new THREE.SphereGeometry(.012,12,8),face?coral:ink,[(k-1)*.027,.005,(k%2)*.04-.025]);pip.scale.y=.15;
    }
    return g;
  }
  if(server.activityType==='cards'){
    // Existing table and centre planter stay intact. Cards occupy the clear
    // annulus of the actual tabletop, rather than replacing its geometry.
    const R=slot.slotId==='s-curve-meeting'?1.12:slot.slotId==='round-meeting'?.83:.68;
    for(let i=0;i<5;i++)card(root,[.26,.799+i*.006,.015],.18,false).userData.tabletopPreview=true;
    for(let i=0;i<6;i++){const a=i*Math.PI/3+.2;card(root,[Math.sin(a)*R*.62,.804,Math.cos(a)*R*.62],a).userData.tabletopPreview=true;}
  }
  for(const person of server.participants.filter(p=>!p.user)){
    const seat=group.seats[person.seat],actor=actors.create(person,seat);root.add(actor.root);people.push(actor);
    if(server.activityType==='fishing'){
      const grip=actor.hands.find(h=>h.side===1).socket,rod=new THREE.Group();rod.name='Hand_connected_fishing_rod';grip.add(rod);
      const stick=mesh(rod,'Fishing_rod',new THREE.CylinderGeometry(.008,.013,.9,12),wood,[0,.43,0]);
      const tip=new THREE.Object3D();tip.position.y=.88;rod.add(tip);
      const geometry=new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(),new THREE.Vector3()]);ownedGeometries.push(geometry);
      const lineMat=new THREE.LineBasicMaterial({color:'#e7e5db',transparent:true});ownedMaterials.push(lineMat);const line=new THREE.Line(geometry,lineMat);line.name='Connected_fishing_line';root.add(line);
      const seatAngle=Math.atan2(seat.position[0],seat.position[2]),bobber=mesh(root,'Fishing_bobber',new THREE.SphereGeometry(.028,16,12),coral,[Math.sin(seatAngle)*radius*.57,waterY+.013,Math.cos(seatAngle)*radius*.57]);
      fishing.push({actor,rod,tip,line,bobber,phase:person.phase});
    }else if(server.activityType==='cards'){
      const socket=actor.hands[0].socket,fan=new THREE.Group();fan.name='Hand_connected_card_fan';socket.add(fan);fan.rotation.x=Math.PI/2;fan.scale.setScalar(.9);
      for(let k=0;k<(person.role===2?1:3);k++){const c=card(fan,[(k-1)*.025,0,0],(k-1)*.23);c.rotation.z=(k-1)*.12;}
      if(person.role===1){
        const socket=actor.hands[1].socket,single=card(root,[0,0,0]);single.name='Hand_playing_card';
        const R=slot.slotId==='s-curve-meeting'?1.12:slot.slotId==='round-meeting'?.83:.68;
        const goal=new THREE.Vector3(seat.position[0],0,seat.position[2]).normalize().multiplyScalar(R*.58);goal.y=.81;
        animated.push(t=>{
          const phase=((t+person.phase)%8)/8,hand=root.worldToLocal(socket.getWorldPosition(new THREE.Vector3()));
          if(phase<.55){single.position.copy(hand);single.quaternion.copy(root.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(socket.getWorldQuaternion(new THREE.Quaternion())));single.rotateX(Math.PI/2);}
          else {const progress=THREE.MathUtils.smoothstep((phase-.55)/.2,0,1);single.position.lerpVectors(hand,goal,progress);single.position.y+=Math.sin(progress*Math.PI)*.06;single.quaternion.slerp(new THREE.Quaternion(),progress);}
        });
      }
    }
  }
  root.updateMatrixWorld(true);
  const fadeMaterials=new Set();root.traverse(m=>{if(m.material)fadeMaterials.add(m.material);});
  const original=new Map([...fadeMaterials].map(m=>[m,{opacity:m.opacity,transparent:m.transparent,depthWrite:m.depthWrite}]));
  let fade=1,disposed=false;
  function opacity(value){
    if(fade===value)return;fade=value;
    for(const [m,base]of original){const transparent=base.transparent||value<1;if(m.transparent!==transparent){m.transparent=transparent;m.needsUpdate=true;}m.opacity=base.opacity*value;m.depthWrite=value===1?base.depthWrite:false;}
    lights.forEach(light=>{light.visible=value>0;});
  }
  return {root,serverId:server.serverId,activity:server.activityType,people,contentRadius,
    get warmth(){return lights[0]?.intensity??0;},
    opacity,
    setHeat(value){interactionHeat=value;},
    update(time,{speakingId=null,listening=false,userPosition=null}={}){
      if(disposed)return;
      const speaker=people.find(a=>a.participant.id===speakingId);
      const target=speaker?speaker.root.getWorldPosition(new THREE.Vector3()).add(new THREE.Vector3(0,.95,0)):listening?userPosition:null;
      people.forEach(a=>{
        const speaking=a===speaker,listener=speaking?userPosition:target;
        a.update(time,server.activityType,listener?{talking:speaking,social:conversationPose(time,a.participant.phase,{speaking,listening:!speaking}),listener}:{});
      });animated.forEach(f=>f(time));
      for(const f of fishing){
        const hand=root.worldToLocal(f.rod.getWorldPosition(new THREE.Vector3())),water=f.bobber.position;
        const aim=water.clone().sub(hand).normalize();aim.y=.54+.03*Math.sin(time+f.phase);aim.normalize();
        const parentQ=f.rod.parent.getWorldQuaternion(new THREE.Quaternion()),worldAim=aim.applyQuaternion(root.quaternion);
        f.rod.quaternion.setFromUnitVectors(Y,worldAim).premultiply(parentQ.invert());f.rod.updateWorldMatrix(true,true);
        const tip=root.worldToLocal(f.tip.getWorldPosition(new THREE.Vector3()));f.bobber.position.y=waterY+.013+.006*Math.sin(time*1.2+f.phase);
        const p=f.line.geometry.attributes.position;p.setXYZ(0,tip.x,tip.y,tip.z);p.setXYZ(1,water.x,water.y,water.z);p.needsUpdate=true;f.line.geometry.computeBoundingSphere();
      }
      lights.forEach(l=>{l.intensity*=fade;});
    },
    get diagnostics(){return {serverId:server.serverId,activity:server.activityType,npcs:people.map(a=>a.diagnostics),objects:root.children.length,opacity:fade,rodConnections:fishing.map(f=>({socket:f.rod.parent.name,tip:root.worldToLocal(f.tip.getWorldPosition(new THREE.Vector3())).toArray(),line:Array.from(f.line.geometry.attributes.position.array),bobber:f.bobber.position.toArray()}))};},
    dispose(){if(disposed)return;disposed=true;people.forEach(a=>a.dispose());ownedGeometries.forEach(g=>g.dispose());ownedMaterials.forEach(m=>m.dispose());root.removeFromParent();},
  };
}
