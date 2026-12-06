import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {createGeminiBroker,liveConfig,GEMINI_MODEL} from '../tools/gemini/server.mjs';
import {PcmResampler} from '../src/npc-gemini-capture.worklet.js';
import {createPcmOutput,decodePcm,pcmBase64} from '../src/npc-gemini-audio.js';
import {connectGeminiLive} from '../src/npc-gemini-transport.js';

const context={kind:'whisper',id:'call-one',active:true,participants:[{id:'cream',name:'롤리',gender:'female'}]};
test('Gemini 키는 서버에만 두고 단일 사용·시간·모델·음성 제약을 건 토큰만 허용된 출처에 발급한다',async()=>{
 const calls=[],server=createGeminiBroker({apiKey:'private-fixture-key',port:0,authToken:'fixture',mint:async config=>{calls.push(config);return {name:'auth_tokens/short-lived'};}});
 server.listen(0,'127.0.0.1');await once(server,'listening');
 const root='http://127.0.0.1:'+server.address().port,headers={Origin:'https://kkwarchive23.github.io','Content-Type':'application/json','X-Neary-Token':'fixture'};
 try{
  let r=await fetch(root+'/api/gemini/health',{headers:{Origin:'https://evil.example'}});assert.equal(r.status,403);
  r=await fetch(root+'/api/gemini/health',{headers});const health=await r.json();assert.equal(health.ready,true);assert.ok(!JSON.stringify(health).includes('private-fixture-key'));
  r=await fetch(root+'/api/gemini/token',{method:'POST',headers:{...headers,'X-Neary-Token':'wrong'},body:JSON.stringify({context})});assert.equal(r.status,403);assert.equal(calls.length,0);
  r=await fetch(root+'/api/gemini/token',{method:'POST',headers,body:JSON.stringify({context:{...context,active:false}})});assert.equal(r.status,400);
  r=await fetch(root+'/api/gemini/token',{method:'POST',headers,body:JSON.stringify({context})});assert.equal(r.status,200);const token=await r.json();assert.equal(token.model,GEMINI_MODEL);assert.ok(!JSON.stringify(token).includes('private-fixture-key'));
  assert.equal(calls[0].uses,1);assert.equal(calls[0].liveConnectConstraints.model,GEMINI_MODEL);assert.equal(calls[0].liveConnectConstraints.config.responseModalities[0],'AUDIO');assert.ok(Date.parse(calls[0].expireTime)-Date.now()<21*60000);assert.ok(Date.parse(calls[0].newSessionExpireTime)-Date.now()<61000);
  r=await fetch(root+'/api/gemini/end',{method:'POST',headers,body:JSON.stringify({id:token.id})});assert.equal(r.status,200);
  const others=await Promise.all([1,2,3].map(()=>fetch(root+'/api/gemini/token',{method:'POST',headers,body:JSON.stringify({context})})));assert.ok(others.some(r=>r.status===429),'제한 없이 토큰을 만들지 않음');
 }finally{server.closeAllConnections();await new Promise(r=>server.close(r));}
});
test('Gemini 키 누락/무료 한도는 명시적 오류이며 유료 모델이나 로컬 음성으로 대체하지 않는다',async()=>{
 for(const mode of ['missing','quota','invalid']){
  const server=createGeminiBroker({apiKey:mode==='missing'?'':'fixture',port:0,authToken:'fixture',mint:async()=>{throw {status:mode==='quota'?429:403};}});server.listen(0,'127.0.0.1');await once(server,'listening');
  try{const r=await fetch('http://127.0.0.1:'+server.address().port+'/api/gemini/token',{method:'POST',headers:{'X-Neary-Token':'fixture','Content-Type':'application/json'},body:JSON.stringify({context})});assert.equal((await r.json()).code,{missing:'KEY_REQUIRED',quota:'FREE_LIMIT',invalid:'KEY_INVALID'}[mode]);}
  finally{server.closeAllConnections();await new Promise(r=>server.close(r));}
 }
 assert.equal(liveConfig(context).speechConfig.voiceConfig.prebuiltVoiceConfig.voiceName,liveConfig(context).speechConfig.voiceConfig.prebuiltVoiceConfig.voiceName);
 assert.throws(()=>liveConfig({...context,kind:'preview'}));assert.throws(()=>liveConfig({...context,participants:[]}));
});

test('마이크 PCM은 44.1/48kHz의 작은 조각 사이에서 샘플 손실 없이 16kHz로 재표본화된다',()=>{
 for(const rate of [16000,24000,44100,48000]){
  const input=Float32Array.from({length:rate+2},(_,i)=>Math.sin(i*.13)*.7);
  const collect=chunk=>{const r=new PcmResampler(rate),frames=[];for(let i=0;i<input.length;i+=chunk)r.push(input.subarray(i,i+chunk),b=>frames.push(...new Int16Array(b)));return frames;};
  const whole=collect(rate),small=collect(128);assert.equal(small.length,16000);assert.deepEqual(small,whole);
  const encoded=pcmBase64(Int16Array.from(small).buffer),decoded=decodePcm(encoded);assert.equal(decoded.length,16000);assert.ok(Math.abs(decoded[200]-small[200]/32768)<1e-7);
 }
});
test('연속 PCM 응답은 하나의 오디오 시계에서 틈 없이 재생되고 중단/종료는 예약 음성도 모두 취소한다',()=>{
 const nodes=[],ctx={currentTime:1,destination:{},createGain:()=>({gain:{value:1},connect(){},disconnect(){}}),createBuffer:(_,length,rate)=>({duration:length/rate,copyToChannel(){}}),createBufferSource(){const s={connect(){},disconnect(){},start(t){this.at=t;},stop(){this.stopped=true;}};nodes.push(s);return s;}};
 let idle=0;const out=createPcmOutput(ctx,{onIdle(){idle++;}}),chunk=pcmBase64(new Int16Array(2400).buffer);
 out.append(chunk);out.append(chunk);out.append(chunk);assert.ok(out.playing);assert.ok(Math.abs(nodes[1].at-nodes[0].at-.1)<1e-9);assert.ok(Math.abs(nodes[2].at-nodes[1].at-.1)<1e-9);
 out.clear();assert.ok(nodes.every(n=>n.stopped));assert.equal(out.queued,0);assert.equal(idle,1);
 out.append(chunk);out.dispose();assert.ok(nodes.every(n=>n.stopped));out.append(chunk);assert.equal(nodes.length,4);
 assert.throws(()=>decodePcm('YQ=='));
});

class Socket{
 static instance;constructor(url){this.url=url;this.readyState=0;this.sent=[];Socket.instance=this;}
 send(data){this.sent.push(JSON.parse(data));}close(){this.readyState=3;this.closed=true;}
 open(){this.readyState=1;this.onopen();}message(value){this.onmessage({data:JSON.stringify(value)});}
}
test('Gemini WebSocket은 실제 setup 완료를 기다리고 모든 음성 조각/중단을 전달하며 handshake 중 취소도 닫는다',async()=>{
 const messages=[],controller=new AbortController(),config=liveConfig(context),promise=connectGeminiLive({token:'auth_tokens/test',apiVersion:'v1alpha',model:GEMINI_MODEL,config,callbacks:{onmessage:m=>messages.push(m)},signal:controller.signal,SocketClass:Socket}),s=Socket.instance;
 s.open();assert.equal(s.sent[0].setup.model,'models/'+GEMINI_MODEL);assert.equal(s.sent[0].setup.generationConfig.speechConfig.voiceConfig.prebuiltVoiceConfig.voiceName,config.speechConfig.voiceConfig.prebuiltVoiceConfig.voiceName);
 s.message({setupComplete:{}});const session=await promise;session.sendRealtimeInput({audio:{data:'AAAA',mimeType:'audio/pcm;rate=16000'}});assert.equal(s.sent[1].realtimeInput.audio.mimeType,'audio/pcm;rate=16000');
 s.message({serverContent:{modelTurn:{parts:[{inlineData:{data:'AAAA'}},{inlineData:{data:'BBBB'}}]},interrupted:true}});await new Promise(r=>setTimeout(r,0));assert.equal(messages[1].serverContent.modelTurn.parts.length,2);
 controller.abort();assert.ok(s.closed);const before=messages.length;s.message({serverContent:{turnComplete:true}});await new Promise(r=>setTimeout(r,0));assert.equal(messages.length,before);
 const early=new AbortController(),waiting=connectGeminiLive({token:'auth_tokens/test',apiVersion:'v1alpha',model:GEMINI_MODEL,config,callbacks:{},signal:early.signal,SocketClass:Socket});early.abort();await assert.rejects(waiting,{name:'AbortError'});assert.ok(Socket.instance.closed);
});

test('관계방은 참가자별 목소리를 지킨 제한 토큰을 지연 발급하고 같은 방의 허용된 NPC만 재개한다',async()=>{
 const calls=[],participants=[{id:'cream',name:'롤리',gender:'female'},{id:'navy',name:'마이',gender:'male'},{id:'pink',name:'시론'}],room={kind:'meeting',id:'room',active:true,participants};
 const server=createGeminiBroker({apiKey:'fixture-private',port:0,authToken:'fixture',mint:async config=>{calls.push(config);return {name:'auth_tokens/test-'+calls.length};}});server.listen(0,'127.0.0.1');await once(server,'listening');
 const base='http://127.0.0.1:'+server.address().port,headers={'Content-Type':'application/json','X-Neary-Token':'fixture'},post=async(path,body)=>{const r=await fetch(base+'/api/gemini/'+path,{method:'POST',headers,body:JSON.stringify(body)});return {status:r.status,...await r.json()};};
 try{
  const a=await post('token',{context:room});assert.equal(a.status,200);assert.equal(calls.length,1);assert.equal(a.speakerId,'cream');assert.deepEqual(a.config.inputAudioTranscription,{});assert.deepEqual(a.config.outputAudioTranscription,{});
  for(const person of participants)assert.ok(a.config.systemInstruction.includes(person.id));
  const b=await post('speaker',{id:a.id,speakerId:'navy'});assert.equal(b.status,200);assert.equal(b.id,a.id);assert.equal(calls.length,2);assert.equal(b.config.speechConfig.voiceConfig.prebuiltVoiceConfig.voiceName,liveConfig(room,'navy').speechConfig.voiceConfig.prebuiltVoiceConfig.voiceName);assert.notEqual(a.config.speechConfig.voiceConfig.prebuiltVoiceConfig.voiceName,b.config.speechConfig.voiceConfig.prebuiltVoiceConfig.voiceName);
  assert.equal((await post('speaker',{id:a.id,speakerId:'navy'})).token,b.token);assert.equal(calls.length,2,'재개 토큰은 재발급하지 않는다');
  assert.equal((await post('speaker',{id:a.id,speakerId:'intruder'})).status,400);assert.equal(calls.length,2);
  const renewed=await post('speaker',{id:a.id,speakerId:'navy',renew:true});assert.equal(renewed.status,200);assert.notEqual(renewed.token,b.token);assert.equal(calls.length,3);
  for(const mint of calls){assert.equal(mint.uses,1);assert.ok(Date.parse(mint.newSessionExpireTime)-Date.now()<=61000);}
  await post('end',{id:a.id});assert.equal((await post('speaker',{id:a.id,speakerId:'navy'})).status,400);
  assert.throws(()=>liveConfig({...room,participants:[participants[0],participants[0]]}));
  assert.equal(liveConfig(context).inputAudioTranscription,undefined,'1:1 통화에는 방 전사를 추가하지 않는다');
 }finally{server.closeAllConnections();await new Promise(r=>server.close(r));}
});

test('관계방의 화자별 발급도 기존 분당 8회 한도를 우회하지 않는다',async()=>{
 const participants=Array.from({length:9},(_,i)=>({id:'npc-'+i,name:'참가자'})),room={kind:'meeting',id:'quota-room',active:true,participants};let issued=0;
 const server=createGeminiBroker({apiKey:'fixture',port:0,authToken:'fixture',mint:async()=>({name:'auth_tokens/'+(++issued)})});server.listen(0,'127.0.0.1');await once(server,'listening');
 const root='http://127.0.0.1:'+server.address().port,headers={'Content-Type':'application/json','X-Neary-Token':'fixture'},post=async(path,body)=>{const r=await fetch(root+'/api/gemini/'+path,{method:'POST',headers,body:JSON.stringify(body)});return {status:r.status,...await r.json()};};
 try{const a=await post('token',{context:room});for(let i=1;i<8;i++)assert.equal((await post('speaker',{id:a.id,speakerId:'npc-'+i})).status,200);const cap=await post('speaker',{id:a.id,speakerId:'npc-8'});assert.equal(cap.status,429);assert.equal(cap.code,'FREE_LIMIT');assert.equal(issued,8);}
 finally{server.closeAllConnections();await new Promise(r=>server.close(r));}
});
