import test from 'node:test';
import assert from 'node:assert/strict';
import {Vector3,Quaternion} from 'three';
import {tableWhisperAnchor,terracePlanningParticipants} from '../src/whisper-anchor.js';
const row=n=>Array.from({length:n},(_,i)=>({id:'seat-'+i,setId:'desk-a',tier:0,position:[(i-(n-1)/2)*.8,2.05,14],facing:[0,0,-1],work:[(i-(n-1)/2)*.8,2.84,13.27]}));
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-8,`${a} versus ${b}`);
test('1–10 participants share the occupied row centroid, outside the tabletop with comfortable clearance',()=>{
 for(const count of [1,2,3,4,6,10]){
  const seats=row(count),a=tableWhisperAnchor(seats),center=seats.reduce((p,s)=>p.add(new Vector3(...s.position)),new Vector3()).divideScalar(count);
  assert.equal(a.participantCount,count);assert.ok(a.participantCenter.distanceTo(center)<1e-8);
  close(a.position.x,center.x);close(a.position.y,center.y+1.3);
  assert.ok(a.forwardDistance>=2.1);close(a.position.z,center.z-a.forwardDistance);
  assert.ok(a.forwardDistance-(14-13.27+.35)>=.9);
  assert.ok(a.width>=1.6&&a.width<=3.2);
  assert.ok(new Vector3(0,0,1).applyQuaternion(a.quaternion).dot(center.clone().sub(a.position).setY(0).normalize())>.999999);
 }
});
test('participant ordering, viewer selection and world rotation never push the panel to one side',()=>{
 const seats=row(4),a=tableWhisperAnchor(seats),reversed=tableWhisperAnchor(seats.toReversed());
 assert.ok(a.position.distanceTo(reversed.position)<1e-8);close(a.quaternion.angleTo(reversed.quaternion),0);
 const q=new Quaternion().setFromAxisAngle(new Vector3(0,1,0),1.15),shift=new Vector3(5,0,-7);
 const moved=seats.map(s=>({...s,position:new Vector3(...s.position).applyQuaternion(q).add(shift).toArray(),facing:new Vector3(...s.facing).applyQuaternion(q).toArray(),work:new Vector3(...s.work).applyQuaternion(q).add(shift).toArray()}));
 const b=tableWhisperAnchor(moved);assert.ok(b.position.distanceTo(a.position.clone().applyQuaternion(q).add(shift))<1e-8);close(a.width,b.width);close(a.forwardDistance,b.forwardDistance);
});
test('only occupied seats on this table/tier contribute; empty chairs and other tables do not',()=>{
 const seats=row(4),user=seats[1],peers=[{kind:'seated',seat:seats[0]},{kind:'seated',seat:seats[2]},{kind:'seated',seat:seats[0]},{kind:'seated',seat:{...seats[3],setId:'other'}},{kind:'seated',seat:{...seats[3],tier:1}},{kind:'walker',seat:seats[3]}];
 const people=terracePlanningParticipants(user,peers);assert.deepEqual(people.map(s=>s.id),['seat-1','seat-0','seat-2']);
 const before=tableWhisperAnchor(people),after=tableWhisperAnchor([...people,seats[3]]);
 assert.equal(before.participantCount,3);assert.equal(after.participantCount,4);assert.notEqual(before.position.x,after.position.x);assert.ok(after.forwardDistance>before.forwardDistance);
});
test('curved rows stay centered in their common viewing direction without following a viewer',()=>{
 const seats=row(4).map((s,i)=>{const theta=.02*(i-1.5);return {...s,position:[14*Math.sin(theta),2.05,14*Math.cos(theta)],facing:[-Math.sin(theta),0,-Math.cos(theta)],work:[13.27*Math.sin(theta),2.84,13.27*Math.cos(theta)]};});
 const a=tableWhisperAnchor(seats);close(a.position.x,0);assert.ok(Number.isFinite(a.position.z));assert.throws(()=>tableWhisperAnchor([]));assert.throws(()=>tableWhisperAnchor([{position:[0,0],facing:[0,0,-1]}]));
});
