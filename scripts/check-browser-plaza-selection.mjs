import assert from 'node:assert/strict';
import {connect} from './helpers/central-browser.mjs';
import {finishEntryPreview} from './helpers/entry-flow.mjs';

// Only navigation placement is a fixture. Selection and conversation actions
// use real pointer events against the production controller in muted Chrome.
const host=await connect(),{targetId}=await host.send('Target.createTarget',{url:'about:blank'}),b=await connect(targetId);
const {send,evaluate,until,pause}=b;
const click=async([x,y])=>{for(const type of ['mousePressed','mouseReleased'])await send('Input.dispatchMouseEvent',{type,x,y,button:'left',clickCount:1});};
const action=async name=>{await until(`Boolean(document.querySelector('[data-whisper-action=${name}]'))`,name);await click(await evaluate(`(()=>{const r=document.querySelector('[data-whisper-action=${name}]').getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2];})()`));};
const select=async id=>{
  await evaluate(`(()=>{const q=__spaceQA,n=spaceVR.npcs.characters.find(n=>n.id===${JSON.stringify(id)});q.camera.lookAt(n.position[0],n.position[1]+.85,n.position[2]);q.camera.updateMatrixWorld(true);return true;})()`);
  await click(await evaluate(`(()=>{const n=spaceVR.npcs.characters.find(n=>n.id===${JSON.stringify(id)}),q=__spaceQA,p=q.rig.position.clone().set(n.position[0],n.position[1]+.8,n.position[2]).project(q.camera);return [(p.x+1)*800,(1-p.y)*500];})()`));
  await until(`spaceVR.whisper.partner===${JSON.stringify(id)}&&spaceVR.whisper.phase==='offer'&&!document.querySelector('.whisper-card').hidden`,'NPC selection '+id,2000);
};
try{
  await send('Emulation.setDeviceMetricsOverride',{width:1600,height:1000,deviceScaleFactor:1,mobile:false});
  await send('Page.navigate',{url:process.argv[2]??'http://127.0.0.1:4173/'});
  await until('Boolean(document.querySelector("[name=email]"))','login');await finishEntryPreview(evaluate);
  await until('window.spaceVR?.entered&&!document.getElementById("entry-root")','entry');
  await send('Input.dispatchKeyEvent',{type:'keyDown',code:'KeyW',key:'w'});
  await until('Boolean(document.querySelector("[data-tutorial-step=plaza]"))','plaza tutorial');
  await send('Input.dispatchKeyEvent',{type:'keyUp',code:'KeyW',key:'w'});
  await evaluate('document.querySelector("[data-tutorial-action=next]").click();document.querySelector("[data-tutorial-action=close]").click();true');
  const ids=await evaluate(`(()=>{const q=__spaceQA,ids=spaceVR.npcs.characters.map(n=>n.id);const placements=ids.map((id,i)=>{const a=-Math.PI/2+(i-1.5)*.065,p=q.npcUsers.wallPair(id,{x:23.9*Math.cos(a),y:3.875,z:23.9*Math.sin(a)});if(!p)throw Error('valid navigation fixture');return p.npc;});window.__plazaSelectionPlacement=()=>{ids.forEach((id,i)=>{if(!q.npcUsers.relocate(id,placements[i]))throw Error('valid node');q.npcUsers.hold(id);});const a=-Math.PI/2+.065;q.rig.position.set(21.8*Math.cos(a),3.875,21.8*Math.sin(a));q.camera.position.set(0,1.65,0);q.rig.updateMatrixWorld(true);q.camera.lookAt(23.9*Math.cos(a),4.65,23.9*Math.sin(a));q.camera.updateMatrixWorld(true);};window.__plazaSelectionPlacement();return ids;})()`);
  await pause(100);
  assert.equal(ids.length,4);
  for(const id of [...ids,...ids.slice().reverse()]){await select(id);console.log('selected',id);}
  const cycles=[];
  for(const id of ids){
    // Bring each original GLB to an actual clear blue-lane navigation node.
    await evaluate(`(()=>{const q=__spaceQA,p=q.npcUsers.wallPair(${JSON.stringify(id)},q.rig.position);if(!p)throw Error('no blue lane');q.npcUsers.relocate(${JSON.stringify(id)},p.npc);const r=Math.hypot(p.npc.x,p.npc.z),a=Math.atan2(p.npc.z,p.npc.x)-2.8/r;q.rig.position.set(Math.cos(a)*r,p.npc.y+.025,Math.sin(a)*r);q.rig.updateMatrixWorld(true);q.camera.lookAt(p.npc.x,p.npc.y+.85,p.npc.z);q.camera.updateMatrixWorld(true);return true;})()`);
    await pause(100);await select(id);await action('request');await until('spaceVR.whisper.phase==="active"','accepted call');
    const session=await evaluate('spaceVR.whisper.sessionId');
    await click(await evaluate('(()=>{const r=document.querySelector("canvas").getBoundingClientRect();return [r.x+20,r.y+20];})()'));
    assert.equal(await evaluate('spaceVR.whisper.sessionId'),session,'canvas clicks preserve accepted calls');
    await action('end');await until('spaceVR.whisper.phase==="greeting"','bow');
    await select(id);await action('request');await until('spaceVR.whisper.phase==="active"','repeat call');
    await action('end');await until('spaceVR.whisper.phase==="idle"','release after bow');
    assert.ok(!await evaluate(`spaceVR.npcs.conversations.some(c=>c.id===${JSON.stringify(id)})`),'released partner interaction');
    cycles.push({id,reopenedDuringBow:true,acceptedTwice:true});
  }
  const differentPartners=[];
  for(let i=0;i<ids.length;i++){
    const from=ids[i],to=ids[(i+1)%ids.length];
    await evaluate('window.__plazaSelectionPlacement();true');await pause(100);
    await select(from);await action('request');await until('spaceVR.whisper.phase==="active"','first partner accepted');
    const previousSession=await evaluate('spaceVR.whisper.sessionId');
    await action('end');await until('spaceVR.whisper.phase==="greeting"','first partner ended');
    await select(to);
    assert.notEqual(await evaluate('spaceVR.whisper.sessionId'),previousSession,'a new partner owns a new session');
    assert.ok(!await evaluate(`spaceVR.npcs.conversations.some(c=>c.id===${JSON.stringify(from)})`),'previous partner is released immediately');
    await action('request');await until(`spaceVR.whisper.phase==='active'&&spaceVR.whisper.partner===${JSON.stringify(to)}`,'different partner accepted');
    await action('end');await until('spaceVR.whisper.phase==="idle"','second partner ended');
    differentPartners.push({from,to,offerShownAfterEnd:true,nextCallAccepted:true});
  }
  console.log(JSON.stringify({ok:true,allNpcIds:ids,pendingSelectionSwitch:true,cycles,differentPartners,errors:b.errors}));
  assert.deepEqual(b.errors,[]);
}catch(error){console.error('state',await evaluate('spaceVR.whisper').catch(()=>null));throw error;}
finally{await send('Page.navigate',{url:'about:blank'}).catch(()=>{});await host.send('Target.closeTarget',{targetId}).catch(()=>{});b.ws.close();host.ws.close();}
