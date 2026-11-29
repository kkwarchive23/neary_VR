import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';
import {connect} from './helpers/central-browser.mjs';
import {finishEntryPreview} from './helpers/entry-flow.mjs';

const c=await connect(),{send,evaluate,until,pause}=c;
const key=async code=>{await send('Input.dispatchKeyEvent',{type:'keyDown',code,key:code==='Escape'?'Escape':code==='Enter'?'Enter':code.slice(-1).toLowerCase()});await send('Input.dispatchKeyEvent',{type:'keyUp',code,key:code==='Escape'?'Escape':code==='Enter'?'Enter':code.slice(-1).toLowerCase()});};
const pose=async (at,target)=>evaluate(`(()=>{const {rig,camera}=__spaceQA;rig.position.fromArray(${JSON.stringify(at)});rig.updateMatrixWorld(true);camera.lookAt(...${JSON.stringify(target)});camera.updateMatrixWorld(true);return true;})()`);
const click=async ([x,y])=>{assert.ok(x>0&&x<1920&&y>0&&y<1080,`표시된 의자 ${x},${y}`);for(const type of ['mouseMoved','mousePressed','mouseReleased'])await send('Input.dispatchMouseEvent',{type,x,y,button:type==='mouseMoved'?'none':'left',clickCount:1});};
const shot=async name=>{await evaluate('document.fonts.ready.then(()=>true)');const r=await send('Page.captureScreenshot',{format:'png'});await writeFile(`/private/tmp/neary-whisper-${name}.png`,Buffer.from(r.data,'base64'));};
const action=async name=>{await until(`Boolean(document.querySelector('[data-whisper-action="${name}"]'))`,'귓속말 버튼 '+name);await evaluate(`document.querySelector('[data-whisper-action="${name}"]').click();true`);};
const complete=async()=>{
  await until('spaceVR.whisper.boards.some(b=>b.visible)','공용 패널 표시');
  await evaluate(`document.querySelector('.meeting-place-face:not([inert]) [data-section-action="place-next"]').click();true`);
  await until('spaceVR.whisper.boards.some(b=>b.phase==="schedule")','시간 선택');
  await evaluate(`document.querySelector('.meeting-place-face:not([inert]) [data-time="14:00"]').click();document.querySelector('.meeting-place-face:not([inert]) [data-section-action="schedule-complete"]').click();true`);
  await until('spaceVR.whisper.boards.some(b=>b.phase==="complete")','완료 카드');const start=Date.now();
  await until('document.querySelector(".whisper-card")?.hidden===false&&spaceVR.whisper.phase==="active"','개인 UI 복귀',15000);assert.ok(Date.now()-start>=2700);return Date.now()-start;
};
try{
  await send('Emulation.setDeviceMetricsOverride',{width:1920,height:1080,deviceScaleFactor:1,mobile:false});
  await send('Page.navigate',{url:process.argv[2]??'http://127.0.0.1:4173/'});await until('Boolean(document.querySelector("[name=email]"))','로그인');await finishEntryPreview(evaluate);await until('window.spaceVR?.entered','입장');
  await send('Input.dispatchKeyEvent',{type:'keyDown',code:'KeyW',key:'w'});await until('Boolean(document.querySelector("[data-tutorial-step=plaza]"))','첫 광장 안내');await send('Input.dispatchKeyEvent',{type:'keyUp',code:'KeyW',key:'w'});await evaluate('document.querySelector("[data-tutorial-action=next]").click();document.querySelector("[data-tutorial-action=close]").click();true');
  const npcs=await evaluate('spaceVR.npcs.seated');assert.equal(npcs.length,3);assert.deepEqual(npcs.map(p=>p.craft),['knitting','blocks','beads']);
  const nameGaps=await evaluate(`(()=>{const out=[];__spaceQA.scene.traverse(o=>{if(!o.name.startsWith('Meeting_guest_')||!o.userData.participantId?.startsWith('terrace-npc-'))return;const label=o.children.find(n=>n.isSprite),old=label.visible;label.visible=false;let max=-Infinity;const p=label.position.clone();o.traverse(m=>{if(!m.isSkinnedMesh)return;for(let i=0;i<m.geometry.attributes.position.count;i++){m.getVertexPosition(i,p);m.localToWorld(p);max=Math.max(max,p.y);}});out.push(label.getWorldPosition(p).y-max);label.visible=old;});return out;})()`);assert.equal(nameGaps.length,3);assert.ok(nameGaps.every(g=>g>.1&&g<.25),'앉은 NPC 이름이 머리 위에 표시됨');
  for(const npc of npcs){assert.ok(Math.abs(npc.hipsSupport-npc.seatTop)<.01);assert.ok(npc.hands.every(p=>Math.hypot(...p.map((v,i)=>v-npc.workspace[i]))<.2));}
  const first=npcs[0],seats=await evaluate('spaceVR.terraceActivity.seats'),occupied=seats.find(s=>s.id===first.seatId),free=seats.find(s=>s.setId===first.setId&&s.id!==first.seatId);
  const approach=async s=>{await pose(s.position.map((v,i)=>i===1?v+.025:v-s.facing[i]*.9),s.position.map((v,i)=>i===1?v+.46:v));await pause(150);};
  await approach(occupied);await click((await evaluate('spaceVR.terraceActivity.seats')).find(s=>s.id===occupied.id).screen);assert.equal(await evaluate('spaceVR.terraceActivity.phase'),'standing','점유 좌석 중복 착석 금지');
  const side=[-occupied.facing[2],0,occupied.facing[0]];await pose(occupied.position.map((v,i)=>i===1?v+.025:v-occupied.facing[i]*.5+side[i]*1.4),occupied.position.map((v,i)=>i===1?v+.85:v));await pause(5200);await shot('npc-craft');
  await approach(free);await click((await evaluate('spaceVR.terraceActivity.seats')).find(s=>s.id===free.id).screen);await until('spaceVR.terraceActivity.phase==="choices"','착석 후 공예품 선택');await key('Digit1');await until('spaceVR.whisper.phase==="offer"','바로 옆 상대 00');await shot('offer');
  const style=await evaluate(`(()=>{const n=document.querySelector('.whisper-card'),s=getComputedStyle(n),b=n.getBoundingClientRect();return {width:b.width,height:b.height,padding:[s.paddingTop,s.paddingRight],top:b.top,font:getComputedStyle(n.querySelector('h2')).fontFamily,blur:s.backdropFilter,node:n.dataset.figmaNode};})()`);assert.equal(style.width,594);assert.equal(style.height,230);assert.deepEqual(style.padding,['40px','48px']);assert.equal(style.node,'430:944');assert.ok(style.font.includes('Wanted Sans'));assert.equal(style.blur,'blur(25px)');assert.ok(style.top<50);
  await action('request');await until('spaceVR.whisper.phase==="requesting"','신청서 수신 상태');assert.equal(await evaluate('spaceVR.whisper.remoteView.nodeId'),'430:912');await until('spaceVR.whisper.phase==="active"','NPC 수락 02');await action('meetup');await until('spaceVR.whisper.boardHost==="table"','책상 공용 패널');let b=await evaluate('spaceVR.whisper.boards[0]');assert.equal(b.position[1],free.position[1]+1.3);await pause(150);await shot('table');const tableMs=await complete();
  await action('end');await until('spaceVR.whisper.phase==="greeting"','착석 인사');await until('spaceVR.whisper.phase==="idle"','착석 대화 종료');await key('Space');await until('spaceVR.terraceActivity.phase==="standing"','일어나기');
  // Position fixtures on actual validated navigation nodes. Conversation actions
  // still go through the real visible UI; production builds expose no controller.
  const findBlue=async()=>{
    const id=await evaluate(`(()=>{const n=spaceVR.npcs.characters.find(n=>!spaceVR.whisper.cooldowns.includes(n.id)),pair=__spaceQA.npcUsers.wallPair(n.id,{x:0,y:3.875,z:-23.8});if(!pair)throw Error('검증된 블루레인 경로 없음');__spaceQA.npcUsers.relocate(n.id,pair.npc);return n.id;})()`);
    await until(`spaceVR.npcs.characters.some(n=>n.id===${JSON.stringify(id)}&&Math.hypot(n.position[0],n.position[2])>21.3&&Math.abs(n.position[1]-3.85)<.2)`,'블루레인 보행 상대');return evaluate(`spaceVR.npcs.characters.find(n=>n.id===${JSON.stringify(id)})`);
  };
  let blue=await findBlue();let at=[...blue.position],r=Math.hypot(at[0],at[2]);at[0]*=(r-1.3)/r;at[2]*=(r-1.3)/r;at[1]+=.025;await pose(at,[blue.position[0],blue.position[1]+.95,blue.position[2]]);await until('spaceVR.whisper.phase==="incoming"','블루레인 01');await shot('incoming');await action('accept');await until('spaceVR.whisper.phase==="active"','블루레인 수락');const old=await evaluate('spaceVR.position');await action('meetup');await until('spaceVR.whisper.boardHost==="wall"','벽면 공용 패널');b=await evaluate('spaceVR.whisper.boards[0]');assert.ok(Math.hypot(b.position[0],b.position[2])>25);assert.ok(Math.hypot(...(await evaluate('spaceVR.position')).map((v,i)=>v-old[i]))>.1);await shot('wall');const wallMs=await complete();await action('end');await until('spaceVR.whisper.phase==="greeting"','인사');await shot('greeting');await until('spaceVR.whisper.phase==="idle"','서로 갈 길');assert.equal((await evaluate('spaceVR.whisper.boards')).length,0);
  blue=await findBlue();at=[...blue.position];r=Math.hypot(at[0],at[2]);at[0]*=(r-1.3)/r;at[2]*=(r-1.3)/r;at[1]+=.025;await pose(at,[blue.position[0],blue.position[1]+.95,blue.position[2]]);await until('spaceVR.whisper.phase==="incoming"','다른 NPC의 신청');await action('reject');await until('spaceVR.whisper.phase==="greeting"','거절 인사');await until('spaceVR.whisper.phase==="idle"','거절 후 해제');
  assert.deepEqual(c.errors,[]);console.log(JSON.stringify({ok:true,seated:npcs.length,style,tableMs,wallMs,errors:c.errors}));
}finally{c.ws.close();}
