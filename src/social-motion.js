import {MathUtils} from 'three';

export function bowAmount(progress){
 if(!Number.isFinite(progress)||progress<=0||progress>=1)return 0;
 return MathUtils.smoothstep(progress,.04,.38)*(1-MathUtils.smoothstep(progress,.58,.98));
}
export function applyNpcBow(bones,progress,{seated=false}={}){
 const amount=bowAmount(progress),get=name=>bones instanceof Map?bones.get(name):bones.find(b=>b.name===name);
 const spine=get('NPC_spine'),head=get('NPC_head');
 spine.rotation.x+=(seated?.16:.25)*amount;head.rotation.x+=.13*amount;
 spine.rotation.y*=1-amount;head.rotation.y*=1-amount;
 return amount;
}
// Stable, non-repeating phrases: attention, a small acknowledgement and a
// return to the activity. Actual speaking/listening biases these weights.
export function conversationPose(time,seed=0,{speaking=false,listening=false}={}){
 const t=time+seed*1.731,cycle=((t%17.3)+17.3)%17.3;
 const window=(start,end)=>MathUtils.smoothstep(cycle,start,start+.8)*(1-MathUtils.smoothstep(cycle,end-.9,end));
 let attention=Math.max(window(.1,5.5),window(9.2,14.9));
 attention=MathUtils.clamp(attention*.82+(speaking?.18:listening?.3:0),0,1);
 const gesture=window(10.2,13.6)*(speaking?1:.5);
 return {attention,gesture,craftWeight:1-attention*.72,
  nod:attention*(listening?.028:.011)*Math.sin(t*1.55),
  mode:gesture>.25?'gesture':attention>.45?'eye-contact':'craft'};
}
