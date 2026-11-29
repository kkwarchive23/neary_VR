import {Vector3,Quaternion} from 'three';

export function tableWhisperAnchor(a,b){
  const forward=new Vector3(...a.facing).add(new Vector3(...b.facing)).normalize(),position=new Vector3(...a.position).add(new Vector3(...b.position)).multiplyScalar(.5).addScaledVector(forward,.5);
  position.y=a.position[1]+1.3;
  return {position,quaternion:new Quaternion().setFromAxisAngle(new Vector3(0,1,0),Math.atan2(-forward.x,-forward.z)),width:.72,label:'옆 좌석과 함께 선택하는 책상 위 작당모의 패널'};
}
export function wallWhisperAnchor(a,b,radius){
  const outward=a.clone().add(new Vector3(b.x,b.y,b.z)).setY(0).normalize(),position=outward.clone().multiplyScalar(radius-.18);position.y=b.y+2;
  return {position,quaternion:new Quaternion().setFromAxisAngle(new Vector3(0,1,0),Math.atan2(-outward.x,-outward.z)),width:1.55,label:'블루레인 벽면 공용 작당모의 패널'};
}
