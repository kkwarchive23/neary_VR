// Milliseconds, counted only while the space is visible and entered.
export const MEETING_TIMING=Object.freeze({interval:15000,fadeOut:150,fadeIn:200,initialStagger:1000,hoverRelease:2000});
export const ACTIVITY_LABELS=Object.freeze({fishing:'낚시',campfire:'불멍',cards:'카드게임'});
const characters=['롤리','마이','시론','뮤티'];
function shuffledSeats(count,seed){
  const seats=Array.from({length:count},(_,i)=>i);
  for(let i=count-1;i>0;i--){seed=(Math.imul(seed,1664525)+1013904223)>>>0;const j=seed%(i+1);[seats[i],seats[j]]=[seats[j],seats[i]];}return seats;
}
export function createMeetingState(definitions,timing=MEETING_TIMING){
  let clock=0,serial=0,hover=null,focus=null,watching=null,promptSlot=null,joined=null,disposed=false;
  const dwell=timing.interval-timing.fadeOut-timing.fadeIn;
  const servers=new Map(),slots=definitions.map((definition,i)=>({...definition,candidates:[],previewServerId:null,phase:'dwell',elapsed:0,deadline:timing.interval+i*timing.initialStagger,releaseAt:null,opacity:1,revision:0,prompted:false}));
  function server(slot,activityType,participants,created=false){
    if(!slot.allowedActivities.includes(activityType))throw new Error('이 바닥에서 허용되지 않는 활동');
    const item={serverId:`meeting-${++serial}`,slotId:slot.slotId,capacity:slot.capacity,participants:participants.map(p=>({...p})),created,visibility:'public'};
    Object.defineProperty(item,'activityType',{value:activityType,enumerable:true});servers.set(item.serverId,item);slot.candidates.push(item.serverId);return item;
  }
  slots.forEach((slot,i)=>{
    for(let j=0;j<3;j++){
      const count=Math.min(slot.capacity-1,2+(i+j*2)%4),seats=shuffledSeats(slot.capacity,137+i*37+j*79);
      const people=Array.from({length:count},(_,k)=>({id:`guest-${i}-${j}-${k}`,name:characters[(i+j+k*3)%4],avatar:(i+j+k*3)%4,variant:(i*3+j+k)%5,seat:seats[k],phase:(i*11+j*7+k*3)*.73,role:k%3}));
      const activity=slot.allowedActivities[(i+j)%slot.allowedActivities.length];const s=server(slot,activity,people);if(j===0)slot.previewServerId=s.serverId;
    }
  });
  const getSlot=id=>slots.find(s=>s.slotId===id);
  const pinned=slot=>joined?.slotId===slot.slotId||focus===slot.slotId||promptSlot===slot.slotId;
  function inspect(kind,id){
    if(disposed||id!==null&&!getSlot(id))return;
    if(kind==='hover'){hover=id;return;} // Looking alone must not stop cycling.
    const old=focus;if(old===id)return;focus=id;
    if(old){const slot=getSlot(old);if(!pinned(slot))slot.releaseAt=clock+timing.hoverRelease;}
    if(id){const slot=getSlot(id);slot.phase='dwell';slot.opacity=1;slot.elapsed=0;slot.releaseAt=null;}
  }
  function requestPrompt(id,expected){
    const slot=getSlot(id);if(disposed||joined||promptSlot||!slot||slot.phase!=='dwell'||slot.previewServerId!==expected)return false;
    promptSlot=id;slot.prompted=true;slot.opacity=1;slot.releaseAt=null;return true;
  }
  function enter(slot,expected,user){
    if(disposed||joined||!slot||slot.phase!=='dwell'||slot.previewServerId!==expected)return null;
    const s=servers.get(expected);if(s.completed)return null;const occupied=new Set(s.participants.map(p=>p.seat));
    const seat=Array.from({length:s.capacity},(_,i)=>i).find(i=>!occupied.has(i));if(seat===undefined)return null;
    const participant={id:'local-user',name:user?.nickname??'나',user:true,seat};s.participants.push(participant);joined={slotId:slot.slotId,serverId:s.serverId,seat};slot.opacity=1;return {...joined};
  }
  return {
    slots,servers,timing,
    tick(delta){
      if(disposed||!Number.isFinite(delta)||delta<0)return;clock+=delta;
      for(const slot of slots){
        if(pinned(slot))continue;
        if(slot.releaseAt!==null){if(clock<slot.releaseAt)continue;slot.releaseAt=null;slot.deadline=clock+timing.interval;}
        // Overshoot is carried across phase boundaries, so an ordinary cycle
        // remains exactly 15s even when frame boundaries do not line up.
        while(true){
          if(slot.phase==='dwell'){
            if(clock<slot.deadline)break;
            const last=slot.candidates.at(-1)===slot.previewServerId;
            if(last&&watching===slot.slotId&&!slot.prompted&&!promptSlot&&!joined){requestPrompt(slot.slotId,slot.previewServerId);break;}
            slot.phase='out';slot.elapsed=slot.deadline;
          }
          if(slot.phase==='out'){
            slot.opacity=Math.max(0,1-(clock-slot.elapsed)/timing.fadeOut);if(clock<slot.elapsed+timing.fadeOut)break;
            const at=slot.candidates.indexOf(slot.previewServerId);slot.previewServerId=slot.candidates[(at+1)%slot.candidates.length];slot.revision++;slot.phase='in';slot.elapsed+=timing.fadeOut;slot.opacity=0;
          }
          if(slot.phase==='in'){
            slot.opacity=Math.min(1,(clock-slot.elapsed)/timing.fadeIn);if(clock<slot.elapsed+timing.fadeIn)break;
            slot.phase='dwell';slot.opacity=1;slot.deadline=slot.elapsed+timing.fadeIn+dwell;
          }
        }
      }
    },
    hover:id=>inspect('hover',id),focus:id=>inspect('focus',id),
    watch(id){if(disposed||id!==null&&!getSlot(id)||watching===id)return;if(watching)getSlot(watching).prompted=false;watching=id;},
    requestPrompt,
    dismissPrompt(){
      if(!promptSlot)return false;const slot=getSlot(promptSlot);promptSlot=null;focus=null;
      slot.phase='out';slot.elapsed=clock;slot.releaseAt=null;return true;
    },
    get promptSlot(){return promptSlot;},get watching(){return watching;},
    join:(id,expected,user)=>enter(getSlot(id),expected,user),
    create(id,expected,user,{activityType,visibility='public'}={}){
      const slot=getSlot(id);if(disposed||joined||!slot||slot.phase!=='dwell'||slot.previewServerId!==expected)return null;
      const activity=activityType??servers.get(expected).activityType;if(!slot.allowedActivities.includes(activity)||!['public','private'].includes(visibility))return null;
      const s=server(slot,activity,[],true);s.visibility=visibility;slot.previewServerId=s.serverId;slot.revision++;promptSlot=null;return enter(slot,s.serverId,user);
    },
    leave(){
      if(!joined)return null;const old={...joined},s=servers.get(joined.serverId);s.participants=s.participants.filter(p=>!p.user);joined=null;
      const slot=getSlot(old.slotId),at=slot.candidates.indexOf(old.serverId);
      // Leaving is an explicit next-preview action, independent of the rotation clock.
      slot.previewServerId=slot.candidates[(at+1)%slot.candidates.length];slot.revision++;
      if(focus===slot.slotId)focus=null;if(promptSlot===slot.slotId)promptSlot=null;
      slot.phase='dwell';slot.opacity=1;slot.elapsed=0;slot.deadline=clock+timing.interval;slot.releaseAt=null;return old;
    },
    complete(id){
      const s=servers.get(id);if(disposed||!s||s.completed)return null;const slot=getSlot(s.slotId),localUser=joined?.serverId===id,participants=s.participants.map(p=>({...p}));
      s.participants=[];s.completed=true;s.completedAt=clock;const at=slot.candidates.indexOf(id);slot.candidates=slot.candidates.filter(candidate=>candidate!==id);
      if(!slot.candidates.length)server(slot,slot.allowedActivities[0],[]);
      if(slot.previewServerId===id){slot.previewServerId=slot.candidates[at%slot.candidates.length];slot.revision++;slot.phase='dwell';slot.opacity=1;slot.elapsed=0;slot.deadline=clock+timing.interval;slot.releaseAt=null;if(focus===slot.slotId)focus=null;if(promptSlot===slot.slotId)promptSlot=null;}
      if(localUser)joined=null;return {serverId:id,slotId:slot.slotId,localUser,participants};
    },
    get joined(){return joined?{...joined}:null;},get inspected(){return focus??hover;},
    get snapshot(){return {clock,joined:this.joined,hover,focus,watching,promptSlot,slots:slots.map(s=>({slotId:s.slotId,levelGroup:s.levelGroup,floorY:s.floorY,capacity:s.capacity,allowedActivities:[...s.allowedActivities],previewServerId:s.previewServerId,candidates:[...s.candidates],phase:s.phase,opacity:s.opacity,pinned:pinned(s),revision:s.revision,prompted:s.prompted})),servers:[...servers.values()].map(s=>({...s,participants:s.participants.map(p=>({...p})),seatAssignments:s.participants.map(p=>({participantId:p.id,seat:p.seat})),occupancy:s.participants.length}))};},
    dispose(){disposed=true;hover=focus=watching=promptSlot=null;joined=null;servers.clear();slots.length=0;},
  };
}
