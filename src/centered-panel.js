import {Vector3,Quaternion} from 'three';
const position=new Vector3(),direction=new Vector3(),rotation=new Quaternion();
// Every popup uses the viewer centre, independently of its triggering object.
export function placeCenteredPanel(panel,viewer,distance=1.8){
  viewer.updateWorldMatrix(true,false);viewer.getWorldPosition(position);viewer.getWorldDirection(direction);viewer.getWorldQuaternion(rotation);
  panel.position.copy(position).addScaledVector(direction,distance);panel.quaternion.copy(rotation);
}
