import {PLAY_COLORS} from './playable-activity-state.js';

const CRAFTS=new Set(['blocks','knitting','beads']);
const EDITABLE='input,textarea,select,button,a,[contenteditable]:not([contenteditable="false"]),.meeting-place-face,.central-meeting-actions,.whisper-card';
export function activityKeyIntent(event,kind,{canSwitch=false}={}){
 if(event.isComposing||event.ctrlKey||event.metaKey||event.altKey||event.target?.closest?.(EDITABLE))return null;
 const code=event.code;
 if(code==='KeyH')return {type:'help'};
 if(code==='KeyX')return {type:'reset'};
 if(code==='KeyQ'&&canSwitch)return {type:'switch'};
 if(code==='KeyZ'&&CRAFTS.has(kind))return {type:'undo'};
 if(code==='KeyC'&&CRAFTS.has(kind))return {type:'cycleColor'};
 if(code==='Space')return {type:'primary'};
 if(kind==='knitting'&&['KeyF','KeyJ'].includes(code))return {type:'stitch',side:code==='KeyF'?'left':'right'};
 if(kind==='cards'&&/^(Digit|Numpad)[1-5]$/.test(code))return {type:'playIndex',index:Number(code.at(-1))-1};
 const movement={ArrowLeft:{dx:-1,dz:0},ArrowRight:{dx:1,dz:0},ArrowUp:{dx:0,dz:-1},ArrowDown:{dx:0,dz:1}}[code];
 if(!movement)return null;
 if(kind==='blocks'||['cards','beads'].includes(kind)&&movement.dx)return {type:'move',...movement};
 if(kind==='campfire'&&movement.dz)return {type:movement.dz<0?'log':'lower'};
 return null;
}

// Keyboard and future controller/hand-motion adapters dispatch the same
// activity intents. No hardware gesture detection is claimed here.
export function createActivityInput(game,{onChange=()=>{},onSwitch=null}={}){
 let x=0,z=0,cardIndex=0,expanded=false;
 const clamp=(n,min,max)=>Math.max(min,Math.min(max,n));
 function dispatch(intent){
  if(!intent||typeof intent.type!=='string')return false;
  const before=game.revision,old=[x,z,cardIndex,expanded].join(','),s=game.snapshot;
  let changed=false;
  if(intent.type==='help'){expanded=!expanded;changed=true;}
  else if(intent.type==='switch'&&onSwitch){onSwitch();return true;}
  else if(intent.type==='move'){
   if(![intent.dx??0,intent.dz??0].every(v=>Number.isInteger(v)&&Math.abs(v)<=1))return false;
   if(s.kind==='blocks'){x=clamp(x+(intent.dx??0),-1,1);z=clamp(z+(intent.dz??0),-1,1);}
   else if(s.kind==='cards')cardIndex=clamp(cardIndex+(intent.dx??0),0,Math.max(0,s.hand.length-1));
   else if(s.kind==='beads')changed=game.act('color',{color:(s.color+(intent.dx??0)+PLAY_COLORS.length)%PLAY_COLORS.length});
  }else if(intent.type==='cycleColor')changed=game.act('color',{color:(s.color+1)%PLAY_COLORS.length});
  else if(intent.type==='playIndex'){
   if(!Number.isInteger(intent.index)||intent.index<0)return false;const card=s.hand[intent.index];if(card){cardIndex=intent.index;changed=game.act('play',{id:card.id});}
  }else if(intent.type==='primary'){
   if(s.kind==='blocks')changed=game.act('place',{x,z});
   else if(s.kind==='knitting')changed=game.act('stitch',{side:s.items.length%2?'right':'left'});
   else if(s.kind==='beads')changed=game.act('thread');
   else if(s.kind==='cards'&&s.hand[cardIndex])changed=game.act('play',{id:s.hand[cardIndex].id});
   else if(s.kind==='fishing')changed=game.act(['waiting','bite'].includes(s.phase)?'reel':'cast');
   else if(s.kind==='campfire')changed=game.act('log');
  }else if(['place','stitch','thread','play','cast','reel','log','lower','color','undo','reset'].includes(intent.type))changed=game.act(intent.type,intent);
  if(intent.type==='reset'){x=z=cardIndex=0;}
  cardIndex=clamp(cardIndex,0,Math.max(0,game.snapshot.hand.length-1));
  if(game.revision!==before||old!==[x,z,cardIndex,expanded].join(',')){onChange(intent);changed=true;}
  return changed;
 }
 return {dispatch,
  key(event){
   const intent=activityKeyIntent(event,game.kind,{canSwitch:Boolean(onSwitch)});if(!intent)return false;
   // Held action keys never repeat an operation or fall through to standing up.
   if(!event.repeat||intent.type==='move')dispatch(intent);return true;
  },
  get selection(){return {x,z,cardIndex,expanded};},
 };
}

export function activityHints(state,{canSwitch=false,expanded=false}={}){
 const primary={
  blocks:[['↑↓←→','위치'],['Space','쌓기']],knitting:[['F / J','번갈아 뜨기']],
  beads:[['←→','색'],['Space','꿰기']],cards:[['←→','카드'],['Space','내기']],
  fishing:[['Space',['waiting','bite'].includes(state.phase)?'당기기':'던지기']],
  campfire:[['Space','장작'],['↓','불 낮추기']],
 }[state.kind];
 const extra=[];
 if(CRAFTS.has(state.kind))extra.push(['C','색 바꾸기'],['Z','되돌리기']);
 if(state.kind==='cards')extra.push(['1–5','카드 바로 내기']);
 if(state.kind==='knitting')extra.push(['Space','한 코 뜨기']);
 extra.push(['X','처음부터']);if(canSwitch)extra.push(['Q','다른 콘텐츠']);
 return {primary:[...primary,['H',expanded?'도움말 닫기':'도움말']],extra};
}
