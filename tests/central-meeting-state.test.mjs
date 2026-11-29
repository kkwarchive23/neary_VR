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
  const first=before.slots[0].previewServerId;state.tick(15000+150+200+2*15000);assert.equal(state.slots[0].previewServerId,first);assert.deepEqual(state.snapshot.servers,before.servers,'full cycle preserves IDs, activity, people, seats');
  assert.throws(()=>{state.servers.get(first).activityType='cards';},TypeError);
});
test('15/16/17/18/19/20 initial starts and exact 15-second intervals, 150ms out and 200ms in; no overlapping scenes',()=>{
  for(let i=0;i<6;i++){const state=setup(),slot=state.slots[i],id=slot.previewServerId;state.tick(15000+i*1000-1);assert.equal(slot.phase,'dwell');state.tick(1);assert.equal(slot.phase,'out');assert.equal(slot.previewServerId,id);state.tick(75);assert.equal(slot.opacity,.5);state.tick(75);assert.equal(slot.phase,'in');assert.notEqual(slot.previewServerId,id);assert.equal(slot.opacity,0);state.tick(100);assert.equal(slot.opacity,.5);state.tick(100);assert.equal(slot.phase,'dwell');assert.equal(slot.opacity,1);state.tick(14649);assert.equal(slot.phase,'dwell');state.tick(1);assert.equal(slot.phase,'out');}
  const state=setup();state.tick(100000);assert.equal(state.slots[0].revision,Math.floor((100000-15000-150)/15000)+1);
});
test('hover does not stall the nearby previews; only explicit keyboard focus pins',()=>{
  const s=setup(),id=s.slots[0].previewServerId;s.hover('s0');s.tick(15350);assert.notEqual(s.slots[0].previewServerId,id);assert.equal(s.slots[0].pinned,undefined);s.focus('s0');const focused=s.slots[0].previewServerId;s.tick(30000);assert.equal(s.slots[0].previewServerId,focused);s.focus(null);s.tick(1999);assert.equal(s.slots[0].previewServerId,focused);s.tick(1);s.tick(14999);assert.equal(s.slots[0].phase,'dwell');s.tick(1);assert.equal(s.slots[0].phase,'out');
});
test('keyboard selection and interruption during fade pin the visible identity',()=>{
  const s=setup();s.tick(15050);const id=s.slots[0].previewServerId;s.focus('s0');assert.equal(s.slots[0].opacity,1);assert.equal(s.slots[0].phase,'dwell');s.tick(30000);assert.equal(s.slots[0].previewServerId,id);s.focus(null);s.tick(17000);s.tick(15350);assert.notEqual(s.slots[0].previewServerId,id);
});
test('join captures displayed server, rejects stale/transition clicks, pins until leave',()=>{
  const s=setup(),slot=s.slots[0],id=slot.previewServerId,initial=s.servers.get(id).participants.length;
  s.tick(15001);assert.equal(s.join('s0',id),null);s.tick(349);assert.equal(s.join('s0',id),null);const displayed=slot.previewServerId,occupancy=s.servers.get(displayed).participants.length;
  const joined=s.join('s0',displayed,{nickname:'사용자'});assert.equal(joined.serverId,displayed);assert.equal(s.servers.get(displayed).participants.length,occupancy+1);assert.equal(s.servers.get(id).participants.length,initial);
  s.tick(30000);assert.equal(slot.previewServerId,displayed);assert.ok(s.slots[1].revision>=2);s.leave();assert.equal(s.servers.get(displayed).participants.length,occupancy);assert.equal(s.joined,null);s.tick(15000);assert.equal(slot.phase,'out');
});
test('new meeting uses current activity and capacity, user only, original server untouched',()=>{
  const s=setup(),before=s.snapshot.servers,id=s.slots[1].previewServerId,activity=s.servers.get(id).activityType;
  const joined=s.create('s1',id,{nickname:'나'}),fresh=s.servers.get(joined.serverId);assert.notEqual(fresh.serverId,id);assert.equal(fresh.activityType,activity);assert.equal(fresh.capacity,8);assert.equal(fresh.participants.length,1);assert.equal(fresh.participants[0].user,true);assert.equal(s.servers.size,19);assert.equal(s.slots.length,6);assert.equal(s.slots[1].candidates.length,4);assert.deepEqual(s.snapshot.servers.slice(0,18),before);s.tick(60000);assert.equal(s.slots[1].previewServerId,fresh.serverId);s.leave();assert.equal(fresh.participants.length,0);assert.equal(s.servers.size,19);assert.equal(s.create('s0','stale'),null);
});
test('hundreds of rotations/joins/creates preserve bounded previews and seat ownership',()=>{
  const s=setup();for(let i=0;i<240;i++){s.tick(15000);const slot=s.slots[i%6];s.focus(slot.slotId);const joined=i%20===0?s.create(slot.slotId,slot.previewServerId):s.join(slot.slotId,slot.previewServerId);assert.ok(joined);s.tick(8000);s.leave();s.focus(null);assert.ok([...s.servers.values()].every(server=>!server.participants.some(p=>p.user)));assert.equal(s.slots.length,6);}
  assert.equal(s.servers.size,30);assert.deepEqual(MEETING_TIMING,{interval:15000,fadeOut:150,fadeIn:200,initialStagger:1000,hoverRelease:2000});s.dispose();assert.equal(s.servers.size,0);
});

test('only a watched module prompts after its last server, all distant modules keep rotating',()=>{
 const s=setup();s.watch('s0');s.tick(44999);assert.equal(s.promptSlot,null);assert.equal(s.slots[0].previewServerId,s.slots[0].candidates.at(-1));s.tick(1);assert.equal(s.promptSlot,'s0');const displayed=s.slots[0].previewServerId,others=s.slots.slice(1).map(s=>s.revision);s.tick(45000);assert.equal(s.slots[0].previewServerId,displayed);assert.ok(s.slots.slice(1).every((s,i)=>s.revision>others[i]));assert.equal(s.snapshot.slots.filter(s=>s.pinned).length,1);
 s.dismissPrompt();s.tick(350);assert.equal(s.slots[0].previewServerId,s.slots[0].candidates[0]);s.tick(90000);assert.equal(s.promptSlot,null,'more browsing does not nag again during the same visit');s.watch(null);s.watch('s0');s.tick(45000);assert.equal(s.promptSlot,'s0','a fresh approach rearms the module');
});
test('no proximity observation means no prompt, even after many last-to-first wraps',()=>{const s=setup();s.tick(450000);assert.equal(s.promptSlot,null);assert.ok(s.slots.every(s=>s.revision>20));});
test('creation commits selected allowed activity and visibility without changing original server',()=>{
 const s=setup(),slot=s.slots[1],before=s.snapshot.servers,expected=slot.previewServerId;
 assert.equal(s.requestPrompt('s1','stale'),false);assert.equal(s.requestPrompt('s1',expected),true);
 assert.equal(s.create('s1',expected,{}, {activityType:'cards'}),null);assert.equal(s.servers.size,18);
 const joined=s.create('s1',expected,{nickname:'나'},{activityType:'fishing',visibility:'private'}),newServer=s.servers.get(joined.serverId);assert.equal(newServer.activityType,'fishing');assert.equal(newServer.visibility,'private');assert.equal(newServer.participants.length,1);assert.equal(s.promptSlot,null);assert.deepEqual(s.snapshot.servers.slice(0,18),before);
 s.leave();assert.equal(newServer.participants.length,0);
});

test('leaving any candidate immediately shows its successor and restarts the normal 15s interval',()=>{
 for(let index=0;index<6;index++){
  const s=setup(),slot=s.slots[index];s.watch(slot.slotId);
  for(let candidate=0;candidate<3;candidate++){
   s.focus(slot.slotId);const id=slot.previewServerId,at=slot.candidates.indexOf(id),people=s.servers.get(id).participants.map(p=>({...p})),others=s.slots.filter(v=>v!==slot).map(v=>[v.previewServerId,v.revision]),revision=slot.revision;
   assert.ok(s.join(slot.slotId,id,{nickname:'나'}));s.leave();
   assert.equal(slot.previewServerId,slot.candidates[(at+1)%slot.candidates.length]);assert.equal(slot.revision,revision+1);assert.equal(slot.opacity,1);assert.equal(slot.phase,'dwell');assert.equal(s.snapshot.focus,null);assert.equal(s.promptSlot,null);
   assert.deepEqual(s.servers.get(id).participants,people);assert.deepEqual(s.slots.filter(v=>v!==slot).map(v=>[v.previewServerId,v.revision]),others);
  }
  const next=slot.previewServerId;s.tick(14999);assert.equal(slot.previewServerId,next);assert.equal(slot.phase,'dwell');s.tick(1);assert.equal(slot.phase,'out');assert.equal(s.leave(),null,'a duplicate leave cannot advance again');
 }
});
test('leaving a user-only created room immediately shows an occupied preview while preserving its empty history',()=>{
 const s=setup(),slot=s.slots[1],first=slot.candidates[0],oldServers=s.snapshot.servers;
 const joined=s.create(slot.slotId,slot.previewServerId,{nickname:'나'});s.focus(slot.slotId);s.tick(60000);assert.equal(s.leave().serverId,joined.serverId);
 assert.equal(slot.previewServerId,first);assert.ok(s.servers.get(first).participants.length>=2);assert.equal(s.servers.get(joined.serverId).participants.length,0);assert.equal(s.servers.size,19);assert.deepEqual(s.snapshot.servers.slice(0,18),oldServers);assert.equal(s.snapshot.slots[1].pinned,false);
});


test('collective completion removes everyone and retires only the completed room before showing its successor',()=>{
 const s=setup(),slot=s.slots[1],id=slot.previewServerId,before=s.snapshot.servers.filter(v=>v.serverId!==id);s.focus(slot.slotId);s.join(slot.slotId,id,{nickname:'나'});const count=s.servers.get(id).participants.length;
 const ended=s.complete(id);assert.equal(ended.localUser,true);assert.equal(ended.participants.length,count);assert.equal(s.joined,null);assert.equal(s.servers.get(id).participants.length,0);assert.equal(s.servers.get(id).completed,true);assert.ok(!slot.candidates.includes(id));assert.notEqual(slot.previewServerId,id);assert.deepEqual(s.snapshot.servers.filter(v=>v.serverId!==id),before);assert.equal(s.complete(id),null);assert.equal(s.join(slot.slotId,id),null);
 for(let i=0;i<12;i++){s.tick(15000);assert.notEqual(slot.previewServerId,id);}
});
test('ending another public room preserves the current user and exhausted modules get one valid available room',()=>{
 const s=setup(),joined=s.join('s0',s.slots[0].previewServerId),target=s.slots[1];for(const id of [...target.candidates]){const ended=s.complete(id);assert.equal(ended.localUser,false);assert.equal(ended.slotId,'s1');}
 assert.deepEqual(s.joined,joined);assert.equal(target.candidates.length,1);assert.ok(s.servers.has(target.previewServerId));assert.equal(s.servers.get(target.previewServerId).participants.length,0);s.leave();s.focus('s1');assert.ok(s.join('s1',target.previewServerId));
});
