// No browser, API, microphone or speaker: exercise the actual call coordinator.
import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {pcmBase64} from '../src/npc-gemini-audio.js';
const hook=registerHooks({load(url,context,next){return url.endsWith('/npc-conversation.css')?{format:'module',source:'',shortCircuit:true}:next(url,context);}});
const {createGeminiConversation}=await import('../src/npc-gemini-conversation.js');hook.deregister();
const wait=ms=>new Promise(r=>setTimeout(r,ms));
async function until(fn){for(let i=0;i<100;i++){if(fn())return;await wait(10);}assert.fail('condition timeout');}
const participants=[{id:'a',name:'롤리'},{id:'b',name:'마이'},{id:'c',name:'시론'}];
function fixture({kind='meeting',pendingSpeaker=false,resumeFailure=null}={}){
 const oldDocument=globalThis.document;globalThis.document={body:{append(){}},createElement:()=>({setAttribute(){},append(){},remove(){}})};
 const doc=new EventTarget(),win=new EventTarget();doc.hidden=false;doc.hasFocus=()=>true;win.navigator={permissions:{query:async()=>null}};
 let resumeAttempts=0,clock=4000,mic=0,capture,context={kind,id:'room',active:true,participants},pending=null,live=null;const calls=[],connections=[],nodes=[],tracks=[],speakerEvents=[];
 class Context{
  currentTime=0;destination={};audioWorklet={addModule:async()=>{}};
  resume(){return Promise.resolve();}close(){this.closed=true;return Promise.resolve();}createMediaStreamSource(){return {connect(){},disconnect(){}};}
  createGain(){return {gain:{value:1},connect(){},disconnect(){}};}createBuffer(_,length,rate){return {duration:length/rate,copyToChannel(){}};}
  createBufferSource(){const n={connect(){},disconnect(){},start(){},stop(){this.stopped=true;}};nodes.push(n);return n;}
 }
 class Worklet{constructor(){capture=this;this.port={onmessage:null};}connect(){}disconnect(){}}
 const voice={setConversation(v){live=v;return true;},setLiveSpeech(p,on){speakerEvents.push(on?p.id:null);},snapshot:{lifecycle:{blocked:false}}};
 const credential=id=>({id:'lease',speakerId:id,token:'auth_tokens/'+id,model:'gemini-3.1-flash-live-preview',apiVersion:'v1alpha',config:{},expiresAt:Date.now()+120000});
 const control=createGeminiConversation({voice,endpoint:'http://127.0.0.1:8788',documentTarget:doc,windowTarget:win,now:()=>clock,AudioContextClass:Context,WorkletClass:Worklet,
  fetcher:async(url,options={})=>{
   const body=options.body?JSON.parse(options.body):null;calls.push({url,body});
   if(url.endsWith('/health'))return Response.json({service:'neary-gemini',version:1,ready:true,token:'fixture'});
   if(url.endsWith('/end'))return Response.json({ended:true});
   if(url.endsWith('/speaker')&&pendingSpeaker)return await new Promise(resolve=>{pending=()=>resolve(Response.json(credential(body.speakerId)));});
   return Response.json(credential(body?.speakerId??'a'));
  },
  mediaDevices:{getUserMedia:async()=>{mic++;const track={readyState:'live',stop(){this.readyState='ended';}};tracks.push(track);return {getTracks:()=>[track]};}},
  connectLive:async options=>{
   assert.ok(connections.every(s=>s.closed),'one active Live socket');const s={...options,closed:false,content:[],input:[],close(){this.closed=true;},sendClientContent(data){this.content.push(data);},sendRealtimeInput(data){this.input.push(data);}};
   connections.push(s);options.signal.addEventListener('abort',()=>s.close());if(options.config.sessionResumption?.handle&&resumeFailure&&resumeAttempts++===0){s.close();options.callbacks.onclose({code:resumeFailure==='quota'?1008:1011});throw Object.assign(Error('resume fixture'),{retry:resumeFailure!=='quota'});}options.callbacks.onmessage({sessionResumptionUpdate:{resumable:true,newHandle:'handle-'+options.token}});return s;
  },
 });
 const emit=m=>connections.at(-1).callbacks.onmessage(m);
 return {control,doc,win,calls,connections,nodes,tracks,speakerEvents,get mic(){return mic;},get live(){return live;},get context(){return context;},get pending(){return pending;},
  start(){control.update(context);},plan(){context={...context,planning:{phase:'schedule',time:'14:00'}};clock+=2000;control.update(context);},
  reply(text,input){emit({serverContent:{...(input?{inputTranscription:{text:input}}:{}),outputTranscription:{text},modelTurn:{parts:[{inlineData:{data:pcmBase64(new Int16Array(2400).buffer),mimeType:'audio/pcm;rate=24000'}}]},turnComplete:true}});},
  drain(){for(const n of nodes)if(n.onended)n.onended();},
  frame(loud=false){capture.port.onmessage?.({data:new Int16Array(640).fill(loud?1600:0).buffer});},
  advance(ms){clock+=ms;},emit,
  leave(){context=null;control.update(null);},
  dispose(){control.dispose();globalThis.document=oldDocument;},
 };
}
test('실제 클라이언트가 모든 NPC를 전달하고 같은 마이크/출력으로 공용 대화를 화자별로 이어간다',async()=>{
 const f=fixture();try{
  f.start();await until(()=>f.control.snapshot.enabled);assert.equal(f.mic,1);assert.equal(f.calls.find(c=>c.url.endsWith('/token')).body.context.participants.length,3);
  f.reply('산책하기 좋은 날이네요.','오늘 산책했어요.');assert.equal(f.speakerEvents.at(-1),'a');await wait(450);assert.equal(f.connections.length,1,'오디오가 끝나기 전에 다음 화자를 시작하지 않는다');
  f.drain();await until(()=>f.connections.length===2);const second=f.connections[1];assert.equal(f.connections[0].closed,true);assert.equal(second.content.at(-1).turnComplete,true);assert.ok(second.input.at(-1).text);assert.ok(JSON.stringify(second.content).includes('산책하기 좋은 날이네요.'));assert.ok(JSON.stringify(second.content).includes('오늘 산책했어요.'));
  f.reply('저도 산책 좋아해요.');assert.equal(f.speakerEvents.at(-1),'b');f.drain();await until(()=>f.connections.length===3);assert.equal(f.connections[2].content.at(-1).turnComplete,true);assert.equal(f.connections[2].input.length,0,'두 명 뒤에는 사용자 발화를 기다린다');
  assert.equal(f.control.snapshot.room.speakerId,'c');assert.equal(f.control.snapshot.room.historyCount,3);assert.equal(f.mic,1);assert.equal(f.tracks[0].readyState,'live');
  f.plan();assert.equal(f.connections.length,3);assert.ok(JSON.stringify(f.connections[2].content).includes('14:00'));
  const before=f.nodes.length;f.connections[0].callbacks.onmessage({serverContent:{modelTurn:{parts:[{inlineData:{data:'AAAA',mimeType:'audio/pcm;rate=24000'}}]}}});assert.equal(f.nodes.length,before,'이전 화자의 늦은 응답은 버린다');
  f.reply('맞아요.','좋은 하루였어요.');for(let i=0;i<4;i++)f.frame(true);assert.equal(f.control.snapshot.queuedAudio,0);assert.equal(f.nodes.at(-1).stopped,true);
  f.emit({serverContent:{interrupted:true,turnComplete:true}});f.leave();await wait(450);assert.ok(f.connections.every(c=>c.closed));assert.ok(f.tracks.every(t=>t.readyState==='ended'));assert.equal(f.live,false);assert.equal(f.control.snapshot.room,null);
 }finally{f.dispose();}
});
test('다음 NPC 토큰을 기다리다가 방을 나가면 늦은 토큰으로 통화를 다시 열지 않는다',async()=>{
 const f=fixture({pendingSpeaker:true});try{f.start();await until(()=>f.control.snapshot.enabled);f.reply('함께 이야기해요.','안녕하세요.');f.drain();await until(()=>f.pending);f.leave();f.pending();await wait(30);assert.equal(f.connections.length,1);assert.ok(f.connections.every(c=>c.closed));assert.equal(f.control.snapshot.enabled,false);assert.ok(f.tracks.every(t=>t.readyState==='ended'));}finally{f.dispose();}
});
test('귓속말은 계속 1:1이며 숨김에서 마이크와 예약 음성/소켓을 즉시 닫는다',async()=>{
 const f=fixture({kind:'whisper'});try{f.start();await until(()=>f.control.snapshot.enabled);assert.equal(f.calls.find(c=>c.url.endsWith('/token')).body.context.participants.length,1);assert.equal(f.control.snapshot.room,null);f.reply('안녕하세요.');f.drain();await wait(450);assert.equal(f.connections.length,1);f.reply('좋네요.');f.doc.hidden=true;f.doc.dispatchEvent(new Event('visibilitychange'));assert.equal(f.control.snapshot.enabled,false);assert.ok(f.tracks.every(t=>t.readyState==='ended'));assert.ok(f.connections.every(c=>c.closed));assert.equal(f.control.snapshot.queuedAudio,0);}finally{f.dispose();}
});

test('화자 재개 handshake 실패는 마이크/공유 기억을 지키며 1회 갱신하되 한도 오류는 종료한다',async()=>{
 for(const mode of ['retry','quota']){
  const f=fixture({resumeFailure:mode});try{
   f.start();await until(()=>f.control.snapshot.enabled);
   f.reply('첫 답변','첫 이야기');f.drain();await until(()=>f.connections.length===2);
   f.reply('두번째 답변');f.drain();await until(()=>f.connections.length===3);
   f.reply('세번째 답변','다음 이야기');f.drain();
   await until(()=>mode==='retry'?f.connections.length===5:!f.control.snapshot.enabled);
   if(mode==='retry'){assert.equal(f.mic,1);assert.equal(f.control.snapshot.enabled,true);assert.ok(f.calls.some(c=>c.url.endsWith('/speaker')&&c.body.renew));assert.ok(JSON.stringify(f.connections.at(-1).content).includes('다음 이야기'));}
   else{assert.ok(f.tracks.every(t=>t.readyState==='ended'));assert.ok(!f.calls.some(c=>c.url.endsWith('/speaker')&&c.body.renew));}
  }finally{f.dispose();}
 }
});
test('같은 방의 실제 참가자가 바뀌면 이전 화자를 닫고 새 목록으로 연결한다',async()=>{
 const f=fixture();try{f.start();await until(()=>f.control.snapshot.enabled);f.control.update({...f.context,participants:participants.slice(1)});await until(()=>f.mic===2&&f.control.snapshot.enabled);assert.equal(f.control.snapshot.room.participants,2);assert.equal(f.tracks[0].readyState,'ended');assert.deepEqual(f.calls.filter(c=>c.url.endsWith('/token')).at(-1).body.context.participants.map(p=>p.id),['b','c']);}finally{f.dispose();}
});
