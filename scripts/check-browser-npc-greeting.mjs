import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';
import {connect} from './helpers/central-browser.mjs';
import {finishEntryPreview} from './helpers/entry-flow.mjs';

// Navigation placement is a fixture; invitations, consent, dismissal and
// repeated selection go through actual pointer events and production state.
const host=await connect(),{targetId}=await host.send('Target.createTarget',{url:'about:blank'}),b=await connect(targetId);
const {send,evaluate,until,pause}=b;
const click=async ([x,y])=>{for(const type of ['mousePressed','mouseReleased'])await send('Input.dispatchMouseEvent',{type,x,y,button:'left',clickCount:1});};
const action=async name=>{await until(`Boolean(document.querySelector('[data-whisper-action=${name}]'))`,'귓속말 버튼 '+name);await click(await evaluate(`(()=>{const r=document.querySelector('[data-whisper-action=${name}]').getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2];})()`));};
const shot=async name=>{const r=await send('Page.captureScreenshot',{format:'png'});await writeFile(`/private/tmp/neary-bow-reset-${name}.png`,Buffer.from(r.data,'base64'));};
try{
  await send('Emulation.setDeviceMetricsOverride',{width:1600,height:1000,deviceScaleFactor:1,mobile:false});
  await send('Page.navigate',{url:process.argv[2]??'http://127.0.0.1:4173/'});
  await until('Boolean(document.querySelector("[name=email]"))','로그인');await finishEntryPreview(evaluate);
  await until('window.spaceVR?.entered&&!document.getElementById("entry-root")','입장');
  await send('Input.dispatchKeyEvent',{type:'keyDown',code:'KeyW',key:'w'});
  await until('Boolean(document.querySelector("[data-tutorial-step=plaza]"))','광장 안내');
  await send('Input.dispatchKeyEvent',{type:'keyUp',code:'KeyW',key:'w'});
  await evaluate('document.querySelector("[data-tutorial-action=next]").click();document.querySelector("[data-tutorial-action=close]").click();true');
  const cycles=[];
  for(let cycle=0;cycle<3;cycle++){
    const id=await evaluate(`(()=>{const q=__spaceQA,n=spaceVR.npcs.characters[0],pair=q.npcUsers.wallPair(n.id,{x:0,y:3.875,z:-23.8});if(!pair)throw Error('블루레인 경로 없음');q.npcUsers.relocate(n.id,pair.npc);q.npcUsers.hold(n.id);const r=Math.hypot(pair.npc.x,pair.npc.z),angle=Math.atan2(pair.npc.z,pair.npc.x)-3.25/r;q.rig.position.set(Math.cos(angle)*r,pair.npc.y+.025,Math.sin(angle)*r);q.camera.position.set(0,1.65,0);q.rig.updateMatrixWorld(true);q.camera.lookAt(pair.npc.x,pair.npc.y+.85,pair.npc.z);q.camera.updateMatrixWorld(true);window.__greetingNpcName='NPC_'+n.name;return n.id;})()`);
    await pause(150);
    await click(await evaluate(`(()=>{const n=spaceVR.npcs.characters.find(n=>n.id===${JSON.stringify(id)}),q=__spaceQA,p=q.rig.position.clone().set(n.position[0],n.position[1]+.8,n.position[2]).project(q.camera);return [(p.x+1)*800,(1-p.y)*500];})()`));
    await until('spaceVR.whisper.phase==="offer"&&!document.querySelector(".whisper-card").hidden','클릭 후 신청 UI');
    if(cycle===0)await shot('offer');
    await action('request');await until('spaceVR.whisper.phase==="active"&&!document.querySelector(".whisper-card").hidden','수락 후 통화 UI');
    await action('end');await until('spaceVR.whisper.phase==="greeting"','꾸벅 인사');
    const sample=await evaluate(`new Promise(resolve=>{const started=performance.now(),samples=[];function frame(){const o=__spaceQA.scene.getObjectByName(window.__greetingNpcName),spine=o.getObjectByName('NPC_spine'),head=o.getObjectByName('NPC_head');samples.push({at:performance.now()-started,phase:spaceVR.whisper.phase,spine:spine.rotation.x,head:head.rotation.x});if(performance.now()-started<2300)requestAnimationFrame(frame);else resolve(samples);}requestAnimationFrame(frame);})`);
    assert.ok(sample.some(s=>s.spine>.15),'실제 상체 숙임');
    assert.ok(sample.every(s=>Math.abs(s.spine)<=.250001&&Math.abs(s.head)<=.130001),'한 번의 인사 각도만 적용');
    await until('spaceVR.whisper.phase==="idle"','인사 종료');
    const last=sample.at(-1);assert.equal(last.spine,0);assert.equal(last.head,0);
    const distance=await evaluate(`spaceVR.npcs.characters.find(n=>n.id===${JSON.stringify(id)}).distance`);
    await until(`spaceVR.npcs.characters.find(n=>n.id===${JSON.stringify(id)}).distance>${distance}+.15`,'정상 자세로 다시 이동',15000);
    assert.equal(await evaluate(`__spaceQA.scene.getObjectByName(window.__greetingNpcName).getObjectByName('NPC_spine').rotation.x`),0);
    if(cycle===0)await shot('walking');
    cycles.push({cycle:cycle+1,samples:sample.length,maxSpine:Math.max(...sample.map(s=>s.spine)),postBowSpine:last.spine,postBowHead:last.head,reopened:true});
  }
  assert.deepEqual(b.errors,[]);console.log(JSON.stringify({ok:true,cycles,actualPointerSelection:true,walkingAfterEachBow:true,errors:b.errors}));
}finally{
  await send('Page.navigate',{url:'about:blank'}).catch(()=>{});await host.send('Target.closeTarget',{targetId}).catch(()=>{});b.ws.close();host.ws.close();
}
