import {acceptMeetupConsent} from './helpers/meetup-consent.mjs';
import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';
import {connect} from './helpers/central-browser.mjs';
import {finishEntryPreview} from './helpers/entry-flow.mjs';
import {silentGeminiSource} from './helpers/silent-gemini.mjs';
const host=await connect(),{targetId}=await host.send('Target.createTarget',{url:'about:blank'}),b=await connect(targetId),{send,evaluate,until,pause}=b;
const clickAt=async([x,y])=>{for(const type of ['mousePressed','mouseReleased'])await send('Input.dispatchMouseEvent',{type,x,y,button:'left',clickCount:1});};
const click=async selector=>{await until(`(()=>{const e=document.querySelector(${JSON.stringify(selector)});return Boolean(e&&!e.disabled&&e.getBoundingClientRect().width&&!e.closest('[hidden]'));})()`,selector);await pause(350);await clickAt(await evaluate(`(()=>{const r=document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2];})()`));};
const key=async code=>{for(const type of ['keyDown','keyUp'])await send('Input.dispatchKeyEvent',{type,code,key:code});};
const board=()=>evaluate('spaceVR.whisper.boards.find(b=>b.open)');
const shot=async name=>{const s=await send('Page.captureScreenshot',{format:'png'});await writeFile('/private/tmp/neary-terrace-planning-'+name+'.png',Buffer.from(s.data,'base64'));};
try{
 await send('Page.addScriptToEvaluateOnNewDocument',{source:silentGeminiSource});
 await send('Page.addScriptToEvaluateOnNewDocument',{source:`(()=>{if(!navigator.mediaDevices)return;window.__micTracks=[];window.__micContexts=[];Object.defineProperty(navigator.mediaDevices,'getUserMedia',{value:async()=>{const c=new AudioContext();__micContexts.push(c);await c.resume();const d=c.createMediaStreamDestination();__micTracks.push(...d.stream.getTracks());return d.stream;}});})()`});
 await send('Emulation.setDeviceMetricsOverride',{width:1600,height:1000,deviceScaleFactor:1,mobile:false});
 await send('Page.navigate',{url:'http://127.0.0.1:4173/'});await until('Boolean(document.querySelector("[name=email]"))','entry');await finishEntryPreview(evaluate);await until('window.spaceVR?.entered&&!document.getElementById("entry-root")','entered');
 await send('Input.dispatchKeyEvent',{type:'keyDown',code:'KeyW',key:'w'});await until('Boolean(document.querySelector("[data-tutorial-step=plaza]"))','plaza');await key('KeyW');await evaluate('document.querySelector("[data-tutorial-action=next]").click();document.querySelector("[data-tutorial-action=close]").click();true');
 const npc=await evaluate('spaceVR.npcs.seated[2]'),seats=await evaluate(`spaceVR.terraceActivity.seats.filter(s=>s.setId===${JSON.stringify(npc.setId)})`),seat=seats[1];assert.equal(seats.length,4);
 await evaluate(`(()=>{const s=${JSON.stringify(seat)},q=__spaceQA;q.rig.position.fromArray(s.position.map((v,i)=>i===1?v+.025:v-s.facing[i]*.9));q.camera.position.set(0,1.65,0);q.rig.updateMatrixWorld(true);q.camera.lookAt(s.position[0],s.position[1]+.46,s.position[2]);q.camera.updateMatrixWorld(true);return true;})()`);await pause(180);
 if(await evaluate('Boolean(document.querySelector("[data-tutorial-action=crossroads-next]"))')){await click('[data-tutorial-action=crossroads-next]');await click('[data-tutorial-action=close]');}
 await clickAt(await evaluate(`spaceVR.terraceActivity.seats.find(s=>s.id===${JSON.stringify(seat.id)}).screen`));await until('spaceVR.terraceActivity.phase==="choices"','seated');await key('Digit3');await click('[data-whisper-action=request]');await until('spaceVR.whisper.phase==="active"&&spaceVR.npcConversation.enabled','accepted automatic call');
 const callKey=await evaluate('spaceVR.npcConversation.context');await click('[data-whisper-action=meetup]');await acceptMeetupConsent({evaluate,until});await until('spaceVR.whisper.boards.some(b=>b.open&&b.visible)','shared front panel');await pause(400);
 const first=await board();assert.equal(first.placement,'terrace-row-front');assert.equal(first.participantCount,2);assert.ok(first.forwardDistance>=2.1);assert.ok(first.width>=1.6);
 const expected=seat.position.map((v,i)=>(v+seats[0].position[i])/2);expected.forEach((v,i)=>assert.ok(Math.abs(v-first.participantCenter[i])<1e-7));
 const rect=await evaluate('document.querySelector(".meeting-place-face[aria-hidden=false]").getBoundingClientRect().toJSON()');assert.ok(rect.x>0&&rect.right<1600&&rect.y>0&&rect.bottom<1000,'whole panel fits desktop view');
 await shot('user');
 const pose=await evaluate('({position:__spaceQA.rig.position.toArray(),rotation:__spaceQA.camera.rotation.toArray()})');
 await evaluate(`(()=>{const q=__spaceQA;q.rig.position.fromArray(${JSON.stringify(seats[0].position)});q.rig.position.y+=.025;q.rig.updateMatrixWorld(true);q.camera.lookAt(...${JSON.stringify(first.position)});q.camera.updateMatrixWorld(true);return true;})()`);await pause(200);await shot('npc-view');assert.deepEqual((await board()).position,first.position,'other viewer never moves the shared panel');
 await evaluate(`__spaceQA.rig.position.fromArray(${JSON.stringify(pose.position)});__spaceQA.camera.rotation.fromArray(${JSON.stringify(pose.rotation)});__spaceQA.rig.updateMatrixWorld(true);true`);await pause(100);
 const face='.meeting-place-face[aria-hidden="false"]';assert.equal(first.phase,'schedule');await click(face+' [data-time="14:00"]');await click(face+' [data-section-action=schedule-next]');
 // Occupancy fixture only: extra seats stand in for future participants;
 // no multiplayer transport or additional avatar behavior is being tested.
 await evaluate(`(()=>{const q=__spaceQA;window.__terracePeers=Object.getOwnPropertyDescriptor(q.npcUsers,'peers');window.__terraceExtra=[];Object.defineProperty(q.npcUsers,'peers',{configurable:true,get(){return [...__terracePeers.get.call(q.npcUsers),...__terraceExtra];}});window.__setTerraceOccupancy=count=>{const seats=${JSON.stringify(seats)};window.__terraceExtra=seats.slice(2,count).map(s=>({id:'qa-'+s.id,kind:'seated',seat:s,position:q.rig.position.clone().fromArray(s.position)}));};return true;})()`);
 const counts=[];for(const count of [3,4,2]){
  await evaluate(`__setTerraceOccupancy(${count});true`);await until(`spaceVR.whisper.boards.some(b=>b.open&&b.participantCount===${count})`,'occupancy '+count);
  const current=await board(),center=seats.slice(0,count).reduce((sum,s)=>sum.map((v,i)=>v+s.position[i]),[0,0,0]).map(v=>v/count);center.forEach((v,i)=>assert.ok(Math.abs(v-current.participantCenter[i])<1e-7));
  assert.equal(current.phase,'place');assert.equal(current.time,'14:00');assert.equal(await evaluate('spaceVR.npcConversation.context'),callKey);assert.equal(await evaluate('spaceVR.npcConversation.enabled'),true);counts.push({count,position:current.position,width:current.width,forwardDistance:current.forwardDistance});
 }
 await evaluate('Object.defineProperty(__spaceQA.npcUsers,"peers",__terracePeers);delete window.__terracePeers;true');
 await click(face+' [data-section-action=place-complete]');await until('!document.querySelector(".whisper-card").hidden','completion');assert.equal(await evaluate('spaceVR.npcConversation.enabled'),true);await click('[data-whisper-action=end]');await until('!spaceVR.npcConversation.microphoneActive','ended');
 assert.equal(await evaluate('__silentGemini.googleNetwork'),0);assert.deepEqual(b.errors,[]);console.log(JSON.stringify({ok:true,actualTwoPersonLayout:first,desktopRect:rect,occupancyFixture:counts,scheduleBeforePlace:true,sharedWorldAnchor:true,selectionPreserved:true,callKeptDuringPlanning:true,noGoogleApiCalls:true,syntheticSilentMicrophone:true,errors:b.errors}));
}finally{
 await evaluate('if(window.__terracePeers)Object.defineProperty(__spaceQA.npcUsers,"peers",__terracePeers);Promise.all((window.__micContexts??[]).map(c=>c.close().catch(()=>{})))').catch(()=>{});await send('Page.navigate',{url:'about:blank'}).catch(()=>{});await host.send('Target.closeTarget',{targetId}).catch(()=>{});b.ws.close();host.ws.close();
}
