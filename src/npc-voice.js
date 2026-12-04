import {createNpcVoiceAssignments,createNpcSpeechCues,allowedVoiceContext} from './npc-voice-state.js';

// One local output channel, no microphone, speechSynthesis or remote TTS calls.
// Model weights/inference never share the VR rendering thread.
export function createNpcVoiceSystem({baseUrl,storage=null,fetcher=fetch,audioFactory=()=>new Audio(),onCaption=()=>{},isHidden=()=>document.hidden,random=Math.random}={}){
 let catalog=null,assignments=null,catalogPromise=null,context=null,contextKey=null,generation=0,playing=null,queue=[],pendingRetry=null,playRetryAt=0,disposed=false,retryAt=0,clock=0,status='idle',failure=null,loadController=null;
 const cues=createNpcSpeechCues(),audio=audioFactory();audio.preload='none';audio.volume=.8;
 const history=[];let started=0,stopped=0;
 function current(){return !disposed&&!isHidden()&&allowedVoiceContext(context);}
 function cancel(){
  generation++;queue=[];playing=null;pendingRetry=null;onCaption(null);audio.pause();audio.removeAttribute('src');audio.load();stopped++;status=disposed?'disposed':'idle';
 }
 function loadCatalog(){
  if(catalogPromise||clock<retryAt)return catalogPromise;
  const controller=loadController=new AbortController(),timer=setTimeout(()=>controller.abort(),10000);
  catalogPromise=fetcher(new URL('audio/npcs/catalog.json',baseUrl),{signal:controller.signal,cache:'no-cache'}).then(r=>{if(!r.ok)throw Error('음성 목록을 불러오지 못했어요.');return r.json();}).then(data=>{
   if(disposed)return;
   if(data.version!==1||data.privateSpeechMode!=='normal-conversation'||!Array.isArray(data.voices)||!data.voices.length||!data.lines)throw Error('사용 가능한 음성 파일이 없어요.');
   catalog=data;assignments=createNpcVoiceAssignments(catalog.voices,{storage,random});failure=null;
  }).catch(e=>{if(!disposed){failure=e.name==='AbortError'?'음성 로딩 시간 초과':e.message;status='unavailable';retryAt=clock+15000;}catalogPromise=null;}).finally(()=>{clearTimeout(timer);if(loadController===controller)loadController=null;});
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
  if(cue.line==='fishing-bite'&&playing){audio.pause();onCaption(null);playing=null;audio.removeAttribute('src');audio.load();}
  queue=[...queue.filter(q=>q.line.endsWith('-hello')).slice(-1),item].slice(-2);pump();
 }
 function pump(){
  if(!current()||playing)return;
  let next;while(queue.length){const q=queue.shift();if(q.generation===generation&&q.expires>=clock){next=q;break;}}
  if(!next)return;playing=next;status='loading';const token=generation;
  audio.src=next.url;
  Promise.resolve(audio.play()).catch(e=>{if(token!==generation||playing!==next)return;failure=e.name==='NotAllowedError'?'브라우저의 음성 재생이 차단됐어요.':'음성을 재생하지 못했어요.';status='unavailable';pendingRetry=next;playRetryAt=clock+(e.name==='NotAllowedError'?0:5000);playing=null;onCaption(null);queue=[];});
 }
 const onPlaying=()=>{
  if(!playing)return;
  if(audio.currentSrc&&audio.currentSrc!==playing.url)return;
  if(!current()||playing.generation!==generation||playing.expires<clock){cancel();return;}
  if(status==='playing')return;
  started++;status='playing';failure=null;
  const caption={npcId:playing.speaker.id,name:playing.speaker.name??'NPC',text:playing.text,line:playing.line,voiceId:playing.voiceId,kind:context.kind,contextId:context.id};
  onCaption(caption);history.push(caption);if(history.length>30)history.shift();
 };
 const onEnded=()=>{if(!playing||audio.ended===false||audio.currentSrc&&audio.currentSrc!==playing.url)return;playing=null;status='idle';onCaption(null);pump();};
 const onError=()=>{if(!playing||audio.error===null||audio.currentSrc&&audio.currentSrc!==playing.url)return;playing=null;queue=[];pendingRetry=null;playRetryAt=clock+5000;status='unavailable';failure='음성 파일을 재생하지 못했어요.';onCaption(null);};
 audio.addEventListener('playing',onPlaying);audio.addEventListener('ended',onEnded);audio.addEventListener('error',onError);
 function gesture(){if(disposed||!current()||playing||clock<playRetryAt)return;if(status==='unavailable'){failure=null;status='idle';if(pendingRetry&&pendingRetry.generation===generation&&pendingRetry.expires>=clock){queue=[pendingRetry];pendingRetry=null;pump();}else if(catalog)cues.update(null);}}
 return {
  update(next,delta=0){
   if(disposed)return;clock+=Math.max(0,Math.min(delta,1000));
   const valid=!isHidden()&&allowedVoiceContext(next),key=valid?`${next.kind}:${next.id}`:null;
   if(key!==contextKey){cancel();contextKey=key;context=valid?next:null;cues.update(null);}else context=valid?next:null;
   if(!valid)return;
   if(!catalog){loadCatalog();return;}
   if(playing?.line==='fishing-bite'&&context.progress?.phase!=='bite')cancel();
   const fresh=cues.update(context,delta);
   for(const cue of fresh)enqueue(cue);
   if(playing&&status==='loading'&&playing.expires<clock)cancel();else pump();
  },
  suspend(){context=contextKey=null;cues.update(null);cancel();},
  gesture,
  get snapshot(){return {status,failure,context:contextKey,playing:playing?{npcId:playing.speaker.id,voiceId:playing.voiceId,line:playing.line}:null,queued:queue.length,started,stopped,history:[...history],assignments:assignments?.snapshot??null,modelLoadedInBrowser:false,privateOutput:true,privateSpeechMode:'normal-conversation'};},
  dispose(){if(disposed)return;disposed=true;loadController?.abort();cancel();audio.removeEventListener('playing',onPlaying);audio.removeEventListener('ended',onEnded);audio.removeEventListener('error',onError);},
 };
}
