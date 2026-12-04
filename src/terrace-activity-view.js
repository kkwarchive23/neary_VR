import {enterUI,removeUI,setUIVisible,createPanelMotion} from './ui-motion.js';
import * as THREE from 'three';
import {placeCenteredPanel} from './centered-panel.js';
import './terrace-activity.css';

const COPY={
  sit:{title:'의자를 누르면 앉을 수 있어요.',body:null,width:423,height:116},
  content:{title:'원하는 것을 골라보세요',body:'관심있는 콘텐츠를 즐겨보세요. 타인과 대화도 할수있어요.',width:594,height:154},
};

export function createTerraceActivityView({scene,camera,getViewer=()=>camera,canvas}){
  let root=null,kind=null,disposed=false;
  const surface=document.createElement('canvas'),texture=new THREE.CanvasTexture(surface);
  texture.colorSpace=THREE.SRGBColorSpace;
  const panel=new THREE.Mesh(new THREE.PlaneGeometry(1,1),new THREE.MeshBasicMaterial({map:texture,transparent:true,depthTest:false,depthWrite:false,toneMapped:false}));
  panel.name='Terrace_activity_XR_notice';panel.visible=false;panel.renderOrder=1000;scene.add(panel);
  const motion=createPanelMotion(panel);
  function paint(){
    if(!kind||disposed)return;
    const copy=COPY[kind],scale=2;
    surface.width=copy.width*scale;surface.height=copy.height*scale;
    const ctx=surface.getContext('2d');ctx.scale(scale,scale);
    ctx.fillStyle='rgba(23,24,26,0.6)';ctx.beginPath();ctx.roundRect(0,0,copy.width,copy.height,12);ctx.fill();
    ctx.fillStyle='#efeeec';ctx.textAlign='center';ctx.textBaseline='middle';
    ctx.font='600 28px "Wanted Sans"';ctx.fillText(copy.title,copy.width/2,58);
    if(copy.body){ctx.font='400 18px "Wanted Sans"';ctx.fillText(copy.body,copy.width/2,101);}
    texture.needsUpdate=true;
    const width=kind==='sit'?.8:.95;panel.scale.set(width,width*copy.height/copy.width,1);
  }
  document.fonts.ready.then(()=>{if(!disposed)paint();});
  function set(next){
    if(next===kind)return;
    removeUI(root);root=null;kind=next;
    if(!next)return;
    const copy=COPY[next];root=document.createElement('section');
    root.className='entry-overlay space-tutorial-overlay timed-tutorial-overlay terrace-activity-overlay';
    root.dataset.tutorialStep=next==='sit'?'sit-hint':'crossroads-content';
    root.setAttribute('role','status');root.setAttribute('aria-live','polite');root.setAttribute('aria-atomic','true');
    root.innerHTML=`<div class="entry-card space-tutorial-card timed-tutorial-card ${next==='sit'?'terrace-sit-card':'terrace-desk-card'}"><div class="space-tutorial-copy"><h1>${copy.title}</h1>${copy.body?`<p class="space-tutorial-body">${copy.body}</p>`:''}</div></div>`;
    document.body.append(root);enterUI(root);paint();
  }
  return {
    update(next,seat,immersive=false){
      set(next);motion.update(Boolean(next)&&immersive);if(!next)return false;
      placeCenteredPanel(panel,getViewer(),1.2);
      setUIVisible(root,!immersive);root.setAttribute('aria-hidden',String(immersive));
      return true;
    },
    dispose(){disposed=true;root?.remove();panel.removeFromParent();panel.geometry.dispose();panel.material.dispose();texture.dispose();},
  };
}
