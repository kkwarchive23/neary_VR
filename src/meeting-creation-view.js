import {removeUI,setUIVisible,createPanelMotion} from './ui-motion.js';
import * as THREE from 'three';
import {placeCenteredPanel} from './centered-panel.js';
import {mountSectionOne} from './section-1-ui.js';
import {createMeetingCreationState} from './meeting-creation-state.js';
import './meeting-creation.css';
const VIEWS={prompt:'create-server',content:'content',selected:'content-selected',visibility:'visibility',complete:'server-created'};
const TITLE={prompt:'새로운 서버를 생성하시겠어요?',content:'원하는 콘텐츠를 골라보세요.',selected:'원하는 콘텐츠를 골라보세요.',visibility:'모든 사람에게 공개할까요?',complete:'새로운 서버가 생성되었습니다!'};
export function createMeetingCreationView({scene,camera,getViewer=()=>camera,onModalChange,onCancel,onCreate}){
  const state=createMeetingCreationState(),surface=document.createElement('canvas'),texture=new THREE.CanvasTexture(surface);texture.colorSpace=THREE.SRGBColorSpace;
  const panel=new THREE.Mesh(new THREE.PlaneGeometry(1,1),new THREE.MeshBasicMaterial({map:texture,transparent:true,depthWrite:false,depthTest:false,toneMapped:false}));panel.name='Meeting_creation_XR_panel';panel.visible=false;panel.renderOrder=1001;scene.add(panel);
  const motion=createPanelMotion(panel);
  let root=null,view=null,rendered=null,thumbnails={},disposed=false,images=new Map(),hitRegions=[];
  const asset=id=>`${import.meta.env.BASE_URL}ui/section-1/${id}.png`;
  function close(){const previous=state.close();if(!previous)return;removeUI(root);view?.dispose();view=null;root=null;rendered=null;thumbnails={};images.clear();if(previous!=='complete')onCancel();onModalChange(false);}
  function act(action,content){
    if(action==='cancel-server'){close();return;}
    if(action==='confirm-server')state.confirm();
    else if(action==='select-content')state.select(content);
    else if(action==='visibility-private'||action==='visibility-public'){
      const request=state.chooseVisibility(action==='visibility-public'?'public':'private');if(!request)return;
      state.created(Boolean(onCreate(request)));
    }
    render();
  }
  function paint(){
    const s=state.snapshot;if(!s.phase||disposed)return;
    const content=['content','selected'].includes(s.phase),single=s.allowed.length===1,width=content?(single?409:s.phase==='content'?642:596):594,height=content?600:s.phase==='prompt'?192:s.phase==='visibility'?230:116;
    surface.width=width*2;surface.height=height*2;panel.scale.set(1.3,1.3*height/width,1);const ctx=surface.getContext('2d');ctx.scale(2,2);
    ctx.fillStyle='rgba(23,24,26,.6)';ctx.beginPath();ctx.roundRect(0,0,width,height,12);ctx.fill();ctx.fillStyle='#efeeec';ctx.textAlign='center';ctx.textBaseline='middle';ctx.font='600 28px "Wanted Sans"';ctx.fillText(TITLE[s.phase],width/2,58);hitRegions=[];
    if(content||s.phase==='visibility'){ctx.font='400 18px "Wanted Sans"';ctx.fillText(content?'함께 하고 싶은 콘텐츠를 선택하세요.':'모든 사람에게 공개할 경우, 썸네일에도 보여요.',width/2,101);}
    const button=(label,action,x,y,w,secondary)=>{ctx.fillStyle=secondary?'rgba(255,255,255,0)':'rgba(255,255,255,.2)';ctx.beginPath();ctx.roundRect(x,y,w,52,6);ctx.fill();if(secondary){ctx.strokeStyle='rgba(255,255,255,.2)';ctx.stroke();}ctx.fillStyle=secondary?'#efeeec':'#dbdad8';ctx.font='500 18px "Wanted Sans"';ctx.fillText(label,x+w/2,y+26);hitRegions.push({x,y,w,h:52,action});};
    if(s.phase==='prompt'||s.phase==='visibility'){
      const y=s.phase==='prompt'?100:138;button(s.phase==='prompt'?'더 구경하기':'원하는 사람만',s.phase==='prompt'?'cancel-server':'visibility-private',48,y,243.5,true);button(s.phase==='prompt'?'네':'모든 사람에게',s.phase==='prompt'?'confirm-server':'visibility-public',302.5,y,243.5,false);
    }
    if(content){let x=single?(width-267)/2:48;for(const id of s.allowed){
      const small=s.phase==='selected'&&s.selected!==id,w=small?221:267,h=small?300:362,y=198+(362-h)/2,image=images.get(id);
      ctx.save();ctx.beginPath();ctx.roundRect(x,y,w,h,9.882);ctx.clip();if(image?.complete&&image.naturalWidth){
        if(id==='fishing')ctx.drawImage(image,x-w*.0777,y,w*1.9951,h);else{const scale=Math.max(w/image.naturalWidth,h/image.naturalHeight),iw=image.naturalWidth*scale,ih=image.naturalHeight*scale;ctx.drawImage(image,x+(w-iw)/2,y+(h-ih)/2,iw,ih);}
      }
      const shade=ctx.createLinearGradient(0,y,0,y+h);shade.addColorStop(.5,'rgba(102,102,102,0)');shade.addColorStop(.88462,'rgba(0,0,0,.76)');ctx.fillStyle=shade;ctx.fillRect(x,y,w,h);ctx.restore();
      if(s.selected===id){ctx.beginPath();ctx.roundRect(x+1,y+1,w-2,h-2,9.882);ctx.lineWidth=2;ctx.strokeStyle='#efeeec';ctx.stroke();ctx.lineWidth=1;}
      ctx.fillStyle='#efeeec';ctx.font='600 28px "Wanted Sans"';ctx.fillText(({fishing:'낚시하기',campfire:'불멍하기',cards:'카드게임'})[id],x+w/2,y+h-34.471);hitRegions.push({x,y,w,h,action:'select-content',content:id});x+=w+12;
    }}
    texture.needsUpdate=true;
  }
  function render(){
    const s=state.snapshot;if(!s.phase){close();return;}
    if(!root){root=document.createElement('section');root.className='entry-overlay space-tutorial-overlay meeting-creation-overlay';root.setAttribute('role','dialog');root.setAttribute('aria-modal','true');root.setAttribute('aria-labelledby','section-one-title');root.addEventListener('keydown',key);document.body.append(root);}
    if(rendered!==s.phase){view?.dispose();root.dataset.meetingCreation=s.phase;view=mountSectionOne(root,{view:VIEWS[s.phase],activities:s.allowed,selectedContent:s.selected,thumbnails,onAction:({action,content})=>act(action,content)});rendered=s.phase;const heading=root.querySelector('h1');heading.tabIndex=-1;heading.focus({preventScroll:true});}
    paint();
  }
  function key(event){
    if(event.code==='Escape'){event.preventDefault();event.stopPropagation();close();return;}
    if(event.code==='Tab'){const controls=[...root.querySelectorAll('button:not(:disabled)')],at=controls.indexOf(document.activeElement);if(!controls.length){event.preventDefault();return;}if(event.shiftKey&&at<=0){event.preventDefault();controls.at(-1).focus();}else if(!event.shiftKey&&(at<0||at===controls.length-1)){event.preventDefault();controls[0].focus();}}
  }
  document.fonts.ready.then(()=>{if(state.active)paint();});
  return {
    open({slotId,serverId,activities,thumbnail}){
      if(disposed||!state.open(slotId,serverId,activities))return false;
      thumbnails=thumbnail?{cards:thumbnail}:{};for(const id of activities){const image=new Image();image.onload=()=>{if(state.active&&!disposed)paint();};image.src=thumbnails[id]??asset(id);images.set(id,image);}
      placeCenteredPanel(panel,getViewer());onModalChange(true);render();return true;
    },
    update(delta,immersive){motion.update(state.active&&immersive);if(!state.active)return;const before=state.snapshot.phase;state.tick(delta);if(!state.active){removeUI(root);view?.dispose();view=null;root=null;rendered=null;images.clear();thumbnails={};onModalChange(false);return;}if(before!==state.snapshot.phase)render();placeCenteredPanel(panel,getViewer());setUIVisible(root,!immersive);},
    activateRay(ray){if(!state.active)return false;const hit=panel.visible&&ray.intersectObject(panel)[0];if(hit){const x=hit.uv.x*surface.width/2,y=(1-hit.uv.y)*surface.height/2,r=hitRegions.find(r=>x>=r.x&&x<=r.x+r.w&&y>=r.y&&y<=r.y+r.h);if(r)act(r.action,r.content);}return true;},
    get active(){return state.active;},get snapshot(){return state.snapshot;},
    close,
    dispose(){if(disposed)return;close();disposed=true;panel.removeFromParent();panel.geometry.dispose();panel.material.dispose();texture.dispose();},
  };
}
