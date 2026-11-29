import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Group,Scene,Vector3} from 'three';
import {GATHERING_ZONES} from '../src/gathering-layout.js';
import {meetingPlaceAnchor} from '../src/meeting-place-anchor.js';
import {createMeetingPlaceState} from '../src/meeting-place-state.js';

test('public panel anchors to every actual module opening, faces inward and never depends on a viewer',()=>{
 const scene=new Scene(),parent=new Group();parent.position.set(1,0,2);parent.rotation.y=.3;scene.add(parent);
 for(const zone of GATHERING_ZONES){
  const root=new Group();root.position.set(zone.x,1.43,zone.z);root.rotation.y=zone.rotationY??0;parent.add(root);
  const pose=meetingPlaceAnchor({...zone,root}),local=root.worldToLocal(pose.position.clone());assert.ok(Math.abs(Math.hypot(local.x,local.z)-zone.radius-.32)<1e-9);assert.ok(Math.abs(local.y-1.9)<1e-9);
  const opening=new Vector3(Math.sin(zone.opening??0),0,Math.cos(zone.opening??0));assert.ok(local.clone().setY(0).normalize().dot(opening)>.999999);
  const inward=root.getWorldPosition(new Vector3()).sub(pose.position).setY(0).normalize(),normal=new Vector3(0,0,1).applyQuaternion(pose.quaternion);assert.ok(normal.dot(inward)>.999999);assert.ok(pose.width>=2.4&&pose.width<=3);
 }
});
test('one room selection is shared across its two views and survives reopen without affecting other rooms',()=>{
 const s=createMeetingPlaceState();s.open('one','grand');s.open('two','reading');const other=s.get('two');s.act('one','place-search','카페');s.act('one','remove-place');assert.equal(s.act('one','place-next'),false);s.act('one','select-place');s.act('one','place-next');s.act('one','select-time','14:00');
 assert.deepEqual(s.get('two'),other);const faceA=s.get('one'),faceB=s.get('one');assert.deepEqual(faceA,faceB);faceA.time='22:00';assert.equal(s.get('one').time,'14:00');s.open('one','grand');assert.equal(s.get('one').phase,'schedule');assert.equal(s.get('one').time,'14:00');assert.equal(s.open('one','other-module'),null);
});
test('shared schedule needs a valid choice, keeps its room identity and does not submit a booking',()=>{
 const s=createMeetingPlaceState();assert.equal(s.act('missing','place-next'),false);s.open('one','grand');assert.equal(s.act('one','select-time','13:00'),false);s.act('one','place-next');assert.equal(s.act('one','schedule-complete'),false);for(const bad of ['08:00','23:00','14:30','bad'])assert.equal(s.act('one','select-time',bad),false);
 s.act('one','select-time','15:00');s.act('one','schedule-back');assert.equal(s.get('one').time,'15:00');s.act('one','place-next');assert.equal(s.act('one','schedule-complete'),true);assert.equal(s.get('one').open,false);s.open('one','grand');assert.equal(s.get('one').time,'15:00');assert.equal(s.snapshot.length,1);s.dispose();assert.deepEqual(s.snapshot,[]);
});
