import {enterUI,createPanelMotion} from './ui-motion.js';
import * as THREE from 'three';
import {CSS3DObject,CSS3DRenderer} from 'three/addons/renderers/CSS3DRenderer.js';
import {mountSectionOne} from './section-1-ui.js';
import {meetingPlaceAnchor} from './meeting-place-anchor.js';
import {createMeetingPlaceState,meetupCompletionCopy} from './meeting-place-state.js';
import './meeting-place.css';

// Two readable faces share one room state and a fixed entrance transform.
export function createMeetingPlaceView({scene,camera,canvas,onInteract}){
  const state=createMeetingPlaceState(),boards=new Map(),images=new Map(),cssScene=new THREE.Scene(),css=new CSS3DRenderer();
  css.domElement.className='meeting-place-world-layer';document.body.append(css.domElement);
  const eye=new THREE.Vector3(),normal=new THREE.Vector3(),delta=new THREE.Vector3(),ray=new THREE.Raycaster(),frustum=new THREE.Frustum(),matrix=new THREE.Matrix4();
  let disposed=false,lastSize='',occluder=null;
  for(const id of ['place-map','cafe','calendar']){const img=new Image();img.onload=()=>{if(!disposed)boards.forEach(paint);};img.src=`${import.meta.env.BASE_URL}ui/section-1/${id}.png`;images.set(id,img);}
  function change(board,action,value){if(state.act(board.serverId,action,value))render(board);}
  function paint(board){
    const s=state.get(board.serverId);if(!s||disposed)return;
    const w=s.phase==='complete'?594:s.phase==='place'?902:906,h=600,side=w-48-329,mapWidth=side-76,ctx=board.surface.getContext('2d');board.surface.width=w*2;board.surface.height=h*2;ctx.scale(2,2);board.regions=[];board.root.scale.set(board.width,board.width*h/w,1);
    ctx.fillStyle='rgba(0,0,0,.6)';ctx.beginPath();ctx.roundRect(0,0,w,h,12);ctx.fill();
    const image=(id,x,y,iw,ih)=>{const img=images.get(id);if(img?.complete&&img.naturalWidth)ctx.drawImage(img,x,y,iw,ih);};
    if(s.phase==='complete'){
      const copy=meetupCompletionCopy(s);ctx.fillStyle='#efeeec';ctx.textAlign='center';ctx.textBaseline='middle';ctx.font='600 28px "Wanted Sans"';ctx.fillText(copy.title,w/2,58);
      const img=images.get('place-map');if(img?.complete&&img.naturalWidth){ctx.save();ctx.beginPath();ctx.roundRect(48,100,498,376,8);ctx.clip();const scale=Math.max(498/img.naturalWidth,376/img.naturalHeight),iw=img.naturalWidth*scale,ih=img.naturalHeight*scale;ctx.drawImage(img,48+(498-iw)/2,100+(376-ih)/2,iw,ih);ctx.restore();}
      ctx.textAlign='left';ctx.font='600 22px "Wanted Sans"';ctx.fillText(copy.placeName,48,515);ctx.font='400 18px "Wanted Sans"';ctx.fillText(copy.when,48,548);board.texture.needsUpdate=true;return;
    }
    ctx.save();ctx.beginPath();ctx.roundRect(48,40,mapWidth,520,8);ctx.clip();image('place-map',-42,40,s.phase==='place'?615:673,530);if(s.phase==='schedule')image('calendar',48,35,507,614);ctx.restore();
    ctx.fillStyle='rgba(0,0,0,.6)';ctx.beginPath();ctx.roundRect(60,52,mapWidth-24,50,8);ctx.fill();ctx.textAlign='left';ctx.textBaseline='middle';ctx.fillStyle='#efeeec';ctx.font='500 16px "Wanted Sans"';ctx.fillText(s.phase==='place'?s.search||'장소 검색하기':s.dateSearch||'날짜 검색하기',78,77);
    ctx.font='600 28px "Wanted Sans"';ctx.fillText(s.phase==='place'?'어디에서 만날까요?':'언제 만날까요?',side,58);
    if(s.phase==='place'){
      board.regions.push({x:48,y:103,w:mapWidth,h:457,action:'select-place'});
      if(s.place){image('cafe',side+8,100,62,62);ctx.font='500 18px "Wanted Sans"';ctx.fillText('아댜댜카페',side+82,116);ctx.font='400 14px "Wanted Sans"';ctx.fillText('경기도 광명시 우경로 23 3층',side+82,144);ctx.fillText('×',w-68,104);board.regions.push({x:w-80,y:92,w:32,h:32,action:'remove-place'});}
    }else{
      ctx.font='400 18px "Wanted Sans"';ctx.fillText('캘린더에서 원하는 날짜를',side,105);ctx.fillText('선택하고 만날 시간을 선택하세요.',side,131);
      for(let i=0;i<14;i++){const time=`${String(i+9).padStart(2,'0')}:00`,x=side+(i%4)*84.25,y=176+Math.floor(i/4)*40;ctx.fillStyle=time===s.time?'rgba(255,255,255,.25)':'rgba(255,255,255,.1)';ctx.beginPath();ctx.roundRect(x,y,76.25,32,16);ctx.fill();ctx.fillStyle='#efeeec';ctx.font='500 14px "Wanted Sans"';ctx.fillText(time,x+19,y+16);board.regions.push({x,y,w:76.25,h:32,action:'select-time',value:time});}
    }
    const button=(label,x,width,action,enabled)=>{ctx.globalAlpha=enabled?1:.4;ctx.fillStyle='rgba(255,255,255,.2)';ctx.beginPath();ctx.roundRect(x,508,width,52,6);ctx.fill();ctx.fillStyle='#efeeec';ctx.font='500 18px "Wanted Sans"';ctx.textAlign='center';ctx.fillText(label,x+width/2,534);ctx.globalAlpha=1;if(enabled)board.regions.push({x,y:508,w:width,h:52,action});};
    if(s.phase==='schedule')button('다음',side,329,'schedule-next',Boolean(s.time));else{button('이전',side,159,'place-back',true);button('완료',side+170,159,'place-complete',Boolean(s.place&&s.time));}board.texture.needsUpdate=true;
  }
  function render(board){
    const s=state.get(board.serverId);if(board.phase!==s.phase){board.phase=s.phase;board.motion.restart();}const w=s.phase==='complete'?594:s.phase==='place'?902:906;
    for(const face of board.faces){
      if(face.phase!==s.phase){face.view?.dispose();face.view=mountSectionOne(face.element,{view:s.phase,completion:s.phase==='complete'?meetupCompletionCopy(s):null,onAction:({action,time})=>change(board,action,time)});face.phase=s.phase;
        const heading=face.element.querySelector('h1');heading.id=`place-${board.serverId}-${face.side}`;face.view.panel.setAttribute('aria-labelledby',heading.id);
        const map=face.element.querySelector('.section-one-place-map');if(map){const select=document.createElement('button');select.type='button';select.className='meeting-place-map-pick';select.setAttribute('aria-label','지도에서 미리보기 장소 선택');map.append(select);select.addEventListener('click',()=>change(board,'select-place'));}
      }
      face.element.style.width=w+'px';face.object.scale.setScalar(board.width/w);
      const place=face.element.querySelector('.section-one-place-choice');if(place)place.hidden=!s.place;
      const next=face.element.querySelector('[data-section-action=schedule-next]');if(next)next.disabled=!s.time;
      const done=face.element.querySelector('[data-section-action=place-complete]');if(done)done.disabled=!s.place||!s.time;
      face.element.querySelectorAll('[data-time]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.time===s.time)));
      const input=face.element.querySelector('input');if(input){const value=s.phase==='place'?s.search:s.dateSearch;if(input.value!==value)input.value=value;}
    }
    paint(board);
  }
  function create(group,serverId,customAnchor){
    const anchor=customAnchor??meetingPlaceAnchor(group),root=new THREE.Group(),cssRoot=new THREE.Group(),surface=document.createElement('canvas'),texture=new THREE.CanvasTexture(surface);texture.colorSpace=THREE.SRGBColorSpace;
    root.name='Meeting_shared_place_board';root.userData={serverId,slotId:group.id};root.position.copy(anchor.position);root.quaternion.copy(anchor.quaternion);scene.add(root);cssRoot.position.copy(anchor.position);cssRoot.quaternion.copy(anchor.quaternion);cssScene.add(cssRoot);
    const geometry=new THREE.PlaneGeometry(1,1),material=new THREE.MeshBasicMaterial({map:texture,transparent:true,depthTest:true,depthWrite:false,toneMapped:false});
    const board={serverId,slotId:group.id,root,cssRoot,surface,texture,geometry,material,width:anchor.width,anchor,faces:[],regions:[],visible:false,appearance:{material,visible:false}};board.motion=createPanelMotion(board.appearance);
    for(let side=0;side<2;side++){
      const plane=new THREE.Mesh(geometry,material);plane.rotation.y=side*Math.PI;plane.position.z=side?-.001:.001;plane.userData.side=side;root.add(plane);
      const element=document.createElement('div');element.className='meeting-place-face';element.dataset.serverId=serverId;element.dataset.side=side;element.setAttribute('role','region');element.setAttribute('aria-label',anchor.label??'가구 모듈 입구 공용 작당모의 패널');
      const object=new CSS3DObject(element);object.rotation.y=side*Math.PI;object.position.z=side?-.002:.002;cssRoot.add(object);const face={element,object,side,phase:null,view:null};board.faces.push(face);
      element.addEventListener('pointerdown',()=>onInteract());element.addEventListener('focusin',()=>onInteract());
      element.addEventListener('keydown',e=>{e.stopPropagation();if(e.code==='Escape'){e.preventDefault();canvas.focus({preventScroll:true});}else if(e.code==='Enter'&&e.target.matches('input[type=search]')&&state.get(serverId).phase==='place'){e.preventDefault();change(board,'select-place');}});
      element.addEventListener('input',e=>{if(e.target.matches('input'))change(board,state.get(serverId).phase==='place'?'place-search':'date-search',e.target.value);});
    }
    boards.set(serverId,board);render(board);return board;
  }
  return {
    open({group,serverId,anchor}){if(disposed||!group||!serverId||!state.open(serverId,group.id))return false;const board=boards.get(serverId)??create(group,serverId,anchor);render(board);return true;},
    reanchor(id,anchor){
      const b=boards.get(id);if(!b)return false;
      const moved=b.root.position.distanceToSquared(anchor.position)>1e-10||b.root.quaternion.angleTo(anchor.quaternion)>1e-6,resized=Math.abs(b.width-anchor.width)>1e-6;
      b.anchor=anchor;
      if(moved){b.root.position.copy(anchor.position);b.cssRoot.position.copy(anchor.position);b.root.quaternion.copy(anchor.quaternion);b.cssRoot.quaternion.copy(anchor.quaternion);}
      if(resized){b.width=anchor.width;render(b);}return moved||resized;
    },
    close(id){if(!state.close(id))return false;const b=boards.get(id);if(b){b.visible=false;b.faces.forEach(f=>f.element.inert=true);}return true;},
    remove(id){const b=boards.get(id);if(b){for(const f of b.faces){f.view?.dispose();f.element.remove();}b.root.removeFromParent();b.cssRoot.removeFromParent();b.geometry.dispose();b.material.dispose();b.texture.dispose();boards.delete(id);}state.forget(id);},
    update({immersive=false,active=true,serverIds=[],collider=null,delta:elapsed=0}={}){
      occluder=collider;camera.updateWorldMatrix(true,false);camera.getWorldPosition(eye);frustum.setFromProjectionMatrix(matrix.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
      const size=canvas.getBoundingClientRect(),signature=`${size.width},${size.height}`;if(signature!==lastSize){lastSize=signature;css.setSize(size.width,size.height);}css.domElement.style.display=active&&!immersive?'':'none';
      for(const b of boards.values()){
        const open=state.get(b.serverId).open;
        let inView=active&&(open||b.appearance.visible)&&serverIds.includes(b.serverId)&&eye.distanceTo(b.root.position)<18;
        if(!immersive&&inView){inView=frustum.intersectsSphere(new THREE.Sphere(b.root.position,b.width*.65));if(inView&&collider){delta.subVectors(b.root.position,eye);ray.set(eye,delta.clone().normalize());ray.near=.03;ray.far=delta.length()-.08;inView=ray.intersectObject(collider,false).length===0;}}
        const visible=inView&&open,opening=visible&&!b.visible;b.visible=visible;b.motion.update(visible,{immediate:!inView});b.root.visible=b.appearance.visible&&immersive;b.cssRoot.visible=b.appearance.visible&&!immersive;
        if(opening&&!immersive)for(const f of b.faces)enterUI(f.view?.panel);
        for(const f of b.faces)f.element.style.opacity=String(b.material.opacity);
        for(const f of b.faces){f.object.updateWorldMatrix(true,false);normal.set(0,0,1).applyQuaternion(f.object.getWorldQuaternion(new THREE.Quaternion()));const front=normal.dot(delta.subVectors(eye,b.root.position))>0;f.object.visible=front;f.element.inert=!visible||immersive||!front;f.element.setAttribute('aria-hidden',String(f.element.inert));}
      }
      // Completion restores personal controls after 3 active seconds, even when looking away.
      for(const id of state.tick(elapsed,active?serverIds:[])){const b=boards.get(id);b.visible=false;b.motion.update(false);}
      if(active&&!immersive)css.render(cssScene,camera);
    },
    activateRay(source){
      let picked=null;for(const b of boards.values()){if(!b.visible||!b.root.visible)continue;const hit=source.intersectObject(b.root,true)[0];if(hit&&(!picked||hit.distance<picked.hit.distance))picked={b,hit};}
      if(!picked)return false;const obstruction=occluder&&source.intersectObject(occluder,false)[0];if(obstruction&&obstruction.distance<picked.hit.distance-.05)return false;const {b,hit}=picked,w=state.get(b.serverId).phase==='place'?902:906,x=hit.uv.x*w,y=(1-hit.uv.y)*600,r=b.regions.find(r=>x>=r.x&&x<=r.x+r.w&&y>=r.y&&y<=r.y+r.h);if(r)change(b,r.action,r.value);return true;
    },
    isOpen(id){return Boolean(state.get(id)?.open);},
    dismissCompletion(id){if(!state.dismiss(id))return false;const b=boards.get(id);if(b){b.visible=false;b.motion.update(false);}},
    get active(){return [...boards.values()].some(b=>b.visible&&state.get(b.serverId).open);},
    voicePlan(id){const r=state.get(id);return r?.open?{phase:r.phase,place:r.place,time:r.time,dateSearch:r.dateSearch}:null;},
    get snapshot(){return state.snapshot.map(s=>{const b=boards.get(s.serverId);return {...s,visible:b?.visible??false,position:b?.root.position.toArray(),quaternion:b?.root.quaternion.toArray(),width:b?.width,placement:b?.anchor?.placement,participantCount:b?.anchor?.participantCount,participantCenter:b?.anchor?.participantCenter?.toArray(),forwardDistance:b?.anchor?.forwardDistance,faces:b?.faces.map(f=>({side:f.side,phase:f.phase,time:f.element.querySelector('[data-time][aria-pressed=true]')?.dataset.time??null,search:f.element.querySelector('input')?.value??''}))};});},
    dispose(){disposed=true;for(const b of boards.values()){for(const f of b.faces){f.view?.dispose();f.element.remove();}b.root.removeFromParent();b.cssRoot.removeFromParent();b.geometry.dispose();b.material.dispose();b.texture.dispose();}boards.clear();state.dispose();images.clear();css.domElement.remove();},
  };
}
