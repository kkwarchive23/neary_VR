import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
const url=process.argv[2]??'http://127.0.0.1:4173/section-1.html';
const views=[['create-server',594,192],['content',642,600],['content-selected',596,600],['visibility',594,230],['server-created',594,116],['place',902,600],['schedule',906,600],['complete',594,600]];
const target=(await(await fetch('http://127.0.0.1:9223/json/list')).json()).find(t=>t.type==='page');assert.ok(target);
const ws=new WebSocket(target.webSocketDebuggerUrl);await new Promise(resolve=>ws.onopen=resolve);
const pending=new Map(),errors=[],requests=[];let serial=0;
ws.onmessage=({data})=>{const m=JSON.parse(data);if(m.method==='Runtime.exceptionThrown')errors.push(m.params.exceptionDetails.exception?.description??m.params.exceptionDetails.text);if(m.method==='Network.requestWillBeSent')requests.push(m.params.request.url);if(!m.id)return;const p=pending.get(m.id);pending.delete(m.id);m.error?p.reject(new Error(m.error.message)):p.resolve(m.result);};
function send(method,params={}){return new Promise((resolve,reject)=>{const id=++serial;pending.set(id,{resolve,reject});ws.send(JSON.stringify({id,method,params}));});}
async function evaluate(expression){const r=await send('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true});assert.ok(!r.exceptionDetails,JSON.stringify(r.exceptionDetails));return r.result.value;}
const pause=ms=>new Promise(r=>setTimeout(r,ms));
async function until(expression){const end=Date.now()+20000;while(!await evaluate(expression)){assert.ok(Date.now()<end,expression);await pause(40);}}
const results=[];
try{
 await send('Runtime.enable');await send('Network.enable');await send('Page.enable');
 await send('Emulation.setDeviceMetricsOverride',{width:1920,height:1080,deviceScaleFactor:1,mobile:false});
 const separator=url.includes('?')?'&':'?';await send('Page.navigate',{url:url+separator+'present=1#create-server'});
 await until('Boolean(document.querySelector(".section-one-card"))');await evaluate('document.fonts.ready');
 for(const [view,width,height] of views){
  await evaluate(`location.hash=${JSON.stringify(view)}`);await until(`document.querySelector('[data-section-view="${view}"]')!==null`);
  await evaluate('Promise.all([...document.querySelectorAll(".section-one-card img")].map(i=>i.decode()))');await pause(80);
  const info=await evaluate(`(()=>{const c=document.querySelector('.section-one-card'),r=c.getBoundingClientRect(),s=getComputedStyle(c),h=getComputedStyle(c.querySelector('h1'));return {view:c.dataset.sectionView,rect:[r.x,r.y,r.width,r.height],padding:[s.paddingTop,s.paddingRight],font:[h.fontFamily,h.fontSize,h.fontWeight,h.lineHeight,h.letterSpacing],color:h.color,background:s.backgroundColor,radius:s.borderRadius,blur:s.backdropFilter,images:[...c.querySelectorAll('img')].map(i=>{const b=i.getBoundingClientRect(),s=getComputedStyle(i);return {file:i.currentSrc.split('/').at(-1),natural:[i.naturalWidth,i.naturalHeight],rect:[b.x-r.x,b.y-r.y,b.width,b.height],objectFit:s.objectFit,position:[s.left,s.top]};})};})()`);
  assert.deepEqual(info.rect.slice(2),[width,height],view+' 디자인 크기');
  assert.ok(Math.abs(info.rect[0]-(1920-width)/2)<.01);assert.ok(Math.abs(info.rect[1]-(1080-height)/2-(['create-server','visibility'].includes(view)?1:0))<.01);
  assert.deepEqual(info.padding,view==='schedule'?['24px','24px']:['40px','48px']);
  assert.ok(info.font[0].includes('Wanted Sans'));assert.deepEqual(info.font.slice(1),['28px','600','36px','0.04px']);
  assert.equal(info.color,'rgb(239, 238, 236)');assert.equal(info.radius,'12px');assert.equal(info.blur,'blur(25px)');
  assert.equal(info.background,['place','schedule','complete'].includes(view)?'rgba(0, 0, 0, 0.6)':'rgba(23, 24, 26, 0.6)');
  for(const image of info.images)assert.ok(image.natural.every(n=>n>0));
  for(const image of info.images.filter(i=>i.file.endsWith('.svg')))assert.deepEqual(image.rect.slice(2),image.file==='remove.svg'?[24,24]:[18,18]);
  const shot=await send('Page.captureScreenshot',{format:'png',clip:{x:info.rect[0],y:info.rect[1],width,height,scale:1}});await writeFile(`/private/tmp/neary-section-1-${view}.png`,Buffer.from(shot.data,'base64'));
  if(!url.startsWith('https:')){
   const reference=await readFile(`/private/tmp/neary-section-1-reference/${view}.png`);
   info.referenceDifference=await evaluate(`(async()=>{const load=src=>new Promise((resolve,reject)=>{const i=new Image();i.onload=()=>resolve(i);i.onerror=reject;i.src=src;});const [a,b]=await Promise.all([load('data:image/png;base64,${shot.data}'),load('data:image/png;base64,${reference.toString('base64')}')]);const canvas=document.createElement('canvas');canvas.width=${width};canvas.height=${height};const ctx=canvas.getContext('2d',{willReadFrequently:true});ctx.drawImage(a,0,0);const actual=ctx.getImageData(0,0,canvas.width,canvas.height).data;ctx.fillStyle='#bfbfbf';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(b,0,0);const expected=ctx.getImageData(0,0,canvas.width,canvas.height).data;let sum=0,changed=0;for(let p=0;p<actual.length;p+=4){let d=0;for(let c=0;c<3;c++){sum+=Math.abs(actual[p+c]-expected[p+c]);d=Math.max(d,Math.abs(actual[p+c]-expected[p+c]));}if(d>24)changed++;}return{meanRGB:sum/(canvas.width*canvas.height*3),changedFraction:changed/(canvas.width*canvas.height)};})()`);
  }
  if(info.referenceDifference){assert.ok(info.referenceDifference.meanRGB<5,view+' 피그마 이미지/색상 비교');assert.ok(info.referenceDifference.changedFraction<.04,view+' 피그마 슬롯/타이포 비교');}
  results.push(info);console.log(`${view}: ${width}×${height}, 원본 자산 ${info.images.length}개, 스타일 확인`);
 }
 await evaluate("location.hash='content'");await until("document.querySelector('[data-section-view=content]')!==null");
 await evaluate("document.querySelector('[data-content=fishing]').click()");
 assert.deepEqual(await evaluate("[...document.querySelectorAll('[data-content]')].map(b=>[b.dataset.content,b.getAttribute('aria-pressed'),b.getBoundingClientRect().width,b.getBoundingClientRect().height])"),[['fishing','true',267,362],['campfire','false',221,300]]);
 await evaluate("document.querySelector('[data-content=campfire]').click()");
 assert.deepEqual(await evaluate("[...document.querySelectorAll('[data-content]')].map(b=>[b.dataset.content,b.getAttribute('aria-pressed'),b.getBoundingClientRect().width,b.getBoundingClientRect().height])"),[['fishing','false',221,300],['campfire','true',267,362]]);
 await evaluate("location.hash='schedule'");await until("document.querySelector('[data-time]')!==null");await evaluate(`document.querySelector('[data-time="17:00"]').click()`);
 assert.equal(await evaluate("document.querySelector('[data-time][aria-pressed=true]').dataset.time"),'17:00');
 assert.equal(await evaluate('Boolean(window.spaceVR||window.__spaceQA||document.querySelector("canvas"))'),false,'미리보기는 3D 공간을 초기화하지 않음');
 assert.equal(requests.some(u=>/maps\.google|maps\.googleapis|\.glb(?:$|\?)/.test(u)),false,'외부 API/위치/모델 기능 미연결');
 await send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
 for(const [view] of views){await evaluate(`location.hash=${JSON.stringify(view)}`);await until(`Boolean(document.querySelector('[data-section-view="${view}"]'))`);assert.equal(await evaluate("(()=>{const r=document.querySelector('.section-one-card').getBoundingClientRect();return r.left>=0&&r.right<=innerWidth+.1})()"),true,view+' 좁은 화면 가로 넘침 없음');}
 assert.deepEqual(errors,[]);console.log(JSON.stringify({url,results,selectionStates:true,mobile:true,spaceAndAPIsUntouched:true,errors},null,2));
}finally{await send('Emulation.setDeviceMetricsOverride',{width:1920,height:1080,deviceScaleFactor:1,mobile:false});ws.close();}
