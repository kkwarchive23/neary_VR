import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {AVATARS} from './entry-state.js';
import {createNpcNavigation,createNpcWalker,NPC_RADIUS,NPC_HEIGHT} from './npc-navigation.js';
import {prepareNpcAppearance} from './npc-appearance.js';
import {createNpcShadow} from './npc-shadows.js';
import {createTerraceNpcActivity,selectTerraceNpcSeats} from './terrace-npc-activity.js';
import './npc-users.css';
import {plazaApproachGoal} from './plaza-invitations.js';
import {applyNpcBow} from './social-motion.js';
import {runPreparationTask} from './preparation-idle.js';

export function createNpcUsers({scene,camera,renderer}){
  const root=new THREE.Group();root.name='Terrace_NPC_users';scene.add(root);
  const overlay=document.createElement('div');overlay.className='npc-nameplates';overlay.hidden=true;overlay.setAttribute('aria-label','공간의 NPC 닉네임');document.body.append(overlay);
  const actors=[],loader=new GLTFLoader(),eye=new THREE.Vector3(),point=new THREE.Vector3(),projected=new THREE.Vector3(),ray=new THREE.Raycaster();ray.firstHitOnly=true;
  let navigation=null,collider=null,disposed=false,time=0;
  const sitters=[],interactions=new Map();
  function updateLabel(actor,rect){
    const {name,label}=actor;actor.root.updateWorldMatrix(true,true);label.getWorldPosition(point);const distance=eye.distanceTo(point);projected.copy(point).project(camera);
    let shown=distance<18&&projected.z>-1&&projected.z<1&&Math.abs(projected.x)<1.06&&Math.abs(projected.y)<1.06;
    if(shown){ray.set(eye,point.clone().sub(eye).normalize());ray.near=.1;ray.far=distance-.1;shown=!ray.intersectObject(collider,false).length;}
    label.visible=renderer.xr.isPresenting&&shown;name.hidden=!shown;
    if(shown){name.style.left=`${rect.left+(projected.x+1)*rect.width/2}px`;name.style.top=`${rect.top+(1-projected.y)*rect.height/2}px`;}
  }
  function xrLabel(name){
    const canvas=document.createElement('canvas');canvas.width=146;canvas.height=64;const ctx=canvas.getContext('2d');
    const texture=new THREE.CanvasTexture(canvas);texture.colorSpace=THREE.SRGBColorSpace;
    function paint(){ctx.clearRect(0,0,146,64);ctx.fillStyle='rgba(23,24,26,.6)';ctx.beginPath();ctx.roundRect(0,0,146,64,8);ctx.fill();ctx.font='500 28px "Wanted Sans"';ctx.fillStyle='#EFEEEC';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText(name,73,32);texture.needsUpdate=true;}
    paint();document.fonts.ready.then(()=>{if(!disposed)paint();});
    const sprite=new THREE.Sprite(new THREE.SpriteMaterial({map:texture,depthTest:true,depthWrite:false,toneMapped:false}));sprite.scale.set(.42,.42*32/73,1);sprite.visible=false;
    return sprite;
  }
  return {
    async load({floor,collider:body}){
      collider=body;navigation=createNpcNavigation({floor,collider});
      const loaded=await Promise.all(AVATARS.map(avatar=>loader.loadAsync(`${import.meta.env.BASE_URL}models/npcs/${encodeURIComponent(avatar.nickname)}.glb`)));
      if(disposed){loaded.forEach(g=>disposeModel(g.scene));return;}
      for(const [index,gltf] of loaded.entries())await runPreparationTask(()=>{
        if(disposed){disposeModel(gltf.scene);return;}
        const avatar=AVATARS[index],appearance=prepareNpcAppearance(gltf.scene),walker=createNpcWalker(navigation,index),name=document.createElement('div');
        name.className='npc-nameplate';name.textContent=avatar.nickname;name.dataset.avatar=avatar.id;name.dataset.nodeId='398:732';name.hidden=true;overlay.append(name);
        const label=xrLabel(avatar.nickname);appearance.root.add(label);label.position.y=appearance.height+.16;
        appearance.root.name=`NPC_${avatar.nickname}`;appearance.root.position.copy(walker.position);appearance.root.rotation.y=walker.yaw;root.add(appearance.root);
        const shadow=createNpcShadow({renderer,scene,floor,appearance,light:scene.children.find(o=>o.isDirectionalLight&&o.castShadow),index});
        actors.push({avatar,appearance,walker,name,label,shadow});
      });
      root.visible=false;
    },
    configureSeating({seats,library}){
      if(disposed||sitters.length||!library)return;
      selectTerraceNpcSeats(seats).forEach((seat,index)=>{
        const activity=createTerraceNpcActivity({library,seat,index}),name=document.createElement('div'),label=xrLabel(activity.name);
        name.className='npc-nameplate';name.textContent=activity.name;name.hidden=true;name.dataset.nodeId='398:732';overlay.append(name);
        label.position.y=activity.root.children[0].position.y+NPC_HEIGHT+.16;activity.root.add(label);root.add(activity.root);sitters.push({activity,root:activity.root,name,label});
      });renderer.shadowMap.needsUpdate=true;
    },
    occupied(id){return sitters.some(a=>a.activity.seat.id===id);},
    async warmup(){
      if(disposed)return;root.visible=true;
      for(const {appearance,walker,shadow}of actors)await runPreparationTask(()=>{if(!disposed){appearance.update(0,false,0);shadow.update(0,walker.position,true);}});
      for(const {activity}of sitters)activity.update(0);
    },
    get peers(){return [...actors.map(a=>({id:a.avatar.id,name:a.avatar.nickname,position:a.walker.position,kind:'walker',seat:null})),...sitters.map(a=>({id:a.activity.id,name:a.activity.name,position:a.activity.position,kind:'seated',seat:a.activity.seat}))];},
    hold(id){if(!this.peers.some(a=>a.id===id))return false;interactions.set(id,{greeting:0,talking:false});return true;},
    pick(source){
      let nearest=null;const point=new THREE.Vector3(),box=new THREE.Box3();
      for(const a of actors){const p=a.walker.position,r=a.appearance.width/2;box.min.set(p.x-r,p.y,p.z-r);box.max.set(p.x+r,p.y+NPC_HEIGHT,p.z+r);if(!source.ray.intersectBox(box,point))continue;const distance=source.ray.origin.distanceTo(point);if(distance<source.near||distance>source.far||nearest&&distance>=nearest.distance)continue;nearest={id:a.avatar.id,distance,point:point.clone()};}
      if(nearest&&collider){const hit=source.intersectObject(collider,false)[0];if(hit&&hit.distance<nearest.distance-.04)return null;}return nearest;
    },
    approach(id,player){
      const a=actors.find(a=>a.avatar.id===id),goal=a&&plazaApproachGoal(player,a.walker.position);
      if(!goal||!navigation.clearSegment(a.walker.position,goal))return false;
      interactions.set(id,{greeting:0,talking:false,approach:new THREE.Vector3(goal.x,goal.y,goal.z),approachOrigin:player.clone(),returnToLane:true});return true;
    },
    tap(id,progress){const i=interactions.get(id);if(i){i.approach=null;i.tap=progress===null?null:Math.max(0,Math.min(1,progress));}},
    setTalking(id,talking){const i=interactions.get(id);if(i){i.talking=Boolean(talking);if(talking){i.approach=null;i.tap=null;}}},
    greet(id){const i=interactions.get(id);if(i){i.talking=false;i.approach=null;i.tap=null;i.greeting=.001;}},
    release(id){const i=interactions.get(id);if(i?.returnToLane)actors.find(a=>a.avatar.id===id)?.walker.rejoin();interactions.delete(id);},
    wallPair(id,player){
      if(!actors.some(a=>a.avatar.id===id)||!navigation)return null;
      const ring=navigation.rings[3],angle=Math.atan2(player.z,player.x),order=ring.map((n,i)=>({n,i,d:Math.abs(Math.atan2(Math.sin(Math.atan2(n.z,n.x)-angle),Math.cos(Math.atan2(n.z,n.x)-angle)))})).sort((a,b)=>a.d-b.d);
      for(const {n,i}of order){
        const peer=ring[(i+2)%ring.length];
        if(n.z>22&&Math.abs(n.x)<3.5)continue;
        if(!n.edges.length||!peer.edges.length||!navigation.clearSegment(n,peer))continue;
        if(actors.some(a=>a.avatar.id!==id&&[n,peer].some(p=>a.walker.position.distanceTo(new THREE.Vector3(p.x,p.y,p.z))<1.1)))continue;
        return {player:new THREE.Vector3(n.x,n.y+.025,n.z),npc:peer};
      }return null;
    },
    relocate(id,node){const a=actors.find(a=>a.avatar.id===id);return a?.walker.relocate(node)??false;},
    update(delta,{active,player,speakingId=null,listening=false}){
      if(disposed||!actors.length)return;root.visible=active;overlay.hidden=!active||renderer.xr.isPresenting;if(!active){actors.forEach(a=>a.shadow.update(0,a.walker.position,false));return;}
      if(!document.hidden)time+=delta;camera.updateWorldMatrix(true,false);camera.getWorldPosition(eye);const rect=renderer.domElement.getBoundingClientRect();
      for(const actor of actors){
        const {walker,appearance,name,label,shadow}=actor,i=interactions.get(actor.avatar.id);walker.update(delta,{player,others:actors.filter(a=>a!==actor).map(a=>a.walker.position),active:!document.hidden&&(!i||Boolean(i.approach)),approachTarget:i?.approach});
        if(i&&!i.approach){const target=Math.atan2(player.x-walker.position.x,player.z-walker.position.z);walker.yaw+=Math.atan2(Math.sin(target-walker.yaw),Math.cos(target-walker.yaw))*(1-Math.exp(-6*delta));}
        appearance.root.position.copy(walker.position);appearance.root.rotation.y=walker.yaw;appearance.update(walker.distance,walker.moving,delta);
        if(i?.tap!==undefined&&i.tap!==null){const reach=Math.sin(i.tap*Math.PI),arm=appearance.rig.arms[1];arm.upper.rotation.set(0,-1.3*reach,-1.5+1.8*reach);arm.lower.rotation.set(0,-.2*reach,0);appearance.root.updateWorldMatrix(true,true);appearance.rig.skeleton.update();}
        if(i?.greeting){if(!document.hidden)i.greeting+=delta;applyNpcBow(appearance.rig.bones,Math.min(i.greeting/1.8,1));appearance.root.updateWorldMatrix(true,true);appearance.rig.skeleton.update();}
        shadow.update(delta,walker.position,eye.distanceTo(appearance.root.position)<22);
        updateLabel({root:appearance.root,name,label},rect);
      }
      for(const a of sitters){const i=interactions.get(a.activity.id);if(i?.greeting&&!document.hidden)i.greeting+=delta;a.activity.update(time,{talking:Boolean(i?.talking),greeting:i?.greeting?Math.min(i.greeting/1.8,1):0,listener:eye,speaking:speakingId===a.activity.id,listening:Boolean(i?.talking&&listening)});updateLabel(a,rect);}
    },
    blocksMove(x,z,y,nextX,nextZ){return [...actors.map(a=>a.walker.position),...sitters.map(a=>a.activity.position)].some(p=>Math.abs(y-p.y)<.65&&Math.hypot(nextX-p.x,nextZ-p.z)<NPC_RADIUS+.24&&Math.hypot(nextX-p.x,nextZ-p.z)<Math.hypot(x-p.x,z-p.z));},
    get snapshot(){return {loaded:actors.length,seated:sitters.map(a=>a.activity.diagnostics),interactions:[...interactions.keys()],conversations:[...interactions].map(([id,i])=>({id,talking:i.talking,greeting:Boolean(i.greeting),approaching:Boolean(i.approach),tap:i.tap??null})),characters:actors.map(({avatar,walker,appearance,name,shadow})=>({id:avatar.id,name:avatar.nickname,position:walker.position.toArray(),moving:walker.moving,distance:walker.distance,height:appearance.height,width:appearance.width,triangles:appearance.triangles,stride:appearance.stride,pose:{joints:appearance.rig.bones.length,knees:appearance.rig.legs.map(l=>l.knee.rotation.x),shoulderRoll:appearance.body.rotation.z},shadow:shadow.snapshot,routeLength:walker.route.length,labelVisible:!overlay.hidden&&!name.hidden})),bounds:{inner:navigation?Math.min(...navigation.rings.map(r=>Math.hypot(r[0].x,r[0].z))):0}};},
    dispose(){if(disposed)return;disposed=true;overlay.remove();sitters.forEach(a=>{a.label.material.map.dispose();a.label.material.dispose();a.activity.dispose();});sitters.length=0;interactions.clear();root.removeFromParent();actors.forEach(a=>{a.shadow.dispose();a.appearance.rig.skeleton.dispose();});disposeModel(root);actors.length=0;},
  };
}
function disposeModel(root){const geometries=new Set(),materials=new Set(),textures=new Set();root.traverse(m=>{if(m.geometry)geometries.add(m.geometry);for(const mat of m.material?(Array.isArray(m.material)?m.material:[m.material]):[]){materials.add(mat);for(const v of Object.values(mat))if(v?.isTexture)textures.add(v);}});textures.forEach(t=>t.dispose());materials.forEach(m=>m.dispose());geometries.forEach(g=>g.dispose());}
