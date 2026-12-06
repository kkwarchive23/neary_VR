import * as THREE from 'three';
import {createMeetupConsentState,MEETUP_CONSENT_DESIGNS} from './meetup-consent-state.js';
import {placeCenteredPanel} from './centered-panel.js';
import {enterUI,settleUI,setUIVisible,createPanelMotion} from './ui-motion.js';
import './entry.css';
import './space-tutorial.css';
import './ui-centering.css';
import './meetup-consent.css';

export function createMeetupConsentView({scene,getViewer,canvas,onModalChange,onInteract=()=>{}}){
 const state=createMeetupConsentState(),root=document.createElement('section');
 root.className='entry-overlay space-tutorial-overlay meetup-consent-overlay';root.hidden=true;
 root.setAttribute('role','dialog');root.setAttribute('aria-modal','true');root.setAttribute('aria-label','작당모의 사전 동의');
 root.innerHTML='<div class="entry-card space-tutorial-card meetup-consent-card"><div class="space-tutorial-copy"><h1 tabindex="-1"></h1><p class="space-tutorial-body"></p></div><div class="entry-actions space-tutorial-actions"><button type="button" class="entry-button secondary" data-consent-action="secondary"></button><button type="button" class="entry-button" data-consent-action="agree">동의</button></div></div>';
 const card=root.querySelector('.entry-card'),heading=root.querySelector('h1'),body=root.querySelector('p'),secondary=root.querySelector('[data-consent-action="secondary"]');
 const serial=document.querySelectorAll('.meetup-consent-overlay').length;heading.id=`meetup-consent-title-${serial}`;body.id=`meetup-consent-body-${serial}`;
 root.setAttribute('aria-labelledby',heading.id);root.setAttribute('aria-describedby',body.id);document.body.append(root);
 const surface=document.createElement('canvas'),texture=new THREE.CanvasTexture(surface);texture.colorSpace=THREE.SRGBColorSpace;
 const panel=new THREE.Mesh(new THREE.PlaneGeometry(1,1),new THREE.MeshBasicMaterial({map:texture,transparent:true,depthTest:false,depthWrite:false,toneMapped:false}));
 panel.name='Meetup_personal_consent';panel.visible=false;panel.renderOrder=1003;scene.add(panel);const motion=createPanelMotion(panel);
 let agreed=null,disposed=false,immersive=false,escapeHeld=false;
 function paint(){
  const d=MEETUP_CONSENT_DESIGNS[state.snapshot.phase];if(!d||disposed)return;
  surface.width=d.width*2;surface.height=d.height*2;const ctx=surface.getContext('2d');ctx.scale(2,2);
  ctx.fillStyle='rgba(23,24,26,.6)';ctx.beginPath();ctx.roundRect(0,0,d.width,d.height,12);ctx.fill();
  ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillStyle='#efeeec';ctx.font='600 28px "Wanted Sans"';ctx.fillText(d.title,297,58);
  ctx.font='400 18px "Wanted Sans"';d.body.split('\n').forEach((line,i)=>ctx.fillText(line,297,101+i*26));
  for(const [i,label]of [d.secondary,'동의'].entries()){
   const x=48+i*254.5,y=d.height-92;ctx.beginPath();ctx.roundRect(x,y,243.5,52,6);
   if(i){ctx.fillStyle='rgba(255,255,255,.2)';ctx.fill();}else{ctx.strokeStyle='rgba(255,255,255,.2)';ctx.lineWidth=1;ctx.stroke();}
   ctx.fillStyle=i?'#dbdad8':'#efeeec';ctx.font='500 18px "Wanted Sans"';ctx.fillText(label,x+121.75,y+26);
  }texture.needsUpdate=true;
 }
 function render({step=false}={}){
  const d=MEETUP_CONSENT_DESIGNS[state.snapshot.phase];if(!d)return;
  settleUI(root);root.dataset.phase=state.snapshot.phase;card.dataset.figmaNode=d.node;
  heading.textContent=d.title;body.textContent=d.body;secondary.textContent=d.secondary;
  card.style.setProperty('--consent-height',d.height+'px');paint();setUIVisible(root,!immersive);
  if(step)for(const child of card.children)enterUI(child,{step:true,distance:3});
  if(!immersive)heading.focus({preventScroll:true});
 }
 function close(){const wasActive=state.active;state.close();agreed=null;setUIVisible(root,false);motion.update(false,{immediate:true});if(wasActive){onModalChange(false);onInteract();}}
 function act(action){
  if(disposed||document.hidden)return false;const callback=agreed,result=state.act(action);if(!result)return false;
  if(result.type==='changed'){render({step:true});return true;}
  // Close only this local decision. The host callback opens a public board after
  // agreement; cancellation never ends a call, leaves a room, or moves anyone.
  agreed=null;setUIVisible(root,false);motion.update(false,{immediate:true});onModalChange(false);onInteract();
  if(result.type==='agreed')callback?.(result.key);return true;
 }
 function handleKey(event){
  if(!state.active)return false;
  if(event.code==='Escape'){escapeHeld=true;event.preventDefault();event.stopPropagation();if(!event.repeat)act('cancel');return true;}
  if(event.code==='Tab'&&!immersive){
   const buttons=[...root.querySelectorAll('button')],at=buttons.indexOf(document.activeElement);
   if(event.shiftKey&&at<=0){event.preventDefault();buttons.at(-1).focus();}else if(!event.shiftKey&&(at<0||at===buttons.length-1)){event.preventDefault();buttons[0].focus();}
  }
  return true;
 }
 const captureEscape=event=>{
  if(event.code!=='Escape')return;
  if(!event.repeat&&!state.active)escapeHeld=false;
  if(state.active||escapeHeld){if(state.active)handleKey(event);else event.preventDefault();event.stopImmediatePropagation();}
 };
 const releaseEscape=event=>{if(event.code==='Escape')escapeHeld=false;};
 document.addEventListener('keydown',captureEscape,true);document.addEventListener('keyup',releaseEscape,true);
 root.addEventListener('click',event=>{const action=event.target.closest('[data-consent-action]')?.dataset.consentAction;if(action)act(action);});
 root.addEventListener('pointerdown',event=>event.stopPropagation());root.addEventListener('keydown',event=>{handleKey(event);event.stopPropagation();});
 document.fonts.ready.then(()=>{if(!disposed)paint();});
 return {
  open({key,onAgree}){if(disposed||!state.open(key))return false;agreed=onAgree;onInteract();onModalChange(true);render();return true;},
  close,handleKey,
  update({active=true,key,inXR=false}){
   immersive=inXR;if(state.active&&(!active||state.snapshot.key!==key)){close();return;}
   setUIVisible(root,state.active&&!immersive);motion.update(state.active&&immersive);
   if(state.active){const d=MEETUP_CONSENT_DESIGNS[state.snapshot.phase];panel.scale.set(1.35,1.35*d.height/d.width,1);if(immersive)placeCenteredPanel(panel,getViewer(),1.8,0);}
  },
  activateRay(ray){if(!state.active)return false;if(panel.visible){const hit=ray.intersectObject(panel)[0],d=MEETUP_CONSENT_DESIGNS[state.snapshot.phase];if(hit){const x=hit.uv.x*d.width,y=(1-hit.uv.y)*d.height;if(y>=d.height-92&&y<=d.height-40){if(x>=48&&x<=291.5)act('secondary');else if(x>=302.5&&x<=546)act('agree');}}}return true;},
  get active(){return state.active;},get snapshot(){return {...state.snapshot,personal:true};},
  dispose(){if(disposed)return;close();disposed=true;document.removeEventListener('keydown',captureEscape,true);document.removeEventListener('keyup',releaseEscape,true);motion.dispose();root.remove();panel.removeFromParent();panel.geometry.dispose();panel.material.dispose();texture.dispose();},
 };
}
