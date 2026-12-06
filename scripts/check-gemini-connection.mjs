// Real Gemini inference, synthetic WAV input, no microphone/speaker/output file.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {connectGeminiLive} from '../src/npc-gemini-transport.js';
import {PcmResampler} from '../src/npc-gemini-capture.worklet.js';
import {pcmBase64} from '../src/npc-gemini-audio.js';
const root='http://127.0.0.1:8788',health=await(await fetch(root+'/api/gemini/health')).json();
const response=await fetch(root+'/api/gemini/token',{method:'POST',headers:{'Content-Type':'application/json','X-Neary-Token':health.token},body:JSON.stringify({context:{kind:'whisper',id:'qa-gemini-stream',active:true,participants:[{id:'cream',name:'롤리',gender:'female'}]}})});
const credentials=await response.json();assert.equal(response.status,200,credentials.code);
let session,frames=0,parts=0,bytes=0,firstAudio=null,complete=false,failure=null;const started=Date.now(),cancel=new AbortController(),timer=setTimeout(()=>cancel.abort(),45000);
try{
 session=await connectGeminiLive({...credentials,signal:cancel.signal,callbacks:{onmessage(m){if(m.error)failure=Number(m.error.code);for(const part of m.serverContent?.modelTurn?.parts??[]){if(part.inlineData){parts++;bytes+=Math.floor(part.inlineData.data.length*3/4);firstAudio??=Date.now();}}if(m.serverContent?.turnComplete)complete=true;},onerror(){failure='connection';},onclose(){}}});
 const wav=await readFile(process.argv[2]??'/private/tmp/neary-user-question.wav');assert.equal(wav.toString('ascii',0,4),'RIFF');let at=12,rate,channels,bits,format,data;
 while(at+8<=wav.length){const name=wav.toString('ascii',at,at+4),size=wav.readUInt32LE(at+4);if(name==='fmt '){format=wav.readUInt16LE(at+8);channels=wav.readUInt16LE(at+10);rate=wav.readUInt32LE(at+12);bits=wav.readUInt16LE(at+22);}if(name==='data')data=wav.subarray(at+8,at+8+size);at+=8+size+(size%2);}
 assert.equal(format,1);assert.equal(bits,16);assert.equal(channels,1);const floats=Float32Array.from({length:data.length/2},(_,i)=>data.readInt16LE(i*2)/32768),resampler=new PcmResampler(rate),chunks=[];
 for(let i=0;i<floats.length;i+=128)resampler.push(floats.subarray(i,i+128),buffer=>chunks.push(buffer));
 for(const frame of chunks){session.sendRealtimeInput({audio:{data:pcmBase64(frame),mimeType:'audio/pcm;rate=16000'}});frames++;await new Promise(r=>setTimeout(r,40));}
 session.sendRealtimeInput({audioStreamEnd:true});const sentAt=Date.now();
 while(!complete&&!failure&&Date.now()-sentAt<30000)await new Promise(r=>setTimeout(r,50));
 assert.equal(failure,null);assert.ok(complete&&parts>0&&bytes>0,'Gemini actual audio response');
 console.log(JSON.stringify({ok:true,model:credentials.model,realGoogleAudio:true,syntheticWavOnly:true,frames,parts,bytes,firstAudioAfterInputMs:firstAudio-sentAt,totalMs:Date.now()-started,noMicrophoneOrSpeaker:true}));
}finally{clearTimeout(timer);session?.close();cancel.abort();await fetch(root+'/api/gemini/end',{method:'POST',headers:{'Content-Type':'application/json','X-Neary-Token':health.token},body:JSON.stringify({id:credentials.id})});}
