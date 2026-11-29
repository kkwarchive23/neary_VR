import {Quaternion,Vector3} from 'three';

// Fixed to the actual module transform and opening; never based on the viewer.
export function meetingPlaceAnchor(group){
  const angle=group.opening??0,distance=group.radius+.32;
  group.root.updateWorldMatrix(true,false);
  const position=group.root.localToWorld(new Vector3(Math.sin(angle)*distance,1.9,Math.cos(angle)*distance));
  const quaternion=group.root.getWorldQuaternion(new Quaternion()).multiply(new Quaternion().setFromAxisAngle(new Vector3(0,1,0),angle+Math.PI));
  const width=Math.min(3,Math.max(2.4,group.radius*.95));
  return {position,quaternion,width,height:width*600/902};
}
