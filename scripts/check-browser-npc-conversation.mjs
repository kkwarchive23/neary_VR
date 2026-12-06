// Real local STT/LLM/TTS; synthetic Korean mic fixture (never the user's mic).
import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {connect} from './helpers/central-browser.mjs';
import {finishEntryPreview} from './helpers/entry-flow.mjs';
const fixture=(await readFile(process.argv[2]||'/private/tmp/neary-user-question.wav')).toString('base64');
const host=await connect(),{targetId}=await host.send('Target.createTarget',{url:'about:blank'}),b=await connect(targetId),{send,evaluate,until,pause}=b;
const key=async code=>{await send('Input.dispatchKeyEvent',{type:'keyDown',code,key:code});await send('Input.dispatchKeyEvent',{type:'keyUp',code,key:code});};
const click=async selector=>{await until(`(()=>{const e=document.querySelector(${JSON.stringify(selector)});return Boolean(e&&!e.disabled&&e.getBoundingClientRect().width&&!e.closest('[hidden]'));})()`,selector);await pause(350);const [x,y]=await evaluate(`(()=>{const r=document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2]})()`);for(const type of ['mousePressed','mouseReleased'])await send('Input.dispatchMouseEvent',{type,x,y,button:'left',clickCount:1});};
try{
 await send('Page.addScriptToEvaluateOnNewDocument',{source:`(()=>{
  window.__micCalls=0;window.__micMode='deny';window.__micTracks=[];window.__fixtureContexts=[];
  if(!navigator.mediaDevices)return;
  window.__npcAudio=[];const original=HTMLMediaElement.prototype.play;HTMLMediaElement.prototype.play=function(...args){if(!__npcAudio.includes(this))__npcAudio.push(this);return original.apply(this,args);};
  Object.defineProperty(navigator.mediaDevices,'getUserMedia',{value:async()=>{
   window.__micCalls++;if(window.__micMode==='deny')throw new DOMException('denied','NotAllowedError');
   const ctx=new AudioContext();__fixtureContexts.push(ctx);await ctx.resume();
   const bytes=Uint8Array.from(atob('${fixture}'),c=>c.charCodeAt(0)),buffer=await ctx.decodeAudioData(bytes.buffer);
   const source=ctx.createBufferSource(),destination=ctx.createMediaStreamDestination();source.buffer=buffer;source.connect(destination);source.start(ctx.currentTime+.7);window.__micFixture={ctx,buffer,destination};
   __micTracks.push(...destination.stream.getTracks());return destination.stream;
  }});
 })()`});
 await send('Emulation.setDeviceMetricsOverride',{width:1600,height:1000,deviceScaleFactor:1,mobile:false});
 await send('Page.navigate',{url:'http://127.0.0.1:4173/'});await until('Boolean(document.querySelector("[name=email]"))','로그인');await finishEntryPreview(evaluate);await until('window.spaceVR?.entered&&!document.getElementById("entry-root")','입장');assert.equal(await evaluate('__micCalls'),0);
 await send('Input.dispatchKeyEvent',{type:'keyDown',code:'KeyW',key:'w'});await until('Boolean(document.querySelector("[data-tutorial-step=plaza]"))','광장');await key('KeyW');await evaluate('document.querySelector("[data-tutorial-action=next]").click();document.querySelector("[data-tutorial-action=close]").click();true');
 const npc=await evaluate('spaceVR.npcs.seated[0]'),seat=await evaluate(`spaceVR.terraceActivity.seats.find(s=>s.setId==='${npc.setId}'&&s.id!=='${npc.seatId}')`);
 await evaluate(`(()=>{const s=${JSON.stringify(seat)},q=__spaceQA;q.rig.position.fromArray(s.position.map((v,i)=>i===1?v+.025:v-s.facing[i]*.9));q.camera.position.set(0,1.65,0);q.rig.updateMatrixWorld(true);q.camera.lookAt(s.position[0],s.position[1]+.46,s.position[2]);q.camera.updateMatrixWorld(true);return true;})()`);await pause(200);
 if(await evaluate('Boolean(document.querySelector("[data-tutorial-action=crossroads-next]"))')){await click('[data-tutorial-action=crossroads-next]');await click('[data-tutorial-action=close]');}
 const at=await evaluate(`spaceVR.terraceActivity.seats.find(s=>s.id==='${seat.id}').screen`);for(const type of ['mousePressed','mouseReleased'])await send('Input.dispatchMouseEvent',{type,x:at[0],y:at[1],button:'left',clickCount:1});
 await until('spaceVR.terraceActivity.phase==="choices"','착석 안내 후 선택');await key('Digit1');await until('spaceVR.whisper.phase==="offer"','신청');await click('[data-whisper-action=request]');await until('spaceVR.whisper.phase==="active"','NPC 수락');await until('spaceVR.npcVoice.assignments?.entries.length>0','목소리 배정');await until('Boolean(document.querySelector("[data-npc-microphone]"))','상단 마이크 제어');assert.equal(await evaluate('document.querySelector(".npc-conversation").hidden'),false,'하단 아이콘 제어');assert.equal(await evaluate('document.querySelector("[data-npc-microphone]").dataset.figmaNode'),'460:129');assert.equal(await evaluate('Boolean(document.querySelector(".npc-conversation a"))'),false,'로컬 이동 링크 제거');assert.equal(await evaluate('__micCalls'),0,'acceptance alone never opens a microphone');
 await click('[data-npc-microphone]');await until('spaceVR.npcConversation.state==="error"&&document.querySelector("[data-npc-microphone]").title.includes("권한")','권한 거부');assert.ok((await evaluate('document.querySelector("[data-npc-microphone]").title')).includes('권한'));assert.equal(await evaluate('spaceVR.npcConversation.microphoneActive'),false);
 await evaluate('window.__micMode="fixture";true');const screenshot=await send('Page.captureScreenshot',{format:'png'});await writeFile('/private/tmp/neary-whisper-top-microphone.png',Buffer.from(screenshot.data,'base64'));await click('[data-npc-microphone]');await until('spaceVR.npcConversation.enabled','마이크 활성');assert.equal(await evaluate('document.querySelector("[data-npc-microphone]").dataset.figmaNode'),'460:137');await until('spaceVR.npcConversation.requests===1','음성 발화 업로드',25000);await until('spaceVR.npcVoice.playing?.line==="conversation-reply"&&spaceVR.npcVoice.status==="playing"','실제 한국어 AI 답변',120000);
 await pause(150);const result=await evaluate(`(()=>{const v=spaceVR.npcVoice,c=spaceVR.npcConversation;return {conversation:c,reply:v.history.at(-1),output:v.output,playingOutputs:__npcAudio.filter(a=>!a.paused&&!a.ended).length,subtitleDOM:Boolean(document.querySelector('.npc-voice-caption')),subtitleXR:Boolean(__spaceQA.scene.getObjectByName('NPC_private_speech_caption')),textVisible:document.body.innerText.includes(v.history.at(-1).text)};})()`);
 assert.equal(result.conversation.replies,1);assert.equal(result.output.paused,false);assert.equal(result.output.muted,false);assert.ok(result.output.currentTime>0);assert.equal(result.playingOutputs,1);assert.equal(result.subtitleDOM,false);assert.equal(result.subtitleXR,false);assert.equal(result.textVisible,false);assert.ok(result.reply.text.length>0);
 const callKey=await evaluate('spaceVR.npcConversation.context'),micCalls=await evaluate('__micCalls');
 await click('[data-whisper-action=meetup]');await until('spaceVR.whisper.boardHost==="table"&&spaceVR.whisper.boards.some(b=>b.open)','공용 작당모의');
 await pause(500);assert.equal(await evaluate('spaceVR.npcConversation.context'),callKey);assert.equal(await evaluate('spaceVR.npcConversation.enabled'),true);assert.equal(await evaluate('__micCalls'),micCalls,'planning never restarts the microphone');
 await click('.meeting-place-face[aria-hidden="false"] [data-section-action=place-next]');await until('spaceVR.whisper.boards.some(b=>b.open&&b.phase==="schedule")','약속 시간 선택');
 await click('.meeting-place-face[aria-hidden="false"] [data-time="14:00"]');
 await until('spaceVR.npcConversation.state==="listening"','같은 통화에서 다시 듣기',40000);
 await evaluate('(()=>{const {ctx,buffer,destination}=__micFixture,s=ctx.createBufferSource();s.buffer=buffer;s.connect(destination);s.start(ctx.currentTime+.2);return true;})()');
 await until('spaceVR.npcConversation.requests===2','작당모의 중 추가 발화');await until('spaceVR.npcConversation.replies===2&&spaceVR.npcVoice.status==="playing"','작당모의 중 실제 AI 답변',120000);
 assert.equal(await evaluate('spaceVR.npcConversation.context'),callKey);assert.equal(await evaluate('__micCalls'),micCalls);
 await click('.meeting-place-face[aria-hidden="false"] [data-section-action=schedule-complete]');await until('!document.querySelector(".whisper-card").hidden','완료 카드 후 개인 UI 복귀');
 assert.equal(await evaluate('spaceVR.npcConversation.enabled'),true);assert.equal(await evaluate('spaceVR.npcConversation.context'),callKey);
 await click('[data-whisper-action=end]');await until('!spaceVR.npcConversation.microphoneActive','마이크 중단');assert.equal(await evaluate('__micTracks.every(t=>t.readyState==="ended")'),true);assert.equal(await evaluate('__npcAudio.every(a=>a.paused)'),true);
 await pause(2200);await until('spaceVR.whisper.phase==="offer"','재신청');await click('[data-whisper-action=request]');await until('spaceVR.whisper.phase==="active"','다시 수락');await click('[data-npc-microphone]');await until('spaceVR.npcConversation.requests===3','종료 검사 녹음 제출',25000);await click('[data-whisper-action=end]');await pause(6500);
 assert.equal(await evaluate('spaceVR.npcVoice.playing'),null,'late inference after hangup is silent');assert.equal(await evaluate('__micTracks.every(t=>t.readyState==="ended")'),true);assert.equal(await evaluate('spaceVR.npcConversation.replies'),2);assert.deepEqual(b.errors,[]);
 await pause(2000);await until('spaceVR.whisper.phase==="offer"','페이지 이탈 검사 재신청');await click('[data-whisper-action=request]');await until('spaceVR.whisper.phase==="active"','페이지 이탈 검사 수락');await click('[data-npc-microphone]');await until('spaceVR.npcConversation.microphoneActive','페이지 이탈 검사 마이크');
 const reports=[];b.ws.addEventListener('message',({data})=>{const m=JSON.parse(data);if(m.method==='Runtime.bindingCalled'&&m.params.name==='micExitReport')reports.push(JSON.parse(m.params.payload));});await send('Runtime.addBinding',{name:'micExitReport'});
 await evaluate(`window.__reportMicExit=type=>micExitReport(JSON.stringify({type,tracksStopped:__micTracks.every(t=>t.readyState==='ended'),mic:spaceVR.npcConversation.microphoneActive,output:spaceVR.npcVoice.output}));window.addEventListener('beforeunload',()=>__reportMicExit('beforeunload'));window.addEventListener('pagehide',()=>__reportMicExit('pagehide'));true`);
 await send('Page.navigate',{url:'about:blank'});await until('location.href==="about:blank"','실제 페이지 이탈');await pause(500);assert.ok(reports.length,JSON.stringify(b.errors));assert.equal(reports.at(-1).tracksStopped,true);assert.equal(reports.at(-1).mic,false);assert.equal(reports.at(-1).output.paused,true);assert.equal(reports.at(-1).output.muted,true);
 console.log(JSON.stringify({realLocalInference:true,syntheticMicFixture:true,permissionDeniedHandled:true,noMicBeforeOptIn:true,noSubtitles:true,singleOutput:true,reply:result.reply,planningKeepsCallAndMicrophone:true,realReplyDuringPlanning:true,completionKeepsCall:true,hangupStopsTracks:true,lateResponseBlocked:true,realPageExitStopsMic:true,errors:b.errors}));
}finally{
 await evaluate('Promise.all((window.__fixtureContexts??[]).map(c=>c.close().catch(()=>{})))').catch(()=>{});
 await send('Page.navigate',{url:'about:blank'}).catch(()=>{});b.ws.close();
 await host.send('Target.closeTarget',{targetId}).catch(()=>{});host.ws.close();
}
