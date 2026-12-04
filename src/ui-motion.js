import './ui-motion.css';

export const UI_MOTION=Object.freeze({enter:260,step:220,exit:160,distance:8,easing:'cubic-bezier(.22,1,.36,1)'});
const reduced=matchMedia('(prefers-reduced-motion: reduce)'),animations=new Map(),ghosts=new Map();
const surface=root=>root?.matches('.entry-card,.whisper-card,.playable-activity')?root:root?.querySelector('.entry-card');
const noMotion=()=>reduced.matches||document.hidden;
function cancel(element){const animation=animations.get(element);if(animation){animations.delete(element);animation.cancel();}}
function animate(element,frames,duration){
 if(!element?.animate||noMotion())return null;
 cancel(element);const animation=element.animate(frames,{duration,easing:UI_MOTION.easing});animations.set(element,animation);
 const done=()=>{if(animations.get(element)===animation)animations.delete(element);};animation.finished.then(done,done);return animation;
}
function clearGhost(root){const ghost=ghosts.get(root);if(ghost){ghosts.delete(root);ghost.animation?.cancel();ghost.host.remove();}}
export function enterUI(root,{step=false,distance=UI_MOTION.distance}={}){
 if(!root)return;clearGhost(root);const panel=surface(root)??root;
 animate(panel,[{opacity:0,translate:`0 ${distance}px`},{opacity:1,translate:'0 0'}],step?UI_MOTION.step:UI_MOTION.enter);
}
// Settle an existing surface before changing only its inner content.
export function settleUI(root){if(root){clearGhost(root);cancel(surface(root)??root);}}
// The real UI hides/removes immediately: focus, reading timers and clicks keep
// their original semantics. Only a noninteractive visual copy fades out. Its
// closed shadow tree prevents copied IDs/buttons from matching application
// selectors, receiving focus or appearing as duplicate accessibility content.
export function exitUI(root){
 const panel=surface(root);clearGhost(root);
 if(!panel?.isConnected||noMotion()||root.hidden||getComputedStyle(root).display==='none')return;
 const rect=panel.getBoundingClientRect(),style=getComputedStyle(panel),opacity=Number(style.opacity);
 if(!rect.width||!rect.height||opacity<.01)return;
 const host=document.createElement('div');host.dataset.uiMotionGhost='';host.inert=true;host.setAttribute('aria-hidden','true');
 host.style.cssText='position:fixed;inset:0;pointer-events:none;z-index:999;contain:layout style;';
 const shadow=host.attachShadow({mode:'closed'}),sheet=document.createElement('style');
 sheet.textContent=[...document.styleSheets].map(s=>{try{return [...s.cssRules].filter(r=>r.type!==5).map(r=>r.cssText).join('\n');}catch{return '';}}).join('\n');
 const wrapper=document.createElement('div');if(root!==panel)wrapper.className=root.className;
 wrapper.style.cssText='position:fixed;inset:0;display:block;pointer-events:none;padding:0;margin:0;';
 const copy=panel.cloneNode(true);copy.removeAttribute('id');copy.inert=true;
 copy.querySelectorAll('[id]').forEach(n=>n.removeAttribute('id'));
 for(const [key,value]of Object.entries({position:'fixed',left:`${rect.left}px`,top:`${rect.top}px`,width:`${rect.width}px`,height:`${rect.height}px`,margin:'0',right:'auto',bottom:'auto',transform:'none',translate:'0 0',maxWidth:'none',maxHeight:'none',pointerEvents:'none'}))copy.style.setProperty(key.replace(/[A-Z]/g,c=>'-'+c.toLowerCase()),value,key==='translate'?'':'important');
 wrapper.append(copy);shadow.append(sheet,wrapper);document.body.append(host);
 const animation=animate(copy,[{opacity,translate:'0 0'},{opacity:0,translate:'0 4px'}],UI_MOTION.exit);
 const ghost={host,animation};ghosts.set(root,ghost);
 const finish=()=>{if(ghosts.get(root)===ghost)ghosts.delete(root);host.remove();};
 if(animation)animation.finished.then(finish,finish);else finish();
 if(ghosts.size>2)clearGhost(ghosts.keys().next().value);
}
export function setUIVisible(root,visible){
 if(!root||root.hidden===!visible)return;
 if(visible){root.hidden=false;enterUI(root);}else{exitUI(root);cancel(surface(root)??root);root.hidden=true;}
}
export function removeUI(root,{immediate=false}={}){
 if(!root)return;if(!immediate)exitUI(root);else clearGhost(root);cancel(surface(root)??root);root.remove();
}
function finishAll(){for(const element of animations.keys())cancel(element);for(const root of [...ghosts.keys()])clearGhost(root);}
reduced.addEventListener('change',()=>{if(reduced.matches)finishAll();});
window.addEventListener('pagehide',finishAll);

// Immersive cards use opacity only, leaving viewer/world placement untouched.
// Call once per existing view update; no extra animation or render loop.
export function createPanelMotion(mesh){
 let target=false,start=0,from=0,value=0;mesh.material.opacity=0;
 return {restart(){value=0;from=0;start=performance.now();mesh.material.opacity=0;},update(visible,{immediate=false}={}){
  const now=performance.now();
  if(visible!==target){from=value;start=now;target=visible;}
  const p=noMotion()||immediate?1:Math.min(1,(now-start)/(target?UI_MOTION.enter:UI_MOTION.exit));
  const eased=1-(1-p)**3;value=from+((target?1:0)-from)*eased;
  mesh.material.opacity=value;mesh.visible=target||value>.001;
 },dispose(){target=false;value=0;mesh.visible=false;mesh.material.opacity=0;}};
}
