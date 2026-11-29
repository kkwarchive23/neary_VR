import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createMeetingState,MEETING_TIMING} from '../src/central-meeting-state.js';
const definitions=Array.from({length:6},(_,i)=>({slotId:'s'+i,capacity:[10,8,4,6,10,6][i],floorY:i<3?1.15:1.43,levelGroup:i<3?'lower':'upper',allowedActivities:i<3?['fishing','campfire']:['cards']}));
const setup=()=>createMeetingState(definitions);
test('six fixed slots, 18 persistent independent servers, floor restrictions and free seats',()=>{
  const state=setup(),before=state.snapshot;assert.equal(before.slots.length,6);assert.equal(before.servers.length,18);
  assert.equal(new Set(before.servers.map(s=>s.serverId)).size,18);
  for(const slot of before.slots){const candidates=before.servers.filter(s=>slot.candidates.includes(s.serverId));assert.equal(candidates.length,3);assert.deepEqual([...new Set(candidates.map(s=>s.activityType))].sort(),[...slot.allowedActivities].sort());
    for(const s of candidates){assert.ok(s.occupancy>=2&&s.occupancy<=5&&s.occupancy<s.capacity);assert.equal(new Set(s.participants.map(p=>p.seat)).size,s.occupancy);assert.ok(s.participants.every(p=>p.seat>=0&&p.seat<s.capacity));}
  }
  const first=before.slots[0].previewServerId;state.tick(6000+150+200+2*6350);assert.equal(state.slots[0].previewServerId,first);assert.deepEqual(state.snapshot.servers,before.servers,'full cycle preserves IDs, activity, people, seats');
  assert.throws(()=>{state.servers.get(first).activityType='cards';},TypeError);
});
test('6/7/8/9/10/11 initial starts, 150ms out and 200ms in; no overlapping scenes',()=>{
  for(let i=0;i<6;i++){const state=setup(),slot=state.slots[i],id=slot.previewServerId;state.tick(6000+i*1000-1);assert.equal(slot.phase,'dwell');state.tick(1);assert.equal(slot.phase,'out');assert.equal(slot.previewServerId,id);state.tick(75);assert.equal(slot.opacity,.5);state.tick(75);assert.equal(slot.phase,'in');assert.notEqual(slot.previewServerId,id);assert.equal(slot.opacity,0);state.tick(100);assert.equal(slot.opacity,.5);state.tick(100);assert.equal(slot.phase,'dwell');assert.equal(slot.opacity,1);state.tick(5999);assert.equal(slot.phase,'dwell');state.tick(1);assert.equal(slot.phase,'out');}
  const state=setup();state.tick(100000);assert.equal(state.slots[0].revision,Math.floor((100000-6000-150)/6350)+1);
});
test('hover pins just one slot while others rotate; leave waits 2s then a fresh 6s',()=>{
  const s=setup(),id=s.slots[0].previewServerId;s.tick(5900);s.hover('s0');s.tick(15000);assert.equal(s.slots[0].previewServerId,id);assert.ok(s.slots.slice(1).every(slot=>slot.revision>0));s.hover(null);s.tick(1999);assert.equal(s.slots[0].previewServerId,id);s.tick(1);s.tick(5999);assert.equal(s.slots[0].phase,'dwell');s.tick(1);assert.equal(s.slots[0].phase,'out');
});
test('keyboard selection and interruption during fade pin the visible identity',()=>{
  const s=setup();s.tick(6050);const id=s.slots[0].previewServerId;s.focus('s0');assert.equal(s.slots[0].opacity,1);assert.equal(s.slots[0].phase,'dwell');s.tick(30000);assert.equal(s.slots[0].previewServerId,id);s.focus(null);s.tick(8000);s.tick(6350);assert.notEqual(s.slots[0].previewServerId,id);
});
test('join captures displayed server, rejects stale/transition clicks, pins until leave',()=>{
  const s=setup(),slot=s.slots[0],id=slot.previewServerId,initial=s.servers.get(id).participants.length;
  s.tick(6001);assert.equal(s.join('s0',id),null);s.tick(349);assert.equal(s.join('s0',id),null);const displayed=slot.previewServerId,occupancy=s.servers.get(displayed).participants.length;
  const joined=s.join('s0',displayed,{nickname:'사용자'});assert.equal(joined.serverId,displayed);assert.equal(s.servers.get(displayed).participants.length,occupancy+1);assert.equal(s.servers.get(id).participants.length,initial);
  s.tick(30000);assert.equal(slot.previewServerId,displayed);assert.ok(s.slots[1].revision>2);s.leave();assert.equal(s.servers.get(displayed).participants.length,occupancy);assert.equal(s.joined,null);s.tick(6000);assert.equal(slot.phase,'out');
});
test('new meeting uses current activity and capacity, user only, original server untouched',()=>{
  const s=setup(),before=s.snapshot.servers,id=s.slots[1].previewServerId,activity=s.servers.get(id).activityType;
  const joined=s.create('s1',id,{nickname:'나'}),fresh=s.servers.get(joined.serverId);assert.notEqual(fresh.serverId,id);assert.equal(fresh.activityType,activity);assert.equal(fresh.capacity,8);assert.equal(fresh.participants.length,1);assert.equal(fresh.participants[0].user,true);assert.equal(s.servers.size,19);assert.equal(s.slots.length,6);assert.equal(s.slots[1].candidates.length,4);assert.deepEqual(s.snapshot.servers.slice(0,18),before);s.tick(60000);assert.equal(s.slots[1].previewServerId,fresh.serverId);s.leave();assert.equal(fresh.participants.length,0);assert.equal(s.servers.size,19);assert.equal(s.create('s0','stale'),null);
});
test('hundreds of rotations/joins/creates preserve bounded previews and seat ownership',()=>{
  const s=setup();for(let i=0;i<240;i++){s.tick(6350);const slot=s.slots[i%6];s.focus(slot.slotId);const joined=i%20===0?s.create(slot.slotId,slot.previewServerId):s.join(slot.slotId,slot.previewServerId);assert.ok(joined);s.tick(8000);s.leave();s.focus(null);assert.ok([...s.servers.values()].every(server=>!server.participants.some(p=>p.user)));assert.equal(s.slots.length,6);}
  assert.equal(s.servers.size,30);assert.deepEqual(MEETING_TIMING,{dwell:6000,fadeOut:150,fadeIn:200,initialStagger:1000,hoverRelease:2000});s.dispose();assert.equal(s.servers.size,0);
});
