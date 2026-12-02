import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';
import {connect} from './helpers/central-browser.mjs';
import {finishEntryPreview} from './helpers/entry-flow.mjs';
const b=await connect(),{evaluate,send,until,pause}=b;
const game=()=>evaluate('spaceVR.terraceActivity.gameplay');
const click=async([x,y])=>{for(const type of ['mousePressed','mouseReleased'])await send('Input.dispatchMouseEvent',{type,x,y,button:'left',clickCount:1});};
const key=async(code,extra={})=>{await send('Input.dispatchKeyEvent',{type:'keyDown',code,key:code==='Space'?' ':code,...extra});await send('Input.dispatchKeyEvent',{type:'keyUp',code,key:code});};
const screenshot=async name=>{const s=await send('Page.captureScreenshot',{format:'png'});await writeFile(`/private/tmp/neary-shortcuts-${name}.png`,Buffer.from(s.data,'base64'));};
async function selectCraft(index,kind){await until('spaceVR.terraceActivity.phase==="choices"','공예 선택');await key('Digit'+index);await until(`spaceVR.terraceActivity.gameplay?.kind==='${kind}'&&spaceVR.terraceActivity.gameplay.active`,'단축키 공예 시작');}
async function joinModule(id){
 await evaluate(`(()=>{const q=__spaceQA,g=q.scene.getObjectByName('Gathering_${id}'),proxy=q.scene.children.find(o=>o.name==='Meeting_module_pick_volume'&&o.userData.slotId==='${id}');g.updateWorldMatrix(true,true);const p=q.rig.position.clone().set(0,.025,(proxy.geometry.parameters.radiusTop+.8)*('${id}'==='grand-lounge'?-1:1));g.localToWorld(p);q.rig.position.copy(p);q.camera.position.set(0,1.65,0);q.rig.updateMatrixWorld(true);q.camera.lookAt(proxy.position.x,g.position.y+.7,proxy.position.z);q.camera.updateMatrixWorld(true);return true;})()`);
 await pause(200);await evaluate(`document.querySelector('[data-tutorial-action=relationship-next]')?.click();document.querySelector('[data-tutorial-action=relationship-browse]')?.click();true`);
 await click([800,500]);await until('spaceVR.meetings.participationOpen','모임 참여');await evaluate('document.querySelector("[data-meeting-action=join]").click();true');await until('Boolean(spaceVR.meetings.joined)&&spaceVR.meetings.gameplay?.active','착석 후 키보드 참여');
}
try{
 await send('Emulation.setDeviceMetricsOverride',{width:1600,height:1000,deviceScaleFactor:1,mobile:false});await send('Page.navigate',{url:process.argv[2]??'http://127.0.0.1:4173/'});await until('Boolean(document.querySelector("[name=email]"))','로그인');await finishEntryPreview(evaluate);await until('Boolean(window.spaceVR?.entered)&&!document.getElementById("entry-root")','입장');
 await send('Input.dispatchKeyEvent',{type:'keyDown',code:'KeyW',key:'w'});await until('Boolean(document.querySelector("[data-tutorial-step=plaza]"))','광장 안내');await key('KeyW');await evaluate('document.querySelector("[data-tutorial-action=next]").click();document.querySelector("[data-tutorial-action=close]").click();true');
 const seat=await evaluate(`spaceVR.terraceActivity.seats.find(s=>s.type==='single')`);
 await evaluate(`(()=>{const s=${JSON.stringify(seat)},q=__spaceQA;q.rig.position.fromArray(s.position.map((v,i)=>i===1?v+.025:v-s.facing[i]*.8));q.camera.position.set(0,1.65,0);q.rig.updateMatrixWorld(true);q.camera.lookAt(s.position[0],s.position[1]+.46,s.position[2]);q.camera.updateMatrixWorld(true);return true;})()`);
 await pause(160);await click(await evaluate(`spaceVR.terraceActivity.seats.find(s=>s.id==='${seat.id}').screen`));await until('spaceVR.terraceActivity.phase==="choices"','앉기 안내 종료');
 assert.ok(await evaluate('document.querySelector(".playable-activity:not([hidden])").textContent.includes("블록쌓기")'));
 await selectCraft(2,'blocks');await pause(300);
 const compact=await evaluate(`(()=>{const e=document.querySelector('.playable-activity:not([hidden])'),r=e.getBoundingClientRect(),s=getComputedStyle(e);return {width:r.width,height:r.height,buttons:e.querySelectorAll('button').length,font:s.fontFamily,padding:s.padding,background:s.backgroundColor,blur:s.backdropFilter,pointer:s.pointerEvents};})()`);
 assert.ok(compact.height<=64);assert.equal(compact.buttons,0);assert.equal(compact.pointer,'none');assert.equal(compact.blur,'blur(25px)');
 const target=(await game()).targets.find(t=>t.action==='place'&&t.data.x===0&&t.data.z===0);await click(target.screen);assert.equal((await game()).items.length,0,'웹 클릭으로는 콘텐츠가 진행되지 않음');
 await key('ArrowRight');await key('ArrowUp');await key('Space');assert.deepEqual((await game()).items[0],{x:1,y:0,z:-1,color:0});assert.equal(await evaluate('spaceVR.terraceActivity.phase'),'selected');
 await key('KeyC');await send('Input.dispatchKeyEvent',{type:'keyDown',code:'Space',key:' '});await send('Input.dispatchKeyEvent',{type:'keyDown',code:'Space',key:' ',autoRepeat:true});await send('Input.dispatchKeyEvent',{type:'keyUp',code:'Space',key:' '});assert.equal((await game()).items.length,2);await key('KeyZ');assert.equal((await game()).items.length,1);
 await key('KeyH');assert.ok((await game()).selection.expanded);await screenshot('help');await key('KeyH');assert.equal((await game()).selection.expanded,false);await key('KeyX');for(let i=0;i<3;i++)await key('Space');await screenshot('blocks');
 await send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});await pause(150);
 const mobile=await evaluate(`(()=>{const r=document.querySelector('.playable-activity:not([hidden])').getBoundingClientRect();return {height:r.height,width:r.width,center:r.x+r.width/2};})()`);assert.ok(mobile.height<=80&&mobile.width<=366);assert.ok(Math.abs(mobile.center-195)<1);await screenshot('mobile');
 await send('Emulation.setDeviceMetricsOverride',{width:1600,height:1000,deviceScaleFactor:1,mobile:false});await pause(100);await key('KeyQ');await selectCraft(1,'knitting');
 for(let i=0;i<48;i++)await key(i%2?'KeyJ':'KeyF');assert.equal((await game()).phase,'complete');await screenshot('knitting');await key('KeyQ');await selectCraft(3,'beads');
 for(let i=0;i<16;i++){await key('ArrowRight');await key('Space');}assert.equal((await game()).phase,'complete');await screenshot('beads');await key('Escape');assert.equal(await evaluate('spaceVR.terraceActivity.phase'),'standing');
 await joinModule('round-meeting');const hand=await evaluate('spaceVR.meetings.gameplay.hand');await key('ArrowRight');await key('Space');assert.equal(await evaluate('spaceVR.meetings.gameplay.rounds[0].mine.id'),hand[1].id);
 for(let i=1;i<5;i++)await key('Digit1');assert.equal(await evaluate('spaceVR.meetings.gameplay.phase'),'complete');await screenshot('cards');
 await evaluate('(()=>{const input=document.createElement("input");input.id="typing-probe";document.body.append(input);input.focus();return true;})()');await key('KeyX',{text:'x'});await key('Space',{text:' '});assert.equal(await evaluate('spaceVR.meetings.gameplay.rounds.length'),5,'입력 필드의 타이핑은 게임 조작/퇴장이 아님');assert.ok(await evaluate('Boolean(spaceVR.meetings.joined)'));await evaluate('document.getElementById("typing-probe").remove();__spaceQA.renderer.domElement.focus();true');await key('KeyX');assert.equal(await evaluate('spaceVR.meetings.gameplay.hand.length'),5);await key('Escape');
 for(const kind of ['fishing','campfire']){
  const id=await evaluate(`(()=>{const m=spaceVR.meetings;return m.slots.find(s=>s.levelGroup==='lower'&&s.phase==='dwell'&&m.servers.find(v=>v.serverId===s.previewServerId).activityType==='${kind}')?.slotId;})()`);assert.ok(id);await joinModule(id);assert.equal(await evaluate('spaceVR.meetings.gameplay.kind'),kind);
  if(kind==='fishing'){await key('Space');await until('spaceVR.meetings.gameplay.phase==="bite"','입질');await key('Space');assert.equal(await evaluate('spaceVR.meetings.gameplay.caught'),1);}else{await key('Space');assert.equal(await evaluate('spaceVR.meetings.gameplay.heat'),3);await key('ArrowDown');assert.equal(await evaluate('spaceVR.meetings.gameplay.heat'),2);assert.ok(await evaluate('Boolean(spaceVR.meetings.joined)'));}
  await key('Escape');
 }
 assert.deepEqual(b.errors,[]);console.log(JSON.stringify({keyboardOnly:true,compact,mobile,blocks:true,knitting:48,beads:16,cards:5,fishing:true,campfire:true,typingProtected:true,errors:b.errors}));
}finally{await send('Emulation.setDeviceMetricsOverride',{width:1600,height:1000,deviceScaleFactor:1,mobile:false});await send('Page.navigate',{url:'about:blank'}).catch(()=>{});b.ws.close();}
