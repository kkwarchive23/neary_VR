// Actual Google room inference, synthetic WAV only. No browser or audio devices.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {connectGeminiLive} from '../src/npc-gemini-transport.js';
import {PcmResampler} from '../src/npc-gemini-capture.worklet.js';
import {pcmBase64} from '../src/npc-gemini-audio.js';
import {createRoomConversation} from '../src/npc-room-conversation.js';
const root='http://127.0.0.1:8788',health=await(await fetch(root+'/api/gemini/health')).json(),headers={'Content-Type':'application/json','X-Neary-Token':health.token};
const post=async(path,body)=>{const r=await fetch(root+'/api/gemini/'+path,{method:'POST',headers,body:JSON.stringify(body)}),d=await r.json();assert.equal(r.status,200,d.code);return d;};
const participants=[{id:'qa-room-a',name:'롤리',gender:'female'},{id:'qa-room-b',name:'마이',gender:'male'}],room=createRoomConversation(participants);
const first=await post('token',{context:{kind:'meeting',id:'qa-shared-room',active:true,activity:'campfire',participants}});
let socket,controller,handle=null,parts=0,bytes=0,complete=false,failure=null,inputs=0,outputs=0,openingParts=0,started=Date.now(),shapes=new Set(),stage=0,closeCode=null,recovered=false;
const timeout=setTimeout(()=>controller?.abort(),90000);
async function open(credential,resume){
 stage++;complete=false;failure=null;openingParts=parts;controller=new AbortController();
 socket=await connectGeminiLive({...credential,config:{...credential.config,sessionResumption:resume?{handle:resume}:{}},signal:controller.signal,callbacks:{
  onmessage(m){
   if(m.error)failure=Number(m.error.code);if(m.sessionResumptionUpdate?.resumable&&m.sessionResumptionUpdate.newHandle)handle=m.sessionResumptionUpdate.newHandle;
   const c=m.serverContent;if(c)shapes.add(Object.keys(c).sort().join(','));if(c?.inputTranscription?.text){room.input(c.inputTranscription.text);inputs++;}if(c?.outputTranscription?.text){room.output(c.outputTranscription.text);outputs++;}
   for(const p of c?.modelTurn?.parts??[])if(p.inlineData){parts++;bytes+=Math.floor(p.inlineData.data.length*3/4);}
   if(c?.turnComplete&&parts>openingParts)complete=true;
  },onerror(){failure='connection';},onclose(e){closeCode=e?.code;},
 }});
}
async function waitTurn(){const at=Date.now();while(!complete&&!failure&&Date.now()-at<35000)await new Promise(r=>setTimeout(r,50));assert.equal(failure,null);assert.ok(complete,'actual Google response complete');await new Promise(r=>setTimeout(r,500));}
try{
 await open(first);socket.sendClientContent({turns:[{role:'user',parts:[{text:room.seed(participants[0],false)}]}],turnComplete:true});room.beginUser();
 const wav=await readFile(process.argv[2]??'/private/tmp/neary-user-question.wav');assert.equal(wav.toString('ascii',0,4),'RIFF');let at=12,rate,channels,bits,format,data;
 while(at+8<=wav.length){const name=wav.toString('ascii',at,at+4),size=wav.readUInt32LE(at+4);if(name==='fmt '){format=wav.readUInt16LE(at+8);channels=wav.readUInt16LE(at+10);rate=wav.readUInt32LE(at+12);bits=wav.readUInt16LE(at+22);}if(name==='data')data=wav.subarray(at+8,at+8+size);at+=8+size+(size%2);}
 assert.equal(format,1);assert.equal(bits,16);assert.equal(channels,1);const floats=Float32Array.from({length:data.length/2},(_,i)=>data.readInt16LE(i*2)/32768),resampler=new PcmResampler(rate),chunks=[];
 for(let i=0;i<floats.length;i+=128)resampler.push(floats.subarray(i,i+128),b=>chunks.push(b));
 for(const frame of chunks){socket.sendRealtimeInput({audio:{data:pcmBase64(frame),mimeType:'audio/pcm;rate=16000'}});await new Promise(r=>setTimeout(r,40));}socket.sendRealtimeInput({audioStreamEnd:true});
 await waitTurn();assert.ok(inputs>0&&outputs>0&&parts>0,'audio and shared transcript: '+JSON.stringify({inputs,outputs,parts,shapes:[...shapes]}));const aHandle=handle,secondTurn=room.complete(participants[0]);assert.equal(secondTurn.respond,true);assert.ok(aHandle,'first speaker can resume');
 socket.close();controller.abort();const second=await post('speaker',{id:first.id,speakerId:participants[1].id});
 assert.notEqual(first.config.speechConfig.voiceConfig.prebuiltVoiceConfig.voiceName,second.config.speechConfig.voiceConfig.prebuiltVoiceConfig.voiceName);const before=parts;handle=null;
 await open(second);socket.sendClientContent({turns:[{role:'user',parts:[{text:room.seed(participants[1],true)}]}],turnComplete:true});socket.sendRealtimeInput({text:'지금 본인의 발언 차례입니다. 공유 대화에 자신의 의견 한 가지만 짧게 보태세요.'});await waitTurn();assert.ok(parts>before,'second NPC has actual own voice output');
 const next=room.complete(participants[1]);assert.equal(next.respond,false);assert.equal(room.snapshot.historyCount,3);socket.close();controller.abort();
 try{await open(first,aHandle);}catch(error){if(error.retry===false)throw error;const fresh=await post('speaker',{id:first.id,speakerId:participants[0].id,renew:true});await open(fresh);recovered=true;}
 socket.sendClientContent({turns:[{role:'user',parts:[{text:room.seed(participants[0],false)}]}],turnComplete:true});
 const beforeResume=parts;socket.sendRealtimeInput({text:'여러분 이야기 잘 들었어요. 산책은 언제 하는 편인가요? 짧게 한 문장으로만 답해주세요.'});await waitTurn();assert.ok(parts>beforeResume,'returning speaker responds with preserved context');
 console.log(JSON.stringify({ok:true,realGoogleAudio:true,speakers:2,sharedHistoryCount:room.snapshot.historyCount,resumedFirstSpeaker:!recovered,freshSpeakerRecovery:recovered,parts,bytes,inputPackets:inputs,outputPackets:outputs,totalMs:Date.now()-started,noMicrophoneOrSpeaker:true,noTranscriptLogging:true}));
}catch(error){console.log(JSON.stringify({failed:true,stage,parts,inputs,outputs,complete,closeCode,resumableHandle:Boolean(handle),totalMs:Date.now()-started}));throw error;}finally{clearTimeout(timeout);socket?.close();controller?.abort();await post('end',{id:first.id});}
