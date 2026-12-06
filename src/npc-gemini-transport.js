// Native WebSocket transport for the official Live protocol. Owning the socket
// lets pagehide/blur cancel it even before the setup handshake has completed.
export function connectGeminiLive({token,apiVersion,model,config,callbacks,signal,SocketClass=WebSocket}){
 if(!/^auth_tokens\//.test(token)||apiVersion!=='v1alpha')return Promise.reject(Error('Gemini 접속 토큰을 확인해 주세요.'));
 return new Promise((resolve,reject)=>{
  const socket=new SocketClass('wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1alpha.GenerativeService.BidiGenerateContentConstrained?access_token='+encodeURIComponent(token));
  let settled=false,closed=false,chain=Promise.resolve();
  const rejectPending=reason=>{if(!settled){settled=true;reject(reason);}};
  function close(){if(closed)return;closed=true;signal?.removeEventListener('abort',abort);try{socket.close(1000);}catch{}}
  function abort(){rejectPending(new DOMException('Closed','AbortError'));close();}
  const send=data=>{if(closed||socket.readyState!==1)throw Error('Gemini 연결이 종료되었어요.');socket.send(JSON.stringify(data));};
  const session={close,sendRealtimeInput:data=>send({realtimeInput:data}),sendClientContent:data=>send({clientContent:data})};
  socket.onopen=()=>{
   if(closed||signal?.aborted){abort();return;}
   send({setup:{model:'models/'+model,generationConfig:{responseModalities:config.responseModalities,speechConfig:config.speechConfig},systemInstruction:{parts:[{text:config.systemInstruction}]},realtimeInputConfig:config.realtimeInputConfig,contextWindowCompression:config.contextWindowCompression,sessionResumption:config.sessionResumption,...(config.inputAudioTranscription?{inputAudioTranscription:config.inputAudioTranscription,outputAudioTranscription:config.outputAudioTranscription,historyConfig:config.historyConfig}:{})}});
  };
  socket.onmessage=event=>{chain=chain.then(async()=>{
   if(closed)return;const text=typeof event.data==='string'?event.data:await event.data.text();if(text.length>2400000)throw Error('Gemini 응답 크기를 확인해 주세요.');
   const message=JSON.parse(text);if(closed)return;
   if(message.error&&!settled){const code=Number(message.error.code);rejectPending(Object.assign(Error(code===429?'Gemini 무료 사용 한도에 도달했어요. 잠시 후 새 대화를 시작해 주세요.':'Gemini 음성 모델과 키 설정을 확인해 주세요.'),{status:code,retry:![400,401,403,429].includes(code)}));close();return;}
   if(message.setupComplete&&!settled){settled=true;resolve(session);}
   callbacks.onmessage?.(message);
  }).catch(()=>{if(closed)return;rejectPending(Error('Gemini 응답을 확인해 주세요.'));callbacks.onerror?.();close();});};
  socket.onerror=()=>{if(closed)return;rejectPending(Error('Gemini 연결을 확인해 주세요.'));callbacks.onerror?.();close();};
  socket.onclose=event=>{signal?.removeEventListener('abort',abort);if(closed)return;closed=true;rejectPending(Object.assign(Error('Gemini 음성 연결이 종료되었어요.'),{retry:event.code!==1008}));callbacks.onclose?.({code:event.code,reason:event.reason});};
  signal?.addEventListener('abort',abort,{once:true});if(signal?.aborted)abort();
 });
}
