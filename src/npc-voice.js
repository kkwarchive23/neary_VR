import {createNpcVoiceAssignments,createNpcSpeechCues,allowedVoiceContext} from './npc-voice-state.js';

// One local output channel for authored cues and optional local-AI replies.
// Model weights/inference never share the VR rendering thread.
export function createNpcVoiceSystem({baseUrl,storage=null,fetcher=fetch,audioFactory=()=>new Audio(),onCaption=()=>{},isHidden=()=>document.hidden,random=Math.random,lifecycleDocument=globalThis.document,lifecycleWindow=globalThis.window,authoredCues=true}={}){
 let catalog=null,assignments=null,catalogPromise=null,context=null,contextKey=null,generation=0,playing=null,queue=[],pendingRetry=null,playRetryAt=0,disposed=false,retryAt=0,clock=0,status='idle',failure=null,loadController=null;
 const cues=createNpcSpeechCues(),audio=audioFactory();audio.preload='none';audio.volume=.8;
 const history=[];let started=0,stopped=0,blocked=isHidden(),blockedReason=blocked?'hidden':null,loadGeneration=0,loadTimer=null;
 let liveConversation=false,replyStream=null,liveSpeaker=null;const replyUrls=new Set();
 const listeners=[];
 function current(){return !disposed&&!blocked&&!isHidden()&&allowedVoiceContext(context);}
 function silence(){audio.muted=true;audio.pause();audio.removeAttribute('src');audio.load();for(const url of replyUrls)URL.revokeObjectURL(url);replyUrls.clear();}
 function cancel(){
  generation++;queue=[];playing=null;replyStream=null;liveSpeaker=null;pendingRetry=null;silence();stopped++;status=disposed?'disposed':'idle';onCaption(null);
 }
 function abortLoading(){
  loadGeneration++;clearTimeout(loadTimer);loadTimer=null;loadController?.abort();loadController=null;catalogPromise=null;
 }
 function suspend(){liveConversation=false;context=contextKey=null;cues.update(null);cancel();}
 function block(reason){blocked=true;blockedReason=reason;abortLoading();suspend();}
 function listen(target,type,handler){if(target?.addEventListener){target.addEventListener(type,handler);listeners.push(()=>target.removeEventListener(type,handler));}}
 function dispose(){
  if(disposed)return;disposed=true;blocked=true;blockedReason='disposed';abortLoading();suspend();
  for(const remove of listeners.splice(0))remove();
  audio.removeEventListener('pause',onPause);audio.removeEventListener('play',onPlay);audio.removeEventListener('playing',onPlaying);audio.removeEventListener('ended',onEnded);audio.removeEventListener('error',onError);
 }
 function loadCatalog(){
  if(catalogPromise||clock<retryAt||blocked||disposed)return catalogPromise;
  const token=++loadGeneration,controller=loadController=new AbortController();
  const timer=loadTimer=setTimeout(()=>controller.abort(),10000);
  catalogPromise=fetcher(new URL('audio/npcs/catalog.json',baseUrl),{signal:controller.signal,cache:'no-cache'}).then(r=>{if(!r.ok)throw Error('음성 목록을 불러오지 못했어요.');return r.json();}).then(data=>{
   if(disposed||blocked||token!==loadGeneration)return;
   if(data.version!==1||data.privateSpeechMode!=='normal-conversation'||!Array.isArray(data.voices)||!data.voices.length||!data.lines)throw Error('사용 가능한 음성 파일이 없어요.');
   catalog=data;assignments=createNpcVoiceAssignments(catalog.voices,{storage,random});failure=null;
  }).catch(e=>{if(!disposed&&!blocked&&token===loadGeneration){failure=e.name==='AbortError'?'음성 로딩 시간 초과':e.message;status='unavailable';retryAt=clock+15000;}}).finally(()=>{clearTimeout(timer);if(token===loadGeneration){loadController=null;loadTimer=null;catalogPromise=null;}});
  return catalogPromise;
 }
 function clipUrl(file,hash){
  if(typeof file!=='string'||!/^audio\/npcs\/[a-z0-9-]+\/[a-z0-9-]+\.m4a$/.test(file))return null;
  const result=new URL(file,baseUrl);if(typeof hash==='string'&&/^[a-f0-9]{64}$/.test(hash))result.searchParams.set('v',hash.slice(0,16));return result.origin===new URL(baseUrl).origin?result.href:null;
 }
 function enqueue(cue){
  const meta=catalog?.lines[cue.line],voice=assignments?.assign(cue.speaker),clip=voice?.clips?.[cue.line];
  if(!voice||!meta||!clip||meta.mode!=='normal'){status='unavailable';failure='일반 대화 음성을 불러올 수 없어요.';return;}
  const url=clipUrl(clip.file,clip.sha256);if(!url)return;
  const item={...cue,voiceId:voice.id,text:meta.text,url,expires:clock+(cue.line==='fishing-bite'?1800:6500),generation};
  // Timely bite cues preempt slow dialogue; other progress replaces pending chatter.
  if(cue.line==='fishing-bite'&&playing){silence();onCaption(null);playing=null;}
  queue=[...queue.filter(q=>q.line.endsWith('-hello')).slice(-1),item].slice(-2);pump();
 }
 function pump(){
  if(!current()||playing)return;
  let next;while(queue.length){const q=queue.shift();if(q.generation===generation&&q.expires>=clock){next=q;break;}}
  if(!next)return;playing=next;status='loading';const token=generation;
  audio.src=next.url;audio.muted=false;
  Promise.resolve(audio.play()).then(()=>{if(!current()||!playing||playing.generation!==generation)silence();}).catch(e=>{if(token!==generation||playing!==next)return;failure=e.name==='NotAllowedError'?'브라우저의 음성 재생이 차단됐어요.':'음성을 재생하지 못했어요.';status='unavailable';pendingRetry=next;playRetryAt=clock+(e.name==='NotAllowedError'?0:5000);playing=null;onCaption(null);queue=[];});
 }
 const onPlay=()=>{if(!current()||!playing||playing.generation!==generation)silence();};
 const onPlaying=()=>{
  if(!current()||!playing){silence();return;}
  if(audio.currentSrc&&audio.currentSrc!==playing.url)return;
  if(!current()||playing.generation!==generation||playing.expires<clock){cancel();return;}
  audio.muted=false;audio.volume=.8;
  if(status==='playing')return;
  started++;status='playing';failure=null;
  if(playing.replySequence>0)return;
  const caption={npcId:playing.speaker.id,name:playing.speaker.name??'NPC',text:playing.text,line:playing.line,voiceId:playing.voiceId,kind:context.kind,contextId:context.id};
  onCaption(caption);history.push(caption);if(history.length>30)history.shift();
 };
 const onEnded=()=>{if(!playing||audio.ended===false||audio.currentSrc&&audio.currentSrc!==playing.url)return;const url=playing.url;playing=null;status='idle';if(replyUrls.delete(url))URL.revokeObjectURL(url);onCaption(null);pump();};
 const onPause=()=>{if(playing&&audio.paused&&status==='playing'){status='paused';onCaption(null);}};
 const onError=()=>{if(!playing||audio.error===null||audio.currentSrc&&audio.currentSrc!==playing.url)return;playing=null;queue=[];pendingRetry=null;silence();playRetryAt=clock+5000;status='unavailable';failure='음성 파일을 재생하지 못했어요.';onCaption(null);};
 audio.addEventListener('pause',onPause);audio.addEventListener('play',onPlay);audio.addEventListener('playing',onPlaying);audio.addEventListener('ended',onEnded);audio.addEventListener('error',onError);
 function gesture(){if(disposed||isHidden())return;blocked=false;blockedReason=null;if(!current())return;if(playing){audio.muted=false;audio.volume=.8;if(audio.paused&&status==='paused'){status='loading';const token=generation;Promise.resolve(audio.play()).then(()=>{if(!current()||!playing||playing.generation!==generation)silence();}).catch(()=>{if(token===generation&&playing){status='paused';onCaption(null);}});}return;}if(clock<playRetryAt)return;if(status==='unavailable'){failure=null;status='idle';if(pendingRetry&&pendingRetry.generation===generation&&pendingRetry.expires>=clock){queue=[pendingRetry];pendingRetry=null;pump();}else if(catalog)cues.update(null);}}
 listen(lifecycleDocument,'visibilitychange',()=>{if(isHidden())block('hidden');});
 listen(lifecycleDocument,'freeze',()=>block('frozen'));
 listen(lifecycleWindow,'blur',()=>block('blur'));
 listen(lifecycleWindow,'beforeunload',()=>block('leaving'));
 listen(lifecycleWindow,'pagehide',event=>{if(event.persisted)block('pagehide');else dispose();});
 listen(lifecycleWindow,'pageshow',event=>{if(event.persisted)block('restored');});
 function beginReply({speaker,text,contextId}){
  if(!current()||!liveConversation||contextId!==contextKey||!speaker||!context.participants.some(p=>p.id===speaker.id&&!p.user))return false;
  cancel();replyStream={speaker,text:String(text??'').slice(0,180),contextId,generation,sequence:0};return true;
 }
 function appendReply(blob){
  if(!current()||!liveConversation||!replyStream||replyStream.generation!==generation||replyStream.contextId!==contextKey||!(blob instanceof Blob)||!blob.type.startsWith('audio/')||blob.size>2000000||replyStream.sequence>=64)return false;
  const s=replyStream,url=URL.createObjectURL(blob);replyUrls.add(url);
  queue.push({id:s.contextId+':reply:'+s.sequence,line:'conversation-reply',speaker:s.speaker,voiceId:assignments?.assign(s.speaker)?.id,text:s.text,replySequence:s.sequence++,url,expires:clock+120000,generation});pump();return true;
 }
 return {
  update(next,delta=0){
   if(disposed)return;clock+=Math.max(0,Math.min(delta,1000));
   const valid=!blocked&&!isHidden()&&allowedVoiceContext(next),key=valid?`${next.kind}:${next.id}`:null;
   if(key!==contextKey){liveConversation=false;cancel();contextKey=key;context=valid?next:null;cues.update(null);}else context=valid?next:null;
   if(!valid)return;
   if(!authoredCues)return;
   if(!catalog){loadCatalog();return;}
   if(liveConversation){pump();return;}
   if(playing?.line==='fishing-bite'&&context.progress?.phase!=='bite')cancel();
   const fresh=cues.update(context,delta);
   for(const cue of fresh)enqueue(cue);
   if(playing&&status==='loading'&&playing.expires<clock)cancel();else pump();
  },
  suspend,
  voiceFor(speaker){return current()?assignments?.assign(speaker)?.id??null:null;},
  setConversation(active){if(active&&!current())return false;cancel();liveConversation=Boolean(active);return true;},
  setLiveSpeech(speaker,active){liveSpeaker=active&&current()&&liveConversation&&context.participants.some(p=>p.id===speaker?.id&&!p.user)?speaker:null;},
  beginReply,appendReply,
  finishReply(){replyStream=null;},
  speakReply({blob,speaker,text,contextId}){
   if(!(blob instanceof Blob)||!blob.type.startsWith('audio/')||blob.size>2000000)return false;
   if(!beginReply({speaker,text,contextId}))return false;const accepted=appendReply(blob);replyStream=null;return accepted;
  },
  gesture,
  get snapshot(){return {output:{volume:audio.volume,muted:audio.muted,paused:audio.paused,currentTime:audio.currentTime??0,readyState:audio.readyState??0,error:audio.error?.code??null},lifecycle:{blocked,reason:blockedReason,disposed,muted:audio.muted,paused:audio.paused},status:liveSpeaker?'playing':status,failure,context:contextKey,playing:liveSpeaker?{npcId:liveSpeaker.id,line:'gemini-live'}:playing?{npcId:playing.speaker.id,voiceId:playing.voiceId,line:playing.line}:null,queued:queue.length,started,stopped,history:[...history],assignments:assignments?.snapshot??null,modelLoadedInBrowser:false,privateOutput:true,privateSpeechMode:'normal-conversation'};},
  dispose,
 };
}
