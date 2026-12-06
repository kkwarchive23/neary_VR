import assert from 'node:assert/strict';
import {connect} from './helpers/central-browser.mjs';
const host=await connect(),{targetId}=await host.send('Target.createTarget',{url:'about:blank'}),b=await connect(targetId),{send,evaluate,until,pause}=b;
const run=async code=>{await evaluate(code+';true');await pause(30);};
const state=()=>evaluate('__autoQA.snapshot');
const click=async()=>{for(const type of ['mousePressed','mouseReleased'])await send('Input.dispatchMouseEvent',{type,x:10,y:10,button:'left',clickCount:1});};
try{
 await send('Page.navigate',{url:'http://127.0.0.1:4173/scripts/fixtures/auto-conversation.html'});await until('Boolean(window.__autoQA)','fixture');
 await run('__autoQA.tick(5000)');assert.equal((await state()).calls.health,0,'no connection on login/walking');
 await run('__autoQA.enter("whisper","incoming",false)');assert.equal((await state()).calls.mic,0,'no microphone before acceptance');
 for(const kind of ['whisper','meeting']){
  await run('__autoQA.setup()');await run(`__autoQA.enter('${kind}')`);await until('__autoQA.snapshot.enabled','automatic '+kind);
  assert.equal((await state()).calls.mic,1);assert.equal((await state()).micMesh,false);assert.equal(await evaluate('document.querySelectorAll("[data-npc-microphone],.npc-call-icon,.npc-conversation button").length'),0);
  await run('__autoQA.plan();for(let i=0;i<20;i++)__autoQA.tick(100)');assert.equal((await state()).calls.mic,1,'planning keeps capture');
  await run('__autoQA.exit()');assert.deepEqual((await state()).tracks,['ended']);
 }
 await run('__autoQA.setup("pending-permission");__autoQA.enter()');await until('__autoQA.snapshot.calls.mic===1','pending permission');await run('__autoQA.exit();__autoQA.release()');assert.deepEqual((await state()).tracks,['ended']);assert.equal((await state()).enabled,false);
 await run('__autoQA.setup("pending-permission");__autoQA.enter()');await until('__autoQA.snapshot.calls.mic===1','native permission dialog');await run('__autoQA.blur();__autoQA.grant();__autoQA.release()');assert.equal((await state()).enabled,false);await run('__autoQA.focus()');await until('__autoQA.snapshot.calls.mic===2','explicit native grant resumes after focus');await run('__autoQA.release()');await until('__autoQA.snapshot.enabled','granted microphone connects automatically');assert.deepEqual((await state()).tracks,['ended','live']);
 await run('__autoQA.setup("denied");__autoQA.enter()');await until('__autoQA.snapshot.state==="error"','permission rejection');await run('for(let i=0;i<20;i++)__autoQA.tick(10000)');assert.equal((await state()).calls.mic,0);await run('__autoQA.grant()');await until('__autoQA.snapshot.enabled','permission grant auto-connects');
 await run('__autoQA.setup("device-denied");__autoQA.enter()');await until('__autoQA.snapshot.permissionBlocked','dismissed permission');await click();await run('__autoQA.tick(60000)');assert.equal((await state()).calls.mic,1,'other clicks do not repeatedly prompt after denial');await run('__autoQA.grant()');await until('__autoQA.snapshot.enabled','permission change resumes dismissed request');
 await run('__autoQA.setup("offline");__autoQA.enter()');await until('__autoQA.snapshot.state==="error"','offline');await run('__autoQA.online();__autoQA.tick(1501)');await until('__autoQA.snapshot.enabled','server recovery auto-connects');
 await run('__autoQA.blur();__autoQA.focus();__autoQA.tick(60000)');assert.equal((await state()).enabled,false,'focus alone cannot resurrect microphone');await click();await run('__autoQA.tick()');await until('__autoQA.snapshot.enabled','fresh visible gesture resumes');
 await run('__autoQA.hide();__autoQA.show();__autoQA.tick(60000)');assert.equal((await state()).enabled,false);await click();await run('__autoQA.tick()');await until('__autoQA.snapshot.enabled','visible interaction resumes');
 await run('__autoQA.dispose();__autoQA.enter("meeting","new-room")');assert.equal((await state()).enabled,false);assert.ok((await state()).tracks.every(t=>t==='ended'));
 assert.deepEqual(b.errors,[]);console.log(JSON.stringify({ok:true,automaticWhisper:true,automaticRoom:true,noMicBeforeAcceptance:true,noMicrophoneUI:true,planningKeepsCapture:true,latePermissionStopped:true,denialDoesNotLoop:true,permissionGrantResumes:true,serverRecovery:true,hiddenAndClosedSilent:true,noPhysicalMicrophone:true,errors:b.errors}));
}finally{await evaluate('window.__autoQA?.dispose();true').catch(()=>{});await send('Page.navigate',{url:'about:blank'}).catch(()=>{});await host.send('Target.closeTarget',{targetId}).catch(()=>{});b.ws.close();host.ws.close();}
