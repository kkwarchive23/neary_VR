import {acceptMeetupConsent} from './helpers/meetup-consent.mjs';
import assert from 'node:assert/strict';
import {connect} from './helpers/central-browser.mjs';
import {finishEntryPreview} from './helpers/entry-flow.mjs';
import {silentGeminiSource} from './helpers/silent-gemini.mjs';
const host=await connect(),{targetId}=await host.send('Target.createTarget',{url:'about:blank'}),b=await connect(targetId),{send,evaluate,until,pause}=b;
const clickAt=async([x,y])=>{for(const type of ['mousePressed','mouseReleased'])await send('Input.dispatchMouseEvent',{type,x,y,button:'left',clickCount:1});};
const click=async selector=>{await until(`(()=>{const e=document.querySelector(${JSON.stringify(selector)});return Boolean(e&&!e.disabled&&e.getBoundingClientRect().width&&!e.closest('[hidden]'));})()`,selector);await pause(350);await clickAt(await evaluate(`(()=>{const r=document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2];})()`));};
const key=async code=>{for(const type of ['keyDown','keyUp'])await send('Input.dispatchKeyEvent',{type,code,key:code});};
async function verifyPlanning(zone,meetupSelector,open,complete){
 await until('spaceVR.npcConversation.enabled','automatic microphone');
 const context=await evaluate('spaceVR.npcConversation.context'),calls=await evaluate('__micCalls');
 await click(meetupSelector);await acceptMeetupConsent({evaluate,until});await until(open,'shared planning');await pause(400);
 if(zone==='relationship-room')await evaluate('(()=>{const b=spaceVR.meetings.placeBoards.find(b=>b.open),q=__spaceQA;q.camera.lookAt(...b.position);q.camera.updateMatrixWorld(true);return true;})()');
 assert.equal(await evaluate('spaceVR.npcConversation.context'),context);assert.equal(await evaluate('spaceVR.npcConversation.microphoneActive'),true);assert.equal(await evaluate('__micCalls'),calls);
 assert.equal(await evaluate('document.querySelectorAll("[data-npc-microphone],.npc-call-icon").length'),0);
 assert.equal(await evaluate('Boolean(__spaceQA.scene.getObjectByName("NPC_microphone_control"))'),false);
 const face='.meeting-place-face[aria-hidden="false"]';
 assert.equal(await evaluate(`document.querySelector('${face} [data-section-view]').dataset.sectionView`),'schedule');
 assert.equal(await evaluate(`document.querySelector('${face} [data-section-action=schedule-next]').disabled`),true);
 await click(face+' input');await send('Input.insertText',{text:'2026.12.06'});await click(face+' [data-time="14:00"]');await click(face+' [data-section-action=schedule-next]');
 assert.equal(await evaluate(`document.querySelector('${face} [data-section-view]').dataset.sectionView`),'place');
 await click(face+' [data-section-action=place-back]');assert.equal(await evaluate(`document.querySelector('${face} input').value`),'2026.12.06');
 assert.equal(await evaluate(`document.querySelector('${face} [data-time="14:00"]').getAttribute('aria-pressed')`),'true');
 await click(face+' [data-section-action=schedule-next]');await click(face+' [data-section-action=remove-place]');assert.equal(await evaluate(`document.querySelector('${face} [data-section-action=place-complete]').disabled`),true);
 await click(face+' .meeting-place-map-pick');await click(face+' [data-section-action=place-complete]');
 await until(complete,'planning completion returns personal UI',10000);
 assert.equal(await evaluate('spaceVR.npcConversation.context'),context);assert.equal(await evaluate('spaceVR.npcConversation.enabled'),true);assert.equal(await evaluate('__micCalls'),calls);
 return {zone,sameSession:true,sameMicrophone:true,completionKeepsCall:true};
}
try{
 await send('Page.addScriptToEvaluateOnNewDocument',{source:silentGeminiSource});
 await send('Page.addScriptToEvaluateOnNewDocument',{source:`(()=>{if(!navigator.mediaDevices)return;window.__micCalls=0;window.__micTracks=[];window.__micContexts=[];Object.defineProperty(navigator.mediaDevices,'getUserMedia',{value:async()=>{__micCalls++;const c=new AudioContext();__micContexts.push(c);await c.resume();const d=c.createMediaStreamDestination();__micTracks.push(...d.stream.getTracks());return d.stream;}});})()`});
 await send('Emulation.setDeviceMetricsOverride',{width:1600,height:1000,deviceScaleFactor:1,mobile:false});
 await send('Page.navigate',{url:'http://127.0.0.1:4173/'});await until('Boolean(document.querySelector("[name=email]"))','entry');await finishEntryPreview(evaluate);await until('window.spaceVR?.entered&&!document.getElementById("entry-root")','entered');assert.equal(await evaluate('__micCalls'),0);
 await send('Input.dispatchKeyEvent',{type:'keyDown',code:'KeyW',key:'w'});await until('Boolean(document.querySelector("[data-tutorial-step=plaza]"))','plaza tutorial');await key('KeyW');await evaluate('document.querySelector("[data-tutorial-action=next]").click();document.querySelector("[data-tutorial-action=close]").click();true');
 await evaluate(`(()=>{const q=__spaceQA,n=spaceVR.npcs.characters[0],p=q.npcUsers.wallPair(n.id,{x:0,y:3.875,z:-23.8});q.npcUsers.relocate(n.id,p.npc);q.npcUsers.hold(n.id);const r=Math.hypot(p.npc.x,p.npc.z),a=Math.atan2(p.npc.z,p.npc.x)-2.8/r;q.rig.position.set(r*Math.cos(a),p.npc.y+.025,r*Math.sin(a));q.camera.position.set(0,1.65,0);q.rig.updateMatrixWorld(true);q.camera.lookAt(p.npc.x,p.npc.y+.85,p.npc.z);q.camera.updateMatrixWorld(true);return true;})()`);
 await pause(120);await clickAt(await evaluate('(()=>{const n=spaceVR.npcs.characters[0],q=__spaceQA,p=q.rig.position.clone().set(n.position[0],n.position[1]+.8,n.position[2]).project(q.camera);return [(p.x+1)*800,(1-p.y)*500];})()'));
 await click('[data-whisper-action=request]');await until('spaceVR.whisper.phase==="active"','plaza call');await until('spaceVR.npcConversation.enabled','voice connected');
 const plaza=await verifyPlanning('plaza','[data-whisper-action=meetup]','spaceVR.whisper.boards.some(b=>b.open&&b.visible)','!document.querySelector(".whisper-card").hidden');
 console.log('plaza planning retains call');
 await click('[data-whisper-action=end]');await until('spaceVR.whisper.phase==="idle"','plaza ended');assert.equal(await evaluate('spaceVR.npcConversation.microphoneActive'),false);
 await evaluate(`(()=>{const q=__spaceQA,g=q.scene.getObjectByName('Gathering_round-meeting'),proxy=q.scene.children.find(o=>o.name==='Meeting_module_pick_volume'&&o.userData.slotId==='round-meeting');g.updateWorldMatrix(true,true);const p=q.rig.position.clone().set(0,.025,proxy.geometry.parameters.radiusTop+.8);g.localToWorld(p);q.rig.position.copy(p);q.camera.position.set(0,1.65,0);q.rig.updateMatrixWorld(true);q.camera.lookAt(proxy.position.x,g.position.y+.7,proxy.position.z);q.camera.updateMatrixWorld(true);return true;})()`);
 await pause(250);await evaluate('document.querySelector("[data-tutorial-action=relationship-next]")?.click();document.querySelector("[data-tutorial-action=relationship-browse]")?.click();true');
 await clickAt([800,500]);await until('spaceVR.meetings.participationOpen','room invitation');await click('[data-meeting-action=join]');await until('Boolean(spaceVR.meetings.joined)&&spaceVR.meetings.gameplay?.active','room joined');await until('spaceVR.npcConversation.context?.startsWith("meeting:")','room voice context');
 const room=await verifyPlanning('relationship-room','[data-meeting-action=meetup]','spaceVR.meetings.placeBoards.some(b=>b.open)','!document.querySelector(".central-meeting-actions").hidden');
 console.log('relationship planning retains call');
 for(let i=0;i<5;i++)await key('Digit1');await until('spaceVR.meetings.gameplay.phase==="complete"','room content complete');assert.equal(await evaluate('spaceVR.npcConversation.enabled'),true,'call lasts for the whole room participation');
 await click('[data-meeting-action=leave]');await until('!spaceVR.npcConversation.microphoneActive','room left');assert.equal(await evaluate('__micTracks.every(t=>t.readyState==="ended")'),true);
 assert.equal(await evaluate('__silentGemini.googleNetwork'),0);assert.deepEqual(b.errors,[]);console.log(JSON.stringify({ok:true,plaza,room,scheduleBeforePlace:true,backPreservesDateAndTime:true,syntheticSilentMicrophone:true,noGoogleApiCalls:true,noPhysicalMicrophone:true,leaveStopsMicrophone:true,errors:b.errors}));
}finally{
 await evaluate('Promise.all((window.__micContexts??[]).map(c=>c.close().catch(()=>{})))').catch(()=>{});await send('Page.navigate',{url:'about:blank'}).catch(()=>{});await host.send('Target.closeTarget',{targetId}).catch(()=>{});b.ws.close();host.ws.close();
}
