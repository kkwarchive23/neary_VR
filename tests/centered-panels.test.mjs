import {test} from 'node:test';import assert from 'node:assert/strict';
import {Scene,Group,PerspectiveCamera,Mesh,PlaneGeometry,MeshBasicMaterial,Vector3,Quaternion} from 'three';
import {placeCenteredPanel} from '../src/centered-panel.js';
import {participationTitle} from '../src/meeting-participation.js';
import {ENDING_VIEWPORT_Y} from '../src/meeting-participation.js';
test('popup stays on viewer optical centre through movement, parent rotation, look and resize',()=>{
 const scene=new Scene(),rig=new Group(),camera=new PerspectiveCamera(68,16/9,.06,240),panel=new Mesh(new PlaneGeometry(1,1),new MeshBasicMaterial());scene.add(rig,panel);rig.add(camera);camera.position.y=1.65;
 for(const aspect of [16/9,390/844])for(const yaw of [-2,-.3,1.4])for(const pitch of [-.5,.3]){
  camera.aspect=aspect;camera.updateProjectionMatrix();rig.position.set(7,1.43,-5);rig.rotation.y=.6;camera.rotation.set(pitch,yaw,0,'YXZ');placeCenteredPanel(panel,camera);
  const point=panel.position.clone().project(camera),eye=camera.getWorldPosition(new Vector3());assert.ok(Math.abs(point.x)<1e-9&&Math.abs(point.y)<1e-9);assert.ok(Math.abs(eye.distanceTo(panel.position)-1.8)<1e-9);assert.ok(1-Math.abs(panel.quaternion.dot(camera.getWorldQuaternion(new Quaternion())))<1e-9);
 }
 panel.geometry.dispose();panel.material.dispose();
});
test('participation title uses current activity, stable human room number and actual occupancy',()=>{
 assert.equal(participationTitle({activity:'campfire',number:1,count:3,capacity:8}),'불멍[01] 3/8명');assert.equal(participationTitle({activity:'fishing',number:4,count:1,capacity:10}),'낚시[04] 1/10명');assert.equal(participationTitle({activity:'cards',number:12,count:5,capacity:6}),'카드게임[12] 5/6명');
});
test('joined panel stays at the same upper-centre viewport location through FOV, aspect and head rotations',()=>{
 const scene=new Scene(),rig=new Group(),camera=new PerspectiveCamera(),panel=new Group();scene.add(rig,panel);rig.add(camera);rig.position.set(7,1.43,-5);rig.rotation.y=.6;
 for(const fov of [45,68,90])for(const aspect of [16/9,390/844])for(const yaw of [-2,-.3,1.4])for(const pitch of [-.5,.3]){
  camera.fov=fov;camera.aspect=aspect;camera.updateProjectionMatrix();camera.rotation.set(pitch,yaw,0,'YXZ');placeCenteredPanel(panel,camera,1.8,1-2*ENDING_VIEWPORT_Y);
  const point=panel.position.clone().project(camera);assert.ok(Math.abs(point.x)<1e-9);assert.ok(point.y>.5);assert.ok(Math.abs((1-point.y)/2-ENDING_VIEWPORT_Y)<1e-9);
 }
});
