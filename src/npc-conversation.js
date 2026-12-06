import {allowedVoiceContext} from './npc-voice-state.js';
import * as THREE from 'three';
import {placeCenteredPanel} from './centered-panel.js';
import './npc-conversation.css';
import {CALL_ICONS,callIconMarkup,loadCallIcons,paintCallIcon} from './call-icons.js';
import {planningQuery,readNpcReply,SPEECH_END_SILENCE_MS} from './npc-conversation-protocol.js';

export function localConversationEndpoint(value,origin){
 const url=new URL(value||'http://127.0.0.1:8787',origin);
 if(!['127.0.0.1','localhost','[::1]'].includes(url.hostname)||!['http:','https:'].includes(url.protocol)||url.username||url.password)throw Error('로컬 AI 주소를 확인해 주세요.');
 return url.origin;
}
// Capture happens only after an explicit mic click inside an accepted conversation.
// No browser/cloud speech-recognition service receives the microphone recording.
export function createNpcConversation({voice,endpoint,scene=null,getViewer=()=>null,onFocus=()=>{},fetcher=fetch,mediaDevices=navigator.mediaDevices,
 AudioContextClass=globalThis.AudioContext??globalThis.webkitAudioContext,RecorderClass=globalThis.MediaRecorder,
 documentTarget=document,windowTarget=window,now=()=>performance.now()}={}){
 const root=document.createElement('div');root.className='npc-conversation';root.hidden=true;
 const button=document.createElement('button');button.type='button';button.dataset.npcMicrophone='';button.setAttribute('aria-pressed','false');
 const status=document.createElement('span');status.className='npc-conversation-status';status.id='npc-conversation-status';status.setAttribute('role','status');button.setAttribute('aria-describedby',status.id);
 root.append(button,status);document.body.append(root);
 const surface=scene?document.createElement('canvas'):null;let texture=null,panel=null;
 if(surface){surface.width=240;surface.height=208;texture=new THREE.CanvasTexture(surface);texture.colorSpace=THREE.SRGBColorSpace;panel=new THREE.Mesh(new THREE.PlaneGeometry(.30,.26),new THREE.MeshBasicMaterial({map:texture,transparent:true,depthTest:false,depthWrite:false,toneMapped:false}));panel.name='NPC_microphone_control';panel.visible=false;panel.renderOrder=1003;scene.add(panel);}
 let context=null,key=null,epoch=0,disposed=false,enabled=false,stream=null,audioContext=null,source=null,analyser=null,recorder=null;
 let token=null,sessionId=null,controller=null,timer=null,requestTimeout=null,state='off',error=null,busy=false,chunks=[],samples=null;
 let speechAt=0,lastSpeech=0,listeningSince=0,requests=0,replies=0;
 let replyPending=false,streamingSupported=false,lastTimings=null;
 const listeners=[];
 let iconImages=null;
 function paint(){if(surface){const c=surface.getContext('2d');c.setTransform(2,0,0,2,0,0);c.clearRect(0,0,120,104);c.fillStyle='rgba(23,24,26,.6)';c.beginPath();c.roundRect(0,0,120,104,12);c.fill();paintCallIcon(c,enabled?'off':'on',iconImages);texture.needsUpdate=true;}}
 function message(next,text=''){
  state=next;status.textContent=text;const action=enabled?'off':'on',label=enabled?'마이크 끄기':'마이크 켜기';
  if(button.dataset.iconAction!==action){button.innerHTML=callIconMarkup(action);button.dataset.iconAction=action;button.dataset.figmaNode=CALL_ICONS[action].node;}
  const controlLabel=next==='connecting'?'마이크 연결 취소':label;
  root.dataset.state=next;button.dataset.state=next;button.setAttribute('aria-busy',String(next==='connecting'));
  button.setAttribute('aria-label',controlLabel);button.title=controlLabel+(text?' · '+text:'');button.setAttribute('aria-pressed',String(enabled));button.disabled=false;paint();
 }
 void loadCallIcons().then(loaded=>{if(!disposed){iconImages=loaded;paint();}}).catch(()=>{});message('off');
 function valid(generation){return !disposed&&generation===epoch&&key&&allowedVoiceContext(context)&&!documentTarget.hidden;}
 function listen(target,type,handler){target.addEventListener(type,handler);listeners.push(()=>target.removeEventListener(type,handler));}
 function endSession(id,auth){if(id&&auth)fetcher(endpoint+'/api/npc/end/'+encodeURIComponent(id),{method:'POST',headers:{'X-Neary-Token':auth,'Content-Type':'application/json'},body:'{}',keepalive:true,targetAddressSpace:'loopback'}).catch(()=>{});}
 function stop(){
  const wasLive=enabled||Boolean(sessionId);
  epoch++;enabled=false;busy=false;replyPending=false;clearInterval(timer);timer=null;clearTimeout(requestTimeout);requestTimeout=null;controller?.abort();controller=null;
  if(recorder){recorder.ondataavailable=recorder.onstop=recorder.onerror=null;if(recorder.state!=='inactive')try{recorder.stop();}catch{}recorder=null;}
  chunks=[];stream?.getTracks().forEach(t=>t.stop());stream=null;source?.disconnect();source=null;analyser?.disconnect();analyser=null;
  audioContext?.close().catch(()=>{});audioContext=null;samples=null;
  endSession(sessionId,token);sessionId=token=null;if(wasLive)voice.setConversation(false);message('off');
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
  }catch(reason){if(valid(generation)){stop();error=reason.name==='AbortError'?'응답 시간이 초과됐어요. 다시 켜 주세요.':reason.message;message('error',error);}}
 }
 function beginRecording(generation){
  const mime=['audio/webm;codecs=opus','audio/mp4','audio/webm'].find(type=>RecorderClass.isTypeSupported(type));
  recorder=new RecorderClass(stream,mime?{mimeType:mime}:{});chunks=[];speechAt=lastSpeech=now();
  recorder.ondataavailable=e=>{if(valid(generation)&&e.data.size)chunks.push(e.data);};
  recorder.onerror=()=>{if(valid(generation)){stop();message('error','마이크 녹음을 다시 켜 주세요.');}};
  recorder.onstop=()=>{const recorded=new Blob(chunks,{type:recorder.mimeType});chunks=[];recorder=null;if(valid(generation))sendRecording(generation,recorded);};
  recorder.start();message('recording','듣는 중');
 }
 function tick(generation){
  if(!valid(generation)||!enabled){stop();return;}
  if(state==='speaking'){
   if(!replyPending&&['idle','unavailable','paused'].includes(voice.snapshot.status)){busy=false;message('listening','말씀하세요');listeningSince=now()+350;}
   return;
  }
  if(busy||now()<listeningSince)return;
  analyser.getFloatTimeDomainData(samples);let energy=0;for(const sample of samples)energy+=sample*sample;
  const speaking=Math.sqrt(energy/samples.length)>.018,t=now();
  if(speaking){lastSpeech=t;if(!recorder)try{beginRecording(generation);}catch{stop();message('error','이 브라우저에서는 녹음을 시작할 수 없어요.');}}
  if(recorder?.state==='recording'&&((t-lastSpeech>SPEECH_END_SILENCE_MS&&t-speechAt>350)||t-speechAt>11500)){busy=true;recorder.stop();}
 }
 async function start(){
  if(disposed||!key||documentTarget.hidden)return;
  stop();const generation=epoch;error=null;message('connecting','마이크 연결 중… 다시 누르면 취소돼요.');
  try{
   if(!mediaDevices?.getUserMedia||!AudioContextClass||!RecorderClass)throw Error('Chrome 또는 Safari에서 마이크를 사용해 주세요.');
   // The public HTTPS site stays open. Chrome asks permission to reach the
   // companion on this computer; never work around denied browser settings.
   let networkPermission;
   try{networkPermission=await windowTarget.navigator?.permissions?.query({name:'loopback-network'});}catch{/* older browsers do not expose this permission */}
   if(!valid(generation))return;
   if(networkPermission?.state==='denied')throw Error('이 사이트의 로컬 네트워크 접근 권한을 허용해 주세요.');
   const health=await request('/api/npc/health',{},30000);if(!valid(generation))return;
   if(health.service!=='neary-local-npc'||health.version!==1||!health.token)throw Error('로컬 AI 실행 주소를 확인해 주세요.');
   if(!health.ready)throw Error(health.error?'로컬 AI 실행기의 모델 설정을 확인해 주세요.':'AI 모델 준비 중이에요. 잠시 후 다시 켜 주세요.');
   streamingSupported=health.streaming===true;
   token=health.token;const speaker=context.participants.find(p=>!p.user),voiceId=voice.voiceFor(speaker);
   if(!voiceId)throw Error('NPC 목소리를 준비 중이에요. 잠시 후 다시 켜 주세요.');
   const session=await request('/api/npc/start',{method:'POST',headers:{'Content-Type':'application/json','X-Neary-Token':token},body:JSON.stringify({voiceId,name:speaker.name,activity:context.activity??'whisper'})});
   if(!valid(generation)){endSession(session.sessionId,health.token);return;}sessionId=session.sessionId;
   const mic=await mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true,autoGainControl:true},video:false});
   if(!valid(generation)){mic.getTracks().forEach(track=>track.stop());return;}
   stream=mic;audioContext=new AudioContextClass();await audioContext.resume();
   if(!valid(generation))return;
   source=audioContext.createMediaStreamSource(stream);analyser=audioContext.createAnalyser();analyser.fftSize=2048;source.connect(analyser);samples=new Float32Array(analyser.fftSize);
   // The analyser is never connected to destination: no local microphone echo.
   if(!voice.setConversation(true))throw Error('대화가 종료되었어요.');
   enabled=true;listeningSince=now()+350;timer=setInterval(()=>tick(generation),50);message('listening','말씀하세요');
  }catch(reason){if(valid(generation)){stop();error=reason.name==='NotAllowedError'?'마이크 권한을 허용한 뒤 다시 눌러 주세요.':reason.name==='AbortError'?'연결 시간이 초과됐어요. 다시 눌러 주세요.':reason instanceof TypeError?'AI 실행기에 연결할 수 없어요. 실행 상태와 사이트 권한을 확인해 주세요.':reason.message||'AI 실행기 연결을 확인해 주세요.';message('error',error);}}
 }
 button.addEventListener('click',()=>{enabled||state==='connecting'?stop():start();onFocus();});
 root.addEventListener('pointerdown',event=>event.stopPropagation());root.addEventListener('keydown',event=>{if(['Space','Enter'].includes(event.code))event.stopPropagation();});
 listen(documentTarget,'visibilitychange',()=>{if(documentTarget.hidden)stop();});listen(documentTarget,'freeze',stop);
 listen(windowTarget,'blur',stop);listen(windowTarget,'beforeunload',stop);listen(windowTarget,'pagehide',stop);
 return {
  update(next,immersive=false){
   const nextKey=allowedVoiceContext(next)?`${next.kind}:${next.id}`:null;
   if(nextKey!==key){stop();key=nextKey;context=next;error=null;}else context=next;
   root.hidden=!nextKey||immersive;if(panel){panel.visible=Boolean(nextKey&&immersive);if(panel.visible)placeCenteredPanel(panel,getViewer(),1.35,-.6);}
   if(enabled&&voice.snapshot.lifecycle.blocked)stop();
  },
  stop,
  toggle(){const result=enabled||state==='connecting'?stop():start();onFocus();return result;},
  activateRay(ray){if(!panel?.visible||!ray.intersectObject(panel).length)return false;enabled||state==='connecting'?stop():start();return true;},
  get snapshot(){return {context:key,state,enabled,error,requests,replies,streamingSupported,replyPending,lastTimings,microphoneActive:Boolean(stream?.getTracks().some(t=>t.readyState==='live')),localOnly:true,subtitles:false};},
  dispose(){if(disposed)return;stop();disposed=true;listeners.forEach(remove=>remove());root.remove();if(panel){panel.removeFromParent();panel.geometry.dispose();panel.material.dispose();texture.dispose();}},
 };
}
