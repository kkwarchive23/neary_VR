// Keep the fractional resampling position across render quanta. No recorded
// files or main-thread analyser snapshots: every input sample stays in order.
export class PcmResampler{
 constructor(rate){this.step=rate;this.pending=[];this.position=0;this.frame=new Int16Array(640);this.used=0;}
 push(input,emit){
  this.pending.push(...input);
  while(this.position+16000<this.pending.length*16000){
   const i=Math.floor(this.position/16000),f=this.position%16000/16000,v=this.pending[i]*(1-f)+this.pending[i+1]*f;
   this.frame[this.used++]=Math.round(Math.max(-1,Math.min(1,v))*(v<0?32768:32767));
   if(this.used===this.frame.length){emit(this.frame.buffer);this.frame=new Int16Array(640);this.used=0;}
   this.position+=this.step;
  }
  const take=Math.min(Math.floor(this.position/16000),this.pending.length);this.pending.splice(0,take);this.position-=take*16000;
 }
}
if(typeof registerProcessor==='function'){
 class Capture extends AudioWorkletProcessor{
  constructor(){super();this.resampler=new PcmResampler(sampleRate);}
  process(inputs){const input=inputs[0]?.[0];if(input)this.resampler.push(input,data=>this.port.postMessage(data,[data]));return true;}
 }
 registerProcessor('neary-gemini-capture',Capture);
}
