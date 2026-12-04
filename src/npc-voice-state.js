export const VOICE_STORAGE_KEY='neary.npc-voices.v1';
const genders={male:'male',female:'female',m:'male',f:'female','남성':'male','여성':'female','남':'male','여':'female'};
export function voiceCriteria(npc={}){
 const gender=genders[String(npc.gender??'').toLowerCase().trim()]??null;
 const raw=npc.ageGroup??npc.age;const number=typeof raw==='string'?Number(raw.replace(/대$|s$/g,'')):raw;
 const ageGroup=Number.isFinite(number)&&number>=20&&number<70?Math.floor(number/10)*10:null;
 return {gender,ageGroup};
}
export function createNpcVoiceAssignments(voices,{storage=null,random=Math.random}={}){
 const pool=voices.filter(v=>v&&typeof v.id==='string'&&['male','female'].includes(v.gender)&&[20,30,40,50,60].includes(v.ageGroup));
 const assignments=new Map();let persisted=true;
 try{const data=JSON.parse(storage?.getItem(VOICE_STORAGE_KEY)??'null');if(data?.version===1&&Array.isArray(data.entries))for(const [id,voice]of data.entries.slice(0,1000))if(typeof id==='string'&&id.length<=180&&pool.some(v=>v.id===voice))assignments.set(id,voice);}catch{persisted=false;}
 function save(){try{if(!storage){persisted=false;return;}storage.setItem(VOICE_STORAGE_KEY,JSON.stringify({version:1,entries:[...assignments].slice(-1000)}));}catch{persisted=false;}}
 return {
  assign(npc,{mode=null}={}){
   if(!npc||typeof npc.id!=='string'||!npc.id||npc.id.length>180)return null;
   const {gender,ageGroup}=voiceCriteria(npc),candidates=pool.filter(v=>(!gender||v.gender===gender)&&(!ageGroup||v.ageGroup===ageGroup));
   if(!candidates.length)return null;
   const supports=v=>mode!=='whisper'||v.whisperSupported===true||Boolean(v.clips?.['whisper-hello']);
   const old=candidates.find(v=>v.id===assignments.get(npc.id));if(old)return supports(old)?old:null;
   const usable=candidates.filter(supports);if(!usable.length)return null;
   const count=new Map(pool.map(v=>[v.id,0]));for(const id of assignments.values())count.set(id,(count.get(id)??0)+1);
   const least=Math.min(...usable.map(v=>count.get(v.id))),available=usable.filter(v=>count.get(v.id)===least);
   const sample=Math.max(0,Math.min(.999999,Number(random())||0)),voice=available[Math.floor(sample*available.length)];
   assignments.delete(npc.id);assignments.set(npc.id,voice.id);while(assignments.size>1000)assignments.delete(assignments.keys().next().value);save();return voice;
  },
  get snapshot(){return {persisted,entries:[...assignments].map(([npcId,voiceId])=>({npcId,voiceId}))};},
 };
}
export function allowedVoiceContext(context){
 return Boolean(context&&context.active===true&&['whisper','meeting'].includes(context.kind)&&typeof context.id==='string'&&context.id&&context.participants?.some(p=>!p.user&&typeof p.id==='string'));
}
// Only actual room/whisper state may activate speech; no proximity/preview chatter.
export function createNpcSpeechCues(){
 let id=null,previous=null,elapsed=0,chatted=false,serial=0;
 return {
  update(context,delta=0){
   if(!allowedVoiceContext(context)){id=previous=null;elapsed=0;chatted=false;return [];}
   const key=`${context.kind}:${context.id}`,p=context.progress??{},cues=[];
   const cue=(line,tag)=>cues.push({id:`${key}:${tag}:${++serial}`,line,speaker:context.participants.filter(n=>!n.user)[0]});
   if(key!==id){id=key;elapsed=0;chatted=false;previous={...p};cue(context.kind==='whisper'?'whisper-hello':`${context.activity}-hello`,'hello');return cues;}
   elapsed+=Math.max(0,Math.min(delta,1000));
   if(context.kind==='whisper'){
    if(elapsed>=22000&&!chatted){chatted=true;cue('whisper-chat','chat');}
   }else if(context.activity==='cards'&&p.rounds>previous.rounds){cue(p.result>0?'cards-lose':p.result<0?'cards-win':'cards-draw',`round-${p.rounds}`);}
   else if(context.activity==='fishing'&&p.phase!==previous.phase){const line={bite:'fishing-bite',caught:'fishing-caught',missed:'fishing-missed'}[p.phase];if(line)cue(line,`${p.phase}-${p.caught}`);}
   else if(context.activity==='campfire'&&p.heat!==previous.heat)cue(p.heat>previous.heat?'campfire-warm':'campfire-calm',`heat-${p.heat}`);
   previous={...p};return cues;
  },
 };
}
