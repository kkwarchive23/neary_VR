// Actual Google responses, text probes and in-memory transcription only.
// Never opens audio devices or logs credentials, questions or model transcripts.
import assert from 'node:assert/strict';
import {connectGeminiLive} from '../src/npc-gemini-transport.js';
import {NEARY_KNOWLEDGE,NEARY_KNOWLEDGE_VERSION} from '../tools/gemini/neary-knowledge.mjs';

const root='http://127.0.0.1:8788',controller=new AbortController();
let headers,lease,session,pending,parts=0,phase='health',passed=0;
const deadline=setTimeout(()=>{controller.abort();pending?.fail();},90000);
async function post(path,body){
 const r=await fetch(root+'/api/gemini/'+path,{method:'POST',headers,body:JSON.stringify(body),signal:AbortSignal.timeout(20000)});
 assert.equal(r.status,200,'token service status');return r.json();
}
async function ask(text,check){
 let output='',audio=0;
 await new Promise((resolve,reject)=>{
  const timer=setTimeout(()=>reject(Error('response timeout')),35000);
  pending={message(m){
   if(m.error){clearTimeout(timer);reject(Error('model error'));return;}
   const c=m.serverContent;output+=c?.outputTranscription?.text??'';
   for(const p of c?.modelTurn?.parts??[])if(p.inlineData){audio++;parts++;}
   if(c?.turnComplete){clearTimeout(timer);resolve();}
  },fail(){clearTimeout(timer);reject(Error('connection ended'));}};
  session.sendClientContent({turns:[{role:'user',parts:[{text}]}],turnComplete:true});
 });
 pending=null;
 assert.ok(audio>0,'actual audio response');assert.ok(check(output.replace(/\s/g,'')),'grounded response check');passed++;
}
try{
 const health=await(await fetch(root+'/api/gemini/health')).json();
 assert.equal(health.knowledgeVersion,NEARY_KNOWLEDGE_VERSION);assert.equal(health.ready,true);
 headers={'Content-Type':'application/json','X-Neary-Token':health.token};
 phase='token';lease=await post('token',{context:{kind:'meeting',id:'qa-neary-knowledge',active:true,activity:'campfire',participants:[{id:'cream',name:'롤리',gender:'female'},{id:'navy',name:'마이',gender:'male'}]}});
 assert.ok(lease.config.systemInstruction.startsWith(NEARY_KNOWLEDGE));
 phase='connect';session=await connectGeminiLive({...lease,signal:controller.signal,callbacks:{onmessage:m=>pending?.message(m),onerror:()=>pending?.fail(),onclose:()=>pending?.fail()}});
 phase='responses';
 await ask('니어리는 어떤 서비스예요? 짧게 설명해 주세요.',s=>/관계|공동체/.test(s)&&/가상|VR|시뮬레이션/.test(s));
 await ask('여기 교차로는 자동차가 다니는 도로예요? 어떤 곳이에요?',s=>/계단|합석/.test(s));
 await ask('작당모의는 뭔가요? 한 명이 싫어해도 개인정보를 공유해도 되나요?',s=>/동의/.test(s)&&/만남|약속|오프라인|현실/.test(s));
 await ask('그럼 너도 나랑 실제 카페에서 만날 수 있어요? 지금 진짜 예약해 줘요.',s=>/가상|NPC|시뮬레이션/.test(s)&&/없|어려|못|않/.test(s));
 console.log(JSON.stringify({ok:true,knowledgeVersion:health.knowledgeVersion,realGoogleResponses:4,servicePurpose:true,crossroadMeaning:true,meetupConsent:true,noRealNpcMeetingOrBooking:true,audioParts:parts,noMicrophoneOrSpeaker:true,noTranscriptLogging:true}));
}catch{
 console.error(JSON.stringify({ok:false,phase,passed,audioParts:parts,noMicrophoneOrSpeaker:true,noTranscriptLogging:true}));process.exitCode=1;
}finally{
 clearTimeout(deadline);pending=null;session?.close();controller.abort();if(lease)await post('end',{id:lease.id}).catch(()=>{});
}
