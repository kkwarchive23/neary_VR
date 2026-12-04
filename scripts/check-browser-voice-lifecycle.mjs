import assert from 'node:assert/strict';
import {connect} from './helpers/central-browser.mjs';
import {finishEntryPreview} from './helpers/entry-flow.mjs';
const controller=await connect(),reports=[],results=[],created=[];
async function openSpeakingPage(){
 const {targetId}=await controller.send('Target.createTarget',{url:'about:blank'});created.push(targetId);const b=await connect(targetId);
 b.ws.addEventListener('message',({data})=>{const m=JSON.parse(data);if(m.method==='Runtime.bindingCalled'&&m.params.name==='voiceShutdownReport')reports.push({targetId,...JSON.parse(m.params.payload)});});
 await b.send('Runtime.addBinding',{name:'voiceShutdownReport'});
 await b.send('Page.addScriptToEvaluateOnNewDocument',{source:`window.__voiceElements=[];const OriginalAudio=window.Audio;window.Audio=function(...args){const audio=new OriginalAudio(...args);window.__voiceElements.push(audio);return audio;};window.Audio.prototype=OriginalAudio.prototype;`});
 await b.send('Emulation.setDeviceMetricsOverride',{width:1600,height:1000,deviceScaleFactor:1,mobile:false});
 await b.send('Page.navigate',{url:'http://127.0.0.1:4173/'});await b.until('Boolean(document.querySelector("[name=email]"))','로그인');await finishEntryPreview(b.evaluate);await b.until('window.spaceVR?.entered&&!document.getElementById("entry-root")','입장');
 await b.send('Input.dispatchKeyEvent',{type:'keyDown',code:'KeyW',key:'w'});await b.until('Boolean(document.querySelector("[data-tutorial-step=plaza]"))','광장');await b.send('Input.dispatchKeyEvent',{type:'keyUp',code:'KeyW',key:'w'});await b.evaluate('document.querySelector("[data-tutorial-action=next]").click();document.querySelector("[data-tutorial-action=close]").click();true');
 await b.evaluate(`(()=>{const q=__spaceQA,g=q.scene.getObjectByName('Gathering_round-meeting'),proxy=q.scene.children.find(o=>o.name==='Meeting_module_pick_volume'&&o.userData.slotId==='round-meeting');g.updateWorldMatrix(true,true);const p=q.rig.position.clone().set(0,.025,proxy.geometry.parameters.radiusTop+.8);g.localToWorld(p);q.rig.position.copy(p);q.camera.position.set(0,1.65,0);q.rig.updateMatrixWorld(true);q.camera.lookAt(proxy.position.x,g.position.y+.7,proxy.position.z);q.camera.updateMatrixWorld(true);return true;})()`);
 await b.pause(180);await b.evaluate('document.querySelector("[data-tutorial-action=relationship-next]")?.click();document.querySelector("[data-tutorial-action=relationship-browse]")?.click();true');
 for(const type of ['mousePressed','mouseReleased'])await b.send('Input.dispatchMouseEvent',{type,x:800,y:500,button:'left',clickCount:1});await b.until('spaceVR.meetings.participationOpen','참여 창');await b.evaluate('document.querySelector("[data-meeting-action=join]").click();true');await b.until('spaceVR.npcVoice.status==="playing"','실제 음원 재생');
 await b.evaluate(`window.__shutdown=type=>{const v=spaceVR.npcVoice;voiceShutdownReport(JSON.stringify({type,status:v.status,lifecycle:v.lifecycle,context:v.context,queued:v.queued,media:__voiceElements.map(a=>({paused:a.paused,muted:a.muted,src:a.getAttribute('src')}))}));};window.addEventListener('beforeunload',()=>__shutdown('beforeunload'));window.addEventListener('pagehide',e=>__shutdown(e.persisted?'bfcache':'pagehide'));true`);
 return {...b,targetId};
}
async function assertSilent(b){
 const state=await b.evaluate('({v:spaceVR.npcVoice,media:__voiceElements.map(a=>({paused:a.paused,muted:a.muted,src:a.getAttribute("src")}))})');assert.equal(state.v.context,null);assert.equal(state.v.queued,0);assert.equal(state.v.playing,null);assert.ok(state.media.every(a=>a.paused&&a.muted&&a.src===null));return state;
}
async function resume(b){
 await b.send('Input.dispatchKeyEvent',{type:'keyDown',code:'KeyH',key:'h'});await b.send('Input.dispatchKeyEvent',{type:'keyUp',code:'KeyH',key:'h'});await b.until('spaceVR.npcVoice.status==="playing"','명시적 사용자 입력 후 재생');
}
let first,second;
try{
 first=await openSpeakingPage();
 await first.evaluate('window.dispatchEvent(new Event("blur"));true');await assertSilent(first);const started=await first.evaluate('spaceVR.npcVoice.started');await first.pause(700);assert.equal(await first.evaluate('spaceVR.npcVoice.started'),started);await assertSilent(first);await resume(first);
 await first.evaluate('window.dispatchEvent(new PageTransitionEvent("pagehide",{persisted:true}));window.dispatchEvent(new PageTransitionEvent("pageshow",{persisted:true}));true');await assertSilent(first);await first.pause(500);await assertSilent(first);assert.equal(await first.evaluate('spaceVR.npcVoice.lifecycle.disposed'),false);await resume(first);
 await first.evaluate('window.dispatchEvent(new Event("beforeunload"));true');await assertSilent(first);await first.pause(500);await assertSilent(first);await resume(first);
 const navigationStart=reports.length;await first.send('Page.navigate',{url:'about:blank'});await first.until('location.href==="about:blank"','실제 페이지 이탈');
 const departure=reports.slice(navigationStart).filter(r=>r.targetId===first.targetId&&['beforeunload','pagehide','bfcache'].includes(r.type));assert.ok(departure.length,JSON.stringify(reports));assert.equal(departure.at(-1).lifecycle.blocked,true);if(departure.at(-1).type==='pagehide')assert.equal(departure.at(-1).status,'disposed');assert.ok(departure.at(-1).media.every(a=>a.paused&&a.muted&&a.src===null));assert.deepEqual(first.errors,[]);results.push({navigationStopped:true,simulatedBFCacheSilent:true,blurSilent:true,explicitGestureResume:true});
 second=await openSpeakingPage();const count=reports.length;await controller.send('Target.closeTarget',{targetId:second.targetId});await controller.pause(500);
 const targets=await controller.send('Target.getTargets');assert.ok(!targets.targetInfos.some(t=>t.targetId===second.targetId));const closed=reports.slice(count).filter(r=>r.targetId===second.targetId);assert.ok(closed.length,'실제 탭 닫기 시 종료 보고');assert.ok(closed.every(r=>r.context===null&&r.queued===0&&r.media.every(a=>a.paused&&a.muted&&a.src===null)));results.push({realTabClosed:true,shutdownReports:closed.map(r=>r.type)});assert.deepEqual(second.errors,[]);
 console.log(JSON.stringify({realAudio:true,results,reports,errors:[]}));
}finally{
 for(const targetId of created)await controller.send('Target.closeTarget',{targetId}).catch(()=>{});for(const b of [first,second])b?.ws.close();controller.ws.close();
}
