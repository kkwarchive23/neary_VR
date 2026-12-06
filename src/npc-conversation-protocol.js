export const SPEECH_END_SILENCE_MS=550;
export function planningQuery(context){
 const p=context?.planning;if(!p)return '';
 const q=new URLSearchParams({planning:'1',phase:p.phase??'place'});
 if(p.place)q.set('place',p.place);if(p.time)q.set('time',p.time);if(p.dateSearch)q.set('date',String(p.dateSearch).slice(0,40));
 return '?'+q;
}

// Bound the stream before decoding audio and reject reordered/incomplete turns.
// Old local companions still return one complete JSON clip.
export async function readNpcReply(response,{onAudio,isCurrent=()=>true}){
 if(!response.headers?.get('content-type')?.includes('application/x-ndjson')){
  const reply=await response.json();if(!isCurrent())return;
  if(reply.silent)return reply;
  await onAudio(reply);return reply;
 }
 const reader=response.body.getReader(),decoder=new TextDecoder();let buffer='',bytes=0,sequence=0,done=null;
 const line=async value=>{
  if(!value.trim())return;if(done)throw Error('AI 음성 순서를 확인해 주세요.');
  const event=JSON.parse(value);
  if(event.event==='audio'){
   if(event.sequence!==sequence++||sequence>64)throw Error('AI 음성 순서를 확인해 주세요.');
   await onAudio(event);
  }else if(event.event==='done'){
   if(!event.silent&&!sequence)throw Error('AI 음성 응답이 비어 있어요.');done=event;
  }else throw Error('AI 응답을 다시 요청해 주세요.');
 };
 try{
  while(isCurrent()){
   const part=await reader.read();if(!isCurrent())return;
   if(part.done){buffer+=decoder.decode();if(buffer)await line(buffer);if(!done)throw Error('AI 응답이 중단됐어요.');return done;}
   bytes+=part.value.byteLength;if(bytes>4000000)throw Error('AI 음성 응답이 너무 길어요.');
   buffer+=decoder.decode(part.value,{stream:true});let end;
   while((end=buffer.indexOf('\n'))!==-1){await line(buffer.slice(0,end));buffer=buffer.slice(end+1);if(!isCurrent())return;}
   if(buffer.length>200000)throw Error('AI 음성 응답이 너무 길어요.');
  }
 }finally{await reader.cancel().catch(()=>{});reader.releaseLock();}
}
