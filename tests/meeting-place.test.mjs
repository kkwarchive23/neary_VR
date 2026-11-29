import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Group,Scene,Vector3} from 'three';
import {GATHERING_ZONES} from '../src/gathering-layout.js';
import {meetingPlaceAnchor} from '../src/meeting-place-anchor.js';
import {createMeetingPlaceState,MEETUP_COMPLETE_MS,meetupCompletionCopy} from '../src/meeting-place-state.js';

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
 s.act('one','select-time','15:00');s.act('one','schedule-back');assert.equal(s.get('one').time,'15:00');s.act('one','place-next');assert.equal(s.act('one','schedule-complete'),true);assert.equal(s.get('one').phase,'complete');assert.equal(s.get('one').open,true);assert.equal(s.act('one','schedule-back'),false);assert.equal(s.act('one','schedule-complete'),false);assert.equal(s.snapshot.length,1);s.dispose();assert.deepEqual(s.snapshot,[]);
});


test('completion card uses chosen values, counts only visible reading time and dismisses once without retiring the room',()=>{
 const s=createMeetingPlaceState();s.open('one','grand');s.act('one','place-next');s.act('one','date-search','2026.12.03');s.act('one','select-time','14:00');s.act('one','schedule-complete');
 assert.deepEqual(meetupCompletionCopy(s.get('one')),{title:'작당모의 완료!',placeName:'아댜댜카페',when:'2026.12.03 · 14:00'});
 assert.deepEqual(s.tick(20000,[]),[]);assert.equal(s.get('one').completeElapsed,0);assert.deepEqual(s.tick(MEETUP_COMPLETE_MS-1,['one']),[]);s.open('one','grand');assert.equal(s.get('one').completeElapsed,MEETUP_COMPLETE_MS-1);assert.deepEqual(s.tick(1,['one']),['one']);assert.equal(s.get('one').open,false);assert.equal(s.get('one').phase,'schedule');assert.deepEqual(s.tick(20000,['one']),[]);assert.equal(s.open('one','grand').time,'14:00');assert.equal(s.get('one').phase,'schedule');
});
test('manual departure dismisses only the card and preserves reusable meeting choices',()=>{
 const s=createMeetingPlaceState();s.open('one','grand');s.open('two','reading');s.act('one','place-next');s.act('one','select-time','14:00');s.act('one','schedule-complete');assert.equal(s.dismiss('one'),true);assert.equal(s.dismiss('one'),false);assert.equal(s.get('two').phase,'place');assert.deepEqual(s.tick(6000,['one','two']),[]);
});
