import {setUIVisible} from './ui-motion.js';
import * as THREE from 'three';
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js';
import {createPlayableActivity,PLAY_COLORS,PLAY_LABELS} from './playable-activity-state.js';
import './playable-activity.css';

const SUITS=['♠','♥','♦','♣'],NAMES=['파랑','코랄','노랑','초록','보라'];
const button=(text,action,extra='')=>`<button type="button" data-play-action="${action}" ${extra}>${text}</button>`;
export function createPlayableWorkbench({scene,camera,canvas,canInteract,onInteract=()=>{},onSwitch=null}){
 const root=new THREE.Group();root.name='User_playable_activity';root.visible=false;root.matrixAutoUpdate=false;scene.add(root);
 const ui=document.createElement('section');ui.className='playable-activity';ui.hidden=true;ui.setAttribute('aria-label','직접 즐기는 콘텐츠');document.body.append(ui);
 const games=new Map(),materials=PLAY_COLORS.map(color=>new THREE.MeshPhysicalMaterial({color,roughness:.72,metalness:0,clearcoat:.06}));
 const cream=new THREE.MeshPhysicalMaterial({color:'#FDE8DC',roughness:.78}),gold=new THREE.MeshPhysicalMaterial({color:'#D5AD62',roughness:.55});
 const ray=new THREE.Raycaster(),point=new THREE.Vector2(),owned=[],targets=[];
 let current=null,game=null,rendered=-1,enabled=false,gesture=null,disposed=false,surfaces=[],time=0,lastTick=null;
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
  if(!game)return;const s=game.snapshot;rendered=s.revision;clear();
  let help='',controls='',progress='';
  if(s.kind==='blocks'){
   box(.36,.012,.36,[0,.006,0],cream);
   for(let x=-1;x<=1;x++)for(let z=-1;z<=1;z++){
    const height=s.items.filter(p=>p.x===x&&p.z===z).length;
    box(.094,.009,.094,[x*.105,.017+height*.086,z*.105],materials[s.color],'place',{x,z});
   }
   for(const p of s.items)box(.086,.08,.086,[p.x*.105,.057+p.y*.086,p.z*.105],materials[p.color],'place',{x:p.x,z:p.z});
   help='색상을 고른 뒤 책상 위 칸을 누르면 쌓여요. 한 칸에 다섯 층까지!';progress=`${s.items.length}개`;
  }else if(s.kind==='knitting'){
   box(.38,.012,.27,[0,.006,0],cream);
   for(const stitch of s.items){
    const x=(stitch.column-3.5)*.033,z=(stitch.row-2.5)*.033;
    const points=[new THREE.Vector3(x-.012,.026,z-.01),new THREE.Vector3(x,.03,z+.012),new THREE.Vector3(x+.012,.026,z-.01)];
    mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points),12,.004,8,false),materials[stitch.color]);
   }
   for(const [side,x]of [['left',-.095],['right',.095]]){
    const needle=mesh(new THREE.CapsuleGeometry(.009,.21,5,12),s.items.length%2===(side==='left'?0:1)?gold:cream,[x,.045,-.035],'stitch',{side});needle.rotation.z=side==='left'?-.85:.85;
    const hit=box(.13,.012,.07,[x,.028,.095],materials[side==='left'?0:1],'stitch',{side});hit.name=`Needle_${side}`;
   }
   help='왼쪽과 오른쪽 바늘을 번갈아 눌러 한 코씩 떠보세요.';progress=`${s.items.length} / 48코`;
   controls=button('왼쪽 바늘','stitch','data-side="left"')+button('오른쪽 바늘','stitch','data-side="right"');
  }else if(s.kind==='beads'){
   const path=Array.from({length:65},(_,i)=>new THREE.Vector3(Math.sin(i/64*Math.PI*2)*.12,.027,Math.cos(i/64*Math.PI*2)*.12));
   mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(path),64,.0035,8,false),gold);
   s.items.forEach((p,i)=>{const a=i/16*Math.PI*2;mesh(new THREE.TorusGeometry(.011,.008,12,24),materials[p.color],[Math.sin(a)*.12,.027,Math.cos(a)*.12]).rotation.x=Math.PI/2;});
   for(let i=0;i<5;i++)mesh(new THREE.SphereGeometry(.018,24,16),materials[i],[(i-2)*.065,.024,.195],'bead',{color:i});
   help='책상 위 비즈를 누르거나 색상을 고르고 꿰어 보세요.';progress=`${s.items.length} / 16알`;controls=button('비즈 꿰기','thread');
  }else if(s.kind==='cards'){
   const last=s.rounds.at(-1);s.hand.forEach((c,i)=>card(c,[(i-(s.hand.length-1)/2)*.078,.018,.075],'play',{id:c.id}));
   if(last){card(last.mine,[-.065,.02,-.065]);card(last.theirs,[.065,.02,-.065]);}
   else box(.075,.025,.11,[.065,.014,-.065],materials[0]);
   const wins=s.rounds.filter(r=>r.result>0).length,losses=s.rounds.filter(r=>r.result<0).length;
   help=`${s.opponent} 님과 숫자 대결 · 큰 숫자가 이겨요. 다섯 판의 승수를 겨뤄요.`;progress=`나 ${wins} : ${losses} NPC · ${s.rounds.length} / 5판`;
   controls=s.hand.map(c=>button(`${c.value}${SUITS[c.suit]}`,'play',`data-card="${c.id}" aria-label="${c.value}${SUITS[c.suit]} 내기"`)).join('');
  }else if(s.kind==='fishing'){
   const float=mesh(new THREE.SphereGeometry(.035,24,16),s.phase==='bite'?materials[1]:cream,[0,.035,0],s.phase==='waiting'||s.phase==='bite'?'reel':'cast');float.name='User_fishing_float';
   if(s.caught){const fish=mesh(new THREE.SphereGeometry(.045,24,16),materials[0],[.1,.035,0]);fish.scale.set(1.6,.65,.7);}
   help='던진 뒤 찌가 잠기면 2초 안에 당겨요.';progress=`${s.caught}마리`;
   controls=button(s.phase==='waiting'||s.phase==='bite'?'당기기':'낚싯줄 던지기',s.phase==='waiting'||s.phase==='bite'?'reel':'cast');
  }else{
   for(let i=0;i<s.heat;i++){const log=mesh(new THREE.CapsuleGeometry(.024,.19,5,16),gold,[(i%2-.5)*.07,.015+i*.022,0],'log');log.rotation.z=Math.PI/2;log.rotation.y=i*.9;}
   help='장작을 더하거나 불을 낮추며 함께 쉬어가세요.';progress=`따뜻함 ${s.heat} / 5`;controls=button('장작 넣기','log')+button('불 낮추기','lower');
  }
  if(['blocks','knitting'].includes(s.kind))for(let i=0;i<5;i++)mesh(new THREE.SphereGeometry(.012,20,12),materials[i],[(i-2)*.05,.021,.23],'color',{color:i});
  if(['blocks','knitting','beads'].includes(s.kind)){
   controls+=button('되돌리기','undo',s.items.length?'':'disabled');
  }
  ui.innerHTML=`<h2>${PLAY_LABELS[s.kind]} <span>${progress}</span></h2><p data-play-help></p>${['blocks','knitting','beads'].includes(s.kind)?`<div class="play-colors" aria-label="작품 색상">${PLAY_COLORS.map((c,i)=>`<button class="play-color" type="button" data-play-action="color" data-color="${i}" aria-label="${NAMES[i]}" aria-pressed="${s.color===i}" style="--swatch:${c}"></button>`).join('')}</div>`:''}<div class="play-controls">${controls}${button(s.kind==='cards'?'다시 대결':'처음부터','reset')}${onSwitch?button('다른 콘텐츠','switch'):''}</div><p class="play-feedback" role="status" aria-live="polite"></p>`;
  // Opponent/profile text never becomes HTML.
  ui.querySelector('.play-feedback').textContent=s.message||'책상 위 물건을 눌러 직접 즐겨보세요.';
  ui.querySelector('[data-play-help]').textContent=help;
  root.updateMatrixWorld(true);dirty();
 }
 function act(action,data={}){
  if(!enabled||!canInteract()||!game||document.hidden)return false;
  if(action==='switch'&&onSwitch){onSwitch();return true;}
  if(action==='bead'){game.act('color',data);action='thread';}
  const changed=game.act(action,data);if(rendered!==game.revision)render();return changed;
 }
 ui.addEventListener('click',event=>{
  const b=event.target.closest('[data-play-action]');if(!b)return;
  act(b.dataset.playAction,{color:Number(b.dataset.color),id:Number(b.dataset.card),side:b.dataset.side});canvas.focus({preventScroll:true});
 });
 ui.addEventListener('keydown',event=>{if(!['Escape','KeyV'].includes(event.code))event.stopPropagation();});
 function hit(source){
  if(!enabled||!root.visible||!canInteract())return null;
  ray.ray.copy(source.ray);ray.near=.02;ray.far=5;
  const found=ray.intersectObjects(targets,false)[0];
  if(found)return found.object.userData.play;
  if(surfaces.length&&ray.intersectObjects(surfaces,false)[0])return {action:game.snapshot.kind==='campfire'?'log':game.snapshot.phase==='waiting'||game.snapshot.phase==='bite'?'reel':'cast',data:{}};
  return null;
 }
 function desktop(x,y){const r=canvas.getBoundingClientRect();point.set((x-r.left)/r.width*2-1,-(y-r.top)/r.height*2+1);camera.updateWorldMatrix(true,false);ray.setFromCamera(point,camera);return hit(ray);}
 const stop=event=>{event.preventDefault();event.stopImmediatePropagation();};
 function cancel(){const previous=gesture;gesture=null;if(previous&&canvas.hasPointerCapture(previous.id))canvas.releasePointerCapture(previous.id);}
 function lost(event){if(gesture?.id===event.pointerId)cancel();}
 function hidden(){if(document.hidden){cancel();lastTick=null;}}
 function down(event){
  if(gesture){cancel();return;}if(event.button!==0)return;const target=desktop(event.clientX,event.clientY);if(!target)return;
  gesture={id:event.pointerId,x:event.clientX,y:event.clientY,target,moved:false};onInteract();canvas.setPointerCapture(event.pointerId);stop(event);
 }
 function move(event){if(!gesture||gesture.id!==event.pointerId)return;gesture.moved||=Math.hypot(event.clientX-gesture.x,event.clientY-gesture.y)>8;stop(event);}
 function up(event){
  if(!gesture||gesture.id!==event.pointerId)return;const g=gesture;cancel();stop(event);
  if(!g.moved&&Math.hypot(event.clientX-g.x,event.clientY-g.y)<=8)act(g.target.action,g.target.data);
 }
 canvas.addEventListener('pointerdown',down,{capture:true,passive:false});canvas.addEventListener('pointermove',move,{capture:true,passive:false});canvas.addEventListener('pointerup',up,{capture:true,passive:false});
 canvas.addEventListener('pointercancel',cancel,{capture:true});canvas.addEventListener('lostpointercapture',lost,{capture:true});document.addEventListener('visibilitychange',hidden);window.addEventListener('blur',cancel);
 return {
  open({key,kind,matrix,opponent='NPC',hitSurfaces=[]}){
   if(disposed)return;surfaces=hitSurfaces;root.matrix.copy(matrix);root.updateMatrixWorld(true);
   if(current===key&&game?.snapshot.kind===kind)return;
   cancel();current=key;const id=`${key}:${kind}`;
   if(!games.has(id))games.set(id,createPlayableActivity(kind,{opponent,seed:[...id].reduce((n,c)=>Math.imul(n,31)+c.charCodeAt(0),137)}));
   game=games.get(id);rendered=-1;render();
  },
  hide(){enabled=false;lastTick=null;root.visible=false;setUIVisible(ui,false);cancel();},
  update(delta,active){
   enabled=Boolean(game&&active&&canInteract()&&!document.hidden);root.visible=enabled;setUIVisible(ui,enabled);
   if(!enabled){lastTick=null;cancel();return;}const now=performance.now(),elapsed=lastTick===null?0:now-lastTick;lastTick=now;time+=delta;game.tick(elapsed);if(rendered!==game.revision)render();
   const float=root.getObjectByName('User_fishing_float');if(float)float.position.y=game.phase==='bite'?.002+.008*Math.sin(time*15):.035+.004*Math.sin(time*2);
  },
  activateRay(source){const target=hit(source);return Boolean(target&&act(target.action,target.data));},
  handleKey(event){
   if(!enabled||event.repeat||event.code!=='Enter')return false;
   const s=game.snapshot;
   if(s.kind==='knitting')return act('stitch',{side:s.items.length%2?'right':'left'});
   if(s.kind==='beads')return act('thread');
   if(s.kind==='fishing')return act(s.phase==='waiting'||s.phase==='bite'?'reel':'cast');
   if(s.kind==='campfire')return act('log');return false;
  },
  get kind(){return game?.kind;},get heat(){return game?.heat;},
  get snapshot(){
   if(!game)return null;camera.updateMatrixWorld(true);const r=canvas.getBoundingClientRect();
   return {...game.snapshot,key:current,active:enabled,targets:targets.map(object=>{const p=object.getWorldPosition(new THREE.Vector3()).project(camera);return {...object.userData.play,screen:[r.left+(p.x+1)*r.width/2,r.top+(1-p.y)*r.height/2]};})};
  },
  dispose(){if(disposed)return;disposed=true;cancel();clear();root.removeFromParent();ui.remove();games.clear();[...materials,cream,gold].forEach(m=>m.dispose());canvas.removeEventListener('pointerdown',down,{capture:true});canvas.removeEventListener('pointermove',move,{capture:true});canvas.removeEventListener('pointerup',up,{capture:true});canvas.removeEventListener('pointercancel',cancel,{capture:true});canvas.removeEventListener('lostpointercapture',lost,{capture:true});document.removeEventListener('visibilitychange',hidden);window.removeEventListener('blur',cancel);},
 };
}
