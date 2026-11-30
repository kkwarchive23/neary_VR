export function swipeAxis(dx,dy){
  if(Math.max(Math.abs(dx),Math.abs(dy))<12)return 'pending';
  if(Math.abs(dx)>Math.abs(dy)*1.3)return 'horizontal';
  if(Math.abs(dy)>Math.abs(dx)*1.1)return 'look';
  return 'pending';
}
export const swipeThreshold=width=>Math.max(36,Math.min(72,width*.08));

// Capture near-module drags before the canvas's ordinary camera controls.
// Empty space still uses the existing controls; vertical drags delegate to look.
export function createModuleSwipe({canvas,pick,begin,finish,onTap,onLook,onStart,isValid,onPointer=()=>{}}){
  const pointers=new Set();let current=null,blocked=false,swallowClick=false,disposed=false;
  const stop=e=>{if(e.cancelable)e.preventDefault();e.stopImmediatePropagation();};
  const capture=id=>{try{canvas.setPointerCapture(id);}catch{}};
  const release=id=>{if(canvas.hasPointerCapture(id))canvas.releasePointerCapture(id);};
  function clear(){
    const old=current;current=null;if(old){if(old.axis!=='look')finish(0);canvas.style.cursor=old.cursor;release(old.id);}
  }
  function cancel(){clear();for(const id of pointers)release(id);pointers.clear();blocked=false;}
  function down(e){
    pointers.add(e.pointerId);swallowClick=false;
    if(blocked){capture(e.pointerId);stop(e);return;}
    if(current&&pointers.size>1){clear();blocked=true;onStart();for(const id of pointers)capture(id);stop(e);return;}
    if(pointers.size!==1||e.button!==0)return;
    const id=pick(e.clientX,e.clientY);if(!id||!begin(id))return;
    onStart();onPointer(e.clientX,e.clientY);current={id:e.pointerId,slotId:id,x:e.clientX,y:e.clientY,lastX:e.clientX,lastY:e.clientY,axis:'pending',cursor:canvas.style.cursor};
    capture(e.pointerId);stop(e);
  }
  function move(e){
    if(blocked){stop(e);return;}const g=current;if(!g||e.pointerId!==g.id)return;
    stop(e);onPointer(e.clientX,e.clientY);if(!isValid(g.slotId)){cancel();return;}
    const dx=e.clientX-g.x,dy=e.clientY-g.y,previous=g.axis;
    if(g.axis==='pending')g.axis=swipeAxis(dx,dy);
    if(g.axis==='horizontal')canvas.style.cursor='grabbing';
    if(g.axis==='look'){
      if(previous==='pending'){finish(0);onLook(dx,dy);}else onLook(e.clientX-g.lastX,e.clientY-g.lastY);
    }
    g.lastX=e.clientX;g.lastY=e.clientY;
  }
  function up(e){
    pointers.delete(e.pointerId);
    if(blocked){stop(e);release(e.pointerId);if(!pointers.size)blocked=false;swallowClick=true;return;}
    const g=current;if(!g||e.pointerId!==g.id)return;
    stop(e);onPointer(e.clientX,e.clientY);current=null;swallowClick=true;canvas.style.cursor=g.cursor;release(g.id);
    if(!isValid(g.slotId)){if(g.axis!=='look')finish(0);return;}
    const dx=e.clientX-g.x,dy=e.clientY-g.y,distance=Math.hypot(dx,dy),axis=g.axis==='pending'?swipeAxis(dx,dy):g.axis;
    if(g.axis==='look')return;
    const step=axis==='horizontal'&&Math.abs(dx)>=swipeThreshold(canvas.clientWidth)?(dx<0?1:-1):0;
    finish(step);if(!step&&distance<=6)onTap(g.slotId);
  }
  function lost(e){if(e.type==='pointercancel')pointers.delete(e.pointerId);if(current?.id===e.pointerId){stop(e);clear();pointers.clear();}if(!pointers.size)blocked=false;}
  function click(e){if(swallowClick){stop(e);swallowClick=false;}}
  function hidden(){if(document.hidden)cancel();}
  const listeners=[['pointerdown',down],['pointermove',move],['pointerup',up],['pointercancel',lost],['lostpointercapture',lost],['click',click]];
  for(const [name,fn]of listeners)canvas.addEventListener(name,fn,{capture:true,passive:false});
  window.addEventListener('blur',cancel);document.addEventListener('visibilitychange',hidden);
  return {cancel,
    update(){if(current&&!isValid(current.slotId))cancel();},
    get active(){return Boolean(current)||blocked;},
    dispose(){if(disposed)return;disposed=true;cancel();for(const [name,fn]of listeners)canvas.removeEventListener(name,fn,{capture:true});window.removeEventListener('blur',cancel);document.removeEventListener('visibilitychange',hidden);},
  };
}
