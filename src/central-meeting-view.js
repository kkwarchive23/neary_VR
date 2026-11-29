import * as THREE from 'three';
import {ACTIVITY_LABELS} from './central-meeting-state.js';
import './central-meeting.css';
export function createMeetingView({scene,camera,canvas,onAction,onFocus}){
  const root=document.createElement('section');root.className='central-meeting-actions';root.hidden=true;root.setAttribute('aria-label','모임 동작');document.body.append(root);
  root.innerHTML='<strong></strong><div class="meeting-buttons"><button type="button" data-meeting-action="join">참여하기</button><button type="button" data-meeting-action="create">새 모임 시작</button><button type="button" data-meeting-action="leave">나가기</button></div><small></small>';
  root.addEventListener('pointerenter',()=>onFocus(true));root.addEventListener('pointerleave',()=>{if(!root.contains(document.activeElement))onFocus(false);});
  root.addEventListener('focusin',()=>onFocus(true));root.addEventListener('focusout',event=>{if(!root.contains(event.relatedTarget)&&!root.matches(':hover'))onFocus(false);});
  root.addEventListener('click',event=>{const action=event.target.closest('[data-meeting-action]')?.dataset.meetingAction;if(action)onAction(action);});
  const surface=document.createElement('canvas');surface.width=800;surface.height=300;const ctx=surface.getContext('2d'),texture=new THREE.CanvasTexture(surface);texture.colorSpace=THREE.SRGBColorSpace;
  const panel=new THREE.Mesh(new THREE.PlaneGeometry(1,1),new THREE.MeshBasicMaterial({map:texture,transparent:true,depthTest:true,depthWrite:false,toneMapped:false}));panel.name='Meeting_spatial_actions';panel.visible=false;panel.scale.set(1.2,.45,1);scene.add(panel);
  const point=new THREE.Vector3();let signature='',data=null,disposed=false;
  function paint(){
    if(!data||disposed)return;ctx.clearRect(0,0,800,300);ctx.fillStyle='rgba(23,24,26,.88)';ctx.beginPath();ctx.roundRect(0,0,800,300,24);ctx.fill();ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillStyle='#efeeec';ctx.font='500 48px "Wanted Sans"';ctx.fillText(data.title,400,65);
    const actions=data.joined?['나가기']:['참여하기','새 모임 시작'];ctx.font='500 34px "Wanted Sans"';actions.forEach((label,i)=>{const x=actions.length===1?250:i*365+30,w=actions.length===1?300:345;ctx.fillStyle=data.disabled?'#565c6c':'#efeeec';ctx.beginPath();ctx.roundRect(x,120,w,95,14);ctx.fill();ctx.fillStyle='#252d45';ctx.fillText(label,x+w/2,168);});texture.needsUpdate=true;
  }
  document.fonts.ready.then(paint);
  return {
    root,panel,
    update(next,immersive){
      data=next;if(!next){root.hidden=true;panel.visible=false;return;}
      const title=`${ACTIVITY_LABELS[next.activity]} · ${next.count} / ${next.capacity}명`,sig=JSON.stringify([title,next.joined,next.disabled,next.near]);data={...next,title};
      if(sig!==signature){
        signature=sig;root.querySelector('strong').textContent=title;
        for(const b of root.querySelectorAll('button')){b.hidden=next.joined?b.dataset.meetingAction!=='leave':b.dataset.meetingAction==='leave';b.disabled=next.disabled||(!next.joined&&!next.near);}
        root.querySelector('small').textContent=next.joined?'Esc 또는 이동키로 나가기':next.disabled?'모임을 둘러보고 있어요':next.near?'Enter 참여 · N 새 모임 · Tab 탐색':'가까이 다가가서 참여해 보세요';paint();
      }
      panel.position.copy(next.anchor);panel.quaternion.copy(camera.getWorldQuaternion(new THREE.Quaternion()));panel.visible=immersive;
      camera.updateWorldMatrix(true,false);point.copy(next.anchor).project(camera);const r=canvas.getBoundingClientRect();
      const visible=point.z>-1&&point.z<1&&Math.abs(point.x)<1.1&&Math.abs(point.y)<1.1;
      root.hidden=immersive||!visible;
      root.style.left=`${THREE.MathUtils.clamp(r.left+(point.x+1)*r.width/2,145,innerWidth-145)}px`;root.style.top=`${THREE.MathUtils.clamp(r.top+(1-point.y)*r.height/2,80,innerHeight-90)}px`;
    },
    rayAction(ray){if(!panel.visible||!data)return null;const hit=ray.intersectObject(panel)[0];if(!hit)return null;if(data.disabled||!data.near)return 'blocked';if(hit.uv.y<.27||hit.uv.y>.6)return 'blocked';return data.joined?'leave':hit.uv.x<.5?'join':'create';},
    dispose(){disposed=true;root.remove();panel.removeFromParent();panel.geometry.dispose();panel.material.dispose();texture.dispose();},
  };
}
