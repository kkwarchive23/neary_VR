// Sends a pre-recorded synthetic fixture; never opens a microphone or speaker.
import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {readNpcReply} from '../src/npc-conversation-protocol.js';
const base='http://127.0.0.1:8787',health=await(await fetch(base+'/api/npc/health')).json();
assert.ok(health.ready&&health.streaming);
const audio=await readFile(process.argv[2]??'/private/tmp/neary-user-question.wav'),measurements=[];
for(let i=0;i<3;i++){
 const headers={'X-Neary-Token':health.token,'Content-Type':'application/json'};
 const {sessionId}=await(await fetch(base+'/api/npc/start',{method:'POST',headers,body:JSON.stringify({voiceId:'ko-female-20-1',name:'롤리'})})).json();
 try{
  const started=performance.now();let first=null,count=0;
  const response=await fetch(base+'/api/npc/turn/'+sessionId+'?planning=1&phase=schedule&place=cafe&time=14%3A00',{method:'POST',headers:{...headers,'Content-Type':'audio/wav',Accept:'application/x-ndjson'},body:audio});assert.ok(response.ok);
  const result=await readNpcReply(response,{async onAudio(part){if(first===null){first=Math.round(performance.now()-started);await writeFile('/private/tmp/neary-first-reply-chunk.wav',Buffer.from(part.audio,'base64'));}count++;assert.equal(part.voiceId,'ko-female-20-1');assert.equal(part.mime,'audio/wav');}});
  const m={firstAudioMs:first,totalMs:Math.round(performance.now()-started),chunks:count,server:result.timings};assert.ok(first!==null&&count>1);measurements.push(m);console.log(JSON.stringify(m));
 }finally{await fetch(base+'/api/npc/end/'+sessionId,{method:'POST',headers,body:'{}'});}
}
console.log(JSON.stringify({medianFirstAudioMs:measurements.map(m=>m.firstAudioMs).sort((a,b)=>a-b)[1],syntheticFixture:true,noAudioPlayback:true}));
