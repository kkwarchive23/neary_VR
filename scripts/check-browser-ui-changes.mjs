import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {finishEntryPreview} from './helpers/entry-flow.mjs';
import {gatheringEntrances} from '../src/gathering-entrances.js';
const url=process.argv[2]??'http://127.0.0.1:4173/';
const target=(await(await fetch('http://127.0.0.1:9223/json/list')).json()).find(t=>t.type==='page');assert.ok(target);
const ws=new WebSocket(target.webSocketDebuggerUrl);await new Promise(r=>ws.onopen=r);
const pending=new Map(),errors=[],held=new Set();let serial=0;
ws.onmessage=({data})=>{const m=JSON.parse(data);if(m.method==='Runtime.exceptionThrown')errors.push(m.params.exceptionDetails.exception?.description??m.params.exceptionDetails.text);if(!m.id)return;const p=pending.get(m.id);pending.delete(m.id);m.error?p.reject(new Error(m.error.message)):p.resolve(m.result);};
const send=(method,params={})=>new Promise((resolve,reject)=>{const id=++serial;pending.set(id,{resolve,reject});ws.send(JSON.stringify({id,method,params}));});
async function evaluate(expression){const r=await send('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true});assert.ok(!r.exceptionDetails,JSON.stringify(r.exceptionDetails));return r.result.value;}
const pause=ms=>new Promise(r=>setTimeout(r,ms));
async function until(expression,message){const end=Date.now()+120000;while(!await evaluate(expression)){assert.ok(Date.now()<end,message+': '+errors.join('\n'));await pause(50);}}
async function keys(next){for(const code of [...held])if(!next.includes(code)){await send('Input.dispatchKeyEvent',{type:'keyUp',code,key:code==='Escape'?'Escape':code.startsWith('Shift')?'Shift':code.slice(-1).toLowerCase()});held.delete(code);}for(const code of next)if(!held.has(code)){await send('Input.dispatchKeyEvent',{type:'keyDown',code,key:code==='Escape'?'Escape':code.startsWith('Shift')?'Shift':code.slice(-1).toLowerCase()});held.add(code);}}
async function walkTo(x,z,stopAtDetails=false){const end=Date.now()+15000;let last=null,movedAt=Date.now();while(true){const p=await evaluate('window.spaceVR.position'),dx=x-p[0],dz=z-p[2];if(stopAtDetails&&await evaluate('Boolean(document.querySelector("[data-tutorial-step=relationship-details]"))')){await keys([]);return p;}if(Math.hypot(dx,dz)<.08){await keys([]);return p;}if(!last||Math.hypot(p[0]-last[0],p[2]-last[2])>.015){last=p;movedAt=Date.now();}assert.ok(Date.now()<end&&Date.now()-movedAt<2400,`실제 이동 막힘: ${p}→${x},${z}`);const next=['ShiftLeft'];if(Math.abs(dx)>.03)next.push(dx>0?'KeyD':'KeyA');if(Math.abs(dz)>.03)next.push(dz>0?'KeyS':'KeyW');await keys(next);await pause(25);}}
async function look(direction){const current=await evaluate('window.spaceVR.terraceActivity.direction'),yaw=Math.atan2(-direction[0],-direction[2]),pitch=Math.asin(direction[1]),oldYaw=Math.atan2(-current[0],-current[2]),oldPitch=Math.asin(current[1]);const dx=Math.atan2(Math.sin(yaw-oldYaw),Math.cos(yaw-oldYaw));await send('Input.dispatchMouseEvent',{type:'mousePressed',x:960,y:540,button:'left',clickCount:1});await send('Input.dispatchMouseEvent',{type:'mouseMoved',x:960-dx/.0022,y:540+(oldPitch-pitch)/.0022,button:'left',buttons:1});await send('Input.dispatchMouseEvent',{type:'mouseReleased',x:960-dx/.0022,y:540+(oldPitch-pitch)/.0022,button:'left',clickCount:1});await pause(100);}
async function captureFlat(selector,id,{name=false}={}){
 await evaluate(`(()=>{const source=document.querySelector(${JSON.stringify(selector)}),stage=document.createElement('div'),clone=source.cloneNode(true);stage.id='flat-design-check';stage.className='entry-overlay';stage.style.cssText='z-index:1000;background:#bfbfbf;transition:none;';if(${name}){clone.textContent='이름';clone.hidden=false;clone.style.cssText='position:relative;left:0;top:0;transform:none;';}stage.append(clone);document.body.append(stage);})()`);
 const rect=await evaluate("(()=>{const r=document.querySelector('#flat-design-check').firstChild.getBoundingClientRect();return{x:r.x,y:r.y,width:Math.round(r.width),height:Math.round(r.height),scale:1}})()");
 const shot=await send('Page.captureScreenshot',{format:'png',clip:rect});await writeFile(`/private/tmp/neary-updated-ui-${id}.png`,Buffer.from(shot.data,'base64'));
 await evaluate("document.getElementById('flat-design-check').remove()");
 const reference=await readFile(`/private/tmp/neary-ui-change-reference/${id}.png`);
 const difference=await evaluate(`(async()=>{const load=src=>new Promise((r,j)=>{const i=new Image();i.onload=()=>r(i);i.onerror=j;i.src=src;});const[a,b]=await Promise.all([load('data:image/png;base64,${shot.data}'),load('data:image/png;base64,${reference.toString('base64')}')]);const c=document.createElement('canvas');c.width=${rect.width};c.height=${rect.height};const x=c.getContext('2d',{willReadFrequently:true});x.drawImage(a,0,0);const p=x.getImageData(0,0,c.width,c.height).data;x.fillStyle='#bfbfbf';x.fillRect(0,0,c.width,c.height);x.drawImage(b,0,0);const q=x.getImageData(0,0,c.width,c.height).data;let sum=0;for(let i=0;i<p.length;i++)if(i%4!==3)sum+=Math.abs(p[i]-q[i]);return sum/(c.width*c.height*3);})()`);
 assert.ok(difference<5,`${id} 피그마 비교 ${difference}`);return{size:[rect.width,rect.height],meanRGB:difference};
}
const inspect=selector=>evaluate(`(()=>{const r=document.querySelector(${JSON.stringify(selector)}),c=r.querySelector('.entry-card'),b=c.getBoundingClientRect(),s=getComputedStyle(c),h=getComputedStyle(c.querySelector('h1')),p=getComputedStyle(c.querySelector('.space-tutorial-body'));return{size:[b.width,b.height],top:b.y,padding:[s.paddingTop,s.paddingRight],gap:s.gap,title:c.querySelector('h1').textContent,body:c.querySelector('.space-tutorial-body').textContent,font:[h.fontSize,h.fontWeight,h.lineHeight,p.fontSize,p.fontWeight,p.lineHeight],background:s.backgroundColor,radius:s.borderRadius,blur:s.backdropFilter,role:r.getAttribute('role'),inert:document.querySelector('canvas').inert};})()`);
const click=action=>evaluate(`document.querySelector('[data-tutorial-action="${action}"]').click()`);
try{
 await send('Page.enable');await send('Runtime.enable');await send('Emulation.setDeviceMetricsOverride',{width:1920,height:1080,deviceScaleFactor:1,mobile:false});
 await send('Page.navigate',{url});await until('Boolean(document.querySelector("[name=email]"))','로그인');await finishEntryPreview(evaluate);await until('window.spaceVR?.entered&&!document.getElementById("entry-root")','접속');
 await keys(['KeyW']);await until('Boolean(document.querySelector("[data-tutorial-step=plaza]"))','광장');await keys([]);await click('next');await click('close');
 await walkTo(0,14.85);
 let nameVisible=false;
 for(const character of await evaluate('window.spaceVR.npcs.characters.slice().sort((a,b)=>Math.hypot(a.position[0],a.position[2]-14.85)-Math.hypot(b.position[0],b.position[2]-14.85))')){
  const p=await evaluate('window.spaceVR.position'),d=[character.position[0]-p[0],character.position[1]+1.35-p[1]-1.65,character.position[2]-p[2]],length=Math.hypot(...d);await look(d.map(v=>v/length));
  nameVisible=await evaluate("[...document.querySelectorAll('.npc-nameplate')].some(e=>!e.hidden&&e.getBoundingClientRect().left>0&&e.getBoundingClientRect().right<innerWidth)");if(nameVisible)break;
 }
 assert.equal(nameVisible,true,'실제 NPC 머리 위 이름표 표시');await evaluate('document.fonts.ready');
 const nameplate=await evaluate("(()=>{const e=[...document.querySelectorAll('.npc-nameplate')].find(e=>!e.hidden),s=getComputedStyle(e),b=e.getBoundingClientRect();return{text:e.textContent,size:[b.width,b.height],padding:[s.paddingTop,s.paddingRight],radius:s.borderRadius,font:[s.fontSize,s.fontWeight,s.lineHeight,s.letterSpacing],background:s.backgroundColor,blur:s.backdropFilter};})()");
 assert.deepEqual(nameplate.padding,['6px','24px']);assert.equal(nameplate.radius,'4px');assert.equal(nameplate.size[1],32);assert.deepEqual(nameplate.font,['14px','500','20px','0.04px']);assert.equal(nameplate.background,'rgba(23, 24, 26, 0.6)');assert.equal(nameplate.blur,'blur(25px)');
 const nicknameReference=await captureFlat('.npc-nameplate:not([hidden])','nickname',{name:true});
 const xrLabels=await evaluate("(()=>{if(!window.__spaceQA)return null;const a=[];window.__spaceQA.scene.getObjectByName('Terrace_NPC_users').traverse(o=>{if(o.isSprite)a.push({size:[o.material.map.image.width,o.material.map.image.height],ratio:o.scale.y/o.scale.x})});return a})()");if(xrLabels){assert.equal(xrLabels.length,4);for(const label of xrLabels){assert.deepEqual(label.size,[146,64]);assert.ok(Math.abs(label.ratio-32/73)<1e-12);}}
 await look([0,0,-1]);await walkTo(0,11);await until('Boolean(document.querySelector("[data-tutorial-step=relationship]"))','중앙 진입 안내');
 const intro=await inspect('[data-tutorial-step=relationship]');assert.deepEqual(intro.size,[594,218]);assert.equal(intro.body,'각 관계의 방을 구경하고 궁금한 방을 선택하여 시간을 가져보세요.');assert.deepEqual(intro.font,['28px','600','36px','18px','400','26px']);assert.equal(intro.inert,false);
 assert.equal(await evaluate("getComputedStyle(document.querySelector('[data-tutorial-action=relationship-next]')).pointerEvents"),'auto');
 await evaluate("document.querySelector('[data-tutorial-action=relationship-next]').focus()");const introReference=await captureFlat('.relationship-tutorial-card','relationship-intro');
 if(process.argv.includes('--browse')){
  await evaluate('document.querySelector("canvas").focus()');await until('!document.querySelector("[data-tutorial-step=relationship]")','첫 안내 자동 종료');
  await walkTo(-3,10.8);await walkTo(-6.5,10.1);const entrance=gatheringEntrances().find(e=>e.id==='grand-lounge');
  await walkTo(entrance.x+entrance.dx*(entrance.radius+.6),entrance.z+entrance.dz*(entrance.radius+.6),true);
 }else await click('relationship-next');
 const details=await inspect('[data-tutorial-step=relationship-details]');assert.deepEqual(details.size,[594,256]);assert.equal(details.top,413);assert.equal(details.title,'[관계의 방]을 알려드릴게요.');assert.equal(details.inert,true);assert.equal(details.role,'dialog');assert.deepEqual(details.font,['28px','600','36px','18px','400','26px']);
 const detailsReference=await captureFlat('.relationship-details-card','relationship-details');
 const stopped=await evaluate('window.spaceVR.position');await keys(['KeyW']);await pause(250);await keys([]);assert.deepEqual(await evaluate('window.spaceVR.position'),stopped,'선택 중 이동 차단');await pause(5100);assert.equal(await evaluate('Boolean(document.querySelector("[data-tutorial-step=relationship-details]"))'),true,'선택 화면은 5초에 닫히지 않음');
 await send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});assert.equal(await evaluate("(()=>{const b=document.querySelector('.relationship-details-card').getBoundingClientRect();return b.left>=0&&b.right<=innerWidth&&b.top>=0&&b.bottom<=innerHeight})()"),true);await send('Emulation.setDeviceMetricsOverride',{width:1920,height:1080,deviceScaleFactor:1,mobile:false});
 await click('relationship-create');await until('Boolean(document.querySelector("[data-section-view=create-server]"))','만들기→준비된 생성 UI');assert.deepEqual(await evaluate("(()=>{const b=document.querySelector('[data-section-view=create-server]').getBoundingClientRect();return[b.width,b.height]})()"),[594,192]);
 await evaluate("document.querySelector('[data-section-action=cancel-server]').click()");await until('Boolean(document.querySelector("[data-tutorial-step=relationship-details]"))','생성 취소→설명 복귀');
 if(process.argv.includes('--browse'))await click('relationship-browse');
 else{
  await click('relationship-create');await evaluate("document.querySelector('[data-section-action=confirm-server]').click()");await until('Boolean(document.querySelector("[data-section-view=content]"))','준비된 콘텐츠 선택 UI');await evaluate("document.querySelector('[data-content=fishing]').click()");assert.equal(await evaluate("document.querySelector('[data-content=fishing]').getAttribute('aria-pressed')"),'true');await keys(['Escape']);await pause(50);await keys([]);
 }
 assert.equal(await evaluate('document.querySelector("canvas").inert'),false);assert.equal(await evaluate('document.activeElement===document.querySelector("canvas")'),true);assert.equal(await evaluate('document.pointerLockElement'),null);
 await walkTo(0,11);await walkTo(-3,10.8);await walkTo(-6.5,10.1);const e=gatheringEntrances().find(e=>e.id==='grand-lounge');await walkTo(e.x+e.dx*(e.radius+.6),e.z+e.dz*(e.radius+.6));
 assert.equal(await evaluate('Boolean(document.querySelector(".space-tutorial-overlay"))'),false,'설명 버튼에서 본 안내는 가구 입구에서도 반복하지 않음');assert.equal(await evaluate('Boolean(document.querySelector(".section-one-card"))'),false);assert.deepEqual(errors,[]);
 console.log(JSON.stringify({url,nameplate,xrLabels,intro,details,reference:{nickname:nicknameReference,intro:introReference,details:detailsReference},createUI:true,cancelBack:true,browse:process.argv.includes('--browse'),contentPreview:!process.argv.includes('--browse'),noFakeServerCreation:true,oncePerConnection:true,focusRestored:true,errors},null,2));
}finally{await keys([]);ws.close();}
