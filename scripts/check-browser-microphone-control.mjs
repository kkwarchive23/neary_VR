import assert from 'node:assert/strict';
import {connect} from './helpers/central-browser.mjs';
const host=await connect(),{targetId}=await host.send('Target.createTarget',{url:'about:blank'}),b=await connect(targetId),{send,evaluate,until,pause}=b;
const click=async()=>{const [x,y]=await evaluate('(()=>{const r=document.querySelector("[data-npc-microphone]").getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2];})()');assert.ok(await evaluate(`Boolean(document.elementFromPoint(${x},${y}).closest('[data-npc-microphone]'))`),'button receives pointer');for(const type of ['mousePressed','mouseReleased'])await send('Input.dispatchMouseEvent',{type,x,y,button:'left',clickCount:1});};
const state=()=>evaluate('__microphoneQA.snapshot');
try{
 await send('Page.navigate',{url:'http://127.0.0.1:4173/scripts/fixtures/microphone-control.html'});await until('Boolean(window.__microphoneQA)','fixture');
 await click();await until('__microphoneQA.snapshot.state==="connecting"','connecting');
 assert.equal(await evaluate('document.querySelector("[data-npc-microphone]").disabled'),false,'connection can always be cancelled');
 await click();assert.equal((await state()).state,'off');await evaluate('__microphoneQA.release();true');await pause(50);assert.equal((await state()).micCalls,0,'cancelled health cannot open microphone');
 await evaluate('__microphoneQA.setup("offline")');await click();await until('__microphoneQA.snapshot.state==="error"','offline feedback');
 assert.ok(await evaluate('document.querySelector(".npc-conversation-status").getBoundingClientRect().width>100'),'visible error feedback');
 await evaluate('__microphoneQA.setup("ready")');await click();await until('__microphoneQA.snapshot.enabled','enabled');assert.equal(await evaluate('document.querySelector("[data-npc-microphone]").dataset.iconAction'),'off');
 await click();assert.equal((await state()).enabled,false);assert.deepEqual((await state()).tracks,['ended']);assert.equal(await evaluate('document.querySelector("[data-npc-microphone]").dataset.iconAction'),'on');
 await evaluate('__microphoneQA.setup("pending-permission")');await click();await until('__microphoneQA.snapshot.micCalls===1','permission pending');await click();await evaluate('__microphoneQA.release();true');await pause(50);assert.equal((await state()).enabled,false);assert.deepEqual((await state()).tracks,['ended']);
 await evaluate('__microphoneQA.setup("pending-health");__microphoneQA.xr();true');await until('__microphoneQA.snapshot.state==="connecting"','XR connecting');await evaluate('__microphoneQA.xr();true');assert.equal((await state()).state,'off');await evaluate('__microphoneQA.release();true');await pause(30);assert.equal((await state()).micCalls,0);
 assert.deepEqual(b.errors,[]);console.log(JSON.stringify({ok:true,pointerHit:true,cancelWhileConnecting:true,visibleOfflineError:true,turnOnOffIcons:true,latePermissionTracksStopped:true,xrRayCancellation:true,noPhysicalMicrophone:true,errors:b.errors}));
}finally{await evaluate('window.__microphoneQA?.dispose();true').catch(()=>{});await send('Page.navigate',{url:'about:blank'}).catch(()=>{});await host.send('Target.closeTarget',{targetId}).catch(()=>{});b.ws.close();host.ws.close();}
