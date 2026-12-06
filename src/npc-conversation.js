import {allowedVoiceContext} from './npc-voice-state.js';
import './npc-conversation.css';
import {planningQuery,readNpcReply,SPEECH_END_SILENCE_MS} from './npc-conversation-protocol.js';
import {createAutoConversation} from './npc-conversation-auto.js';

export function localConversationEndpoint(value,origin){
 const url=new URL(value||'http://127.0.0.1:8787',origin);
 if(!['127.0.0.1','localhost','[::1]'].includes(url.hostname)||!['http:','https:'].includes(url.protocol)||url.username||url.password)throw Error('로컬 AI 주소를 확인해 주세요.');
 return url.origin;
}
// Capture starts automatically only inside an accepted NPC conversation/room.
// No browser/cloud speech-recognition service receives the microphone recording.
export function createNpcConversation({voice,endpoint,fetcher=fetch,mediaDevices=navigator.mediaDevices,
 AudioContextClass=globalThis.AudioContext??globalThis.webkitAudioContext,RecorderClass=globalThis.MediaRecorder,
 documentTarget=document,windowTarget=window,now=()=>performance.now()}={}){
 const root=document.createElement('div');root.className='npc-conversation';root.hidden=true;
 const status=document.createElement('span');status.className='npc-conversation-status';status.setAttribute('role','status');root.append(status);document.body.append(root);
 let context=null,key=null,epoch=0,disposed=false,enabled=false,stream=null,audioContext=null,source=null,analyser=null,recorder=null;
 let token=null,sessionId=null,controller=null,timer=null,requestTimeout=null,state='off',error=null,busy=false,chunks=[],samples=null;
 let speechAt=0,lastSpeech=0,listeningSince=0,requests=0,replies=0;
 let replyPending=false,streamingSupported=false,lastTimings=null;
 const listeners=[],permissions=new Map(),auto=createAutoConversation({now,suspended:documentTarget.hidden});
 let immersive=false,permissionResume=false,permissionBlocked=false;
 function message(next,text=''){
  state=next;status.textContent=text;root.dataset.state=next;root.hidden=!key||immersive||next!=='error';
 }
 message('off');
 const visible=()=>!documentTarget.hidden&&(documentTarget.hasFocus?.()??true);
 function valid(generation){return !disposed&&generation===epoch&&key&&allowedVoiceContext(context)&&visible()&&!auto.snapshot.paused;}
 function listen(target,type,handler){target.addEventListener(type,handler);listeners.push(()=>target.removeEventListener(type,handler));}
 function endSession(id,auth){if(id&&auth)fetcher(endpoint+'/api/npc/end/'+encodeURIComponent(id),{method:'POST',headers:{'X-Neary-Token':auth,'Content-Type':'application/json'},body:'{}',keepalive:true,targetAddressSpace:'loopback'}).catch(()=>{});}
 function stop(){
  auto.stop();
  const wasLive=enabled||Boolean(sessionId);
  epoch++;enabled=false;busy=false;replyPending=false;clearInterval(timer);timer=null;clearTimeout(requestTimeout);requestTimeout=null;controller?.abort();controller=null;
  if(recorder){recorder.ondataavailable=recorder.onstop=recorder.onerror=null;if(recorder.state!=='inactive')try{recorder.stop();}catch{}recorder=null;}
  chunks=[];stream?.getTracks().forEach(t=>t.stop());stream=null;source?.disconnect();source=null;analyser?.disconnect();analyser=null;
  audioContext?.close().catch(()=>{});audioContext=null;samples=null;
  endSession(sessionId,token);sessionId=token=null;if(wasLive)voice.setConversation(false);message('off');
 }
 function suspend(){auto.suspend();stop();}
 function gesture(event){
  if(disposed||permissionBlocked||!visible()||event?.isTrusted===false||state==='connecting'||enabled)return;
  if([...permissions.values()].some(p=>p?.state==='denied'))return;
  voice.gesture?.();auto.resume();
 }
 async function permission(name){
  if(permissions.has(name))return permissions.get(name);
  let result=null;try{result=await windowTarget.navigator?.permissions?.query({name});}catch{}
  if(disposed)return null;permissions.set(name,result);
  if(result?.addEventListener){const changed=()=>{
   if(result.state==='granted'){permissionBlocked=false;permissionResume=true;if(visible()&&state!=='connecting'&&!enabled){permissionResume=false;gesture();}}
   else if(result.state==='denied'&&key){permissionBlocked=true;stop();error=name==='microphone'?'브라우저 설정에서 마이크 권한을 허용해 주세요.':'이 사이트의 로컬 네트워크 접근 권한을 허용해 주세요.';message('error',error);}
  };listen(result,'change',changed);}
  return result;
 }
 function fail(reason){
  if(reason.name==='NotAllowedError'||reason.permissionDenied===true)permissionBlocked=true;
  stop();error=reason.name==='NotAllowedError'?'브라우저 설정에서 마이크 권한을 허용해 주세요.':reason.name==='AbortError'?'음성 연결이 지연되고 있어요. 자동으로 다시 연결합니다.':reason instanceof TypeError?'AI 실행기에 연결할 수 없어 다시 연결하고 있어요.':reason.message||'음성 연결을 확인해 주세요.';
  message('error',error);auto.failed(reason.name!=='NotAllowedError'&&reason.permissionDenied!==true);
 }
 async function request(path,options={},timeout=6000,consume=response=>response.json()){
  const currentController=new AbortController();controller=currentController;
  const timeoutId=setTimeout(()=>currentController.abort(),timeout);requestTimeout=timeoutId;
  try{const response=await fetcher(endpoint+path,{...options,signal:currentController.signal,cache:'no-store',targetAddressSpace:'loopback'});if(!response.ok)throw Error('AI 실행기 연결을 확인해 주세요.');return await consume(response);}
  finally{clearTimeout(timeoutId);if(controller===currentController)controller=null;if(requestTimeout===timeoutId)requestTimeout=null;}
 }
 async function sendRecording(generation,blob){
  if(!valid(generation)||!enabled||blob.size<100||blob.size>2000000){busy=false;return;}
  busy=true;replyPending=true;message('thinking','답변 준비 중');requests++;const startedAt=now();let began=false;
  try{
   const reply=await request('/api/npc/turn/'+encodeURIComponent(sessionId)+planningQuery(context),{method:'POST',headers:{'X-Neary-Token':token,'Content-Type':blob.type,'Accept':'application/x-ndjson'},body:blob},120000,response=>readNpcReply(response,{
    isCurrent:()=>Boolean(valid(generation)&&enabled),
    onAudio(part){
     if(!valid(generation)||!enabled)return;
     const speaker=context.participants.find(p=>!p.user);
     if(typeof part.audio!=='string'||part.audio.length>2700000||!['audio/mp4','audio/wav'].includes(part.mime)||part.voiceId!==voice.voiceFor(speaker))throw Error('NPC 음성 응답을 확인해 주세요.');
     const audio=new Blob([Uint8Array.from(atob(part.audio),c=>c.charCodeAt(0))],{type:part.mime});
     if(!began){if(!voice.beginReply({speaker,text:part.text,contextId:key}))throw Error('대화가 종료되었어요.');began=true;replies++;lastTimings={firstAudioMs:Math.round(now()-startedAt)};}
     if(!voice.appendReply(audio))throw Error('대화가 종료되었어요.');
     message('speaking','NPC가 말하는 중');
    },
   }));
   if(!valid(generation)||!enabled)return;
   replyPending=false;voice.finishReply();
   if(reply.silent){busy=false;message('listening','말씀하세요');listeningSince=now();return;}
   lastTimings={...lastTimings,totalMs:Math.round(now()-startedAt),server:reply.timings??null};
  }catch(reason){if(valid(generation))fail(reason);}
 }
 function beginRecording(generation){
  const mime=['audio/webm;codecs=opus','audio/mp4','audio/webm'].find(type=>RecorderClass.isTypeSupported(type));
  recorder=new RecorderClass(stream,mime?{mimeType:mime}:{});chunks=[];speechAt=lastSpeech=now();
  recorder.ondataavailable=e=>{if(valid(generation)&&e.data.size)chunks.push(e.data);};
  recorder.onerror=()=>{if(valid(generation))fail(Error('마이크 연결을 확인하고 있어요.'));};
  recorder.onstop=()=>{const recorded=new Blob(chunks,{type:recorder.mimeType});chunks=[];recorder=null;if(valid(generation))sendRecording(generation,recorded);};
  recorder.start();message('recording','듣는 중');
 }
 function tick(generation){
  if(!valid(generation)||!enabled){suspend();return;}
  if(state==='speaking'){
   if(!replyPending&&['idle','unavailable','paused'].includes(voice.snapshot.status)){busy=false;message('listening','말씀하세요');listeningSince=now()+350;}
   return;
  }
  if(busy||now()<listeningSince)return;
  analyser.getFloatTimeDomainData(samples);let energy=0;for(const sample of samples)energy+=sample*sample;
  const speaking=Math.sqrt(energy/samples.length)>.018,t=now();
  if(speaking){lastSpeech=t;if(!recorder)try{beginRecording(generation);}catch{fail(Error('이 브라우저에서는 녹음을 시작할 수 없어요.'));}}
  if(recorder?.state==='recording'&&((t-lastSpeech>SPEECH_END_SILENCE_MS&&t-speechAt>350)||t-speechAt>11500)){busy=true;recorder.stop();}
 }
 async function start(){
  if(disposed||!key||!visible()||state==='connecting'||enabled)return;
  stop();auto.starting();const generation=epoch;error=null;message('connecting');
  try{
   if(!mediaDevices?.getUserMedia||!AudioContextClass||!RecorderClass)throw Error('Chrome 또는 Safari에서 마이크를 사용해 주세요.');
   // The public HTTPS site stays open. Chrome asks permission to reach the
   // companion on this computer; never work around denied browser settings.
   const networkPermission=await permission('loopback-network');
   if(!valid(generation))return;
   if(networkPermission?.state==='denied')throw Object.assign(Error('이 사이트의 로컬 네트워크 접근 권한을 허용해 주세요.'),{permissionDenied:true});
   const health=await request('/api/npc/health',{},30000);if(!valid(generation))return;
   if(health.service!=='neary-local-npc'||health.version!==1||!health.token)throw Error('로컬 AI 실행 주소를 확인해 주세요.');
   if(!health.ready)throw Error(health.error?'로컬 AI 실행기의 모델 설정을 확인해 주세요.':'AI 모델 준비 후 자동으로 연결됩니다.');
   streamingSupported=health.streaming===true;
   token=health.token;const speaker=context.participants.find(p=>!p.user);let voiceId=voice.voiceFor(speaker);
   for(let i=0;!voiceId&&i<50;i++){await new Promise(resolve=>setTimeout(resolve,100));if(!valid(generation))return;voiceId=voice.voiceFor(speaker);}
   if(!voiceId)throw Error('NPC 목소리 준비 후 자동으로 연결됩니다.');
   const session=await request('/api/npc/start',{method:'POST',headers:{'Content-Type':'application/json','X-Neary-Token':token},body:JSON.stringify({voiceId,name:speaker.name,activity:context.activity??'whisper'})});
   if(!valid(generation)){endSession(session.sessionId,health.token);return;}sessionId=session.sessionId;
   const micPermission=await permission('microphone');if(!valid(generation))return;
   if(micPermission?.state==='denied')throw Object.assign(Error('브라우저 설정에서 마이크 권한을 허용해 주세요.'),{permissionDenied:true});
   const mic=await mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true,autoGainControl:true},video:false});
   if(!valid(generation)){mic.getTracks().forEach(track=>track.stop());return;}
   stream=mic;audioContext=new AudioContextClass();await audioContext.resume();
   if(!valid(generation))return;
   source=audioContext.createMediaStreamSource(stream);analyser=audioContext.createAnalyser();analyser.fftSize=2048;source.connect(analyser);samples=new Float32Array(analyser.fftSize);
   // The analyser is never connected to destination: no local microphone echo.
   if(!voice.setConversation(true))throw Error('대화가 종료되었어요.');
   enabled=true;permissionResume=false;listeningSince=now()+350;timer=setInterval(()=>tick(generation),50);message('listening','말씀하세요');
  }catch(reason){if(valid(generation))fail(reason);}
 }
 listen(documentTarget,'visibilitychange',()=>{if(documentTarget.hidden)suspend();});listen(documentTarget,'freeze',suspend);
 listen(windowTarget,'blur',suspend);listen(windowTarget,'beforeunload',suspend);listen(windowTarget,'pagehide',suspend);
 listen(windowTarget,'focus',()=>{if(permissionResume&&visible()){permissionResume=false;gesture();}});
 return {
  update(next,inXR=false){
   if(disposed)return;
   const nextKey=allowedVoiceContext(next)?`${next.kind}:${next.id}`:null;
   if(nextKey!==key){stop();key=nextKey;context=next;if(!permissionBlocked)error=null;}else context=next;
   immersive=inXR;auto.context(nextKey);root.hidden=!nextKey||immersive||state!=='error';
   if(permissionBlocked&&nextKey&&state!=='error')message('error',error||'브라우저 설정에서 음성 연결 권한을 허용해 주세요.');
   if(enabled&&voice.snapshot.lifecycle.blocked)suspend();
   if(!permissionBlocked&&auto.shouldStart&&visible()&&state!=='connecting'&&!enabled)void start();
  },
  stop,gesture,
  get snapshot(){return {context:key,state,enabled,error,automatic:true,permissionBlocked,...auto.snapshot,requests,replies,streamingSupported,replyPending,lastTimings,microphoneActive:Boolean(stream?.getTracks().some(t=>t.readyState==='live')),localOnly:true,subtitles:false};},
  dispose(){if(disposed)return;stop();disposed=true;auto.dispose();listeners.forEach(remove=>remove());root.remove();},
 };
}
