import {Raycaster,Vector3} from 'three';
// Classify the *built central floor*, not outer stair tiers or guessed counts.
export function measureMeetingSlots(groups,floor){
  floor.updateMatrixWorld(true);const ray=new Raycaster(new Vector3(),new Vector3(0,-1,0),0,10);
  const measured=groups.map(group=>{
    group.root.updateWorldMatrix(true,true);const center=group.root.getWorldPosition(new Vector3());ray.set(new Vector3(center.x,center.y+.2,center.z),new Vector3(0,-1,0));
    const hit=ray.intersectObject(floor,false).find(h=>Math.abs(h.face.normal.y)>.8);if(!hit)throw new Error(`중앙 바닥을 측정할 수 없습니다: ${group.id}`);
    if(Math.abs(hit.point.y-center.y)>.02)throw new Error(`가구와 실제 바닥 높이가 다릅니다: ${group.id}`);
    return {slotId:group.id,capacity:group.seats.length,floorY:hit.point.y,center:[center.x,hit.point.y,center.z]};
  });
  const low=Math.min(...measured.map(s=>s.floorY));
  return measured.map(slot=>({...slot,levelGroup:slot.floorY-low>.1?'upper':'lower',allowedActivities:slot.floorY-low>.1?['cards']:['fishing','campfire']}));
}
