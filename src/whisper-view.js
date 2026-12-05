import {enterUI,setUIVisible,createPanelMotion} from './ui-motion.js';
import * as THREE from 'three';
import {placeCenteredPanel} from './centered-panel.js';
import './whisper.css';

export const WHISPER_DESIGNS=Object.freeze({
  offer:{node:'430:944',height:230,title:'귓속말 신청서',body:'옆사람과 이야기 할 수 있는 기능이에요.',buttons:[['request','신청서 보내기']]},
  incoming:{node:'430:912',height:230,title:'귓속말 신청서',body:'서로만 이야기 할 수 있는 기능이에요.',buttons:[['reject','거절'],['accept','수락']]},
  active:{node:'430:933',height:192,title:'귓속말 하는중',buttons:[['end','그만하기'],['meetup','[작당모의]']]},
});
export function createWhisperView({scene,camera,getViewer,canvas,onAction}){
  const root=document.createElement('section');root.className='whisper-card';root.hidden=true;root.setAttribute('role','region');root.setAttribute('aria-label','귓속말');document.body.append(root);
  const surface=document.createElement('canvas'),texture=new THREE.CanvasTexture(surface);texture.colorSpace=THREE.SRGBColorSpace;
  const panel=new THREE.Mesh(new THREE.PlaneGeometry(1,1),new THREE.MeshBasicMaterial({map:texture,transparent:true,depthTest:false,depthWrite:false,toneMapped:false}));panel.name='Whisper_personal_panel';panel.visible=false;panel.renderOrder=1001;scene.add(panel);
  const motion=createPanelMotion(panel);
  let current=null,signature='',regions=[],disposed=false;
  function paint(){
    if(!current)return;const d=WHISPER_DESIGNS[current.kind],ctx=surface.getContext('2d');surface.width=1188;surface.height=d.height*2;ctx.scale(2,2);ctx.fillStyle='rgba(23,24,26,.6)';ctx.beginPath();ctx.roundRect(0,0,594,d.height,12);ctx.fill();ctx.fillStyle='#efeeec';ctx.textAlign='center';ctx.textBaseline='middle';ctx.font='600 28px "Wanted Sans"';ctx.fillText(d.title,297,58);
    if(d.body){ctx.font='400 18px "Wanted Sans"';ctx.fillText(d.body,297,101);}
    regions=[];const count=d.buttons.length,w=count===1?498:243.5,y=d.height-92;
    d.buttons.forEach(([action,label],i)=>{const x=48+i*(w+11),secondary=count===2&&i===0;ctx.fillStyle='rgba(255,255,255,.2)';ctx.beginPath();ctx.roundRect(x,y,w,52,6);if(secondary){ctx.strokeStyle='rgba(255,255,255,.2)';ctx.lineWidth=1;ctx.stroke();}else ctx.fill();ctx.fillStyle=secondary?'#EFEEEC':'#DBDAD8';ctx.font='500 18px "Wanted Sans"';ctx.fillText(label,x+w/2,y+26);regions.push({x,y,w,h:52,action});});texture.needsUpdate=true;
  }
  function update(next,immersive=false){
    const previousKind=current?.kind,wasHidden=root.hidden;current=next;if(!next){setUIVisible(root,false);motion.update(false);return;}
    const kind=next.kind==='requesting'?'offer':next.kind;current={...next,kind};const d=WHISPER_DESIGNS[kind],sig=`${kind}:${next.kind}:${next.partner}`;
    if(signature!==sig){signature=sig;root.replaceChildren();root.dataset.figmaNode=d.node;root.dataset.kind=next.kind;root.dataset.partner=next.partner;root.classList.toggle('whisper-card--top',kind!=='incoming');root.setAttribute('aria-busy',String(next.kind==='requesting'));
      const title=document.createElement('h2');title.tabIndex=-1;title.textContent=d.title;root.append(title);if(d.body){const p=document.createElement('p');p.textContent=d.body;root.append(p);}
      const buttons=document.createElement('div');buttons.className='whisper-buttons';d.buttons.forEach(([action,label],i)=>{const b=document.createElement('button');b.type='button';b.textContent=label;b.dataset.whisperAction=action;b.className=d.buttons.length===2&&i===0?'whisper-secondary':'';b.disabled=next.kind==='requesting';b.addEventListener('click',()=>onAction(action));buttons.append(b);});root.append(buttons);
      const status=document.createElement('span');status.className='whisper-sr';status.setAttribute('aria-live','polite');status.textContent=next.kind==='requesting'?`${next.partner}에게 신청서를 보냈어요.`:'';root.append(status);paint();
    }
    setUIVisible(root,!immersive);if(!immersive&&!wasHidden&&previousKind!==kind)enterUI(root,{step:true});motion.update(immersive);panel.scale.set(1.35,1.35*d.height/594,1);if(immersive)placeCenteredPanel(panel,getViewer(),1.8,kind==='incoming'?0:.68);
  }
  root.addEventListener('pointerdown',e=>e.stopPropagation());root.addEventListener('keydown',e=>{if(e.code!=='Escape'&&e.code!=='Enter')e.stopPropagation();});
  document.fonts.ready.then(()=>{if(!disposed)paint();});
  return {update,focus(){root.querySelector('h2')?.focus({preventScroll:true});},
    activateRay(ray){if(!current||!panel.visible)return false;const hit=ray.intersectObject(panel)[0];if(!hit)return false;const d=WHISPER_DESIGNS[current.kind],x=hit.uv.x*594,y=(1-hit.uv.y)*d.height,r=regions.find(r=>x>=r.x&&x<=r.x+r.w&&y>=r.y&&y<=r.y+r.h);if(r&&current.kind!=='requesting')onAction(r.action);return true;},
    get element(){return root;},dispose(){disposed=true;root.remove();panel.removeFromParent();panel.geometry.dispose();panel.material.dispose();texture.dispose();},
  };
}
