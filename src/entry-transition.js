import {enterUI,settleUI,UI_MOTION} from './ui-motion.js';

// One real card/backdrop throughout entry. Animate dimensions, never scale the
// typography or fade the glass surface. Remove all size overrides afterwards so
// each step keeps its existing responsive CSS and validation can grow normally.
export function createEntryTransition(card){
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  let rendered=false,animations=[];
  function finish(){
    settleUI(card);
    for(const animation of animations)animation.cancel();
    animations=[];
  }
  function track(element,frames,options){
    const animation=element.animate(frames,{easing:UI_MOTION.easing,...options});animations.push(animation);
    const done=()=>{animations=animations.filter(a=>a!==animation);animation.cancel();};
    animation.finished.then(done,done);
  }
  function update(change){
    // Read the current interpolated box before cancelling an interrupted step.
    const from=rendered?card.getBoundingClientRect():null;
    finish();change();card.scrollTop=0;
    if(!rendered){rendered=true;enterUI(card);return;}
    if(reduced.matches||document.hidden||!card.animate)return;
    const to=card.getBoundingClientRect();
    if(Math.abs(from.width-to.width)>.5||Math.abs(from.height-to.height)>.5){
      track(card,[
        {width:`${from.width}px`,height:`${from.height}px`,minWidth:'0px',minHeight:'0px',maxHeight:'none'},
        {width:`${to.width}px`,height:`${to.height}px`,minWidth:'0px',minHeight:'0px',maxHeight:'none'},
      ],{duration:300});
    }
    for(const child of card.children){
      track(child,[{opacity:0,translate:'0 3px'},{opacity:1,translate:'0 0'}],{duration:UI_MOTION.step,delay:35,fill:'both'});
    }
  }
  const visibility=()=>{if(document.hidden)finish();};
  const preference=()=>{if(reduced.matches)finish();};
  window.addEventListener('resize',finish);window.addEventListener('pagehide',finish);
  document.addEventListener('visibilitychange',visibility);reduced.addEventListener('change',preference);
  return {update,dispose(){finish();window.removeEventListener('resize',finish);window.removeEventListener('pagehide',finish);document.removeEventListener('visibilitychange',visibility);reduced.removeEventListener('change',preference);}};
}
