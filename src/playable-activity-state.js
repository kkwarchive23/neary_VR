export const PLAY_COLORS=['#A5BCD5','#D97B65','#E9B745','#91A17B','#B4A4C4'];
export const PLAY_LABELS={blocks:'블록쌓기',knitting:'뜨개질',beads:'비즈공예',cards:'카드게임',fishing:'낚시',campfire:'불멍'};

// Local, deterministic activities. A room/seat owns one state; animations never
// fabricate user progress or a network opponent.
export function createPlayableActivity(kind,{seed=137,opponent='NPC'}={}){
 if(!PLAY_LABELS[kind])throw new Error('지원하지 않는 활동');
 let randomSeed=seed>>>0,roundSeed=seed>>>0,revision=0,color=0,elapsed=0,items=[],hand=[],other=[],rounds=[],phase='playing',due=0,caught=0,heat=2,message='';
 const random=()=>{randomSeed=(Math.imul(randomSeed,1664525)+1013904223)>>>0;return randomSeed/4294967296;};
 function reset(){
  randomSeed=roundSeed++;items=[];hand=[];other=[];rounds=[];elapsed=0;phase=kind==='fishing'?'idle':'playing';due=0;caught=0;heat=2;message='';
  if(kind==='cards'){
   const deck=Array.from({length:52},(_,i)=>({id:i,value:i%13+1,suit:Math.floor(i/13)}));
   for(let i=deck.length-1;i>0;i--){const j=Math.floor(random()*(i+1));[deck[i],deck[j]]=[deck[j],deck[i]];}
   hand=deck.slice(0,5);other=deck.slice(5,10);
  }
  revision++;
 }
 reset();
 return {
  act(action,data={}){
   if(action==='reset'){reset();return true;}
   if(action==='color'){
    if(!Number.isInteger(data.color)||data.color<0||data.color>=PLAY_COLORS.length)return false;
    color=data.color;revision++;return true;
   }
   if(action==='undo'&&['blocks','knitting','beads'].includes(kind)&&items.length){items.pop();phase='playing';message='';revision++;return true;}
   if(kind==='blocks'&&action==='place'&&phase==='playing'){
    const {x,z}=data;if(!Number.isInteger(x)||!Number.isInteger(z)||Math.abs(x)>1||Math.abs(z)>1)return false;
    const y=items.filter(p=>p.x===x&&p.z===z).length;if(y>=5){message='이 칸은 다섯 층까지 쌓을 수 있어요.';revision++;return false;}
    items.push({x,y,z,color});message='';if(items.length===45){phase='complete';message='나만의 블록 작품을 완성했어요!';}revision++;return true;
   }
   if(kind==='knitting'&&action==='stitch'&&phase==='playing'){
    const side=items.length%2?'right':'left';if(data.side!==side){message=side==='left'?'왼쪽 바늘부터 움직여 주세요.':'이번에는 오른쪽 바늘을 움직여 주세요.';revision++;return false;}
    items.push({row:Math.floor(items.length/8),column:items.length%8,color});message='';if(items.length===48){phase='complete';message='작은 니트 매트를 완성했어요!';}revision++;return true;
   }
   if(kind==='beads'&&action==='thread'&&phase==='playing'){
    items.push({color});message='';if(items.length===16){phase='complete';message='나만의 팔찌를 완성했어요!';}revision++;return true;
   }
   if(kind==='cards'&&action==='play'&&phase==='playing'){
    const at=hand.findIndex(c=>c.id===data.id);if(at<0)return false;
    const mine=hand.splice(at,1)[0],theirs=other.shift();rounds.push({mine,theirs,result:Math.sign(mine.value-theirs.value)});
    message=mine.value===theirs.value?'이번 판은 무승부예요.':mine.value>theirs.value?'이번 판은 내가 이겼어요!':`${opponent} 님이 이번 판을 가져갔어요.`;
    if(!hand.length){phase='complete';const score=rounds.reduce((n,r)=>n+r.result,0);message=score>0?'내가 승리했어요! 다시 도전해 볼까요?':score<0?`${opponent} 님의 승리! 다시 도전해 볼까요?`:'사이좋게 무승부! 다시 해볼까요?';}revision++;return true;
   }
   if(kind==='fishing'&&action==='cast'&&['idle','caught','missed'].includes(phase)){phase='waiting';due=elapsed+1200+random()*2200;message='찌를 보고 기다려 주세요.';revision++;return true;}
   if(kind==='fishing'&&action==='reel'&&['waiting','bite'].includes(phase)){
    if(phase==='bite'){caught++;phase='caught';message='물고기를 잡았어요!';}else{phase='missed';message='조금 빨랐어요. 찌가 잠길 때 당겨보세요.';}revision++;return true;
   }
   if(kind==='campfire'&&['log','lower'].includes(action)){
    heat=Math.max(1,Math.min(5,heat+(action==='log'?1:-1)));message=action==='log'?'장작을 더해 따뜻해졌어요.':'불을 잔잔하게 낮췄어요.';revision++;return true;
   }
   return false;
  },
  tick(delta){
   if(!Number.isFinite(delta)||delta<=0)return;elapsed+=Math.min(delta,1000);
   if(kind==='fishing'&&phase==='waiting'&&elapsed>=due){phase='bite';due=elapsed+2200;message='지금 당겨요!';revision++;}
   else if(kind==='fishing'&&phase==='bite'&&elapsed>=due){phase='missed';message='물고기가 지나갔어요. 다시 던져 볼까요?';revision++;}
  },
  get revision(){return revision;},get kind(){return kind;},get phase(){return phase;},get heat(){return heat;},
  get snapshot(){return {kind,revision,color,phase,items:items.map(p=>({...p})),hand:hand.map(c=>({...c})),rounds:rounds.map(r=>({...r,mine:{...r.mine},theirs:{...r.theirs}})),opponent,caught,heat,message,elapsed};},
 };
}
