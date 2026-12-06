import {acceptMeetupConsent} from './helpers/meetup-consent.mjs';
// Actual Gemini service and actual VR UI. Injected WAV, never physical mic.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {connect} from './helpers/central-browser.mjs';
import {finishEntryPreview} from './helpers/entry-flow.mjs';
const wav=(await readFile(process.argv[2]??'/private/tmp/neary-user-question.wav')).toString('base64');
const host=await connect(),{targetId}=await host.send('Target.createTarget',{url:'about:blank'}),b=await connect(targetId),{send,evaluate,until,pause}=b;
const clickAt=async([x,y])=>{for(const type of ['mousePressed','mouseReleased'])await send('Input.dispatchMouseEvent',{type,x,y,button:'left',clickCount:1});};
const click=async selector=>{await until(`(()=>{const e=document.querySelector(${JSON.stringify(selector)});return Boolean(e&&!e.disabled&&e.getBoundingClientRect().width&&!e.closest('[hidden]'));})()`,selector);await pause(350);await clickAt(await evaluate(`(()=>{const r=document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2];})()`));};
const key=async code=>{for(const type of ['keyDown','keyUp'])await send('Input.dispatchKeyEvent',{type,code,key:code});};
try{
 await send('Page.addScriptToEvaluateOnNewDocument',{source:`(()=>{
  if(!navigator.mediaDevices)return;
  const Native=window.AudioContext;window.__audioContexts=[];window.__micTracks=[];window.__micCalls=0;window.__htmlAudioCalls=0;
  window.AudioContext=class extends Native{constructor(...args){super(...args);__audioContexts.push(this);}};
  const original=HTMLMediaElement.prototype.play;HTMLMediaElement.prototype.play=function(...args){__htmlAudioCalls++;return original.apply(this,args);};
  Object.defineProperty(navigator.mediaDevices,'getUserMedia',{value:async()=>{
   __micCalls++;const ctx=new AudioContext();ctx.__fixture=true;await ctx.resume();
   const bytes=Uint8Array.from(atob('${wav}'),c=>c.charCodeAt(0)),buffer=await ctx.decodeAudioData(bytes.buffer),destination=ctx.createMediaStreamDestination();
   window.__say=()=>{const s=ctx.createBufferSource();s.buffer=buffer;s.connect(destination);s.start(ctx.currentTime+.2);};
   __micTracks.push(...destination.stream.getTracks());return destination.stream;
  }});
 })()`});
 await send('Emulation.setDeviceMetricsOverride',{width:1600,height:1000,deviceScaleFactor:1,mobile:false});await send('Page.navigate',{url:'http://127.0.0.1:4173/'});await until('Boolean(document.querySelector("[name=email]"))','entry');await finishEntryPreview(evaluate);await until('window.spaceVR?.entered&&!document.getElementById("entry-root")','entered');assert.equal(await evaluate('__micCalls'),0);
 await send('Input.dispatchKeyEvent',{type:'keyDown',code:'KeyW',key:'w'});await until('Boolean(document.querySelector("[data-tutorial-step=plaza]"))','plaza');await key('KeyW');await evaluate('document.querySelector("[data-tutorial-action=next]").click();document.querySelector("[data-tutorial-action=close]").click();true');
 const npc=await evaluate('spaceVR.npcs.seated[2]'),seat=await evaluate(`spaceVR.terraceActivity.seats.filter(s=>s.setId===${JSON.stringify(npc.setId)})[1]`);
 await evaluate(`(()=>{const s=${JSON.stringify(seat)},q=__spaceQA;q.rig.position.fromArray(s.position.map((v,i)=>i===1?v+.025:v-s.facing[i]*.9));q.camera.position.set(0,1.65,0);q.rig.updateMatrixWorld(true);q.camera.lookAt(s.position[0],s.position[1]+.46,s.position[2]);q.camera.updateMatrixWorld(true);return true;})()`);await pause(180);
 if(await evaluate('Boolean(document.querySelector("[data-tutorial-action=crossroads-next]"))')){await click('[data-tutorial-action=crossroads-next]');await click('[data-tutorial-action=close]');}
 await clickAt(await evaluate(`spaceVR.terraceActivity.seats.find(s=>s.id===${JSON.stringify(seat.id)}).screen`));await until('spaceVR.terraceActivity.phase==="choices"','seated');await key('Digit2');await until('spaceVR.whisper.phase==="offer"','offer');assert.equal(await evaluate('__micCalls'),0);
 await click('[data-whisper-action=request]');await until('spaceVR.whisper.phase==="active"&&spaceVR.npcConversation.enabled','automatic Gemini call');assert.equal(await evaluate('spaceVR.npcConversation.provider'),'gemini');
 const call=await evaluate('spaceVR.npcConversation.context');await evaluate('__say();true');await until('spaceVR.npcVoice.playing?.line==="gemini-live"&&spaceVR.npcConversation.queuedAudio>0','actual Gemini response',60000);
 assert.equal(await evaluate('document.querySelectorAll(".npc-voice-caption,.npc-call-icon,[data-npc-microphone]").length'),0);assert.equal(await evaluate('__htmlAudioCalls'),0,'no fragmented HTML audio or authored voices');
 await click('[data-whisper-action=meetup]');await acceptMeetupConsent({evaluate,until});await until('spaceVR.whisper.boards.some(b=>b.open&&b.visible)','shared plan');
 await click('.meeting-place-face[aria-hidden="false"] [data-time="14:00"]');await click('.meeting-place-face[aria-hidden="false"] [data-section-action=schedule-next]');
 assert.equal(await evaluate('spaceVR.npcConversation.context'),call);assert.equal(await evaluate('__micCalls'),1);assert.equal(await evaluate('spaceVR.npcConversation.enabled'),true);
 // Speak over queued NPC audio: the user can take the floor naturally.
 await evaluate('__say();true');await until('spaceVR.npcConversation.interruptions>0','barge in',20000);await until('spaceVR.npcVoice.playing?.line==="gemini-live"&&spaceVR.npcConversation.queuedAudio>0','Gemini responds after interruption',60000);
 const replyCount=await evaluate('spaceVR.npcConversation.replies');
 await click('.meeting-place-face[aria-hidden="false"] [data-section-action=place-complete]');await until('!document.querySelector(".whisper-card").hidden','completion returns personal panel');assert.equal(await evaluate('spaceVR.npcConversation.context'),call);assert.equal(await evaluate('__micCalls'),1);
 await key('Escape');await until('spaceVR.terraceActivity.phase==="choices"&&spaceVR.whisper.phase==="idle"','Esc back without bow');
 assert.ok(await evaluate('__micTracks.every(t=>t.readyState==="ended")&&__audioContexts.filter(c=>!c.__fixture).every(c=>c.state==="closed")'));assert.equal(await evaluate('spaceVR.npcConversation.queuedAudio'),0);
 await key('Digit3');await click('[data-whisper-action=request]');await until('spaceVR.whisper.phase==="active"&&spaceVR.npcConversation.enabled','repeated Gemini call');assert.equal(await evaluate('__micCalls'),2);
 const reports=[];b.ws.addEventListener('message',({data})=>{const m=JSON.parse(data);if(m.method==='Runtime.bindingCalled'&&m.params.name==='geminiExitReport')reports.push(JSON.parse(m.params.payload));});await send('Runtime.addBinding',{name:'geminiExitReport'});
 await evaluate(`window.addEventListener('beforeunload',()=>geminiExitReport(JSON.stringify({tracksStopped:__micTracks.every(t=>t.readyState==='ended'),appAudioClosed:__audioContexts.filter(c=>!c.__fixture).every(c=>c.state==='closed'),microphone:spaceVR.npcConversation.microphoneActive})));true`);
 await send('Page.navigate',{url:'about:blank'});await pause(300);assert.ok(reports.length);assert.deepEqual(reports.at(-1),{tracksStopped:true,appAudioClosed:true,microphone:false});assert.deepEqual(b.errors,[]);
 console.log(JSON.stringify({ok:true,realGeminiAudio:true,syntheticMicOnly:true,noMicBeforeConsent:true,automaticConnection:true,noTextEntryOrSubtitles:true,singleContinuousWebAudioOutput:true,bargeIn:true,planningSameCall:true,completionKeepsCall:true,escapeStopsAllAudio:true,repeatedCall:true,pageExitSilent:true,replyCount,errors:b.errors}));
}finally{
 await evaluate('Promise.all((window.__audioContexts??[]).map(c=>c.close().catch(()=>{})))').catch(()=>{});await send('Page.navigate',{url:'about:blank'}).catch(()=>{});await host.send('Target.closeTarget',{targetId}).catch(()=>{});b.ws.close();host.ws.close();
}
