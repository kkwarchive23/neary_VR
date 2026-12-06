import assert from 'node:assert/strict';
import {connect} from './helpers/central-browser.mjs';
const host=await connect(),{targetId}=await host.send('Target.createTarget',{url:'about:blank'}),b=await connect(targetId),{send,evaluate,until,pause}=b;
const run=async code=>{await evaluate(code+';true');await pause(30);},state=()=>evaluate('__geminiQA.snapshot');
const click=async()=>{for(const type of ['mousePressed','mouseReleased'])await send('Input.dispatchMouseEvent',{type,x:10,y:10,button:'left',clickCount:1});};
try{
 await send('Page.navigate',{url:'http://127.0.0.1:4173/scripts/fixtures/gemini-conversation.html'});await until('Boolean(window.__geminiQA)','fixture');
 await run('__geminiQA.enter("whisper","incoming",false)');assert.equal((await state()).calls.mic,0);assert.equal((await state()).calls.token,0);
 for(const kind of ['whisper','meeting']){
  await run('__geminiQA.setup();__geminiQA.enter("'+kind+'")');await until('__geminiQA.snapshot.enabled','automatic '+kind);await run('__geminiQA.frame();__geminiQA.audio()');
  let s=await state();assert.equal(s.calls.mic,1);assert.equal(s.calls.audio,1);assert.equal(s.queuedAudio,2);assert.equal(s.liveSpeaker,true);assert.equal(s.replies,1);
  await run('__geminiQA.plan()');assert.equal((await state()).calls.plan,0,'planning waits for speech instead of cutting it');await run('__geminiQA.interrupt();__geminiQA.tick(2000)');
  s=await state();assert.equal(s.queuedAudio,0);assert.equal(s.calls.plan,1);assert.equal(s.calls.mic,1);assert.equal(s.calls.connect,1);
  await run('__geminiQA.audio();__geminiQA.exit()');s=await state();assert.ok(s.tracks.every(t=>t==='ended'));assert.ok(s.socketsClosed.every(Boolean));assert.ok(s.audioStopped);assert.equal(s.calls.end,1);
 }
 for(const mode of ['pending-permission','pending-socket']){
  await run(`__geminiQA.setup('${mode}');__geminiQA.enter()`);await until('__geminiQA.snapshot.calls.mic===1','pending '+mode);if(mode==='pending-socket')await until('__geminiQA.snapshot.calls.connect===1','pending socket');
  await run('__geminiQA.exit();__geminiQA.release()');assert.equal((await state()).enabled,false);assert.ok((await state()).tracks.every(t=>t==='ended'));assert.ok((await state()).socketsClosed.every(Boolean));
 }
 for(const mode of ['quota','key-missing']){await run(`__geminiQA.setup('${mode}');__geminiQA.enter()`);await until('__geminiQA.snapshot.state==="error"','terminal '+mode);const before=(await state()).calls;await run('for(let i=0;i<20;i++)__geminiQA.tick(10000)');assert.deepEqual((await state()).calls,before);assert.equal((await state()).calls.mic,0);}
 await run('__geminiQA.setup("denied");__geminiQA.enter()');await until('__geminiQA.snapshot.permissionBlocked','denied');await run('__geminiQA.tick(60000)');assert.equal((await state()).calls.mic,0);await run('__geminiQA.grant()');await until('__geminiQA.snapshot.enabled','permission granted');
 await run('__geminiQA.blur();__geminiQA.focus();__geminiQA.tick(60000)');assert.equal((await state()).enabled,false);await click();await run('__geminiQA.tick()');await until('__geminiQA.snapshot.enabled','trusted gesture');
 await run('__geminiQA.hide();__geminiQA.show();__geminiQA.tick(60000)');assert.equal((await state()).enabled,false);await click();await run('__geminiQA.tick()');await until('__geminiQA.snapshot.enabled','visible gesture');
 await run('__geminiQA.audio();__geminiQA.dispose()');assert.ok((await state()).audioStopped);assert.ok((await state()).tracks.every(t=>t==='ended'));assert.equal((await state()).subtitles,false);
 assert.equal(await evaluate('document.querySelectorAll(".npc-conversation button,.npc-call-icon,.npc-voice-caption").length'),0);assert.deepEqual(b.errors,[]);
 console.log(JSON.stringify({ok:true,automaticWhisperAndRoom:true,noMicBeforeConsent:true,noSubtitlesOrMicUI:true,continuousAudio:true,bargeInClearsAudio:true,planningKeepsSameCall:true,latePermissionAndSocketClosed:true,quotaAndMissingKeyDoNotRetry:true,denialAndHiddenSafe:true,allAudioAndTracksStopped:true,noPhysicalMicrophone:true,errors:b.errors}));
}finally{await evaluate('__geminiQA.dispose();true').catch(()=>{});await send('Page.navigate',{url:'about:blank'}).catch(()=>{});await host.send('Target.closeTarget',{targetId}).catch(()=>{});b.ws.close();host.ws.close();}
