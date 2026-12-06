// Browser-only fixture for UI regressions: never call Google or bill an API.
export const silentGeminiSource=`(()=>{
 const originalFetch=window.fetch.bind(window),NativeSocket=window.WebSocket;
 window.__silentGemini={tokens:0,ended:0,googleNetwork:0};
 window.fetch=(url,options={})=>{
  const href=typeof url==='string'?url:url.url??String(url);
  if(href.includes('generativelanguage.googleapis.com')){__silentGemini.googleNetwork++;return Promise.reject(Error('Real Google requests are disabled in this UI fixture'));}
  if(!href.startsWith('http://127.0.0.1:8788/api/gemini/'))return originalFetch(url,options);
  if(href.endsWith('/health'))return Promise.resolve(Response.json({service:'neary-gemini',version:1,ready:true,token:'ui-fixture'}));
  if(href.endsWith('/end')){__silentGemini.ended++;return Promise.resolve(Response.json({ended:true}));}
  __silentGemini.tokens++;return Promise.resolve(Response.json({id:'ui-'+__silentGemini.tokens,token:'auth_tokens/ui-fixture',model:'gemini-3.1-flash-live-preview',apiVersion:'v1alpha',config:{responseModalities:['AUDIO']},expiresAt:Date.now()+120000}));
 };
 class SilentSocket{
  constructor(){this.readyState=0;setTimeout(()=>{if(this.readyState===3)return;this.readyState=1;this.onopen?.();},0);}
  send(text){const m=JSON.parse(text);if(m.setup)setTimeout(()=>{if(this.readyState===1)this.onmessage?.({data:JSON.stringify({setupComplete:{}})});},0);}
  close(){this.readyState=3;}
 }
 window.WebSocket=class{static CONNECTING=0;static OPEN=1;static CLOSING=2;static CLOSED=3;constructor(url,...args){return String(url).includes('generativelanguage.googleapis.com')?new SilentSocket():new NativeSocket(url,...args);}};
})()`;
