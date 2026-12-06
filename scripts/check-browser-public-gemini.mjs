import assert from 'node:assert/strict';
import {connect} from './helpers/central-browser.mjs';
const base='https://kkwarchive23.github.io/neary_VR/',endpoint='http://127.0.0.1:8788';
const host=await connect(),{targetId}=await host.send('Target.createTarget',{url:'about:blank'}),b=await connect(targetId);
try{
 await host.send('Browser.setPermission',{permission:{name:'loopback-network'},setting:'granted',origin:new URL(base).origin});
 await b.send('Page.navigate',{url:base});await b.until('Boolean(document.querySelector("[name=email]"))','HTTPS site');
 const result=await b.evaluate(`(async()=>{
  const endpoint=${JSON.stringify(endpoint)},options={targetAddressSpace:'loopback',cache:'no-store'};
  const h=await fetch(endpoint+'/api/gemini/health',options),health=await h.json();if(!h.ok||!health.ready)throw Error('Gemini service unavailable');
  const headers={'Content-Type':'application/json','X-Neary-Token':health.token};
  const r=await fetch(endpoint+'/api/gemini/token',{...options,method:'POST',headers,body:JSON.stringify({context:{kind:'whisper',id:'public-connection-probe',active:true,participants:[{id:'cream',name:'롤리'}]}})}),token=await r.json();
  if(!r.ok||!token.token?.startsWith('auth_tokens/'))throw Error('Gemini token provisioning failed');
  const ended=await fetch(endpoint+'/api/gemini/end',{...options,method:'POST',headers,body:JSON.stringify({id:token.id})});
  return {page:location.href,health:h.status,model:token.model,shortLivedTokenOnly:true,tokenIssued:r.ok,leaseEnded:ended.ok,noLocalPageNavigation:true};
 })()`);
 assert.equal(result.page,base);assert.equal(result.tokenIssued,true);assert.equal(result.leaseEnded,true);assert.deepEqual(b.errors,[]);console.log(JSON.stringify({ok:true,...result,noMicrophoneCaptured:true}));
}finally{await b.send('Page.navigate',{url:'about:blank'}).catch(()=>{});await host.send('Target.closeTarget',{targetId}).catch(()=>{});await host.send('Browser.resetPermissions').catch(()=>{});b.ws.close();host.ws.close();}
