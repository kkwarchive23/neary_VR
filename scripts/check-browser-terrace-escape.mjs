import {acceptMeetupConsent} from './helpers/meetup-consent.mjs';
import assert from 'node:assert/strict';
import {connect} from './helpers/central-browser.mjs';
import {finishEntryPreview} from './helpers/entry-flow.mjs';
const host=await connect(),{targetId}=await host.send('Target.createTarget',{url:'about:blank'}),b=await connect(targetId),{send,evaluate,until,pause}=b;
const clickAt=async([x,y])=>{for(const type of ['mousePressed','mouseReleased'])await send('Input.dispatchMouseEvent',{type,x,y,button:'left',clickCount:1});};
const click=async selector=>{await until(`(()=>{const e=document.querySelector(${JSON.stringify(selector)});return Boolean(e&&!e.disabled&&e.getBoundingClientRect().width&&!e.closest('[hidden]'));})()`,selector);await pause(350);await clickAt(await evaluate(`(()=>{const r=document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2];})()`));};
const key=async(code,extra={})=>{await send('Input.dispatchKeyEvent',{type:'keyDown',code,key:code,...extra});await send('Input.dispatchKeyEvent',{type:'keyUp',code,key:code});};
let seat,original;
async function sit({settle=true}={}){
 await evaluate(`(()=>{const s=${JSON.stringify(seat)},q=__spaceQA;q.rig.position.fromArray(s.position.map((v,i)=>i===1?v+.025:v-s.facing[i]*.9));q.camera.position.set(0,1.65,0);q.rig.updateMatrixWorld(true);q.camera.lookAt(s.position[0],s.position[1]+.46,s.position[2]);q.camera.updateMatrixWorld(true);return true;})()`);await pause(180);
 if(await evaluate('Boolean(document.querySelector("[data-tutorial-action=crossroads-next]"))')){await click('[data-tutorial-action=crossroads-next]');await click('[data-tutorial-action=close]');}
 original=await evaluate('__spaceQA.rig.position.toArray()');
 await clickAt(await evaluate(`spaceVR.terraceActivity.seats.find(s=>s.id===${JSON.stringify(seat.id)}).screen`));
 if(settle)await until('spaceVR.terraceActivity.phase==="choices"','seated choices');
}
async function choices(){
 await until('spaceVR.terraceActivity.phase==="choices"&&spaceVR.whisper.phase==="idle"','previous step');
 assert.equal(await evaluate('spaceVR.terraceActivity.crafts.filter(c=>c.visible).length'),3);
 assert.equal(await evaluate('Boolean(spaceVR.terraceActivity.gameplay?.active)'),false);
 assert.equal(await evaluate('spaceVR.whisper.boards.some(b=>b.open)'),false);
 assert.equal(await evaluate('spaceVR.npcs.conversations.some(c=>c.greeting||c.talking)'),false);
 assert.equal(await evaluate('__spaceQA.renderer.domElement.inert'),false);
 await until('!spaceVR.npcConversation.microphoneActive','microphone stopped');
 assert.ok(await evaluate('(window.__micTracks??[]).every(t=>t.readyState==="ended")'));
}
async function stand(){await key('Escape');await until('spaceVR.terraceActivity.phase==="standing"','standing');assert.deepEqual(await evaluate('__spaceQA.rig.position.toArray()'),original);}
try{
 await send('Page.addScriptToEvaluateOnNewDocument',{source:`(()=>{window.__micTracks=[];window.__micContexts=[];Object.defineProperty(navigator.mediaDevices,'getUserMedia',{value:async()=>{const c=new AudioContext();__micContexts.push(c);await c.resume();const d=c.createMediaStreamDestination();__micTracks.push(...d.stream.getTracks());return d.stream;}});})()`});
 await send('Emulation.setDeviceMetricsOverride',{width:1600,height:1000,deviceScaleFactor:1,mobile:false});
 await send('Page.navigate',{url:'http://127.0.0.1:4173/'});await until('Boolean(document.querySelector("[name=email]"))','entry');await finishEntryPreview(evaluate);await until('window.spaceVR?.entered&&!document.getElementById("entry-root")','entered');
 await send('Input.dispatchKeyEvent',{type:'keyDown',code:'KeyW',key:'w'});await until('Boolean(document.querySelector("[data-tutorial-step=plaza]"))','plaza');await key('KeyW');await evaluate('document.querySelector("[data-tutorial-action=next]").click();document.querySelector("[data-tutorial-action=close]").click();true');
 const npc=await evaluate('spaceVR.npcs.seated[2]');seat=await evaluate(`spaceVR.terraceActivity.seats.filter(s=>s.setId===${JSON.stringify(npc.setId)})[1]`);
 // All three activities: Escape has priority over the persistent offer card.
 for(const digit of [2,1,3]){
  await sit();await key('Digit'+digit);await until('spaceVR.whisper.phase==="offer"','offer');await key('Escape');await choices();
  for(let i=0;i<3;i++)await key('Escape',{autoRepeat:true});assert.equal(await evaluate('spaceVR.terraceActivity.phase'),'choices');
  await pause(1900);assert.equal(await evaluate('spaceVR.whisper.phase'),'idle','no delayed bow or invitation after returning');await stand();
 }
 // An incoming modal owns focus/inert but still must not swallow Escape.
 await sit();await key('Digit2');await until('spaceVR.whisper.phase==="incoming"&&spaceVR.whisper.modal','incoming NPC request');
 await key('Escape');await choices();await stand();
 // Accepted call, shared panel and focused panel controls are all torn down.
 await sit();await key('Digit2');await click('[data-whisper-action=request]');await until('spaceVR.whisper.phase==="active"&&spaceVR.npcConversation.enabled','active call');
 await click('[data-whisper-action=meetup]');await acceptMeetupConsent({evaluate,until});await until('spaceVR.whisper.boards.some(b=>b.open&&b.visible)','shared panel');
 await evaluate('document.querySelector(".meeting-place-face[aria-hidden=false] button").focus();true');assert.ok(await evaluate('Boolean(document.activeElement.closest(".meeting-place-face"))'));
 await key('Escape');await choices();await stand();
 // Explicit hangup keeps its bow; Escape during that bow cancels it immediately.
 await sit();await key('Digit1');await click('[data-whisper-action=request]');await until('spaceVR.whisper.phase==="active"','second call');await click('[data-whisper-action=end]');await until('spaceVR.whisper.phase==="greeting"','normal end bow');
 await key('Escape');await choices();await stand();
 // Escape also aborts the seating tween, restoring the original standing pose.
 await sit({settle:false});assert.equal(await evaluate('spaceVR.terraceActivity.phase'),'seating');await stand();
 assert.deepEqual(b.errors,[]);console.log(JSON.stringify({ok:true,crafts:3,escapeSequence:'selected -> choices -> standing',offer:true,incoming:true,activeSharedPanel:true,focusedPanel:true,normalEndBowPreserved:true,bowCancelledByEscape:true,heldEscapeDoesNotSkip:true,seatingTweenCancelled:true,syntheticSilentMicrophone:true,errors:b.errors}));
}finally{
 await evaluate('Promise.all((window.__micContexts??[]).map(c=>c.close().catch(()=>{})))').catch(()=>{});await send('Page.navigate',{url:'about:blank'}).catch(()=>{});await host.send('Target.closeTarget',{targetId}).catch(()=>{});b.ws.close();host.ws.close();
}
