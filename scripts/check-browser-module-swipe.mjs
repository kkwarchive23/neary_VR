import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';
import {connect} from './helpers/central-browser.mjs';
import {finishEntryPreview} from './helpers/entry-flow.mjs';

// Focused input regression only: no server creation or full meeting workflow.
const c=await connect(),{send,evaluate,until,pause}=c,id='grand-lounge';
const slot=()=>evaluate(`spaceVR.meetings.slots.find(s=>s.slotId==='${id}')`);
const angles=()=>evaluate('__spaceQA.camera.quaternion.toArray()');
const prompted=new Set();
async function dismissLastPrompt(start,mode){
 await until('spaceVR.meetings.creation.phase==="prompt"','마지막 다음 생성 안내',5000);
 assert.equal((await slot()).previewServerId,start.previewServerId);assert.equal((await slot()).queuedServerId,null);
 assert.ok(await evaluate('document.querySelector(".meeting-creation-overlay").textContent.includes("새로운 서버를 생성하시겠어요?")'));
 const center=await evaluate('(()=>{const r=document.querySelector(".meeting-creation-overlay .section-one-card").getBoundingClientRect();return [r.x+r.width/2-innerWidth/2,r.y+r.height/2-innerHeight/2];})()');
 assert.ok(Math.abs(center[0])<2&&Math.abs(center[1])<=8.5,'등장 모션 중에도 가로 정중앙·8px 이내 이동');
 await until('document.querySelector(".meeting-creation-overlay .section-one-card").getAnimations().length===0','생성 안내 등장 완료',5000);
 const settled=await evaluate('(()=>{const r=document.querySelector(".meeting-creation-overlay .section-one-card").getBoundingClientRect();return [r.x+r.width/2-innerWidth/2,r.y+r.height/2-innerHeight/2];})()');
 assert.ok(settled.every(v=>Math.abs(v)<2),'등장 후 생성 안내는 사용자 정중앙');prompted.add(mode);
 const exitVisual=await evaluate('document.querySelector("[data-section-action=cancel-server]").click();Boolean(document.querySelector("[data-ui-motion-ghost]"))');assert.ok(exitVisual,'생성 안내를 닫을 때 퇴장 모션 유지');
 await until('!spaceVR.meetings.creation.phase','더 구경하기로 안내 닫기',5000);await ready();assert.equal((await slot()).previewServerId,start.candidates[0]);
}
const sameView=(a,b)=>a.forEach((v,i)=>assert.ok(Math.abs(v-b[i])<1e-9,'swiping must not rotate the camera'));
const mouse=async(type,x=960,y=540)=>send('Input.dispatchMouseEvent',{type,x,y,button:type==='mouseMoved'?'none':'left',buttons:type==='mousePressed'?1:0,clickCount:1});
const pose=async()=>evaluate(`(()=>{const {scene,rig,camera}=__spaceQA,r=scene.getObjectByName('Gathering_${id}'),p=scene.children.find(o=>o.userData.slotId==='${id}'&&o.name==='Meeting_module_pick_volume');r.updateWorldMatrix(true,false);const v=rig.position.clone().set(0,.025,-p.geometry.parameters.radiusTop-1.02);r.localToWorld(v);rig.position.copy(v);camera.position.set(0,1.65,0);rig.updateMatrixWorld(true);camera.lookAt(p.position.x,r.position.y+.8,p.position.z);camera.updateMatrixWorld(true);return true;})()`);
async function ready(){await until(`spaceVR.meetings.slots.find(s=>s.slotId==='${id}').phase==='dwell'`,'전환 완료',5000);await pause(70);}
async function drag(dx,{hold=0}={}){
 await ready();const q=await angles();await mouse('mouseMoved');await mouse('mousePressed');await until(`spaceVR.meetings.browsing==='${id}'`,'모듈 제스처 시작',5000);const start=await slot();
 if(hold){const others=await evaluate('spaceVR.meetings.slots.map(s=>s.revision)');await pause(hold);assert.equal((await slot()).previewServerId,start.previewServerId);assert.ok(await evaluate(`spaceVR.meetings.slots.some((s,i)=>s.slotId!=='${id}'&&s.revision>${JSON.stringify(others)}[i])`),'다른 모듈은 계속 순환');}
 await mouse('mouseMoved',960+dx,540);await mouse('mouseReleased',960+dx,540);const at=start.candidates.indexOf(start.previewServerId),index=at+(dx<0?1:-1);if(index>=start.candidates.length)await dismissLastPrompt(start,'desktop');else{await ready();assert.equal((await slot()).previewServerId,start.candidates[Math.max(0,index)]);assert.equal(await evaluate('spaceVR.meetings.creation.phase'),null);}sameView(q,await angles());assert.equal(await evaluate('spaceVR.meetings.participationOpen'),false);return slot();
}
const touch=async(type,points=[])=>send('Input.dispatchTouchEvent',{type,touchPoints:points.map(([id,x,y])=>({id,x,y,radiusX:2,radiusY:2,force:1}))});
try{
 await send('Emulation.setDeviceMetricsOverride',{width:1920,height:1080,deviceScaleFactor:1,mobile:false});await send('Page.navigate',{url:process.argv[2]??'http://127.0.0.1:4173/'});await until('Boolean(document.querySelector("[name=email]"))','로그인');await finishEntryPreview(evaluate);await until('window.spaceVR?.entered','입장');
 await send('Input.dispatchKeyEvent',{type:'keyDown',code:'KeyW',key:'w'});await until('Boolean(document.querySelector("[data-tutorial-step=plaza]"))','첫 안내');await send('Input.dispatchKeyEvent',{type:'keyUp',code:'KeyW',key:'w'});await evaluate('document.querySelector("[data-tutorial-action=next]").click();document.querySelector("[data-tutorial-action=close]").click();true');
 await pose();await pause(150);
 await evaluate(`(()=>{const intro=document.querySelector('[data-tutorial-action=relationship-next]');if(intro)intro.click();document.querySelector('[data-tutorial-action=relationship-browse]')?.click();return true;})()`);await pause(120);
 const servers=await evaluate('spaceVR.meetings.servers');
 await drag(-140,{hold:12000});assert.equal(await evaluate('spaceVR.meetings.hover'),id,'스와이프 후 키보드 탐색 대상 유지');await drag(140);await drag(140);await drag(-140);
 let end=await slot();for(let i=0;i<3&&end.previewServerId!==end.candidates.at(-1);i++)end=await drag(-140);await drag(-140);assert.ok(prompted.has('desktop'));
 // Short click keeps the original participation modal and the selected server.
 await mouse('mouseMoved');await mouse('mousePressed');await mouse('mouseReleased');await until('spaceVR.meetings.participationOpen','일반 클릭 참여 UI',5000);const selected=(await slot()).previewServerId;await pause(450);assert.equal((await slot()).previewServerId,selected);await evaluate('document.querySelector("[data-meeting-action=cancel]").click();true');await until('!spaceVR.meetings.participationOpen','참여창 닫기');
 await pose();await ready();const q=await angles(),vertical=(await slot()).previewServerId;await mouse('mouseMoved');await mouse('mousePressed');await mouse('mouseMoved',964,620);await mouse('mouseReleased',964,620);assert.notDeepEqual(await angles(),q);assert.equal((await slot()).previewServerId,vertical);assert.equal(await evaluate('spaceVR.meetings.browsing'),null);
 await pose();const background=await angles();await mouse('mouseMoved',160,40);await mouse('mousePressed',160,40);await mouse('mouseMoved',280,40);await mouse('mouseReleased',280,40);assert.notDeepEqual(await angles(),background);assert.equal(await evaluate('spaceVR.meetings.browsing'),null);
 await pose();await mouse('mouseMoved');await mouse('mousePressed');await until(`spaceVR.meetings.browsing==='${id}'`,'취소 시작',5000);const cancelled=(await slot()).previewServerId;await send('Input.dispatchKeyEvent',{type:'keyDown',code:'Escape',key:'Escape'});await send('Input.dispatchKeyEvent',{type:'keyUp',code:'Escape',key:'Escape'});await mouse('mouseReleased',800,540);assert.equal((await slot()).previewServerId,cancelled);assert.equal(await evaluate('spaceVR.meetings.browsing'),null);
 // Real mobile touch events, including a cancelled two-finger gesture.
 await send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});await send('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:2});await pause(120);await pose();await ready();const tq=await angles();
 async function touchDrag(dx){await ready();await touch('touchStart',[[1,195,422]]);await until(`spaceVR.meetings.browsing==='${id}'`,'터치 시작',5000);const t=await slot(),index=t.candidates.indexOf(t.previewServerId)+(dx<0?1:-1);await touch('touchMove',[[1,195+dx,422]]);await touch('touchEnd');if(index>=t.candidates.length)await dismissLastPrompt(t,'touch');else{await ready();assert.equal((await slot()).previewServerId,t.candidates[Math.max(0,index)]);}sameView(tq,await angles());assert.equal(await evaluate('spaceVR.meetings.participationOpen'),false);}
 let last=await slot();for(let i=0;i<3&&last.previewServerId!==last.candidates.at(-1);i++){await touchDrag(-90);last=await slot();}await touchDrag(-90);assert.ok(prompted.has('touch'));
 await touchDrag(90);await touchDrag(-90);
 const beforeMulti=(await slot()).previewServerId;await touch('touchStart',[[11,195,422]]);await touch('touchStart',[[11,195,422],[12,220,422]]);await touch('touchMove',[[11,105,422],[12,130,422]]);await touch('touchEnd');await pause(120);assert.equal((await slot()).previewServerId,beforeMulti);assert.equal(await evaluate('spaceVR.meetings.browsing'),null);sameView(tq,await angles());
 await touch('touchStart',[[21,195,422]]);await touch('touchMove',[[21,105,422]]);await touch('touchCancel');await pause(120);assert.equal((await slot()).previewServerId,beforeMulti);assert.equal(await evaluate('spaceVR.meetings.browsing'),null);
 // Resume from a known candidate; looking away avoids the existing last-room prompt.
 let current=await slot();for(let i=0;i<3&&current.previewServerId!==current.candidates[0];i++){await touch('touchStart',[[31,195,422]]);await touch('touchMove',[[31,285,422]]);await touch('touchEnd');await ready();current=await slot();}
 await evaluate('__spaceQA.camera.rotation.y+=Math.PI;true');await pause(100);const resume=await evaluate('spaceVR.meetings.clock'),revision=(await slot()).revision;await until(`spaceVR.meetings.slots.find(s=>s.slotId==='${id}').revision>${revision}`,'스와이프 후 자동 순환 재개',15000);const elapsed=await evaluate(`spaceVR.meetings.clock-${resume}`);assert.ok(elapsed>8500&&elapsed<11000,`resume ${elapsed}`);assert.deepEqual(await evaluate('spaceVR.meetings.servers'),servers);assert.deepEqual(c.errors,[]);
 const result={ok:true,desktop:true,touch:true,lastServerPrompt:[...prompted],firstBoundary:true,click:true,verticalLook:true,backgroundLook:true,cancel:true,multiTouch:true,othersContinue:true,resumeMs:Math.round(elapsed),errors:c.errors};await writeFile('/private/tmp/neary-module-swipe-result.json',JSON.stringify(result,null,2));console.log(JSON.stringify(result));
}finally{await send('Page.navigate',{url:'about:blank'}).catch(()=>{});c.ws.close();}
