import * as THREE from 'three';
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js';
import {createPlayableActivity,PLAY_COLORS} from './playable-activity-state.js';
import {createActivityInput} from './activity-input.js';

const SUITS=['♠','♥','♦','♣'];
export function createPlayableWorkbench({scene,camera,canvas,canInteract,onInteract=()=>{},onSwitch=null,getImmersive=()=>false,onComplete=()=>{}}){
 const root=new THREE.Group();root.name='User_playable_activity';root.visible=false;root.matrixAutoUpdate=false;scene.add(root);
 const games=new Map(),materials=PLAY_COLORS.map(color=>new THREE.MeshPhysicalMaterial({color,roughness:.72,metalness:0,clearcoat:.06}));
 const cream=new THREE.MeshPhysicalMaterial({color:'#FDE8DC',roughness:.78}),gold=new THREE.MeshPhysicalMaterial({color:'#D5AD62',roughness:.55});
 const ray=new THREE.Raycaster(),owned=[],targets=[];
 let current=null,game=null,input=null,rendered=-1,enabled=false,choosing=false,disposed=false,surfaces=[],time=0,lastTick=null;
 let interaction=null;
 const dirty=()=>onInteract();
 function clear(){
  root.clear();targets.length=0;owned.splice(0).forEach(resource=>resource.dispose());
 }
 function mesh(geometry,material,position=[0,0,0],action=null,data={}){
  owned.push(geometry);const object=new THREE.Mesh(geometry,material);object.position.fromArray(position);object.castShadow=true;object.receiveShadow=false;
  if(action){object.userData.play={action,data};targets.push(object);}root.add(object);return object;
 }
 const box=(w,h,d,pos,mat,action,data)=>mesh(new RoundedBoxGeometry(w,h,d,4,Math.min(.012,h*.4)),mat,pos,action,data);
 function label(text,color='#203D85'){
  const image=document.createElement('canvas');image.width=192;image.height=256;const c=image.getContext('2d');
  c.fillStyle='#F9F4EC';c.fillRect(0,0,192,256);c.fillStyle=color;c.textAlign='center';c.textBaseline='middle';c.font='600 80px "Wanted Sans"';c.fillText(text,96,128);
  const texture=new THREE.CanvasTexture(image);texture.colorSpace=THREE.SRGBColorSpace;texture.anisotropy=4;
  const material=new THREE.MeshBasicMaterial({map:texture,side:THREE.FrontSide});owned.push(texture,material);return material;
 }
 function card(value,position,action,data){
  box(.07,.006,.105,position,cream);
  const face=mesh(new THREE.PlaneGeometry(.066,.1),label(`${value.value}${SUITS[value.suit]}`,value.suit===1||value.suit===2?'#BA5948':'#203D85'),[position[0],position[1]+.0035,position[2]],action,data);face.rotation.x=-Math.PI/2;
 }
 function render(){
  if(!game)return;const s=game.snapshot,selection=input.selection;rendered=s.revision;clear();
  if(s.kind==='blocks'){
   box(.36,.012,.36,[0,.006,0],cream);
   for(let x=-1;x<=1;x++)for(let z=-1;z<=1;z++){
    const height=s.items.filter(p=>p.x===x&&p.z===z).length;
    box(.094,.009,.094,[x*.105,.017+height*.086,z*.105],materials[s.color],'place',{x,z});
   }
   for(const p of s.items)box(.086,.08,.086,[p.x*.105,.057+p.y*.086,p.z*.105],materials[p.color],'place',{x:p.x,z:p.z});
   const height=s.items.filter(p=>p.x===selection.x&&p.z===selection.z).length;const marker=mesh(new THREE.TorusGeometry(.049,.0035,8,40),cream,[selection.x*.105,.026+height*.086,selection.z*.105]);marker.rotation.x=-Math.PI/2;marker.castShadow=false;
  }else if(s.kind==='knitting'){
   box(.38,.012,.27,[0,.006,0],cream);
   for(const stitch of s.items){
    const x=(stitch.column-3.5)*.033,z=(stitch.row-2.5)*.033;
    const points=[new THREE.Vector3(x-.012,.026,z-.01),new THREE.Vector3(x,.03,z+.012),new THREE.Vector3(x+.012,.026,z-.01)];
    mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points),12,.004,8,false),materials[stitch.color]);
   }
   for(const [side,x]of [['left',-.095],['right',.095]]){
    const needle=mesh(new THREE.CapsuleGeometry(.009,.21,5,12),s.items.length%2===(side==='left'?0:1)?gold:cream,[x,.045,-.035],'stitch',{side});needle.rotation.z=side==='left'?-.85:.85;

   }

  }else if(s.kind==='beads'){
   const path=Array.from({length:65},(_,i)=>new THREE.Vector3(Math.sin(i/64*Math.PI*2)*.12,.027,Math.cos(i/64*Math.PI*2)*.12));
   mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(path),64,.0035,8,false),gold);
   s.items.forEach((p,i)=>{const a=i/16*Math.PI*2;mesh(new THREE.TorusGeometry(.011,.008,12,24),materials[p.color],[Math.sin(a)*.12,.027,Math.cos(a)*.12]).rotation.x=Math.PI/2;});
   for(let i=0;i<5;i++){const bead=mesh(new THREE.SphereGeometry(.018,24,16),materials[i],[(i-2)*.065,.024,.195],'bead',{color:i});if(s.color===i)bead.scale.setScalar(1.25);}
  }else if(s.kind==='cards'){
   const last=s.rounds.at(-1);s.hand.forEach((c,i)=>{const x=(i-(s.hand.length-1)/2)*.078;if(i===selection.cardIndex)box(.078,.004,.114,[x,.013,.075],materials[0]);card(c,[x,.018,.075],'play',{id:c.id});});
   if(last){card(last.mine,[-.065,.02,-.065]);card(last.theirs,[.065,.02,-.065]);}
   else box(.075,.025,.11,[.065,.014,-.065],materials[0]);

  }else if(s.kind==='fishing'){
   const float=mesh(new THREE.SphereGeometry(.035,24,16),s.phase==='bite'?materials[1]:cream,[0,.035,0],s.phase==='waiting'||s.phase==='bite'?'reel':'cast');float.name='User_fishing_float';
   if(s.caught){const fish=mesh(new THREE.SphereGeometry(.045,24,16),materials[0],[.1,.035,0]);fish.scale.set(1.6,.65,.7);}

  }else{
   for(let i=0;i<s.heat;i++){const log=mesh(new THREE.CapsuleGeometry(.024,.19,5,16),gold,[(i%2-.5)*.07,.015+i*.022,0],'log');log.rotation.z=Math.PI/2;log.rotation.y=i*.9;}
  }
  if(['blocks','knitting'].includes(s.kind))for(let i=0;i<5;i++)mesh(new THREE.SphereGeometry(.012,20,12),materials[i],[(i-2)*.05,.021,.23],'color',{color:i});
  root.updateMatrixWorld(true);dirty();
 }
 function act(action,data={}){
  if(!enabled||!canInteract()||!game||document.hidden)return false;
  if(action==='bead'){input.dispatch({type:'color',...data});action='thread';}
  return input.dispatch({type:action,...data});
 }
 function hit(source){
  if(!enabled||!root.visible||!canInteract())return null;
  ray.ray.copy(source.ray);ray.near=.02;ray.far=5;
  const found=ray.intersectObjects(targets,false)[0];
  if(found)return found.object.userData.play;
  if(surfaces.length&&ray.intersectObjects(surfaces,false)[0])return {action:game.snapshot.kind==='campfire'?'log':game.snapshot.phase==='waiting'||game.snapshot.phase==='bite'?'reel':'cast',data:{}};
  return null;
 }
 document.addEventListener('visibilitychange',hidden);
 function hidden(){if(document.hidden)lastTick=null;}
 return {
  open({key,kind,matrix,opponent='NPC',hitSurfaces=[]}){
   if(disposed)return;const wasChoosing=choosing;choosing=false;surfaces=hitSurfaces;root.matrix.copy(matrix);root.updateMatrixWorld(true);
   if(current===key&&game?.snapshot.kind===kind){if(wasChoosing)render();return;}
   current=key;const id=`${key}:${kind}`;
   if(!games.has(id)){const activity=createPlayableActivity(kind,{opponent,seed:[...id].reduce((n,c)=>Math.imul(n,31)+c.charCodeAt(0),137)}),controls=createActivityInput(activity,{onSwitch,onChange(intent){if(game===activity){interaction={...intent,at:time};if(activity.phase==='complete')onComplete();render();}}});games.set(id,{game:activity,input:controls});}
   ({game,input}=games.get(id));rendered=-1;render();
  },
  // Content remains selectable as 3D objects; no selection or progress HUD.
  choose(){choosing=true;enabled=false;root.visible=false;},
  hide(){enabled=false;choosing=false;lastTick=null;root.visible=false;},
  update(delta,active){
   enabled=Boolean(game&&active&&canInteract()&&!document.hidden);root.visible=enabled;
   if(!enabled){lastTick=null;return;}const now=performance.now(),elapsed=lastTick===null?0:now-lastTick;lastTick=now;time+=delta;game.tick(elapsed);if(rendered!==game.revision)render();
   const float=root.getObjectByName('User_fishing_float');if(float)float.position.y=game.phase==='bite'?.002+.008*Math.sin(time*15):.035+.004*Math.sin(time*2);
  },
  activateRay(source){const target=hit(source);return Boolean(target&&act(target.action,target.data));},
  dispatchIntent(intent){if(!enabled||!canInteract()||document.hidden)return false;return input.dispatch(intent);},
  handleKey(event){if(!enabled||!canInteract()||document.hidden||getImmersive())return false;return input.key(event);},
  get voiceProgress(){if(!game||!enabled)return null;const s=game.snapshot;return {kind:s.kind,phase:s.phase,rounds:s.rounds.length,result:s.rounds.at(-1)?.result??0,caught:s.caught,heat:s.heat};},
  get kind(){return game?.kind;},get heat(){return game?.heat;},
  get embodiment(){return {kind:game?.kind,active:enabled,matrix:root.matrix.clone(),hand:game?.kind==='cards'?game.snapshot.hand:[],selection:input?.selection??null,interaction:interaction?{...interaction,age:Math.max(0,time-interaction.at)}:null,revision:game?.revision??0};},
  get snapshot(){
   if(!game)return null;camera.updateMatrixWorld(true);const r=canvas.getBoundingClientRect();
   return {...game.snapshot,key:current,active:enabled,selection:input.selection,targets:targets.map(object=>{const p=object.getWorldPosition(new THREE.Vector3()).project(camera);return {...object.userData.play,screen:[r.left+(p.x+1)*r.width/2,r.top+(1-p.y)*r.height/2]};})};
  },
  dispose(){if(disposed)return;disposed=true;clear();root.removeFromParent();games.clear();[...materials,cream,gold].forEach(m=>m.dispose());document.removeEventListener('visibilitychange',hidden);},
 };
}
