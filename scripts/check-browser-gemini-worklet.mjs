import assert from 'node:assert/strict';
import {readdir,readFile} from 'node:fs/promises';
import {connect} from './helpers/central-browser.mjs';
let url;
for(const path of await readdir('dist/assets')){
 if(!/^main-.*\.js$/.test(path))continue;
 for(const m of (await readFile('dist/assets/'+path,'utf8')).matchAll(/data:[^"\s]+;base64,[A-Za-z0-9+/=]+/g)){
  if(Buffer.from(m[0].split(',')[1],'base64').toString().includes('registerProcessor'))url=m[0];
 }
}
assert.ok(url,'production worklet bundled');
const host=await connect(),{targetId}=await host.send('Target.createTarget',{url:'about:blank'}),b=await connect(targetId);
try{
 await b.send('Page.navigate',{url:'http://127.0.0.1:4173/scripts/fixtures/gemini-conversation.html'});await b.until('Boolean(window.__geminiQA)','fixture');
 const result=await b.evaluate(`(async()=>{const c=new OfflineAudioContext(1,16800,48000);await c.audioWorklet.addModule(${JSON.stringify(url)});const capture=new AudioWorkletNode(c,'neary-gemini-capture'),tone=c.createOscillator(),mute=c.createGain();mute.gain.value=0;tone.connect(capture);capture.connect(mute);mute.connect(c.destination);let frames=0,samples=0;capture.port.onmessage=e=>{frames++;samples+=e.data.byteLength/2;};tone.start();await c.startRendering();await new Promise(r=>setTimeout(r,50));tone.stop();capture.disconnect();mute.disconnect();return {frames,samples,state:c.state};})()`);
 assert.ok(result.frames>=3);assert.equal(result.samples,result.frames*640);assert.equal(result.state,'closed');assert.deepEqual(b.errors,[]);console.log(JSON.stringify({ok:true,productionWorklet:true,syntheticToneOnly:true,muted:true,...result}));
}finally{await b.send('Page.navigate',{url:'about:blank'}).catch(()=>{});await host.send('Target.closeTarget',{targetId}).catch(()=>{});b.ws.close();host.ws.close();}
