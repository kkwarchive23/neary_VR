import * as THREE from 'three';
import {mountSectionOne} from './section-1-ui.js';
import {placeCenteredPanel} from './centered-panel.js';

// Opens the already prepared Section 1 prototype; no booking or server mutation.
export function createMeetingPlaceView({scene,getViewer,onModalChange}){
  let root=null,view=null,phase='place',disposed=false,images=new Map();
  const surface=document.createElement('canvas'),texture=new THREE.CanvasTexture(surface);texture.colorSpace=THREE.SRGBColorSpace;
  const panel=new THREE.Mesh(new THREE.PlaneGeometry(1,1),new THREE.MeshBasicMaterial({map:texture,transparent:true,depthTest:false,depthWrite:false,toneMapped:false}));panel.name='Meeting_place_XR_panel';panel.visible=false;panel.renderOrder=1002;scene.add(panel);
  function close(){if(!root)return;view?.dispose();view=null;root.remove();root=null;panel.visible=false;images.clear();onModalChange(false);}
  function act({action}){if(action==='place-next')phase='schedule';else if(action==='schedule-back')phase='place';else if(action==='schedule-complete'){close();return;}else return;render();}
  function paint(){
    if(!root||disposed)return;const w=phase==='place'?902:906,h=600;surface.width=w*2;surface.height=h*2;panel.scale.set(1.6,1.6*h/w,1);const ctx=surface.getContext('2d');ctx.scale(2,2);
    ctx.fillStyle='rgba(0,0,0,.6)';ctx.beginPath();ctx.roundRect(0,0,w,h,12);ctx.fill();
    const image=(id,x,y,iw,ih)=>{const img=images.get(id);if(img?.complete&&img.naturalWidth)ctx.drawImage(img,x,y,iw,ih);};
    ctx.save();ctx.beginPath();ctx.roundRect(48,40,phase==='place'?429:433,520,8);ctx.clip();image('place-map',-42,40,phase==='place'?615:673,530);if(phase==='schedule')image('calendar',8,5,507,614);ctx.restore();
    ctx.fillStyle='rgba(0,0,0,.6)';ctx.beginPath();ctx.roundRect(60,52,phase==='place'?405:409,50,8);ctx.fill();ctx.textAlign='left';ctx.textBaseline='middle';ctx.fillStyle='#aaa';ctx.font='400 18px "Wanted Sans"';ctx.fillText(phase==='place'?'장소 검색하기':'날짜 검색하기',78,77);
    ctx.fillStyle='#efeeec';ctx.font='600 28px "Wanted Sans"';ctx.fillText(phase==='place'?'어디에서 만날까요?':'언제 만날까요?',505,58);
    if(phase==='place'){image('cafe',505,100,62,62);ctx.font='500 18px "Wanted Sans"';ctx.fillText('아댜댜카페',579,116);ctx.font='400 14px "Wanted Sans"';ctx.fillText('경기도 광명시 우경로 23 3층',579,144);}
    else {ctx.font='400 18px "Wanted Sans"';ctx.fillText('캘린더에서 원하는 날짜를',505,105);ctx.fillText('선택하고 만날 시간을 선택하세요.',505,131);for(let i=0;i<14;i++){const x=505+(i%3)*111,y=170+Math.floor(i/3)*56;ctx.fillStyle='rgba(255,255,255,.12)';ctx.beginPath();ctx.roundRect(x,y,103,44,6);ctx.fill();ctx.fillStyle='#efeeec';ctx.fillText(`${String(i+9).padStart(2,'0')}:00`,x+20,y+22);}}
    const button=(label,x,width,secondary)=>{ctx.fillStyle=secondary?'rgba(255,255,255,.05)':'rgba(255,255,255,.2)';ctx.beginPath();ctx.roundRect(x,508,width,52,6);ctx.fill();ctx.fillStyle='#efeeec';ctx.font='500 18px "Wanted Sans"';ctx.textAlign='center';ctx.fillText(label,x+width/2,534);};
    if(phase==='place')button('다음',505,349,false);else{button('이전',509,169,true);button('완료',689,169,false);}
  }
  function render(){view?.dispose();view=mountSectionOne(root,{view:phase,onAction:act});const heading=root.querySelector('h1');heading.tabIndex=-1;heading.focus({preventScroll:true});paint();}
  function key(event){if(event.code==='Escape'){event.preventDefault();event.stopPropagation();close();return;}if(event.code==='Tab'){const controls=[...root.querySelectorAll('button:not([hidden]),input')].filter(e=>!e.closest('[hidden]')),at=controls.indexOf(document.activeElement);if(event.shiftKey&&at<=0){event.preventDefault();controls.at(-1)?.focus();}else if(!event.shiftKey&&(at<0||at===controls.length-1)){event.preventDefault();controls[0]?.focus();}}}
  return {
    open(){if(root||disposed)return false;phase='place';root=document.createElement('section');root.className='entry-overlay space-tutorial-overlay meeting-place-overlay';root.setAttribute('role','dialog');root.setAttribute('aria-modal','true');root.setAttribute('aria-labelledby','section-one-title');root.style.zIndex='36';root.addEventListener('keydown',key);root.addEventListener('click',e=>{if(e.target===root)close();});document.body.append(root);onModalChange(true);render();for(const id of ['place-map','cafe','calendar']){const img=new Image();img.onload=paint;img.src=`${import.meta.env.BASE_URL}ui/section-1/${id}.png`;images.set(id,img);}return true;},
    update(immersive){if(!root)return;placeCenteredPanel(panel,getViewer());panel.visible=immersive;root.hidden=immersive;},
    activateRay(ray){if(!root)return false;const hit=panel.visible&&ray.intersectObject(panel)[0];if(hit){const x=hit.uv.x*surface.width/2,y=(1-hit.uv.y)*600;if(y>=508&&y<=560&&x>=505)act({action:phase==='place'?'place-next':x<684?'schedule-back':'schedule-complete'});else if(phase==='schedule'&&x>=505&&y>=148&&y<450){const i=Math.floor((y-148)/56)*3+Math.floor((x-505)/111);root.querySelectorAll('[data-time]')[i]?.click();}}else close();return true;},
    get active(){return Boolean(root);},
    close,
    dispose(){close();disposed=true;panel.removeFromParent();panel.geometry.dispose();panel.material.dispose();texture.dispose();},
  };
}
