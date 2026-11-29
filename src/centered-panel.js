import {Vector3,Quaternion} from 'three';
const position=new Vector3(),direction=new Vector3(),up=new Vector3(),rotation=new Quaternion();
// Every popup uses the viewer centre, independently of its triggering object.
export function placeCenteredPanel(panel,viewer,distance=1.8,verticalNdc=0){
  viewer.updateWorldMatrix(true,false);viewer.getWorldPosition(position);viewer.getWorldDirection(direction);viewer.getWorldQuaternion(rotation);
  panel.position.copy(position).addScaledVector(direction,distance);
  // Preserve the screen-space offset as the viewer's FOV and orientation change.
  if(verticalNdc)panel.position.addScaledVector(up.set(0,1,0).applyQuaternion(rotation),distance*verticalNdc/viewer.projectionMatrix.elements[5]);
  panel.quaternion.copy(rotation);
}
