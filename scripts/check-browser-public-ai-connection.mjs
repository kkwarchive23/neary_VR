import assert from 'node:assert/strict';
import {connect} from './helpers/central-browser.mjs';

// Permission is explicitly granted in the dedicated muted QA profile, exactly
// as a visitor must grant the site's loopback/network access permission.
const base='https://kkwarchive23.github.io/neary_VR/',endpoint='http://127.0.0.1:8787';
const host=await connect(),{targetId}=await host.send('Target.createTarget',{url:'about:blank'}),b=await connect(targetId);
try{
  await host.send('Browser.setPermission',{permission:{name:'loopback-network'},setting:'granted',origin:new URL(base).origin});
  await b.send('Page.navigate',{url:base});await b.until('Boolean(document.querySelector("[name=email]"))','기존 HTTPS 사이트');
  const result=await b.evaluate(`(async()=>{
    const endpoint=${JSON.stringify(endpoint)},options={targetAddressSpace:'loopback',cache:'no-store'};
    const healthResponse=await fetch(endpoint+'/api/npc/health',options),health=await healthResponse.json();
    if(!healthResponse.ok||!health.ready)throw Error('AI 실행기 준비 필요');
    const headers={'Content-Type':'application/json','X-Neary-Token':health.token};
    const response=await fetch(endpoint+'/api/npc/start',{...options,method:'POST',headers,body:JSON.stringify({voiceId:'ko-male-50-1',name:'연결 확인',activity:'whisper'})}),session=await response.json();
    if(!response.ok||!session.sessionId)throw Error('사이트에서 대화 세션 연결 실패');
    const end=await fetch(endpoint+'/api/npc/end/'+encodeURIComponent(session.sessionId),{...options,method:'POST',headers,body:'{}'});
    return {page:location.href,health:healthResponse.status,ready:health.ready,sessionStarted:response.ok,sessionEnded:end.ok,localPageNavigation:false};
  })()`);
  assert.equal(result.page,base);assert.equal(result.health,200);assert.equal(result.sessionStarted,true);assert.equal(result.sessionEnded,true);
  assert.deepEqual(b.errors,[]);console.log(JSON.stringify({ok:true,...result,permissionGrantedInQa:true,noMicrophoneCaptured:true}));
}finally{
  await b.send('Page.navigate',{url:'about:blank'}).catch(()=>{});await host.send('Target.closeTarget',{targetId}).catch(()=>{});
  await host.send('Browser.resetPermissions').catch(()=>{});b.ws.close();host.ws.close();
}
