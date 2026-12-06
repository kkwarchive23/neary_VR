import {Vector3,Quaternion} from 'three';

export function terracePlanningParticipants(user,peers=[]){
  if(!user)return [];
  const seats=[user,...peers.filter(p=>p.kind==='seated'&&p.seat?.setId===user.setId&&p.seat?.tier===user.tier).map(p=>p.seat)];
  return [...new Map(seats.map(s=>[s.id,s])).values()];
}

// A shared world panel in front of the whole occupied row. Empty chairs and
// the current viewer never affect its center or rotation.
export function tableWhisperAnchor(participants){
  if(!participants?.length)throw Error('The terrace panel needs at least one participant.');
  const center=new Vector3(),forward=new Vector3();
  for(const seat of participants){
    if(seat.position?.length!==3||seat.facing?.length!==3||!seat.position.every(Number.isFinite)||!seat.facing.every(Number.isFinite))throw Error('Invalid terrace participant pose.');
    center.add(new Vector3(...seat.position));forward.add(new Vector3(...seat.facing).setY(0));
  }
  center.multiplyScalar(1/participants.length);
  if(forward.lengthSq()<1e-8)forward.fromArray(participants[0].facing).setY(0);
  if(forward.lengthSq()<1e-8)forward.set(0,0,-1);forward.normalize();
  const right=new Vector3(-forward.z,0,forward.x),offsets=participants.map(s=>new Vector3(...s.position).sub(center).dot(right));
  const span=Math.max(...offsets)-Math.min(...offsets);
  // Existing capsule tops are 70cm deep. Reserve additional air beyond their
  // front edge; work coordinates describe the real table instead of the head.
  const front=Math.max(0,...participants.filter(s=>s.work).map(s=>new Vector3(...s.work).sub(center).dot(forward)+.35));
  const forwardDistance=Math.max(2.1,front+.9,1.1+span*.65);
  const position=center.clone().addScaledVector(forward,forwardDistance);position.y=center.y+1.3;
  return {position,quaternion:new Quaternion().setFromAxisAngle(new Vector3(0,1,0),Math.atan2(-forward.x,-forward.z)),
    width:Math.min(3.2,1.6+span*.2),participantCount:participants.length,participantCenter:center,forwardDistance,
    placement:'terrace-row-front',label:'원형 계단 참여자 중앙의 테이블 바깥 공용 작당모의 패널'};
}
export function wallWhisperAnchor(a,b,radius){
  const outward=a.clone().add(new Vector3(b.x,b.y,b.z)).setY(0).normalize(),position=outward.clone().multiplyScalar(radius-.18);position.y=b.y+2;
  return {position,quaternion:new Quaternion().setFromAxisAngle(new Vector3(0,1,0),Math.atan2(-outward.x,-outward.z)),width:1.55,label:'블루레인 벽면 공용 작당모의 패널'};
}
