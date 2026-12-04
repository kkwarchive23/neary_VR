import {setUIVisible} from './ui-motion.js';
import * as THREE from 'three';
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js';
import {createPlayableActivity,PLAY_COLORS,PLAY_LABELS} from './playable-activity-state.js';
import {createActivityInput,activityHints} from './activity-input.js';
import './playable-activity.css';

const SUITS=['♠','♥','♦','♣'],NAMES=['파랑','코랄','노랑','초록','보라'];
export function createPlayableWorkbench({scene,camera,canvas,canInteract,onInteract=()=>{},onSwitch=null,getImmersive=()=>false,onComplete=()=>{}}){
 const root=new THREE.Group();root.name='User_playable_activity';root.visible=false;root.matrixAutoUpdate=false;scene.add(root);
 const ui=document.createElement('section');ui.className='playable-activity';ui.hidden=true;ui.setAttribute('aria-label','콘텐츠 단축키 안내');document.body.append(ui);
 const games=new Map(),materials=PLAY_COLORS.map(color=>new THREE.MeshPhysicalMaterial({color,roughness:.72,metalness:0,clearcoat:.06}));
 const cream=new THREE.MeshPhysicalMaterial({color:'#FDE8DC',roughness:.78}),gold=new THREE.MeshPhysicalMaterial({color:'#D5AD62',roughness:.55});
 const ray=new THREE.Raycaster(),owned=[],targets=[];
 let speechCaption=null,current=null,game=null,input=null,rendered=-1,enabled=false,choosing=false,disposed=false,surfaces=[],time=0,lastTick=null;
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
  let progress='';
  if(s.kind==='blocks'){
   box(.36,.012,.36,[0,.006,0],cream);
   for(let x=-1;x<=1;x++)for(let z=-1;z<=1;z++){
    const height=s.items.filter(p=>p.x===x&&p.z===z).length;
    box(.094,.009,.094,[x*.105,.017+height*.086,z*.105],materials[s.color],'place',{x,z});
   }
   for(const p of s.items)box(.086,.08,.086,[p.x*.105,.057+p.y*.086,p.z*.105],materials[p.color],'place',{x:p.x,z:p.z});
   const height=s.items.filter(p=>p.x===selection.x&&p.z===selection.z).length;const marker=mesh(new THREE.TorusGeometry(.049,.0035,8,40),cream,[selection.x*.105,.026+height*.086,selection.z*.105]);marker.rotation.x=-Math.PI/2;marker.castShadow=false;
   progress=`${s.items.length}개`;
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
   progress=`${s.items.length} / 48코`;

  }else if(s.kind==='beads'){
   const path=Array.from({length:65},(_,i)=>new THREE.Vector3(Math.sin(i/64*Math.PI*2)*.12,.027,Math.cos(i/64*Math.PI*2)*.12));
   mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(path),64,.0035,8,false),gold);
   s.items.forEach((p,i)=>{const a=i/16*Math.PI*2;mesh(new THREE.TorusGeometry(.011,.008,12,24),materials[p.color],[Math.sin(a)*.12,.027,Math.cos(a)*.12]).rotation.x=Math.PI/2;});
   for(let i=0;i<5;i++){const bead=mesh(new THREE.SphereGeometry(.018,24,16),materials[i],[(i-2)*.065,.024,.195],'bead',{color:i});if(s.color===i)bead.scale.setScalar(1.25);}
   progress=`${s.items.length} / 16알`;
  }else if(s.kind==='cards'){
   const last=s.rounds.at(-1);s.hand.forEach((c,i)=>{const x=(i-(s.hand.length-1)/2)*.078;if(i===selection.cardIndex)box(.078,.004,.114,[x,.013,.075],materials[0]);card(c,[x,.018,.075],'play',{id:c.id});});
   if(last){card(last.mine,[-.065,.02,-.065]);card(last.theirs,[.065,.02,-.065]);}
   else box(.075,.025,.11,[.065,.014,-.065],materials[0]);
   const wins=s.rounds.filter(r=>r.result>0).length,losses=s.rounds.filter(r=>r.result<0).length;
   progress=`나 ${wins} : ${losses} NPC · ${s.rounds.length} / 5판`;

  }else if(s.kind==='fishing'){
   const float=mesh(new THREE.SphereGeometry(.035,24,16),s.phase==='bite'?materials[1]:cream,[0,.035,0],s.phase==='waiting'||s.phase==='bite'?'reel':'cast');float.name='User_fishing_float';
   if(s.caught){const fish=mesh(new THREE.SphereGeometry(.045,24,16),materials[0],[.1,.035,0]);fish.scale.set(1.6,.65,.7);}
   progress=`${s.caught}마리`;

  }else{
   for(let i=0;i<s.heat;i++){const log=mesh(new THREE.CapsuleGeometry(.024,.19,5,16),gold,[(i%2-.5)*.07,.015+i*.022,0],'log');log.rotation.z=Math.PI/2;log.rotation.y=i*.9;}
   progress=`따뜻함 ${s.heat} / 5`;
  }
  if(['blocks','knitting'].includes(s.kind))for(let i=0;i<5;i++)mesh(new THREE.SphereGeometry(.012,20,12),materials[i],[(i-2)*.05,.021,.23],'color',{color:i});
  renderHint(s,progress);
  root.updateMatrixWorld(true);dirty();
 }
 function keyHint([key,label]){return `<span class="play-key-hint"><kbd>${key}</kbd><span>${label}</span></span>`;}
 function renderHint(s,progress){
  const hints=activityHints(s,{canSwitch:Boolean(onSwitch),expanded:input.selection.expanded});
  const rule={blocks:'한 칸에 다섯 층까지 쌓을 수 있어요.',knitting:'양손 바늘을 번갈아 움직여 48코를 완성해요.',beads:'원하는 색을 골라 16개의 비즈를 꿰어요.',cards:'큰 숫자가 이기는 NPC와의 5판 대결이에요.',fishing:'찌가 잠기면 2초 안에 당겨요.',campfire:'장작을 더하거나 불을 낮추며 쉬어가세요.'}[s.kind];
  ui.dataset.phase=s.phase;ui.dataset.mode='playing';
  ui.innerHTML=`<div class="play-heading"><strong>${PLAY_LABELS[s.kind]}</strong><span class="play-progress">${progress}</span>${['blocks','knitting','beads'].includes(s.kind)?`<span class="play-color-dot" style="--swatch:${PLAY_COLORS[s.color]}" aria-label="${NAMES[s.color]}"></span>`:''}<span class="play-feedback" role="status" aria-live="polite"></span><span class="play-leave"><kbd>Esc</kbd>나가기</span></div><div class="play-shortcuts">${hints.primary.map(keyHint).join('')}</div>${input.selection.expanded?`<div class="play-extra">${hints.extra.map(keyHint).join('')}</div><p class="play-rule">${rule}</p>`:''}`;
  const feedback=ui.querySelector('.play-feedback'),text=speechCaption?`${speechCaption.name} · ${speechCaption.text}`:s.message;feedback.textContent=text;feedback.title=text;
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
   if(!games.has(id)){const activity=createPlayableActivity(kind,{opponent,seed:[...id].reduce((n,c)=>Math.imul(n,31)+c.charCodeAt(0),137)}),controls=createActivityInput(activity,{onSwitch,onChange(){if(game===activity){if(activity.phase==='complete')onComplete();render();}}});games.set(id,{game:activity,input:controls});}
   ({game,input}=games.get(id));rendered=-1;render();
  },
  choose(){choosing=true;enabled=false;root.visible=false;ui.dataset.mode='choices';ui.innerHTML='<div class="play-shortcuts"><span class="play-key-hint"><kbd>1</kbd>뜨개질</span><span class="play-key-hint"><kbd>2</kbd>블록쌓기</span><span class="play-key-hint"><kbd>3</kbd>비즈공예</span><span class="play-key-hint"><kbd>Esc</kbd>나가기</span></div>';},
  hide(){enabled=false;choosing=false;lastTick=null;root.visible=false;setUIVisible(ui,false);},
  update(delta,active){
   enabled=Boolean(game&&active&&canInteract()&&!document.hidden);root.visible=enabled;setUIVisible(ui,(enabled||choosing&&canInteract())&&!document.hidden&&!getImmersive());
   if(!enabled){lastTick=null;return;}const now=performance.now(),elapsed=lastTick===null?0:now-lastTick;lastTick=now;time+=delta;game.tick(elapsed);if(rendered!==game.revision)render();
   const float=root.getObjectByName('User_fishing_float');if(float)float.position.y=game.phase==='bite'?.002+.008*Math.sin(time*15):.035+.004*Math.sin(time*2);
  },
  activateRay(source){const target=hit(source);return Boolean(target&&act(target.action,target.data));},
  dispatchIntent(intent){if(!enabled||!canInteract()||document.hidden)return false;return input.dispatch(intent);},
  handleKey(event){if(!enabled||!canInteract()||document.hidden||getImmersive())return false;return input.key(event);},
  setSpeechCaption(caption){speechCaption=caption;const feedback=ui.querySelector('.play-feedback');if(feedback){const text=caption?`${caption.name} · ${caption.text}`:game?.snapshot.message??'';feedback.textContent=text;feedback.title=text;}},
  get voiceProgress(){if(!game||!enabled)return null;const s=game.snapshot;return {kind:s.kind,phase:s.phase,rounds:s.rounds.length,result:s.rounds.at(-1)?.result??0,caught:s.caught,heat:s.heat};},
  get kind(){return game?.kind;},get heat(){return game?.heat;},
  get snapshot(){
   if(!game)return null;camera.updateMatrixWorld(true);const r=canvas.getBoundingClientRect();
   return {...game.snapshot,key:current,active:enabled,selection:input.selection,targets:targets.map(object=>{const p=object.getWorldPosition(new THREE.Vector3()).project(camera);return {...object.userData.play,screen:[r.left+(p.x+1)*r.width/2,r.top+(1-p.y)*r.height/2]};})};
  },
  dispose(){if(disposed)return;disposed=true;clear();root.removeFromParent();ui.remove();games.clear();[...materials,cream,gold].forEach(m=>m.dispose());document.removeEventListener('visibilitychange',hidden);},
 };
}
