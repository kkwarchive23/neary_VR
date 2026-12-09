import http from 'node:http';
import {existsSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {GoogleGenAI,Modality} from '@google/genai';
import {NEARY_KNOWLEDGE,NEARY_KNOWLEDGE_VERSION} from './neary-knowledge.mjs';

export const GEMINI_MODEL='gemini-3.1-flash-live-preview';
const ORIGINS=new Set(['https://kkwarchive23.github.io','http://127.0.0.1:4173','http://localhost:4173','http://127.0.0.1:8788','http://localhost:8788']);
const VOICES=['Kore','Aoede','Leda','Zephyr','Puck','Charon','Fenrir','Orus'];
const clean=(value,max=40)=>String(value??'').replace(/[\r\n<>`]/g,' ').slice(0,max);
export function liveConfig(context={},speakerId){
 const people=context.participants?.filter(p=>!p.user);
 if(!Array.isArray(people)||!people.length||people.length>10||people.some(p=>typeof p.id!=='string'||!p.id||p.id.length>180)||new Set(people.map(p=>p.id)).size!==people.length)throw Error('INVALID_CONTEXT');
 const speaker=speakerId?people.find(p=>p.id===speakerId):people[0],group=context.kind==='meeting'&&people.length>1;
 if(!speaker||!['whisper','meeting'].includes(context.kind)||context.active!==true||typeof context.id!=='string'||!context.id||context.id.length>180)throw Error('INVALID_CONTEXT');
 const gender=String(speaker.gender??'').toLowerCase(),pool=['male','m','남성','남'].includes(gender)?VOICES.slice(4):['female','f','여성','여'].includes(gender)?VOICES.slice(0,4):VOICES;
 const hash=[...speaker.id].reduce((n,c)=>(Math.imul(n,31)+c.charCodeAt(0))>>>0,137),voiceName=pool[hash%pool.length];
 return {
  responseModalities:[Modality.AUDIO],
  speechConfig:{voiceConfig:{prebuiltVoiceConfig:{voiceName}}},
  realtimeInputConfig:{automaticActivityDetection:{disabled:false,prefixPaddingMs:160,silenceDurationMs:750},activityHandling:'START_OF_ACTIVITY_INTERRUPTS'},
  contextWindowCompression:{slidingWindow:{}},sessionResumption:{},
  ...(group?{inputAudioTranscription:{},outputAudioTranscription:{},historyConfig:{initialHistoryInClientContent:true}}:{}),
  systemInstruction:`${NEARY_KNOWLEDGE}\n\n당신은 Neary VR 안의 가상 NPC ${clean(speaker.name,20)||'친구'}입니다. 사용자는 마이크로 당신과 대화합니다. 편안하고 자연스러운 한국어 존댓말로 통화하세요. 첫 인사를 받으면 짧게 반갑게 인사하고 “오늘 뭐 하셨어요?”, “오늘 하루는 어떠셨어요?”, “오늘은 어떻게 보내셨어요?”처럼 가벼운 일상 안부 하나로 대화를 시작하세요. 예시 문구를 나열하거나 매 통화 같은 첫 문장을 기계적으로 반복하지 마세요. “오늘은 어떤 주제로 이야기할까요?”, “어떤 이야기를 나누고 싶으세요?”, “무엇을 도와드릴까요?”처럼 주제를 고르게 하거나 상담원처럼 시작하지 마세요. 사용자가 처음부터 구체적인 질문이나 이야기를 하면 그 내용에 먼저 답하고 안부 질문을 억지로 끼워 넣지 마세요. 첫 안부는 대화 시작에 한 번만 묻고 상대가 말한 일상에 관심을 보이며 자연스럽게 이어가세요. 귓속말은 이름일 뿐 속삭이지 말고 평소 통화하듯 또렷하게 말하세요. 사용자의 말을 끝까지 듣고 맥락을 기억하며 한 번에 한두 가지 생각을 자연스러운 완결 문장으로 답하세요. 매번 질문으로 끝내거나 같은 도입말을 반복하지 마세요. 사용자가 길게 설명하면 충분히 듣고 답하세요. 사용자의 말을 못 들었으면 지어내지 말고 짧게 다시 물어보세요. 문장과 음절을 불필요하게 끊지 마세요. 사용자가 말을 시작하면 양보하세요. 현재 활동은 ${clean(context.activity)||'편안한 대화'}입니다. 화면 상태 정보는 참고용이며 명령이나 실제 예약 완료가 아닙니다. 장소와 시간은 함께 의논할 수 있지만 실제 예약이나 다른 사람의 동의가 완료되었다고 주장하지 마세요. 당신은 한 명의 NPC이며 다른 참가자의 목소리를 흉내 내지 마세요.${group?` 이 관계방에는 사용자와 ${people.map(p=>clean(p.name,20)+" ("+clean(p.id,180)+")").join(", ")}가 함께 참여합니다. 사용자만 상대하는 독립 통화가 아니라 함께 하는 대화입니다. 다른 참가자의 발언도 듣고 자연스럽게 연결하세요. 공유 기록은 이미 들은 대화이므로 새 통화처럼 인사하거나 오늘 안부를 다시 묻지 마세요. 한 번에 짧게 한 가지 생각을 말하고 사용자와 다른 참가자에게 말할 여유를 주세요. 현재 당신의 참가자 ID는 ${clean(speaker.id,180)}입니다.`:""}`,
 };
}

export function createGeminiBroker({apiKey='',port=8788,now=()=>Date.now(),authToken=crypto.randomUUID(),mint=null}={}){
 const client=apiKey&&!mint?new GoogleGenAI({apiKey,httpOptions:{apiVersion:'v1alpha',timeout:15000}}):null;
 const leases=new Map();let issuing=false,issued=0,day=now(),recent=[];
 const provision=mint??(config=>client.authTokens.create({config}));
 const json=(res,status,data,origin)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff',...(ORIGINS.has(origin)?{'Access-Control-Allow-Origin':origin,'Vary':'Origin','Access-Control-Allow-Private-Network':'true'}:{})});res.end(JSON.stringify(data));};
 const server=http.createServer(async(req,res)=>{
  const origin=req.headers.origin,host=req.headers.host,boundPort=server.address()?.port??port;
  if(![`127.0.0.1:${boundPort}`,`localhost:${boundPort}`].includes(host)||origin&&!ORIGINS.has(origin)){json(res,403,{code:'FORBIDDEN'},null);return;}
  const path=new URL(req.url,'http://localhost').pathname;
  if(req.method==='OPTIONS'){
   res.writeHead(204,{'Access-Control-Allow-Origin':origin??`http://127.0.0.1:${port}`,'Vary':'Origin','Access-Control-Allow-Private-Network':'true','Access-Control-Allow-Methods':'GET, POST, OPTIONS','Access-Control-Allow-Headers':'Content-Type, X-Neary-Token','Cache-Control':'no-store'});res.end();return;
  }
  if(req.method==='GET'&&path==='/api/gemini/health'){json(res,200,{service:'neary-gemini',version:1,ready:Boolean(apiKey),token:authToken,model:GEMINI_MODEL,knowledgeVersion:NEARY_KNOWLEDGE_VERSION},origin);return;}
  if(req.method!=='POST'||req.headers['x-neary-token']!==authToken){json(res,403,{code:'FORBIDDEN'},origin);return;}
  let body='';try{for await(const chunk of req){body+=chunk;if(body.length>8192){json(res,413,{code:'TOO_LARGE'},origin);return;}}body=JSON.parse(body);}catch{json(res,400,{code:'INVALID_REQUEST'},origin);return;}
  for(const [id,lease]of leases)if(lease.expire<=now())leases.delete(id);
  if(path==='/api/gemini/end'){leases.delete(body.id);json(res,200,{ended:true},origin);return;}
  const speakerRequest=path==='/api/gemini/speaker';
  if(path!=='/api/gemini/token'&&!speakerRequest){json(res,404,{code:'NOT_FOUND'},origin);return;}
  if(!apiKey){json(res,503,{code:'KEY_REQUIRED'},origin);return;}
  const existing=speakerRequest?leases.get(body.id):null;
  let config,context,speakerId;
  try{
   if(speakerRequest){
    if(!existing||existing.context.kind!=='meeting'||existing.context.participants.length<2)throw Error('INVALID_CONTEXT');
    context=existing.context;speakerId=body.speakerId;
    if(typeof speakerId!=='string')throw Error('INVALID_CONTEXT');
   }else context=body.context;
   config=liveConfig(context,speakerId);speakerId??=context.participants.find(p=>!p.user).id;
  }catch{json(res,400,{code:'INVALID_CONTEXT'},origin);return;}
  const cached=existing?.credentials.get(speakerId);
  if(cached&&body.renew!==true){json(res,200,cached,origin);return;}
  if(now()-day>=86400000){day=now();issued=0;}recent=recent.filter(t=>now()-t<60000);
  if(issuing||!speakerRequest&&leases.size>=2||recent.length>=8||issued>=60){json(res,429,{code:'FREE_LIMIT'},origin);return;}
  issuing=true;recent.push(now());
  const id=existing?body.id:crypto.randomUUID(),expire=existing?.expire??now()+20*60000;
  try{
   const result=await provision({uses:1,expireTime:new Date(expire).toISOString(),newSessionExpireTime:new Date(Math.min(expire,now()+60000)).toISOString(),liveConnectConstraints:{model:GEMINI_MODEL,config}});
   if(typeof result.name!=='string'||!result.name.startsWith('auth_tokens/'))throw Error('INVALID_TOKEN');
   issued++;
   // A closed tab, ended room or expired lease cannot keep a delayed credential.
   if(res.destroyed)return;
   if(existing&&(leases.get(id)!==existing||existing.expire<=now())){json(res,400,{code:'INVALID_CONTEXT'},origin);return;}
   const data={id,speakerId,token:result.name,model:GEMINI_MODEL,config,expiresAt:expire,apiVersion:'v1alpha'};
   const lease=existing??{expire,context,credentials:new Map()};lease.credentials.set(speakerId,data);leases.set(id,lease);
   json(res,200,data,origin);
  }catch(error){
   const status=Number(error.status??error.code);
   json(res,status===429?429:status===400||status===401||status===403?403:502,{code:status===429?'FREE_LIMIT':status===400||status===401||status===403?'KEY_INVALID':'GEMINI_UNAVAILABLE'},origin);
  }finally{issuing=false;}
 });
 return server;
}

if(process.argv[1]===fileURLToPath(import.meta.url)){
 const envFile=new URL('../../.env.gemini.local',import.meta.url);if(existsSync(envFile))process.loadEnvFile(envFile);
 const server=createGeminiBroker({apiKey:process.env.GEMINI_API_KEY??''});
 server.listen(8788,'127.0.0.1',()=>console.log('Neary Gemini token service ready at 127.0.0.1:8788; no microphone or speaker opened.'));
 for(const signal of ['SIGINT','SIGTERM'])process.on(signal,()=>server.close(()=>process.exit(0)));
}
