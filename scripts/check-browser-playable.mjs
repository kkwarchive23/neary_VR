import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';
import {connect} from './helpers/central-browser.mjs';
import {finishEntryPreview} from './helpers/entry-flow.mjs';
const b=await connect(),{evaluate,send,until,pause}=b;
const game=()=>evaluate('spaceVR.terraceActivity.gameplay');
const click=async([x,y])=>{assert.ok(x>0&&x<1600&&y>0&&y<1000,`화면 밖 타깃 ${x},${y}`);await send('Input.dispatchMouseEvent',{type:'mousePressed',x,y,button:'left',clickCount:1});await send('Input.dispatchMouseEvent',{type:'mouseReleased',x,y,button:'left',clickCount:1});};
const key=async(code,key=code)=>{await send('Input.dispatchKeyEvent',{type:'keyDown',code,key});await send('Input.dispatchKeyEvent',{type:'keyUp',code,key});};
const toolbar=async(action,extra='')=>{await evaluate(`document.querySelector('.playable-activity:not([hidden]) [data-play-action="${action}"]${extra}').click();true`);await pause(50);};
const screenshot=async name=>{const s=await send('Page.captureScreenshot',{format:'png'});await writeFile(`/private/tmp/neary-play-${name}.png`,Buffer.from(s.data,'base64'));};
async function selectCraft(kind){
 await until('spaceVR.terraceActivity.phase==="choices"','공예 선택');
 await click(await evaluate(`spaceVR.terraceActivity.crafts.find(c=>c.id==='${kind}').screen`));
 await until(`spaceVR.terraceActivity.gameplay?.kind==='${kind}'&&spaceVR.terraceActivity.gameplay.active`,'직접 공예 시작');
}
async function joinModule(id){
 await evaluate(`(()=>{const q=__spaceQA,g=q.scene.getObjectByName('Gathering_${id}'),proxy=q.scene.children.find(o=>o.name==='Meeting_module_pick_volume'&&o.userData.slotId==='${id}');g.updateWorldMatrix(true,true);const p=q.rig.position.clone().set(0,.025,(proxy.geometry.parameters.radiusTop+.8)*('${id}'==='grand-lounge'?-1:1));g.localToWorld(p);q.rig.position.copy(p);q.camera.position.set(0,1.65,0);q.rig.updateMatrixWorld(true);q.camera.lookAt(proxy.position.x,g.position.y+.7,proxy.position.z);q.camera.updateMatrixWorld(true);return true;})()`);
 await pause(160);
 await evaluate(`(()=>{document.querySelector('[data-tutorial-action=relationship-next]')?.click();document.querySelector('[data-tutorial-action=relationship-browse]')?.click();return true;})()`);
 await click([800,500]);await until('spaceVR.meetings.participationOpen','실제 가구 클릭 참여');
 await evaluate('document.querySelector("[data-meeting-action=join]").click();true');
 await until('Boolean(spaceVR.meetings.joined)&&spaceVR.meetings.gameplay?.active','공예/게임 착석');
}
try{
 await send('Emulation.setDeviceMetricsOverride',{width:1600,height:1000,deviceScaleFactor:1,mobile:false});
 await send('Page.navigate',{url:process.argv[2]??'http://127.0.0.1:4173/'});await until('Boolean(document.querySelector("[name=email]"))','로그인');await finishEntryPreview(evaluate);await until('Boolean(window.spaceVR?.entered)&&!document.getElementById("entry-root")','입장');
 await send('Input.dispatchKeyEvent',{type:'keyDown',code:'KeyW',key:'w'});await until('Boolean(document.querySelector("[data-tutorial-step=plaza]"))','광장 안내');await key('KeyW','w');
 await evaluate('document.querySelector("[data-tutorial-action=next]").click();document.querySelector("[data-tutorial-action=close]").click();true');
 const seat=await evaluate(`(()=>{const occupied=spaceVR.npcs.sitters?.map(s=>s.seatId)??[];return spaceVR.terraceActivity.seats.find(s=>s.type==='single'&&!occupied.includes(s.id));})()`);
 await evaluate(`(()=>{const s=${JSON.stringify(seat)},q=__spaceQA;q.rig.position.fromArray(s.position.map((v,i)=>i===1?v+.025:v-s.facing[i]*.8));q.camera.position.set(0,1.65,0);q.rig.updateMatrixWorld(true);q.camera.lookAt(s.position[0],s.position[1]+.46,s.position[2]);q.camera.updateMatrixWorld(true);return true;})()`);
 await pause(120);await click(await evaluate(`spaceVR.terraceActivity.seats.find(s=>s.id==='${seat.id}').screen`));await until('spaceVR.terraceActivity.phase==="choices"','착석과 첫 콘텐츠 안내 종료');
 await selectCraft('blocks');await pause(300);assert.equal(await evaluate('document.querySelector(".playable-activity:not([hidden])").getAnimations().length'),0);
 await send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});await send('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:2});await pause(150);
 const mobileTarget=(await game()).targets.find(t=>t.action==='place'&&t.data.x===0&&t.data.z===0).screen;
 await send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{id:1,x:mobileTarget[0],y:mobileTarget[1],radiusX:2,radiusY:2,force:1}]});await send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
 await until('spaceVR.terraceActivity.gameplay.items.length===1','모바일 실제 블록 배치');await screenshot('mobile-blocks');await toolbar('undo');
 await send('Emulation.setDeviceMetricsOverride',{width:1600,height:1000,deviceScaleFactor:1,mobile:false});await send('Emulation.setTouchEmulationEnabled',{enabled:false});await pause(120);
 for(let i=0;i<3;i++){const t=(await game()).targets.find(t=>t.action==='place'&&t.data.x===0&&t.data.z===0);await click(t.screen);await until(`spaceVR.terraceActivity.gameplay.items.length===${i+1}`,'실제 블록 배치');assert.equal(await evaluate('document.querySelector(".playable-activity:not([hidden])").getAnimations().length'),0,'콘텐츠 조작마다 패널 모션이 반복되지 않음');}
 await screenshot('blocks');await toolbar('undo');assert.equal((await game()).items.length,2);await toolbar('switch');
 await selectCraft('knitting');
 for(let i=0;i<48;i++){await toolbar('stitch',`[data-side=${i%2?'right':'left'}]`);}
 assert.equal((await game()).phase,'complete');await screenshot('knitting');await toolbar('switch');await selectCraft('beads');
 for(let i=0;i<16;i++){const t=(await game()).targets.find(t=>t.action==='bead'&&t.data.color===i%5);await click(t.screen);await until(`spaceVR.terraceActivity.gameplay.items.length===${i+1}`,'비즈 꿰기');}
 assert.equal((await game()).phase,'complete');await screenshot('beads');await key('Escape');assert.equal(await evaluate('spaceVR.terraceActivity.phase'),'standing');
 await joinModule('round-meeting');await screenshot('cards-ready');assert.equal(await evaluate('spaceVR.meetings.gameplay.kind'),'cards');
 for(let i=0;i<5;i++){
  const g=await evaluate('spaceVR.meetings.gameplay'),t=g.targets.find(t=>t.action==='play');
  if(i===0)await click(t.screen);else await toolbar('play',`[data-card="${g.hand[0].id}"]`);
  await until(`spaceVR.meetings.gameplay.rounds.length===${i+1}`,'실제 카드 턴');
 }
 assert.equal(await evaluate('spaceVR.meetings.gameplay.phase'),'complete');await screenshot('cards');
 const npc=await evaluate(`(()=>{const q=__spaceQA,joined=spaceVR.meetings.joined,preview=q.scene.getObjectByName('Central_meeting_previews').children.find(o=>o.userData.serverId===joined.serverId),actor=preview.children.find(o=>o.name.startsWith('Meeting_guest_'));actor.updateWorldMatrix(true,true);const head=actor.getObjectByName('NPC_head'),at=head.getWorldPosition(q.rig.position.clone()),front=q.rig.position.clone().set(0,0,1).applyQuaternion(actor.getWorldQuaternion(q.camera.quaternion.clone()));q.rig.position.copy(at).addScaledVector(front,1.1);q.camera.position.set(0,.10,0);q.rig.updateMatrixWorld(true);q.camera.lookAt(at.x,at.y+.08,at.z);q.camera.updateMatrixWorld(true);const lod=actor.children[0].children.find(o=>o.isLOD);lod.update(q.camera);return {name:actor.name,level:lod.getCurrentLevel(),materials:actor.children[0].children.find(o=>o.isLOD).levels[0].object.children.filter(o=>o.isMesh).map(m=>({transparent:m.material.transparent,receiveShadow:m.receiveShadow}))};})()`);
 assert.equal(npc.level,0);assert.ok(npc.materials.every(m=>!m.transparent&&!m.receiveShadow));await pause(300);await screenshot('npc-close');await key('Escape');
 for(const kind of ['fishing','campfire']){
  const id=await evaluate(`(()=>{const m=spaceVR.meetings;return m.slots.find(s=>s.levelGroup==='lower'&&s.phase==='dwell'&&m.servers.find(v=>v.serverId===s.previewServerId).activityType==='${kind}')?.slotId;})()`);assert.ok(id,kind+' 모임');
  await joinModule(id);assert.equal(await evaluate('spaceVR.meetings.gameplay.kind'),kind);
  if(kind==='fishing'){await toolbar('cast');await until('spaceVR.meetings.gameplay.phase==="bite"','입질');await toolbar('reel');assert.equal(await evaluate('spaceVR.meetings.gameplay.caught'),1);}
  else{await toolbar('log');assert.equal(await evaluate('spaceVR.meetings.gameplay.heat'),3);await toolbar('lower');assert.equal(await evaluate('spaceVR.meetings.gameplay.heat'),2);}
  await screenshot(kind);await key('Escape');
 }
 assert.deepEqual(b.errors,[]);console.log(JSON.stringify({blocks:true,mobileTouch:true,knitting:48,beads:16,cards:5,fishing:true,campfire:true,errors:b.errors}));
}finally{await send('Page.navigate',{url:'about:blank'}).catch(()=>{});b.ws.close();}
