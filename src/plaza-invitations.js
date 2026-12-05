import {inBlueLane,WHISPER_RANGE} from './whisper-state.js';
export const PLAZA_PICK_RANGE=WHISPER_RANGE;
export const PLAZA_INVITE_RANGE=8;
export const PLAZA_TOUCH_DISTANCE=1;
export const PLAZA_TOUCH_SECONDS=1.1;
const sample=random=>Math.max(0,Math.min(.999999,Number(random())||0));
// A single invitation clock pauses while another interaction owns the user.
export function createPlazaInviteClock({random=Math.random}={}){
 let remaining=18+sample(random)*14,eligible=false;
 return {
  update(delta,ready,candidates=[]){
   if(!ready){if(eligible)remaining=18+sample(random)*14;eligible=false;return null;}
   eligible=true;if(!Number.isFinite(delta)||delta<0)return null;remaining-=delta;if(remaining>0)return null;
   remaining=18+sample(random)*14;return candidates.length?candidates[Math.floor(sample(random)*candidates.length)]:null;
  },
  get remaining(){return remaining;},
 };
}
export function plazaApproachGoal(player,npc){
 if(!inBlueLane(player)||!inBlueLane(npc))return null;
 const dx=npc.x-player.x,dz=npc.z-player.z,distance=Math.hypot(dx,dz);
 if(distance<.9||distance>PLAZA_INVITE_RANGE)return null;
 const goal={x:player.x+dx/distance*PLAZA_TOUCH_DISTANCE,y:npc.y,z:player.z+dz/distance*PLAZA_TOUCH_DISTANCE};
 for(let i=0;i<=8;i++){const t=i/8;if(!inBlueLane({x:npc.x+(goal.x-npc.x)*t,y:npc.y,z:npc.z+(goal.z-npc.z)*t}))return null;}
 return goal;
}
