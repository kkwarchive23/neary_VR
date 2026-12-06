import {GATHERING_LAYOUT as L} from './gathering-layout.js';

export const WHISPER_RANGE=3.6;
export const GREETING_SECONDS=1.8;
export const TERRACE_INVITE_SECONDS=12;
export const INCOMING_TIMEOUT_SECONDS=15;
export function adjacentSeats(a,b,seats){
  if(!a||!b||a.id===b.id||a.setId!==b.setId||a.tier!==b.tier)return false;
  const row=seats.filter(s=>s.setId===a.setId);
  const i=row.findIndex(s=>s.id===a.id),j=row.findIndex(s=>s.id===b.id);
  return i>=0&&j>=0&&Math.abs(i-j)===1;
}
export function inBlueLane(p){return p&&Math.hypot(p.x,p.z)>L.terraceOuter+.35&&Math.hypot(p.x,p.z)<L.outerRadius-.35&&Math.abs(p.y-L.pathY)<.3;}
export function blueEncounter(player,npc){return inBlueLane(player)&&inBlueLane(npc)&&Math.hypot(player.x-npc.x,player.z-npc.z)<=WHISPER_RANGE;}

// The NPC is the remote peer in this local prototype. There is no audio transport.
export function createWhisperState(){
  let phase='idle',partner=null,mode=null,elapsed=0,serial=0,sessionId=null,initiator=null;
  const cooldown=new Map();
  const begin=(next,context,{from=context==='terrace'?'user':'npc',touch=false}={})=>{
    if(phase!=='idle'||!next||!['blue','terrace'].includes(context)||(context==='blue'&&from!=='user'&&cooldown.has(next)))return false;
    partner=next;mode=context;initiator=from;phase=context==='terrace'||from==='user'?'offer':touch?'approaching':'incoming';elapsed=0;sessionId=`whisper-${++serial}-${next}`;return true;
  };
  // Explicit plaza selection can replace an unfinished invitation or bow.
  // Incoming consent, outgoing requests and accepted calls keep their owner.
  const canSelectBlue=()=>phase==='idle'||(mode==='blue'&&['offer','approaching','touching','greeting'].includes(phase));
  return {
    get phase(){return phase;},get partner(){return partner;},get mode(){return mode;},get sessionId(){return sessionId;},
    available(id,context='blue'){return context==='terrace'||!cooldown.has(id);},begin,
    get canSelectBlue(){return canSelectBlue();},
    selectBlue(next){
      if(!next||!canSelectBlue())return false;
      if(partner===next&&phase==='offer')return true;
      phase='idle';return begin(next,'blue',{from:'user'});
    },
    touch(){if(phase!=='approaching')return false;phase='touching';elapsed=0;return true;},
    get incomingExpired(){return phase==='incoming'&&elapsed>=INCOMING_TIMEOUT_SECONDS;},
    request(){if(phase!=='offer')return false;phase='requesting';elapsed=0;return true;},
    accept(){if((phase!=='incoming'&&phase!=='requesting')||this.incomingExpired)return false;phase='active';elapsed=0;return true;},
    end(){if(!partner||phase==='greeting')return false;phase='greeting';elapsed=0;if(mode==='blue')cooldown.set(partner,{remaining:30,separated:false});return true;},
    cancelTerrace(){
      if(mode!=='terrace')return null;
      const previous={partner,sessionId};
      phase='idle';partner=mode=sessionId=initiator=null;elapsed=0;return previous;
    },
    tick(delta,{active=true,nearIds=[]}={}){
      if(!active||!Number.isFinite(delta)||delta<0)return null;
      for(const [id,c]of cooldown){c.remaining-=delta;if(!nearIds.includes(id))c.separated=true;if(c.remaining<=0&&c.separated)cooldown.delete(id);}
      elapsed+=delta;
      // An NPC invitation only opens 01; explicit user consent still owns active.
      if(phase==='touching'&&elapsed>=1.1){phase='incoming';elapsed=0;}
      if(mode==='terrace'&&phase==='offer'&&elapsed>=TERRACE_INVITE_SECONDS){phase='incoming';elapsed=0;}
      if(phase==='greeting'&&elapsed>=GREETING_SECONDS){const released=partner;phase='idle';partner=mode=sessionId=initiator=null;elapsed=0;return released;}
      return null;
    },
    get elapsed(){return elapsed;},
    get snapshot(){return {phase,partner,mode,initiator,sessionId,elapsed,audioConnected:false,cooldowns:[...cooldown.keys()]};},
  };
}
