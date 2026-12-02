import {setUIVisible,createPanelMotion} from './ui-motion.js';
import * as THREE from 'three';
import {participationTitle,PARTICIPATION_DESIGN as DESIGN,ENDING_DESIGN,ENDING_VIEWPORT_Y} from './meeting-participation.js';
import {placeCenteredPanel} from './centered-panel.js';
import './central-meeting.css';
export function createMeetingView({scene,camera,getViewer=()=>camera,canvas,onAction,onFocus}){
  const root=document.createElement('section');root.className='entry-overlay space-tutorial-overlay central-meeting-actions';root.hidden=true;
  root.setAttribute('aria-label','관계의 방 참여');root.setAttribute('role','dialog');root.setAttribute('aria-modal','true');root.setAttribute('aria-labelledby','meeting-participation-title');
  root.innerHTML=`<div class="entry-card space-tutorial-card meeting-participation-card" data-figma-node="${DESIGN.node}"><h1 id="meeting-participation-title" tabindex="-1"></h1><div class="entry-actions space-tutorial-actions meeting-buttons"><button type="button" class="entry-button secondary" data-meeting-action="cancel">아니요</button><button type="button" class="entry-button" data-meeting-action="join">참여하기</button><button type="button" class="entry-button" data-meeting-action="leave">나가기</button><button type="button" class="entry-button" data-meeting-action="meetup">[작당모의]</button></div></div>`;document.body.append(root);
  root.addEventListener('pointerenter',()=>onFocus(true));root.addEventListener('pointerleave',()=>onFocus(false));
  root.addEventListener('click',event=>{const action=event.target.closest('[data-meeting-action]')?.dataset.meetingAction;if(action)onAction(action);});
  root.addEventListener('keydown',event=>{
    if(event.code==='Escape'){event.preventDefault();event.stopPropagation();onAction(data?.joined?'leave':'cancel');return;}
    if(event.code==='Enter'&&event.target.tagName!=='BUTTON'){event.preventDefault();event.stopPropagation();onAction(data?.joined?'leave':'join');return;}
    if(event.code==='KeyN'&&!data?.joined){event.preventDefault();event.stopPropagation();onAction('create');return;}
    if(event.code!=='Tab'||data?.joined)return;const buttons=[...root.querySelectorAll('button:not([hidden]):not(:disabled)')],at=buttons.indexOf(document.activeElement);
    if(!buttons.length){event.preventDefault();return;}
    if(event.shiftKey&&at<=0){event.preventDefault();buttons.at(-1).focus();}else if(!event.shiftKey&&(at<0||at===buttons.length-1)){event.preventDefault();buttons[0].focus();}
  });
  const surface=document.createElement('canvas');surface.width=1188;surface.height=384;const ctx=surface.getContext('2d'),texture=new THREE.CanvasTexture(surface);texture.colorSpace=THREE.SRGBColorSpace;
  const panel=new THREE.Mesh(new THREE.PlaneGeometry(1,1),new THREE.MeshBasicMaterial({map:texture,transparent:true,depthTest:false,depthWrite:false,toneMapped:false}));panel.name='Meeting_spatial_actions';panel.visible=false;panel.renderOrder=1000;panel.scale.set(1.3,1.3*192/594,1);scene.add(panel);
  const motion=createPanelMotion(panel);
  let signature='',data=null,disposed=false;
  function paint(){
    if(!data||disposed)return;ctx.clearRect(0,0,1188,384);ctx.save();ctx.scale(2,2);ctx.fillStyle='rgba(23,24,26,.6)';ctx.beginPath();ctx.roundRect(0,0,594,192,12);ctx.fill();ctx.fillStyle='#efeeec';ctx.font='600 28px "Wanted Sans"';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText(data.title,297,58);
    const actions=data.joined?[{label:'나가기',x:48,w:243.5,secondary:true},{label:'[작당모의]',x:302.5,w:243.5}]:[{label:'아니요',x:48,w:243.5,secondary:true},{label:'참여하기',x:302.5,w:243.5}];
    for(const action of actions){ctx.fillStyle=action.secondary?'rgba(255,255,255,0)':'rgba(255,255,255,.2)';ctx.beginPath();ctx.roundRect(action.x,100,action.w,52,6);ctx.fill();if(action.secondary){ctx.strokeStyle='rgba(255,255,255,.2)';ctx.stroke();}ctx.fillStyle=action.secondary?'#efeeec':'#dbdad8';ctx.font='500 18px "Wanted Sans"';ctx.fillText(action.label,action.x+action.w/2,126);}ctx.restore();texture.needsUpdate=true;
  }
  document.fonts.ready.then(()=>{if(!disposed)paint();});
  return {
    root,panel,
    update(next,immersive){
      const opening=root.hidden;data=next;if(!next){setUIVisible(root,false);motion.update(false);return;}
      root.classList.toggle('is-joined',next.joined);root.setAttribute('aria-modal',String(!next.joined));root.setAttribute('aria-label',next.joined?'관계의 방 끝내기':'관계의 방 참여');root.querySelector('.entry-card').dataset.figmaNode=next.joined?ENDING_DESIGN.node:DESIGN.node;
      const title=participationTitle(next),sig=JSON.stringify([title,next.joined,next.disabled,next.near]);data={...next,title};
      if(sig!==signature){signature=sig;root.querySelector('h1').textContent=title;
        for(const b of root.querySelectorAll('button')){const ending=['leave','meetup'].includes(b.dataset.meetingAction);b.hidden=Boolean(next.joined)!==ending;b.classList.toggle('secondary',b.dataset.meetingAction==='cancel'||b.dataset.meetingAction==='leave');b.disabled=b.dataset.meetingAction!=='cancel'&&(next.disabled||(!next.joined&&!next.near));}paint();}
      placeCenteredPanel(panel,getViewer(),1.8,next.joined?1-2*ENDING_VIEWPORT_Y:0);motion.update(immersive);setUIVisible(root,!immersive);
      if(opening&&!immersive&&!next.joined)root.querySelector('h1').focus({preventScroll:true});
    },
    rayAction(ray){if(!panel.visible||!data)return null;const hit=ray.intersectObject(panel)[0];if(!hit)return null;const x=hit.uv.x*594,y=(1-hit.uv.y)*192;if(y<100||y>152||x<48||x>546)return 'blocked';if(data.joined)return x<=291.5?'leave':x>=302.5?'meetup':'blocked';if(x<=291.5)return 'cancel';if(x<302.5)return 'blocked';return data.disabled||!data.near?'blocked':'join';},
    dispose(){disposed=true;root.remove();panel.removeFromParent();panel.geometry.dispose();panel.material.dispose();texture.dispose();},
  };
}
