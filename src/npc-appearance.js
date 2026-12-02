import * as THREE from 'three';
import {NPC_HEIGHT} from './npc-navigation.js';
import {npcDistanceGeometry} from './npc-distance-geometry.js';
import {createNpcRig} from './npc-rig.js';

export function prepareNpcAppearance(model){
  const box=new THREE.Box3().setFromObject(model,true),size=box.getSize(new THREE.Vector3()),center=box.getCenter(new THREE.Vector3());
  const scale=NPC_HEIGHT/size.y,root=new THREE.Group(),body=new THREE.Group();
  model.position.set(-center.x,-box.min.y,-center.z);body.scale.setScalar(scale);body.add(model);root.add(body);
  model.traverse(mesh=>{if(mesh.isMesh)for(const value of Object.values(mesh.material))if(value?.isTexture){value.anisotropy=Math.max(value.anisotropy,8);value.needsUpdate=true;}});
  root.updateMatrixWorld(true);const rig=createNpcRig(model,{minY:box.min.y,height:size.y,centerX:center.x});
  const distant=model.clone(true);distant.getObjectByName('NPC_pose_root')?.removeFromParent();
  let originalTriangles=0,distantTriangles=0;
  distant.traverse(mesh=>{if(!mesh.isMesh)return;originalTriangles+=mesh.geometry.index.count/3;mesh.geometry=npcDistanceGeometry(mesh.geometry,size.y*.012);distantTriangles+=mesh.geometry.index.count/3;});
  // Keep the shared bones outside both LODs so their matrices always update.
  model.remove(rig.root);const boneSpace=new THREE.Group();boneSpace.position.copy(model.position);boneSpace.add(rig.root);body.add(boneSpace);
  const lod=new THREE.LOD();body.remove(model);lod.addLevel(model,0);lod.addLevel(distant,7,.12);body.add(lod);
  const shadowCaster=distant.clone(true);let stride=0,elapsed=0;
  function update(distance,moving,delta){
    elapsed+=delta;stride=THREE.MathUtils.damp(stride,moving?1:0,7,delta);
    const phase=distance/.46*Math.PI*2,drop=.012+stride*.017-Math.cos(phase*2)*stride*.002;
    body.position.y=-drop;body.rotation.set(0,0,0);
    rig.pose({phase,stride,drop,scale,time:elapsed});root.updateMatrixWorld(true);rig.skeleton.update();
  }
  update(0,false,0);
  return {root,body,rig,shadowCaster,shadowSource:distant,height:NPC_HEIGHT,width:size.x*scale,
    get stride(){return stride;},triangles:{near:originalTriangles,far:distantTriangles},update};
}
