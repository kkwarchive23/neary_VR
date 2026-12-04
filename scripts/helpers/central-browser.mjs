import assert from 'node:assert/strict';
export async function connect(targetId=null){
 const target=(await(await fetch('http://127.0.0.1:9223/json/list')).json()).find(t=>t.type==='page'&&(!targetId||t.id===targetId));const ws=new WebSocket(target.webSocketDebuggerUrl);await new Promise(r=>ws.onopen=r);let id=0;const pending=new Map(),errors=[];
 ws.onmessage=({data})=>{const m=JSON.parse(data);if(m.method==='Runtime.consoleAPICalled'&&m.params.type==='error')errors.push(m.params.args.map(a=>a.description??a.value).join(' '));if(m.method==='Runtime.exceptionThrown')errors.push(m.params.exceptionDetails.exception?.description??m.params.exceptionDetails.text);if(m.id){const p=pending.get(m.id);pending.delete(m.id);m.error?p.reject(Error(m.error.message)):p.resolve(m.result);}};
 const send=(method,params={})=>new Promise((resolve,reject)=>{const i=++id;pending.set(i,{resolve,reject});ws.send(JSON.stringify({id:i,method,params}));});
 const evaluate=async expression=>{const r=await send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});assert.ok(!r.exceptionDetails,JSON.stringify(r.exceptionDetails));return r.result.value;};
 const pause=ms=>new Promise(r=>setTimeout(r,ms));
 const until=async(expression,message,ms=120000)=>{const end=Date.now()+ms;while(!await evaluate(expression)){assert.ok(Date.now()<end,message+': '+errors.join('\n'));await pause(75);}};
 const command=await send('Browser.getBrowserCommandLine').catch(()=>null);if(!command?.arguments?.includes('--mute-audio')){ws.close();throw Error('자동 점검 브라우저는 음소거가 필수입니다. bash scripts/start-browser-qa.sh 로 전용 브라우저를 실행하세요.');}
 await send('Runtime.enable');await send('Page.enable');return {ws,send,evaluate,pause,until,errors};
}
