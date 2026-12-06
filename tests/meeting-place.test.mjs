import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Group,Scene,Vector3} from 'three';
import {GATHERING_ZONES} from '../src/gathering-layout.js';
import {meetingPlaceAnchor} from '../src/meeting-place-anchor.js';
import {createMeetingPlaceState,meetupCompletionCopy} from '../src/meeting-place-state.js';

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
 const s=createMeetingPlaceState();s.open('one','grand');s.open('two','reading');const other=s.get('two');assert.equal(s.get('one').phase,'schedule');s.act('one','date-search','2026.12.06');s.act('one','select-time','14:00');s.act('one','schedule-next');s.act('one','place-search','카페');s.act('one','remove-place');assert.equal(s.act('one','place-complete'),false);s.act('one','select-place');
 assert.deepEqual(s.get('two'),other);const faceA=s.get('one'),faceB=s.get('one');assert.deepEqual(faceA,faceB);faceA.time='22:00';assert.equal(s.get('one').time,'14:00');s.close('one');s.open('one','grand');assert.equal(s.get('one').phase,'place');assert.equal(s.get('one').time,'14:00');assert.equal(s.get('one').dateSearch,'2026.12.06');assert.equal(s.open('one','other-module'),null);
});
test('shared schedule needs a valid choice, keeps its room identity and does not submit a booking',()=>{
 const s=createMeetingPlaceState();assert.equal(s.act('missing','schedule-next'),false);s.open('one','grand');assert.equal(s.act('one','schedule-next'),false);assert.equal(s.act('one','place-complete'),false);assert.equal(s.act('one','select-place'),false);for(const bad of ['08:00','23:00','14:30','bad'])assert.equal(s.act('one','select-time',bad),false);
 s.act('one','date-search','2026.12.06');s.act('one','select-time','15:00');assert.ok(s.act('one','schedule-next'));assert.equal(s.get('one').phase,'place');assert.equal(s.act('one','select-time','16:00'),false);assert.equal(s.act('one','schedule-next'),false);
 s.act('one','place-search','카페');assert.ok(s.act('one','place-back'));assert.equal(s.get('one').time,'15:00');assert.equal(s.get('one').dateSearch,'2026.12.06');assert.equal(s.get('one').search,'카페');s.act('one','schedule-next');assert.equal(s.act('one','place-complete'),true);assert.equal(s.get('one').phase,'complete');assert.equal(s.get('one').open,true);assert.equal(s.act('one','place-back'),false);assert.equal(s.act('one','place-complete'),false);assert.equal(s.snapshot.length,1);s.dispose();assert.deepEqual(s.snapshot,[]);
});


test('completion card uses chosen values, returns after exactly 3 active seconds and keeps the room reusable',()=>{
 const s=createMeetingPlaceState();s.open('one','grand');s.act('one','date-search','2026.12.03');s.act('one','select-time','14:00');s.act('one','schedule-next');s.act('one','place-complete');
 assert.deepEqual(meetupCompletionCopy(s.get('one')),{title:'작당모의 완료!',placeName:'아댜댜카페',when:'2026.12.03 · 14:00'});
 assert.deepEqual(s.tick(20000,[]),[]);assert.equal(s.get('one').completeElapsed,0);assert.deepEqual(s.tick(2999,['one']),[]);s.open('one','grand');assert.equal(s.get('one').completeElapsed,2999);assert.deepEqual(s.tick(1,['one']),['one']);assert.equal(s.get('one').open,false);assert.equal(s.get('one').phase,'schedule');assert.deepEqual(s.tick(20000,['one']),[]);assert.equal(s.open('one','grand').time,'14:00');assert.equal(s.get('one').phase,'schedule');
});
test('manual departure dismisses only the card and preserves reusable meeting choices',()=>{
 const s=createMeetingPlaceState();s.open('one','grand');s.open('two','reading');s.act('one','select-time','14:00');s.act('one','schedule-next');s.act('one','place-complete');assert.equal(s.dismiss('one'),true);assert.equal(s.dismiss('one'),false);assert.equal(s.get('two').phase,'schedule');assert.deepEqual(s.tick(3000,['one','two']),[]);
});
