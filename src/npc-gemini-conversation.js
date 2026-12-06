import {allowedVoiceContext} from './npc-voice-state.js';
import {createAutoConversation} from './npc-conversation-auto.js';
import {pcmBase64,createPcmOutput} from './npc-gemini-audio.js';
import {connectGeminiLive} from './npc-gemini-transport.js';
import {createRoomConversation} from './npc-room-conversation.js';
import './npc-conversation.css';

export function geminiTokenEndpoint(value,origin){
 const url=new URL(value||'http://127.0.0.1:8788',origin),local=['127.0.0.1','localhost','[::1]'].includes(url.hostname);
 if(url.username||url.password||url.search||url.hash||!(url.protocol==='https:'||local&&url.protocol==='http:'))throw Error('Gemini 연결 주소를 확인해 주세요.');
 return url.href.replace(/\/$/,'');
}
const apiError=code=>Object.assign(Error({KEY_REQUIRED:'Gemini API 키를 등록해 주세요.',KEY_INVALID:'Gemini API 키와 무료 프로젝트의 사용 권한을 확인해 주세요.',FREE_LIMIT:'Gemini 무료 사용 한도에 도달했어요. 잠시 후 새 대화를 시작해 주세요.',GEMINI_UNAVAILABLE:'Gemini 연결이 지연되어 다시 연결하고 있어요.'}[code]??'Gemini 연결을 확인해 주세요.'),{retry:!['KEY_REQUIRED','KEY_INVALID','FREE_LIMIT','INVALID_CONTEXT'].includes(code)});
function planningText(c){
 const p=c?.planning;if(!p)return '';
 return '화면 상태 참고(사용자의 발화가 아니며 이 정보에만 답하지 마세요): '+JSON.stringify({phase:['place','schedule','complete'].includes(p.phase)?p.phase:'place',place:p.place==='cafe'?'카페':'',date:String(p.date??'').slice(0,40),time:/^(09|1\d|2[0-2]):00$/.test(p.time??'')?p.time:''});
}

export function createGeminiConversation({voice,endpoint,fetcher=fetch,connectLive=connectGeminiLive,mediaDevices=navigator.mediaDevices,
 AudioContextClass=globalThis.AudioContext??globalThis.webkitAudioContext,WorkletClass=globalThis.AudioWorkletNode,
 documentTarget=document,windowTarget=window,now=()=>performance.now()}={}){
 const root=document.createElement('div');root.className='npc-conversation';root.hidden=true;
 const status=document.createElement('span');status.setAttribute('role','status');root.append(status);document.body.append(root);
 const auto=createAutoConversation({now,suspended:documentTarget.hidden}),listeners=[],permissions=new Map();
 let context=null,key=null,state='off',error=null,disposed=false,epoch=0,connection=0,enabled=false,permissionBlocked=false,permissionResume=false,immersive=false;
 let stream=null,audio=null,source=null,capture=null,silent=null,output=null,session=null,controller=null,requestTimer=null,connectTimer=null,lifetimeTimer=null;
 let lease=null,auth=null,resumeHandle=null,credential=null,planned='',pendingPlan='',lastSpeech=0,reconnecting=false,replies=0,requests=0,socketController=null;
 let speechFrames=0,generating=false,dropAudio=false,interruptions=0;
 let room=null,speaker=null,handoffTimer=null,turnReady=false,userSpeaking=false,buffer=[],speakerSessions=new Map();
 const local=['127.0.0.1','localhost','[::1]'].includes(new URL(endpoint).hostname),network=local?{targetAddressSpace:'loopback'}:{};
 const visible=()=>!documentTarget.hidden&&(documentTarget.hasFocus?.()??true);
 const valid=g=>!disposed&&g===epoch&&Boolean(key)&&allowedVoiceContext(context)&&visible()&&!auto.snapshot.paused;
 function message(next,text=''){state=next;status.textContent=text;root.hidden=!key||immersive||next!=='error';}
 function listen(target,type,fn){target.addEventListener(type,fn);listeners.push(()=>target.removeEventListener(type,fn));}
 function endLease(id,token){if(id&&token)fetcher(endpoint+'/api/gemini/end',{method:'POST',headers:{'Content-Type':'application/json','X-Neary-Token':token},body:JSON.stringify({id}),keepalive:true,...network}).catch(()=>{});}
 function stop(){
  auto.stop();epoch++;connection++;enabled=false;reconnecting=false;clearTimeout(handoffTimer);handoffTimer=null;clearTimeout(requestTimer);clearTimeout(connectTimer);clearTimeout(lifetimeTimer);controller?.abort();controller=null;socketController?.abort();socketController=null;
  if(capture){capture.port.onmessage=null;capture.disconnect();capture=null;}source?.disconnect();source=null;silent?.disconnect();silent=null;
  stream?.getTracks().forEach(t=>t.stop());stream=null;
  const old=session;session=null;try{old?.close();}catch{}
  output?.dispose();output=null;audio?.close().catch(()=>{});audio=null;
  endLease(lease,auth);lease=auth=resumeHandle=credential=null;planned=pendingPlan='';speechFrames=0;generating=dropAudio=false;
  room=null;speaker=null;speakerSessions.clear();buffer=[];turnReady=userSpeaking=false;
  voice.setLiveSpeech?.(null,false);voice.setConversation(false);message('off');
 }
 function suspend(){auto.suspend();stop();}
 function fail(reason){
  if(reason.name==='NotAllowedError'||reason.permissionDenied)permissionBlocked=true;
  stop();error=reason.name==='NotAllowedError'?'브라우저 설정에서 마이크 권한을 허용해 주세요.':reason.name==='AbortError'?'Gemini 연결이 지연되어 다시 연결하고 있어요.':reason instanceof TypeError?'Gemini 연결 서비스가 실행 중인지 확인해 주세요.':reason.message||'Gemini 연결을 확인해 주세요.';
  message('error',error);auto.failed(!permissionBlocked&&reason.retry!==false);
 }
 function gesture(event){if(disposed||permissionBlocked||!visible()||event?.isTrusted===false||state==='connecting'||enabled)return;voice.gesture?.();auto.resume();}
 async function permission(name){
  if(permissions.has(name))return permissions.get(name);let p=null;try{p=await windowTarget.navigator?.permissions?.query({name});}catch{}
  if(disposed)return null;permissions.set(name,p);
  if(p?.addEventListener)listen(p,'change',()=>{
   if(p.state==='granted'){permissionBlocked=false;permissionResume=true;if(visible()&&state!=='connecting'&&!enabled){permissionResume=false;gesture();}}
   else if(p.state==='denied'&&key)fail(Object.assign(Error(name==='microphone'?'브라우저 설정에서 마이크 권한을 허용해 주세요.':'이 사이트의 로컬 네트워크 접근 권한을 허용해 주세요.'),{permissionDenied:true}));
  });return p;
 }
 async function request(path,options={}){
  const c=controller=new AbortController();requestTimer=setTimeout(()=>c.abort(),18000);
  try{const r=await fetcher(endpoint+path,{...options,signal:c.signal,cache:'no-store',...network});const d=await r.json();if(!r.ok)throw apiError(d.code);return d;}
  finally{clearTimeout(requestTimer);requestTimer=null;if(controller===c)controller=null;}
 }
 function scheduleRoomTurn(g){
  clearTimeout(handoffTimer);handoffTimer=null;
  if(!room||!turnReady||output?.playing||reconnecting||!valid(g))return;
  handoffTimer=setTimeout(()=>{
   handoffTimer=null;
   if(!valid(g)||!turnReady||output?.playing||reconnecting)return;
   // Give late transcription packets time to arrive and never take the floor
   // while the user is still speaking.
   if(now()-lastSpeech<1100){scheduleRoomTurn(g);return;}
   turnReady=false;const next=room.complete(speaker);
   if(next)void handoff(g,next).catch(reason=>{if(valid(g))fail(reason);});
  },400);
 }
 async function handoff(g,next){
  reconnecting=true;message('listening');
  speakerSessions.set(speaker.id,{credential,handle:resumeHandle});
  connection++;socketController?.abort();const old=session;session=null;try{old?.close();}catch{}
  let saved=speakerSessions.get(next.speaker.id);
  if(!saved||!saved.handle){
   const c=await provisionSpeaker(g,next.speaker.id,Boolean(saved));if(!valid(g))return;
   saved={credential:c,handle:null};
  }
  if(!valid(g))return;
  speaker=next.speaker;credential=saved.credential;resumeHandle=saved.handle;
  await openRoomLive(g,Boolean(resumeHandle));if(!valid(g))return;
  // Seed every speaker with the same bounded room memory, including peers.
  // A handoff never reopens the microphone or plays a second output stream.
  const respond=next.respond&&room.snapshot.serial===next.serial&&!userSpeaking&&now()-lastSpeech>=1100;
  session.sendClientContent({turns:[{role:'user',parts:[{text:room.seed(speaker,respond)}]}],turnComplete:true});
  if(respond)session.sendRealtimeInput({text:'지금은 본인의 발언 차례입니다. 공유 대화의 마지막 말에 자연스럽게 한 가지 의견만 보태고 짧게 마무리하세요.'});
  reconnecting=false;
  for(const data of buffer.splice(0))session.sendRealtimeInput({audio:{data:pcmBase64(data),mimeType:'audio/pcm;rate=16000'}});
 }
 function flushPlan(){
  if(!session||!pendingPlan||output?.playing||now()-lastSpeech<1100)return;
  session.sendClientContent({turns:[{role:'user',parts:[{text:pendingPlan}]}],turnComplete:false});planned=pendingPlan;pendingPlan='';
 }
 async function provisionSpeaker(g,id,renew=false){
  requests++;const c=await request('/api/gemini/speaker',{method:'POST',headers:{'Content-Type':'application/json','X-Neary-Token':auth},body:JSON.stringify({id:lease,speakerId:id,renew})});
  if(!valid(g))return null;
  if(!/^auth_tokens\//.test(c.token??'')||c.speakerId!==id||c.id!==lease||c.model!=='gemini-3.1-flash-live-preview'||c.apiVersion!=='v1alpha')throw apiError('GEMINI_UNAVAILABLE');
  return c;
 }
 async function openRoomLive(g,resume){
  try{await openLive(g,resume);}catch(reason){
   // Some preview-model resumptions fail before setup. Rebuild only that
   // speaker once from shared memory, within the same lease and quota caps.
   if(!room||!resume||reason.retry===false||!valid(g))throw reason;
   const fresh=await provisionSpeaker(g,speaker.id,true);if(!valid(g))return;
   credential=fresh;resumeHandle=null;await openLive(g,false);
  }
 }
 async function openLive(g,resume=false){
  const version=++connection;let connectedReady=false;
  if(room)pendingPlan=planningText(context);
  const config={...credential.config,sessionResumption:resume&&resumeHandle?{handle:resumeHandle}:{}};
  const callbacks={
   onmessage(m){
    if(!valid(g)||version!==connection)return;
    if(m.error){fail(apiError(m.error.code===429?'FREE_LIMIT':'GEMINI_UNAVAILABLE'));return;}
    if(m.sessionResumptionUpdate?.resumable&&m.sessionResumptionUpdate.newHandle)resumeHandle=m.sessionResumptionUpdate.newHandle;
    const content=m.serverContent;
    if(content?.interrupted){interruptions++;turnReady=false;clearTimeout(handoffTimer);room?.interrupt();dropAudio=generating=false;output?.clear();message('listening');}
    if(room&&!dropAudio){if(content?.inputTranscription?.text)room.input(content.inputTranscription.text);if(content?.outputTranscription?.text)room.output(content.outputTranscription.text);}
    try{for(const part of content?.modelTurn?.parts??[]){
     const blob=part.inlineData;if(!blob||dropAudio||content.interrupted)continue;generating=true;
     if(!/^audio\/pcm(?:;rate=24000)?$/.test(blob.mimeType??''))throw Error('Gemini 음성 형식을 확인해 주세요.');
     output?.append(blob.data);
    }}catch(reason){fail(reason);return;}
    if(content?.turnComplete){replies++;turnReady=!dropAudio&&!content.interrupted;generating=dropAudio=false;scheduleRoomTurn(g);}
    if(m.goAway&&enabled&&!reconnecting){
     if(!resumeHandle){fail(Object.assign(Error('Gemini 대화 연결 시간이 끝났어요. 새 대화를 시작해 주세요.'),{retry:false}));return;}
     reconnecting=true;connection++;const old=session;session=null;try{old?.close();}catch{}
     void openRoomLive(g,true).then(()=>{if(!valid(g))return;if(room)session.sendClientContent({turns:[{role:'user',parts:[{text:room.seed(speaker,false)}]}],turnComplete:true});reconnecting=false;for(const data of buffer.splice(0))session.sendRealtimeInput({audio:{data:pcmBase64(data),mimeType:'audio/pcm;rate=16000'}});scheduleRoomTurn(g);}).catch(reason=>{if(valid(g))fail(reason);});
    }
   },
   onerror(){if(connectedReady&&valid(g)&&version===connection)fail(apiError('GEMINI_UNAVAILABLE'));},
   onclose(e){if(connectedReady&&valid(g)&&version===connection){const quota=e?.code===1008||/quota|resource.exhausted|limit/i.test(e?.reason??'');fail(quota?apiError('FREE_LIMIT'):apiError('GEMINI_UNAVAILABLE'));}},
  };
  let timedOut=false;
  socketController?.abort();socketController=new AbortController();
  const pending=connectLive({token:credential.token,apiVersion:credential.apiVersion,model:credential.model,config,callbacks,signal:socketController.signal});
  pending.then(s=>{if(timedOut||!valid(g)||version!==connection)try{s.close();}catch{}},()=>{});
  try{
   const connected=await Promise.race([pending,new Promise((_,reject)=>{connectTimer=setTimeout(()=>{timedOut=true;socketController?.abort();reject(new DOMException('Connection timeout','AbortError'));},18000);})]);
   if(!valid(g)||version!==connection){try{connected.close();}catch{}return;}
   session=connected;connectedReady=true;flushPlan();
  }finally{clearTimeout(connectTimer);connectTimer=null;}
 }
 async function start(){
  if(disposed||!key||!visible()||state==='connecting'||enabled)return;
  stop();auto.starting();const g=epoch;error=null;message('connecting');
  try{
   if(!mediaDevices?.getUserMedia||!AudioContextClass||!WorkletClass)throw Object.assign(Error('최신 Chrome 또는 Safari에서 음성 대화를 이용해 주세요.'),{retry:false});
   if(local){const p=await permission('loopback-network');if(!valid(g))return;if(p?.state==='denied')throw Object.assign(Error('이 사이트의 로컬 네트워크 접근 권한을 허용해 주세요.'),{permissionDenied:true});}
   const health=await request('/api/gemini/health');if(!valid(g))return;
   if(health.service!=='neary-gemini'||health.version!==1||typeof health.token!=='string')throw apiError('GEMINI_UNAVAILABLE');
   if(!health.ready)throw apiError('KEY_REQUIRED');auth=health.token;requests++;
   const c=context;
   const people=c.participants.filter(p=>!p.user);speaker=people[0];room=c.kind==='meeting'&&people.length>1?createRoomConversation(people):null;
   const credentials=await request('/api/gemini/token',{method:'POST',headers:{'Content-Type':'application/json','X-Neary-Token':auth},body:JSON.stringify({context:{kind:c.kind,id:c.id,active:true,activity:c.activity,participants:(room?people:[speaker]).map(p=>({id:p.id,name:p.name,gender:p.gender}))}})});
   if(!valid(g)){endLease(credentials.id,health.token);return;}
   if(!/^auth_tokens\//.test(credentials.token??'')||credentials.model!=='gemini-3.1-flash-live-preview'||credentials.apiVersion!=='v1alpha')throw apiError('GEMINI_UNAVAILABLE');
   credential=credentials;lease=credentials.id;
   const p=await permission('microphone');if(!valid(g))return;if(p?.state==='denied')throw Object.assign(Error('브라우저 설정에서 마이크 권한을 허용해 주세요.'),{permissionDenied:true});
   const mic=await mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true,autoGainControl:true,channelCount:1},video:false});
   if(!valid(g)){mic.getTracks().forEach(t=>t.stop());return;}stream=mic;audio=new AudioContextClass({latencyHint:'interactive'});await audio.resume();if(!valid(g))return;
   output=createPcmOutput(audio,{onPlaying(){if(valid(g)){voice.setLiveSpeech?.(speaker,true);message('speaking');}},onIdle(){voice.setLiveSpeech?.(null,false);if(valid(g)&&enabled){message('listening');scheduleRoomTurn(g);}}});
   if(!voice.setConversation(true))throw Error('대화가 종료되었어요.');
   pendingPlan=planningText(context);await openLive(g);if(!valid(g))return;
   if(room)session.sendClientContent({turns:[{role:'user',parts:[{text:room.seed(speaker,false)}]}],turnComplete:true});
   await audio.audioWorklet.addModule(new URL('./npc-gemini-capture.worklet.js',import.meta.url));if(!valid(g))return;
   source=audio.createMediaStreamSource(stream);capture=new WorkletClass(audio,'neary-gemini-capture');silent=audio.createGain();silent.gain.value=0;source.connect(capture);capture.connect(silent);silent.connect(audio.destination);
   capture.port.onmessage=({data})=>{
    if(!valid(g)||!enabled||!(data instanceof ArrayBuffer))return;
    const a=new Int16Array(data);let energy=0;for(const n of a)energy+=(n/32768)**2;
    if(Math.sqrt(energy/a.length)>.018){
     lastSpeech=now();speechFrames++;
     if(speechFrames>=4&&!userSpeaking){userSpeaking=true;clearTimeout(handoffTimer);turnReady=false;room?.beginUser();}
     // Also clear buffered speech after a confirmed local interruption. Google
     // may already have completed generation while its audio is still playing.
     if(speechFrames>=4&&output?.playing){dropAudio=generating;room?.interrupt();interruptions++;output.clear();}
     if(!output?.playing)message('recording');
    }else{speechFrames=0;if(now()-lastSpeech>750){userSpeaking=false;if(state==='recording')message('listening');}}
    if(!session){if(reconnecting){buffer.push(data);if(buffer.length>50)buffer.shift();}return;}
    try{session.sendRealtimeInput({audio:{data:pcmBase64(data),mimeType:'audio/pcm;rate=16000'}});}catch(reason){fail(reason);}
   };
   enabled=true;permissionResume=false;message('listening');
   lifetimeTimer=setTimeout(()=>{if(valid(g))fail(Object.assign(Error('Gemini 대화 연결 시간이 끝났어요. 새 대화를 시작해 주세요.'),{retry:false}));},Math.max(1,Math.min(20*60000,credentials.expiresAt-Date.now())));
  }catch(reason){if(valid(g))fail(reason);}
 }
 listen(documentTarget,'visibilitychange',()=>{if(documentTarget.hidden)suspend();});listen(documentTarget,'freeze',suspend);
 for(const type of ['blur','beforeunload','pagehide'])listen(windowTarget,type,suspend);
 listen(windowTarget,'focus',()=>{if(permissionResume&&visible()){permissionResume=false;gesture();}});
 return {
  update(next,inXR=false){
   if(disposed)return;const nextKey=allowedVoiceContext(next)?`${next.kind}:${next.id}`:null;
   const roster=c=>c?.participants?.filter(p=>!p.user).map(p=>p.id).sort().join('\0');
   const changedRoom=nextKey===key&&next?.kind==='meeting'&&roster(next)!==roster(context);
   if(nextKey!==key||changedRoom){stop();key=nextKey;context=next;if(changedRoom&&!auto.snapshot.paused)auto.resume();if(!permissionBlocked)error=null;}else context=next;
   immersive=inXR;auto.context(nextKey);root.hidden=!nextKey||immersive||state!=='error';
   if(permissionBlocked&&nextKey&&state!=='error')message('error',error||'브라우저 설정에서 마이크 권한을 허용해 주세요.');
   if(enabled&&voice.snapshot.lifecycle.blocked)suspend();
   if(enabled){const text=planningText(context);if(text&&text!==planned)pendingPlan=text;try{flushPlan();}catch(reason){fail(reason);}}
   if(!permissionBlocked&&auto.shouldStart&&visible()&&state!=='connecting'&&!enabled)void start();
  },
  stop,gesture,
  get snapshot(){return {provider:'gemini',model:'gemini-3.1-flash-live-preview',context:key,state,enabled,error,automatic:true,permissionBlocked,...auto.snapshot,requests,replies,interruptions,room:room?{...room.snapshot,speakerId:speaker?.id,handoff:reconnecting}:null,microphoneActive:Boolean(stream?.getTracks().some(t=>t.readyState==='live')),streamingSupported:true,replyPending:false,localOnly:false,subtitles:false,queuedAudio:output?.queued??0};},
  dispose(){if(disposed)return;stop();disposed=true;auto.dispose();listeners.forEach(remove=>remove());root.remove();},
 };
}
