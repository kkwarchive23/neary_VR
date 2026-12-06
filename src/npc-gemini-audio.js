export function pcmBase64(buffer){
 const bytes=new Uint8Array(buffer);let text='';for(let i=0;i<bytes.length;i+=4096)text+=String.fromCharCode(...bytes.subarray(i,i+4096));return btoa(text);
}
export function decodePcm(data){
 if(typeof data!=='string'||data.length>1600000)throw Error('INVALID_AUDIO');
 const raw=atob(data);if(!raw.length||raw.length%2)throw Error('INVALID_AUDIO');
 const samples=new Float32Array(raw.length/2);for(let i=0;i<samples.length;i++){const n=raw.charCodeAt(i*2)|(raw.charCodeAt(i*2+1)<<8);samples[i]=(n>=32768?n-65536:n)/32768;}return samples;
}
// Schedule consecutive PCM chunks on one audio clock, rather than starting a
// separate media element/file for each fragment (which introduces audible gaps).
export function createPcmOutput(context,{onPlaying=()=>{},onIdle=()=>{},maxSeconds=20}={}){
 const sources=new Set(),gain=context.createGain();gain.gain.value=.8;gain.connect(context.destination);let next=0,closed=false;
 function clear(){for(const source of [...sources]){source.onended=null;try{source.stop();}catch{}source.disconnect();}sources.clear();next=0;onIdle();}
 return {
  append(data){
   if(closed)return;const samples=decodePcm(data);if(next-context.currentTime>maxSeconds)throw Error('AUDIO_BACKLOG');
   const buffer=context.createBuffer(1,samples.length,24000);buffer.copyToChannel(samples,0);
   const source=context.createBufferSource();source.buffer=buffer;source.connect(gain);sources.add(source);
   source.onended=()=>{sources.delete(source);source.disconnect();if(!sources.size)onIdle();};
   const start=Math.max(next,context.currentTime+.025);next=start+buffer.duration;source.start(start);onPlaying();
  },
  clear,
  get playing(){return sources.size>0;},get queued(){return sources.size;},
  dispose(){if(closed)return;closed=true;gain.gain.value=0;clear();gain.disconnect();},
 };
}
