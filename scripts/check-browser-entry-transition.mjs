import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {connect} from './helpers/central-browser.mjs';

const baseline=process.argv.includes('--baseline'),baselinePath=new URL('../tests/helpers/entry-transition-baseline.json',import.meta.url);
const host=await connect(),{targetId}=await host.send('Target.createTarget',{url:'about:blank'}),b=await connect(targetId),{send,evaluate,until,pause}=b;
const held=[];b.ws.addEventListener('message',({data})=>{const m=JSON.parse(data);if(m.method==='Fetch.requestPaused')held.push(m.params.requestId);});
const results=[];
const snapshot=()=>evaluate(`(()=>{const p=document.querySelector('#entry-root>.entry-card'),s=getComputedStyle(p),r=p.getBoundingClientRect(),h=p.querySelector('h1'),t=getComputedStyle(h),button=p.querySelector('.entry-button'),bs=button&&getComputedStyle(button);return {step:p.dataset.step,width:r.width,height:r.height,padding:s.padding,bg:s.backgroundColor,blur:s.backdropFilter,radius:s.borderRadius,title:[t.fontFamily,t.fontSize,t.fontWeight,t.lineHeight,t.color],button:bs&&[bs.fontFamily,bs.fontSize,bs.fontWeight,bs.height,bs.borderRadius,bs.color],center:[r.x+r.width/2,r.y+r.height/2]};})()`);
const settle=()=>pause(430);
async function checkpoint(){await settle();await until('document.querySelector("#entry-root>.entry-card").getAnimations({subtree:true}).length===0','전환 완료');const s=await snapshot();if(!baseline){assert.equal(await evaluate('document.querySelector("#entry-root>.entry-card")===window.__entryCard'),true,'같은 카드 유지');assert.equal(await evaluate('document.querySelector(".entry-backdrop")===window.__entryBackdrop'),true,'같은 블러 배경 유지');assert.equal(await evaluate('document.querySelector("#entry-root>.entry-card").getAnimations().length'),0,'전환 후 고정 크기 애니메이션 해제');}return s;}
async function submit(){await evaluate('document.querySelector("#entry-root>.entry-card").requestSubmit();true');}
try{
  await send('Fetch.enable',{patterns:[{urlPattern:'*/src/main.js*',requestStage:'Request'}]});
  for(const [width,height] of [[1600,1000],[390,844],[320,640]]){
    await send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:width<650});
    await send('Page.navigate',{url:'http://127.0.0.1:4173/'});await until('Boolean(document.querySelector("[name=email]"))','로그인');await evaluate('document.fonts.ready.then(()=>true)');
    await evaluate('window.__entryCard=document.querySelector("#entry-root>.entry-card");window.__entryBackdrop=document.querySelector(".entry-backdrop");true');
    const steps=[await checkpoint()];
    await evaluate('document.querySelector("[name=email]").value="preview@example.com";document.querySelector("[name=password]").value="preview";true');await submit();
    await evaluate('document.querySelector("[name=name]").focus();true');await send('Input.insertText',{text:'미리보기'});
    assert.equal(await evaluate('document.querySelector("[name=name]").value'),'미리보기','전환 중에도 바로 입력 가능');
    if(!baseline){
      const frames=await evaluate(`new Promise(resolve=>{const start=performance.now(),frames=[];function tick(){const p=document.querySelector('#entry-root>.entry-card'),s=getComputedStyle(p),r=p.getBoundingClientRect();frames.push({height:r.height,opacity:Number(s.opacity),contentOpacity:Number(getComputedStyle(p.firstElementChild).opacity),same:p===window.__entryCard});if(performance.now()-start<350)requestAnimationFrame(tick);else resolve(frames);}requestAnimationFrame(tick);})`);
      assert.ok(frames.every(f=>f.opacity===1&&f.same),'전환 중 카드가 사라지거나 교체되지 않음');
      assert.ok(frames.some(f=>f.contentOpacity<.99),'내용만 부드럽게 표시');
      if(height>680)assert.ok(frames.some(f=>f.height>601&&f.height<707),'로그인→본인 인증 높이가 연속적으로 변경됨');
    }
    steps.push(await checkpoint());
    await evaluate('document.querySelector("[name=birth]").value="2000.01.01";document.querySelector("[name=phone]").value="010-1234-5678";document.querySelector("[name=code]").value="123456";true');await submit();
    await until('document.querySelector(".entry-card")?.dataset.step==="avatar"','아바타');steps.push(await checkpoint());
    await evaluate('document.querySelector("[data-action=next-avatar]").click();true');await until('!document.querySelector(".entry-avatar-slot").dataset.switching','아바타 전환 완료');
    assert.equal(await evaluate('document.querySelectorAll(".entry-avatar-slot>.entry-avatar").length'),1,'아바타 전환 정리');
    await submit();steps.push(await checkpoint());
    assert.equal(await evaluate('document.querySelector("[name=nickname]").value'),'마이');
    await submit();await until('document.querySelector(".entry-map")?.dataset.status==="ready"','동네 화면');steps.push(await checkpoint());
    await submit();await until('document.querySelector(".entry-card")?.dataset.step==="connecting"','접속 안내');steps.push(await checkpoint());
    assert.ok(held.length,'공간 import를 잠시 보류해 안내 UI 검사');
    await send('Fetch.failRequest',{requestId:held.shift(),errorReason:'Failed'});await until('document.querySelector("[data-action=retry-space]")','접속 실패 재시도');steps.push(await checkpoint());
    assert.equal(await evaluate('document.querySelector("#entry-root>.entry-card").getAttribute("role")'),'alert');
    if(!baseline){
      const data=await send('Page.captureScreenshot',{format:'png'});await writeFile(`/private/tmp/neary-entry-transition-${width}.png`,Buffer.from(data.data,'base64'));
    }
    results.push({width,height,steps});
  }
  if(baseline)await writeFile(baselinePath,JSON.stringify(results,null,2));
  else{
    assert.deepEqual(results,JSON.parse(await readFile(baselinePath,'utf8')),'타이포·패딩·컬러·각 단계 최종 크기는 이전 디자인과 동일');
    await send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
    await send('Page.navigate',{url:'http://127.0.0.1:4173/'});await until('Boolean(document.querySelector("[name=email]"))','동작 줄이기 로그인');
    await evaluate('document.querySelector("[name=email]").value="preview@example.com";document.querySelector("[name=password]").value="preview";true');await submit();
    assert.equal(await evaluate('document.querySelector("#entry-root>.entry-card").getAnimations({subtree:true}).length'),0,'동작 줄이기는 즉시 전환');
    await send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'no-preference'}]});
    await evaluate('document.querySelector("[data-action=pass-preview]").click();true');await until('document.querySelector(".entry-card")?.dataset.step==="avatar"','빠른 이동');
    await submit();await submit();await until('document.querySelector("#entry-root>.entry-card").getAnimations({subtree:true}).length===0','빠른 전환 정리',5000);assert.equal(await evaluate('document.querySelector(".entry-card").dataset.step'),'location');
    assert.equal(await evaluate('document.querySelector("#entry-root>.entry-card").getAnimations({subtree:true}).length'),0,'빠른 전환 뒤 남은 애니메이션 없음');
    await send('Emulation.setDeviceMetricsOverride',{width:1600,height:1000,deviceScaleFactor:1,mobile:false});
    await send('Page.navigate',{url:'http://127.0.0.1:4173/'});await until('Boolean(document.querySelector("[name=email]"))','리사이즈 검사');
    await evaluate('document.querySelector("[name=email]").value="preview@example.com";document.querySelector("[name=password]").value="preview";true');await submit();
    await send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
    await until('document.querySelector("#entry-root>.entry-card").getAnimations().length===0','리사이즈 중 크기 전환 해제',5000);
    const resized=await snapshot();assert.equal(resized.width,358);assert.equal(resized.height,707);
  }
  console.log(JSON.stringify({ok:true,baseline,viewports:results.map(r=>({width:r.width,heights:r.steps.map(s=>[s.step,s.height])})),persistentSurface:!baseline,designPreserved:!baseline}));
}finally{await send('Page.navigate',{url:'about:blank'}).catch(()=>{});await host.send('Target.closeTarget',{targetId}).catch(()=>{});b.ws.close();host.ws.close();}
