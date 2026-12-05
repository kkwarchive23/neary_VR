import {Vector3,MathUtils} from 'three';

export function playerHandPose(seat,time){
 const forward=seat.facing.clone().setY(0).normalize(),right=new Vector3(-forward.z,0,forward.x),work=seat.work;
 const table=['knitting','blocks','beads','cards'].includes(work?.kind)&&work.active;
 const targets={left:null,right:null},age=work?.interaction?.age??Infinity;
 const pulse=age<.75?Math.sin(Math.PI*MathUtils.clamp(age/.75,0,1)):0;
 const point=(side,height,distance)=>seat.position.clone().addScaledVector(forward,distance).addScaledVector(right,side*.13).add(new Vector3(0,height,0));
 let grip=0;
 for(const side of [-1,1]){
  let target=point(side,table?.39:.11,table?.32:.15);
  if(table&&work.kind==='cards'){
   target=point(side,side<0?.39:.4,side<0?.28:.28+pulse*.08);grip=.6+pulse*.3;
  }else if(table){
   const near=work.kind==='cards'?.13:work.kind==='knitting'?-.03:0;
   const x=work.kind==='blocks'?(work.selection?.x??0)*.105:work.kind==='cards'?((work.selection?.cardIndex??0)-2)*.055:side*.07;
   const z=work.kind==='blocks'?(work.selection?.z??0)*.105:near;
   const actionSide=work.interaction?.side==='left'?-1:1;
   if(work.kind==='knitting'){
    target=new Vector3(side*.08+side*pulse*.035,.115+(side===actionSide?pulse*.035:0),near).applyMatrix4(work.matrix);grip=.65;
   }else if(work.kind==='beads'){
    target=new Vector3(side*.07*(1-pulse*.55),.115+pulse*.018,pulse*.018).applyMatrix4(work.matrix);grip=pulse;
   }else if(side===1){
    target=new Vector3(x,.115+pulse*.055,z+.07-pulse*.06).applyMatrix4(work.matrix);grip=pulse;
   }else target=new Vector3(-.14,.10,.10).applyMatrix4(work.matrix);
  }else if(work?.active&&work.kind==='fishing'){
   target=point(side,.23+pulse*.06,.3-pulse*.04);grip=.75;
  }else if(work?.active&&work.kind==='campfire')target=point(side,.19+pulse*.04,.28+pulse*.04);
  targets[side<0?'left':'right']=target;
 }
 return {...targets,grip,pulse};
}
