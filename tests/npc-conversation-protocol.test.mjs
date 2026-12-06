import test from 'node:test';
import assert from 'node:assert/strict';
import {readNpcReply,planningQuery,SPEECH_END_SILENCE_MS} from '../src/npc-conversation-protocol.js';

const event={event:'audio',sequence:0,voiceId:'ko-female-20-1',mime:'audio/wav',audio:'AAAA',text:'같이 정해 볼까요?'};
const response=lines=>new Response(lines.map(l=>JSON.stringify(l)+'\n').join(''),{headers:{'Content-Type':'application/x-ndjson'}});
test('audio is delivered before turn completion across fragmented UTF-8 network reads',async()=>{
 let push,received=[],finished=false;
 const source=new ReadableStream({start(c){push=c;}}),result=readNpcReply(new Response(source,{headers:{'Content-Type':'application/x-ndjson'}}),{onAudio:x=>received.push(x)}).then(x=>{finished=true;return x;});
 const bytes=new TextEncoder().encode(JSON.stringify(event)+'\n');
 for(let i=0;i<bytes.length;i+=7)push.enqueue(bytes.slice(i,i+7));
 await new Promise(r=>setTimeout(r,0));assert.deepEqual(received,[event]);assert.equal(finished,false);
 push.enqueue(new TextEncoder().encode('{"event":"done","timings":{"firstAudioMs":1200}}\n'));push.close();
 assert.equal((await result).timings.firstAudioMs,1200);
});
test('stream order, incomplete responses and provider errors never become valid replies',async()=>{
 for(const events of [[{...event,sequence:1}],[event],[{event:'done'}],[{event:'error'}],[event,{event:'done'},event]])await assert.rejects(readNpcReply(response(events),{onAudio(){}}));
});
test('ending a conversation cancels the reader and discards remaining audio',async()=>{
 let current=true,count=0,cancelled=false;
 const stream=new ReadableStream({start(c){c.enqueue(new TextEncoder().encode(JSON.stringify(event)+'\n'+JSON.stringify({...event,sequence:1})+'\n'));},cancel(){cancelled=true;}});
 await readNpcReply(new Response(stream,{headers:{'Content-Type':'application/x-ndjson'}}),{isCurrent:()=>current,onAudio(){count++;current=false;}});
 assert.equal(count,1);assert.ok(cancelled);
});
test('older local companions retain their JSON reply path and silent turns stay silent',async()=>{
 let count=0;await readNpcReply(Response.json({...event,mime:'audio/mp4'}),{onAudio(){count++;}});
 const silent=await readNpcReply(response([{event:'done',silent:true}]),{onAudio(){count++;}});
 assert.equal(count,1);assert.ok(silent.silent);
});
test('planning sends the actual selected stage, date and time locally without changing the call key',()=>{
 assert.equal(planningQuery({}), '');
 const q=new URLSearchParams(planningQuery({planning:{phase:'schedule',place:'cafe',time:'14:00',dateSearch:'2026.12.12'}}).slice(1));
 assert.equal(q.get('planning'),'1');assert.equal(q.get('time'),'14:00');assert.equal(q.get('date'),'2026.12.12');
 assert.equal(SPEECH_END_SILENCE_MS,550);
});
