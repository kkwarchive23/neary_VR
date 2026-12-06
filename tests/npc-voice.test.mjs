import test from 'node:test';
import assert from 'node:assert/strict';
import {createNpcVoiceAssignments,voiceCriteria,allowedVoiceContext,createNpcSpeechCues,VOICE_STORAGE_KEY} from '../src/npc-voice-state.js';
import {createNpcVoiceSystem} from '../src/npc-voice.js';
const pool=[];for(const gender of ['male','female'])for(const ageGroup of [20,30,40,50,60])for(let i=1;i<=2;i++)pool.push({id:`ko-${gender}-${ageGroup}-${i}`,gender,ageGroup});
const memory=()=>{const map=new Map();return {getItem:k=>map.get(k)??null,setItem:(k,v)=>map.set(k,v)};};
const npc={id:'npc-1',name:'마이'};
const room=(extra={})=>({kind:'meeting',id:'room-1',active:true,activity:'cards',participants:[npc],progress:{rounds:0,phase:'playing'},...extra});
const whisper=(extra={})=>({kind:'whisper',id:'private-1',active:true,participants:[npc],...extra});
const settle=()=>new Promise(r=>setTimeout(r,0));
test('streamed reply chunks play in order through one output and planning keeps the same call alive',async()=>{
 const f=fixture(),blob=new Blob([new Uint8Array(64)],{type:'audio/wav'});
 f.system.update(whisper());await settle();f.system.update(whisper());f.system.setConversation(true);
 assert.ok(f.system.beginReply({speaker:npc,text:'같이 약속을 정해 볼까요?',contextId:'whisper:private-1'}));
 assert.ok(f.system.appendReply(blob));f.audio.emit('playing');const first=f.audio.src;
 assert.ok(f.system.appendReply(blob));assert.equal(f.audio.src,first,'the next chunk never interrupts the current one');
 const started=f.audio.plays.length;f.system.update(whisper({planning:{phase:'place'}}));assert.equal(f.audio.plays.length,started);assert.equal(f.audio.paused,false);
 f.audio.emit('ended');assert.notEqual(f.audio.src,first);f.audio.emit('playing');assert.equal(f.system.snapshot.history.filter(h=>h.line==='conversation-reply').length,1);
 f.system.finishReply();f.system.suspend();assert.equal(f.audio.src,'');assert.equal(f.audio.muted,true);assert.equal(f.system.appendReply(blob),false);
 f.system.dispose();
});
test('live local replies share the single output, keep NPC voice IDs and never run outside accepted context',async()=>{
 const f=fixture(),blob=new Blob([new Uint8Array(64)],{type:'audio/mp4'});
 assert.equal(f.system.setConversation(true),false);
 assert.equal(f.system.speakReply({blob,speaker:npc,contextId:'whisper:private-1',text:'안녕하세요.'}),false);
 f.system.update(whisper());await settle();f.system.update(whisper());f.audio.emit('playing');
 const assigned=f.system.voiceFor(npc);assert.ok(assigned);
 assert.equal(f.system.setConversation(true),true);assert.equal(f.audio.paused,true);
 assert.equal(f.system.speakReply({blob,speaker:{id:'outsider'},contextId:'whisper:private-1'}),false);
 assert.equal(f.system.speakReply({blob,speaker:npc,contextId:'whisper:old-session'}),false);
 assert.equal(f.system.speakReply({blob,speaker:npc,contextId:'whisper:private-1',text:'발표를 잘 마치셨다니 축하해요.'}),true);
 f.audio.emit('playing');assert.equal(f.system.snapshot.playing.line,'conversation-reply');assert.equal(f.system.snapshot.playing.voiceId,assigned);
 const plays=f.audio.plays.length;for(let i=0;i<40;i++)f.system.update(whisper(),1000);assert.equal(f.audio.plays.length,plays,'authored chatter cannot interrupt a live conversation');
 f.system.suspend();assert.equal(f.audio.src,'');assert.equal(f.audio.muted,true);assert.equal(f.audio.paused,true);
 assert.equal(f.system.speakReply({blob,speaker:npc,contextId:'whisper:private-1'}),false,'late AI response after leaving cannot play');
 f.system.dispose();
});
class FakeAudio{
 events=new Map();paused=true;src='';plays=[];preload='auto';
 addEventListener(k,fn){this.events.set(k,fn);}removeEventListener(k){this.events.delete(k);}
 pause(){this.paused=true;}removeAttribute(k){if(k==='src')this.src='';}load(){}
 play(){this.paused=false;this.plays.push(this.src);return this.rejected?Promise.reject(this.rejected):Promise.resolve();}
 emit(k){this.events.get(k)?.();}
}
function fixture({fetcher,hidden=()=>false,lifecycleDocument,lifecycleWindow,authoredCues=true}={}){
 const audio=new FakeAudio(),captions=[];let requests=0;
 const lines={};for(const id of ['whisper-hello','whisper-chat','cards-hello','cards-win','cards-lose','cards-draw','fishing-hello','fishing-bite','fishing-caught','fishing-missed','campfire-hello','campfire-warm','campfire-calm'])lines[id]={mode:'normal',text:`대사 ${id}`};
 const voices=pool.map(v=>({...v,clips:Object.fromEntries(Object.keys(lines).map(id=>[id,{file:`audio/npcs/${v.id}/${id}.m4a`}] ))}));
 const system=createNpcVoiceSystem({baseUrl:'https://example.test/neary_VR/',storage:memory(),audioFactory:()=>audio,isHidden:hidden,lifecycleDocument,lifecycleWindow,authoredCues,onCaption:c=>captions.push(c),random:()=>0,fetcher:fetcher??(async()=>{requests++;return {ok:true,json:async()=>({version:1,privateSpeechMode:'normal-conversation',lines,voices})};})});
 return {system,audio,captions,get requests(){return requests;}};
}
test('Gemini 외부 스트림의 NPC 발화만 포즈에 반영하고 사전 대사/음성 파일을 겹쳐 재생하지 않는다',()=>{
 const f=fixture({authoredCues:false});f.system.update(whisper());assert.equal(f.requests,0);assert.equal(f.audio.plays.length,0);
 f.system.setConversation(true);f.system.setLiveSpeech(npc,true);assert.equal(f.system.snapshot.status,'playing');assert.equal(f.system.snapshot.playing.npcId,npc.id);
 f.system.update(whisper({planning:{phase:'place'}}));assert.equal(f.system.snapshot.status,'playing');assert.equal(f.audio.plays.length,0);
 f.system.setLiveSpeech({id:'outsider'},true);assert.equal(f.system.snapshot.playing,null);
 f.system.setLiveSpeech(npc,true);f.system.suspend();assert.equal(f.system.snapshot.playing,null);f.system.setLiveSpeech(npc,true);assert.equal(f.system.snapshot.playing,null);f.system.dispose();
});
test('voice assignments match explicit demographics, balance twenty real candidates and survive reload',()=>{
 const storage=memory(),assign=createNpcVoiceAssignments(pool,{storage,random:()=>.4});
 assert.deepEqual(voiceCriteria({gender:'여성',age:'42'}),{gender:'female',ageGroup:40});
 for(const gender of ['male','female'])for(const age of [20,30,40,50,60]){const v=assign.assign({id:`${gender}-${age}`,gender,age});assert.equal(v.gender,gender);assert.equal(v.ageGroup,age);}
 for(let i=0;i<90;i++)assign.assign({id:`unknown-${i}`});
 const counts=pool.map(v=>assign.snapshot.entries.filter(a=>a.voiceId===v.id).length);assert.ok(Math.max(...counts)-Math.min(...counts)<=1);
 const first=assign.assign(npc);assert.equal(createNpcVoiceAssignments(pool,{storage,random:()=>.99}).assign(npc).id,first.id);
 const partial=assign.assign({id:'partial',gender:'male'});assert.equal(partial.gender,'male');assert.equal(assign.assign({}),null);
});
test('corrupt/unavailable storage degrades to sticky session assignment without inventing voice candidates',()=>{
 const storage={getItem:()=>'{broken',setItem(){throw Error('quota');}},assign=createNpcVoiceAssignments(pool,{storage});const v=assign.assign(npc);assert.equal(assign.assign(npc).id,v.id);assert.equal(assign.snapshot.persisted,false);
 assert.equal(createNpcVoiceAssignments([]).assign(npc),null);
 const m=memory();m.setItem(VOICE_STORAGE_KEY,JSON.stringify({version:1,privateSpeechMode:'normal-conversation',entries:[['npc-1','missing']]}));assert.ok(createNpcVoiceAssignments(pool,{storage:m}).assign(npc));
});
test('only joined NPC rooms and accepted private conversations create contextual cues, without idle chatter',()=>{
 const cues=createNpcSpeechCues();for(const context of [null,{kind:'preview',active:true},room({active:false}),room({participants:[{id:'me',user:true}]})]){assert.equal(allowedVoiceContext(context),false);assert.deepEqual(cues.update(context),[]);}
 assert.equal(cues.update(whisper())[0].line,'whisper-hello');for(let i=0;i<21;i++)assert.deepEqual(cues.update(whisper(),1000),[]);assert.equal(cues.update(whisper(),1000)[0].line,'whisper-chat');for(let i=0;i<100;i++)assert.deepEqual(cues.update(whisper(),1000),[]);
 assert.equal(cues.update(room())[0].line,'cards-hello');assert.equal(cues.update(room({progress:{rounds:1,result:1}}))[0].line,'cards-lose');assert.deepEqual(cues.update(room({progress:{rounds:1,result:1}})),[]);
 assert.equal(cues.update(room({progress:{rounds:2,result:-1}}))[0].line,'cards-win');
 cues.update(room({id:'f',activity:'fishing',progress:{phase:'waiting',caught:0}}));assert.equal(cues.update(room({id:'f',activity:'fishing',progress:{phase:'bite',caught:0}}))[0].line,'fishing-bite');
});
test('no audio/model requests before activation; actual playback and captions share exact text, single output channel',async()=>{
 const f=fixture();f.system.update(null,100);assert.equal(f.requests,0);assert.equal(f.audio.plays.length,0);
 f.system.update(room());await settle();f.system.update(room());assert.equal(f.audio.plays.length,1);assert.equal(f.captions.filter(Boolean).length,0,'caption starts on audible playing event');f.audio.emit('playing');assert.equal(f.captions.at(-1).text,'대사 cards-hello');
 f.system.update(room({progress:{rounds:1,result:1}}),2000);assert.equal(f.audio.plays.length,1,'queue never overlaps currently playing audio');f.audio.emit('ended');assert.equal(f.audio.plays.length,2);f.audio.emit('playing');assert.equal(f.captions.at(-1).text,'대사 cards-lose');
 assert.equal(f.system.snapshot.modelLoadedInBrowser,false);f.system.dispose();assert.equal(f.audio.src,'');assert.equal(f.audio.events.size,0);
});
test('leaving, cancelling whispers, hiding or changing rooms cancels playback and queued/late callbacks',async()=>{
 let hidden=false;const f=fixture({hidden:()=>hidden});f.system.update(whisper());await settle();f.system.update(whisper());f.audio.emit('playing');assert.equal(f.system.snapshot.context,'whisper:private-1');
 f.system.update(null);assert.equal(f.audio.paused,true);assert.equal(f.audio.src,'');assert.equal(f.captions.at(-1),null);f.audio.emit('playing');assert.equal(f.system.snapshot.status,'idle');
 f.system.update(room());f.audio.emit('playing');assert.ok(f.system.snapshot.context.startsWith('meeting:'));hidden=true;f.system.update(room());assert.equal(f.audio.src,'');assert.equal(f.captions.at(-1),null);f.system.dispose();
});
test('loading, rejected autoplay, missing clips and bad paths fail silently with diagnostics; stale events never authorize speech',async()=>{
 let finish;const f=fixture({fetcher:()=>new Promise(r=>finish=r)});f.system.update(whisper());f.system.update(null);finish({ok:false});await settle();assert.equal(f.audio.plays.length,0);f.system.dispose();
 const blocked=fixture();blocked.system.update(room());await settle();blocked.audio.rejected=Object.assign(Error(),{name:'NotAllowedError'});blocked.system.update(room());await settle();assert.equal(blocked.system.snapshot.status,'unavailable');assert.equal(blocked.captions.filter(Boolean).length,0);blocked.system.dispose();
});
test('bite cues preempt stale chatter and stopping clears the caption before another participant speaks',async()=>{
 const f=fixture(),ctx=room({activity:'fishing',progress:{phase:'waiting',caught:0}});f.system.update(ctx);await settle();f.system.update(ctx);f.audio.emit('playing');
 f.system.update({...ctx,progress:{phase:'bite',caught:0}},100);assert.equal(f.audio.plays.length,2);f.audio.emit('playing');assert.equal(f.captions.at(-1).text,'대사 fishing-bite');f.system.suspend();assert.equal(f.audio.paused,true);assert.equal(f.captions.at(-1),null);f.system.dispose();
});
test('metadata arriving after departure cannot resurrect audio; disposal aborts requests',async()=>{
 let finish,signal;const f=fixture({fetcher:(url,options)=>{signal=options.signal;return new Promise(r=>finish=r);}});f.system.update(room());f.system.update(null);f.system.dispose();assert.equal(signal.aborted,true);finish({ok:true,json:async()=>({version:1,privateSpeechMode:'normal-conversation',voices:pool,lines:{}})});await settle();f.audio.emit('playing');assert.equal(f.audio.plays.length,0);assert.equal(f.system.snapshot.status,'disposed');
});
test('expired queued dialogue is dropped and cannot play after its situation has passed',async()=>{
 const f=fixture();f.system.update(room());await settle();f.system.update(room());f.audio.emit('playing');
 f.system.update(room({progress:{rounds:1,result:-1}}));for(let i=0;i<8;i++)f.system.update(room({progress:{rounds:1,result:-1}}),1000);
 f.audio.emit('ended');assert.equal(f.audio.plays.length,1);assert.equal(f.captions.at(-1),null);f.system.dispose();
});
test('catalog paths cannot send voices to external hosts or play old ASMR recordings',async()=>{
 for(const file of ['https://external.invalid/x.m4a','../secret.m4a','audio/npcs/voice/../../x.m4a']){
  const f=fixture({fetcher:async()=>({ok:true,json:async()=>({version:1,privateSpeechMode:'normal-conversation',voices:[{...pool[0],clips:{'whisper-hello':{file}}}],lines:{'whisper-hello':{mode:'normal',text:'안녕하세요'}}})})});f.system.update(whisper());await settle();f.system.update(whisper());assert.equal(f.audio.plays.length,0);f.system.dispose();
 }
 const f=fixture({fetcher:async()=>({ok:true,json:async()=>({version:1,privateSpeechMode:'normal-conversation',voices:[{...pool[0],clips:{'whisper-hello':{file:`audio/npcs/${pool[0].id}/whisper-hello.m4a`}}}],lines:{'whisper-hello':{mode:'whisper',text:'예전 속삭임'}}})})});f.system.update(whisper());await settle();f.system.update(whisper());assert.equal(f.audio.plays.length,0);f.system.dispose();
});
test('private calls use all demographic candidates and retain voices previously assigned in rooms',()=>{
 const storage=memory(),voices=createNpcVoiceAssignments(pool,{storage,random:()=>.6});
 for(const gender of ['male','female'])for(const age of [20,30,40,50,60]){const p={id:`call-${gender}-${age}`,gender,age},first=voices.assign(p);assert.equal(first.gender,gender);assert.equal(first.ageGroup,age);assert.equal(createNpcVoiceAssignments(pool,{storage}).assign(p).id,first.id);}
 const f=createNpcVoiceAssignments(pool,{storage,random:()=>0});assert.ok(f.assign(npc));
});
test('autoplay rejection retries the same valid clip on a later user gesture, never after leaving',async()=>{
 const f=fixture();f.system.update(whisper());await settle();f.audio.rejected=Object.assign(Error(),{name:'NotAllowedError'});f.system.update(whisper());await settle();assert.equal(f.system.snapshot.status,'unavailable');f.audio.rejected=null;f.system.gesture();assert.equal(f.audio.plays.length,2);f.audio.emit('playing');assert.equal(f.captions.at(-1).line,'whisper-hello');f.system.update(null);f.system.gesture();assert.equal(f.audio.plays.length,2);f.system.dispose();
});

test('old cached whisper catalogue is rejected so a reload cannot replay ASMR speech',async()=>{
 const f=fixture({fetcher:async()=>({ok:true,json:async()=>({version:1,voices:pool,lines:{}})})});f.system.update(whisper());await settle();f.system.update(whisper());assert.equal(f.audio.plays.length,0);assert.equal(f.system.snapshot.status,'unavailable');f.system.dispose();
});


class LifecycleTarget extends EventTarget{
 listeners=new Map();
 addEventListener(type,handler){super.addEventListener(type,handler);this.listeners.set(type,(this.listeners.get(type)??0)+1);}
 removeEventListener(type,handler){super.removeEventListener(type,handler);this.listeners.set(type,(this.listeners.get(type)??0)-1);}
 fire(type,props={}){this.dispatchEvent(Object.assign(new Event(type),props));}
}
async function audible(f){f.system.update(whisper());await settle();f.system.update(whisper());f.audio.emit('playing');assert.equal(f.audio.muted,false);assert.equal(f.system.snapshot.status,'playing');}
function silent(f){assert.equal(f.audio.paused,true);assert.equal(f.audio.muted,true);assert.equal(f.audio.src,'');assert.equal(f.system.snapshot.context,null);assert.equal(f.system.snapshot.playing,null);assert.equal(f.system.snapshot.queued,0);assert.equal(f.captions.at(-1),null);}
test('page close disposes output synchronously, drops queued speech and cannot restart after events/gestures',async()=>{
 const doc=new LifecycleTarget(),win=new LifecycleTarget(),f=fixture({lifecycleDocument:doc,lifecycleWindow:win});await audible(f);
 f.system.update(whisper(),22000);win.fire('pagehide',{persisted:false});silent(f);assert.equal(f.system.snapshot.status,'disposed');assert.ok([...doc.listeners.values(),...win.listeners.values()].every(n=>n===0));
 const count=f.audio.plays.length;for(let i=0;i<4;i++){f.system.update(whisper(),1000);f.system.gesture();f.audio.emit('playing');f.audio.emit('ended');}assert.equal(f.audio.plays.length,count);silent(f);f.system.dispose();
});
test('BFCache pagehide and restore stay silent until a new visible user gesture, without replaying a pending clip',async()=>{
 const win=new LifecycleTarget(),f=fixture({lifecycleWindow:win});await audible(f);win.fire('pagehide',{persisted:true});silent(f);assert.equal(f.system.snapshot.lifecycle.blocked,true);const count=f.audio.plays.length;
 win.fire('pageshow',{persisted:true});f.system.update(whisper(),1000);f.audio.emit('play');f.audio.emit('playing');f.audio.emit('ended');assert.equal(f.audio.plays.length,count);silent(f);
 f.system.gesture();f.system.update(whisper());assert.equal(f.audio.plays.length,count+1);assert.equal(f.audio.muted,false);f.system.dispose();
});
test('hiding, freezing, focus loss and leaving synchronously mute and clear audio even without another render frame',async()=>{
 for(const type of ['visibilitychange','freeze','blur','beforeunload']){
  const doc=new LifecycleTarget(),win=new LifecycleTarget();let hidden=false;const f=fixture({hidden:()=>hidden,lifecycleDocument:doc,lifecycleWindow:win});await audible(f);
  if(type==='visibilitychange')hidden=true;(type==='freeze'||type==='visibilitychange'?doc:win).fire(type);silent(f);const count=f.audio.plays.length;f.system.update(whisper());if(hidden){f.system.gesture();assert.equal(f.audio.plays.length,count);}
  hidden=false;f.system.update(whisper());assert.equal(f.audio.plays.length,count,'update alone cannot restart muted speech');f.system.dispose();
 }
});
test('aborted catalog responses and stale play promises cannot resurrect audio after closing',async()=>{
 const win=new LifecycleTarget();let finish,signal;const f=fixture({lifecycleWindow:win,fetcher:(u,o)=>{signal=o.signal;return new Promise(r=>finish=r);}});f.system.update(whisper());win.fire('pagehide',{persisted:false});assert.ok(signal.aborted);finish({ok:true,json:async()=>({version:1,privateSpeechMode:'normal-conversation',voices:pool,lines:{}})});await settle();f.system.update(whisper());assert.equal(f.audio.plays.length,0);silent(f);
 const w=new LifecycleTarget(),late=fixture({lifecycleWindow:w});let resolve;late.audio.play=function(){this.paused=false;this.plays.push(this.src);return new Promise(r=>resolve=r);};late.system.update(whisper());await settle();late.system.update(whisper());w.fire('pagehide',{persisted:false});silent(late);late.audio.paused=false;resolve();await settle();silent(late);assert.equal(late.system.snapshot.status,'disposed');
 const resume=fixture();await audible(resume);resume.audio.paused=true;resume.audio.emit('pause');let resumed;resume.audio.play=function(){this.paused=false;this.plays.push(this.src);return new Promise(r=>resumed=r);};resume.system.gesture();resume.system.dispose();resume.audio.paused=false;resumed();await settle();silent(resume);
});


test('accepted-call gestures restore app-level output and paused audio does not leave a caption-only conversation',async()=>{
 const f=fixture();await audible(f);f.audio.paused=true;f.audio.emit('pause');assert.equal(f.captions.at(-1),null);assert.equal(f.system.snapshot.status,'paused');
 f.audio.muted=true;f.audio.volume=0;const count=f.audio.plays.length;f.system.gesture();assert.equal(f.audio.muted,false);assert.equal(f.audio.volume,.8);assert.equal(f.audio.plays.length,count+1);f.audio.emit('playing');assert.equal(f.system.snapshot.status,'playing');assert.ok(f.captions.at(-1));
 f.system.dispose();const after=f.audio.plays.length;f.system.gesture();assert.equal(f.audio.plays.length,after);assert.equal(f.audio.muted,true);
});
