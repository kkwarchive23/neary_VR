import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createMeetingState,MEETING_TIMING} from '../src/central-meeting-state.js';
const definitions=Array.from({length:6},(_,i)=>({slotId:'s'+i,capacity:[10,8,4,6,10,6][i],floorY:i<3?1.15:1.43,levelGroup:i<3?'lower':'upper',allowedActivities:i<3?['fishing','campfire']:['cards']}));
const setup=()=>createMeetingState(definitions);
test('manual swipes pause only their module, stop at the first server, preserve data, and resume the 10-second clock',()=>{
 const s=setup(),slot=s.slots[0],before=s.snapshot.servers,id=slot.previewServerId;
 assert.ok(s.beginBrowse('s0',id));s.tick(25000);assert.equal(slot.previewServerId,id);assert.equal(s.snapshot.browsing,'s0');assert.ok(s.slots.slice(1).every(s=>s.revision>0));
 assert.equal(s.beginBrowse('s1',s.slots[1].previewServerId),false);assert.equal(s.endBrowse(-1),false);assert.equal(slot.previewServerId,id);assert.equal(slot.queuedServerId,null);assert.equal(s.promptSlot,null);
 assert.ok(s.beginBrowse('s0',id));assert.ok(s.endBrowse(1));s.tick(149);assert.equal(slot.previewServerId,id);s.tick(1);assert.equal(slot.previewServerId,slot.candidates[1]);assert.equal(slot.phase,'in');s.tick(200);assert.equal(slot.opacity,1);
 s.tick(9649);assert.equal(slot.phase,'dwell');s.tick(1);assert.equal(slot.phase,'out');s.tick(150);assert.equal(slot.previewServerId,slot.candidates[2]);assert.deepEqual(s.snapshot.servers,before);
});
test('rapid swipes settle each requested server, then prompt at the last instead of wrapping',()=>{
 const s=setup(),slot=s.slots[0];assert.ok(s.beginBrowse('s0',slot.previewServerId));s.endBrowse(1);assert.ok(s.beginBrowse('s0',slot.previewServerId));assert.equal(slot.previewServerId,slot.candidates[1]);s.endBrowse(1);
 assert.ok(s.beginBrowse('s0',slot.previewServerId));assert.equal(slot.previewServerId,slot.candidates[2]);assert.ok(s.endBrowse(1));assert.equal(s.promptSlot,'s0');assert.equal(slot.previewServerId,slot.candidates[2]);assert.equal(slot.queuedServerId,null);assert.equal(slot.phase,'dwell');assert.equal(slot.opacity,1);assert.equal(s.browsing,null);assert.equal(s.beginBrowse('s0',slot.previewServerId),false);
});
test('cancelling a gesture releases its pause without navigating or interrupting decision/join states',()=>{
 const s=setup(),slot=s.slots[0],id=slot.previewServerId;
 assert.equal(s.beginBrowse('s0','stale'),false);assert.equal(s.beginBrowse('missing',id),false);s.beginBrowse('s0',id);assert.equal(s.join('s0',id),null);assert.equal(s.requestPrompt('s0',id),false);assert.equal(s.endBrowse(0),false);assert.equal(s.browsing,null);s.tick(9999);assert.equal(slot.phase,'dwell');s.tick(1);assert.equal(slot.phase,'out');
 s.focus('s0');assert.equal(s.beginBrowse('s0',slot.previewServerId),false);s.focus(null);s.join('s0',slot.previewServerId);assert.equal(s.beginBrowse('s1',s.slots[1].previewServerId),false);s.dispose();assert.equal(s.browsing,null);assert.equal(s.endBrowse(1),false);
});
test('the last forward swipe immediately prompts and pins only that module; dismissal can resume browsing',()=>{
 for(const slotIndex of [0,3]){
  const s=setup(),slot=s.slots[slotIndex],id=slot.slotId,before=s.snapshot.servers;s.watch(id);
  for(let i=1;i<slot.candidates.length;i++){s.beginBrowse(id,slot.previewServerId);s.endBrowse(1);s.tick(350);assert.equal(s.promptSlot,null);}
  s.beginBrowse(id,slot.previewServerId);s.tick(30000);assert.equal(s.promptSlot,null,'no prompt while holding the gesture');
  assert.ok(s.endBrowse(1));assert.equal(s.promptSlot,id);const last=slot.previewServerId,others=s.slots.filter(o=>o!==slot).map(o=>o.revision);
  s.tick(30000);assert.equal(slot.previewServerId,last);assert.ok(s.slots.filter(o=>o!==slot).every((o,i)=>o.revision>others[i]));assert.deepEqual(s.snapshot.servers,before);
  assert.ok(s.dismissPrompt());s.tick(350);assert.equal(slot.previewServerId,slot.candidates[0]);
  for(let i=1;i<slot.candidates.length;i++){s.beginBrowse(id,slot.previewServerId);s.endBrowse(1);s.tick(350);}
  assert.ok(s.beginBrowse(id,slot.previewServerId));assert.ok(s.endBrowse(1));assert.equal(s.promptSlot,id,'explicit swipes can ask again after more browsing');
 }
});
test('manual ends follow the actual candidate count, including a single server',()=>{
 for(const count of [1,2,3,4]){
  const s=setup(),slot=s.slots[0];
  if(count===4){s.create(slot.slotId,slot.previewServerId);s.leave();}else slot.candidates.length=count;
  slot.previewServerId=slot.candidates[0];
  for(let i=1;i<count;i++){assert.ok(s.beginBrowse(slot.slotId,slot.previewServerId));s.endBrowse(1);s.tick(350);assert.equal(slot.previewServerId,slot.candidates[i]);}
  assert.ok(s.beginBrowse(slot.slotId,slot.previewServerId));assert.ok(s.endBrowse(1));assert.equal(s.promptSlot,slot.slotId);assert.equal(slot.previewServerId,slot.candidates.at(-1));
 }
});
test('six fixed slots, 18 persistent independent servers, floor restrictions and free seats',()=>{
  const state=setup(),before=state.snapshot;assert.equal(before.slots.length,6);assert.equal(before.servers.length,18);
  assert.equal(new Set(before.servers.map(s=>s.serverId)).size,18);
  for(const slot of before.slots){const candidates=before.servers.filter(s=>slot.candidates.includes(s.serverId));assert.equal(candidates.length,3);assert.deepEqual([...new Set(candidates.map(s=>s.activityType))].sort(),[...slot.allowedActivities].sort());
    for(const s of candidates){assert.ok(s.occupancy>=2&&s.occupancy<=5&&s.occupancy<s.capacity);assert.equal(new Set(s.participants.map(p=>p.seat)).size,s.occupancy);assert.ok(s.participants.every(p=>p.seat>=0&&p.seat<s.capacity));}
  }
  const first=before.slots[0].previewServerId;state.tick(10000+150+200+2*10000);assert.equal(state.slots[0].previewServerId,first);assert.deepEqual(state.snapshot.servers,before.servers,'full cycle preserves IDs, activity, people, seats');
  assert.throws(()=>{state.servers.get(first).activityType='cards';},TypeError);
});
test('10/11/12/13/14/15 initial starts and exact 10-second intervals, 150ms out and 200ms in; no overlapping scenes',()=>{
  for(let i=0;i<6;i++){const state=setup(),slot=state.slots[i],id=slot.previewServerId;state.tick(10000+i*1000-1);assert.equal(slot.phase,'dwell');state.tick(1);assert.equal(slot.phase,'out');assert.equal(slot.previewServerId,id);state.tick(75);assert.equal(slot.opacity,.5);state.tick(75);assert.equal(slot.phase,'in');assert.notEqual(slot.previewServerId,id);assert.equal(slot.opacity,0);state.tick(100);assert.equal(slot.opacity,.5);state.tick(100);assert.equal(slot.phase,'dwell');assert.equal(slot.opacity,1);state.tick(9649);assert.equal(slot.phase,'dwell');state.tick(1);assert.equal(slot.phase,'out');}
  const state=setup();state.tick(100000);assert.equal(state.slots[0].revision,Math.floor((100000-10000-150)/10000)+1);
});
test('hover does not stall the nearby previews; only explicit keyboard focus pins',()=>{
  const s=setup(),id=s.slots[0].previewServerId;s.hover('s0');s.tick(10350);assert.notEqual(s.slots[0].previewServerId,id);assert.equal(s.slots[0].pinned,undefined);s.focus('s0');const focused=s.slots[0].previewServerId;s.tick(30000);assert.equal(s.slots[0].previewServerId,focused);s.focus(null);s.tick(1999);assert.equal(s.slots[0].previewServerId,focused);s.tick(1);s.tick(9999);assert.equal(s.slots[0].phase,'dwell');s.tick(1);assert.equal(s.slots[0].phase,'out');
});
test('keyboard selection and interruption during fade pin the visible identity',()=>{
  const s=setup();s.tick(10050);const id=s.slots[0].previewServerId;s.focus('s0');assert.equal(s.slots[0].opacity,1);assert.equal(s.slots[0].phase,'dwell');s.tick(30000);assert.equal(s.slots[0].previewServerId,id);s.focus(null);s.tick(12000);s.tick(10350);assert.notEqual(s.slots[0].previewServerId,id);
});
test('join captures displayed server, rejects stale/transition clicks, pins until leave',()=>{
  const s=setup(),slot=s.slots[0],id=slot.previewServerId,initial=s.servers.get(id).participants.length;
  s.tick(10001);assert.equal(s.join('s0',id),null);s.tick(349);assert.equal(s.join('s0',id),null);const displayed=slot.previewServerId,occupancy=s.servers.get(displayed).participants.length;
  const joined=s.join('s0',displayed,{nickname:'사용자'});assert.equal(joined.serverId,displayed);assert.equal(s.servers.get(displayed).participants.length,occupancy+1);assert.equal(s.servers.get(id).participants.length,initial);
  s.tick(30000);assert.equal(slot.previewServerId,displayed);assert.ok(s.slots[1].revision>=2);s.leave();assert.equal(s.servers.get(displayed).participants.length,occupancy);assert.equal(s.joined,null);s.tick(10000);assert.equal(slot.phase,'out');
});
test('new meeting uses current activity and capacity, user only, original server untouched',()=>{
  const s=setup(),before=s.snapshot.servers,id=s.slots[1].previewServerId,activity=s.servers.get(id).activityType;
  const joined=s.create('s1',id,{nickname:'나'}),fresh=s.servers.get(joined.serverId);assert.notEqual(fresh.serverId,id);assert.equal(fresh.activityType,activity);assert.equal(fresh.capacity,8);assert.equal(fresh.participants.length,1);assert.equal(fresh.participants[0].user,true);assert.equal(s.servers.size,19);assert.equal(s.slots.length,6);assert.equal(s.slots[1].candidates.length,4);assert.deepEqual(s.snapshot.servers.slice(0,18),before);s.tick(60000);assert.equal(s.slots[1].previewServerId,fresh.serverId);s.leave();assert.equal(fresh.participants.length,0);assert.equal(s.servers.size,19);assert.equal(s.create('s0','stale'),null);
});
test('hundreds of rotations/joins/creates preserve bounded previews and seat ownership',()=>{
  const s=setup();for(let i=0;i<240;i++){s.tick(10000);const slot=s.slots[i%6];s.focus(slot.slotId);const joined=i%20===0?s.create(slot.slotId,slot.previewServerId):s.join(slot.slotId,slot.previewServerId);assert.ok(joined);s.tick(8000);s.leave();s.focus(null);assert.ok([...s.servers.values()].every(server=>!server.participants.some(p=>p.user)));assert.equal(s.slots.length,6);}
  assert.equal(s.servers.size,30);assert.deepEqual(MEETING_TIMING,{interval:10000,fadeOut:150,fadeIn:200,initialStagger:1000,hoverRelease:2000});s.dispose();assert.equal(s.servers.size,0);
});

test('only a watched module prompts after its last server, all distant modules keep rotating',()=>{
 const s=setup();s.watch('s0');s.tick(29999);assert.equal(s.promptSlot,null);assert.equal(s.slots[0].previewServerId,s.slots[0].candidates.at(-1));s.tick(1);assert.equal(s.promptSlot,'s0');const displayed=s.slots[0].previewServerId,others=s.slots.slice(1).map(s=>s.revision);s.tick(30000);assert.equal(s.slots[0].previewServerId,displayed);assert.ok(s.slots.slice(1).every((s,i)=>s.revision>others[i]));assert.equal(s.snapshot.slots.filter(s=>s.pinned).length,1);
 s.dismissPrompt();s.tick(350);assert.equal(s.slots[0].previewServerId,s.slots[0].candidates[0]);s.tick(90000);assert.equal(s.promptSlot,null,'more browsing does not nag again during the same visit');s.watch(null);s.watch('s0');s.tick(30000);assert.equal(s.promptSlot,'s0','a fresh approach rearms the module');
});
test('no proximity observation means no prompt, even after many last-to-first wraps',()=>{const s=setup();s.tick(300000);assert.equal(s.promptSlot,null);assert.ok(s.slots.every(s=>s.revision>20));});
test('creation commits selected allowed activity and visibility without changing original server',()=>{
 const s=setup(),slot=s.slots[1],before=s.snapshot.servers,expected=slot.previewServerId;
 assert.equal(s.requestPrompt('s1','stale'),false);assert.equal(s.requestPrompt('s1',expected),true);
 assert.equal(s.create('s1',expected,{}, {activityType:'cards'}),null);assert.equal(s.servers.size,18);
 const joined=s.create('s1',expected,{nickname:'나'},{activityType:'fishing',visibility:'private'}),newServer=s.servers.get(joined.serverId);assert.equal(newServer.activityType,'fishing');assert.equal(newServer.visibility,'private');assert.equal(newServer.participants.length,1);assert.equal(s.promptSlot,null);assert.deepEqual(s.snapshot.servers.slice(0,18),before);
 s.leave();assert.equal(newServer.participants.length,0);
});

test('leaving any candidate immediately shows its successor and restarts the normal 10s interval',()=>{
 for(let index=0;index<6;index++){
  const s=setup(),slot=s.slots[index];s.watch(slot.slotId);
  for(let candidate=0;candidate<3;candidate++){
   s.focus(slot.slotId);const id=slot.previewServerId,at=slot.candidates.indexOf(id),people=s.servers.get(id).participants.map(p=>({...p})),others=s.slots.filter(v=>v!==slot).map(v=>[v.previewServerId,v.revision]),revision=slot.revision;
   assert.ok(s.join(slot.slotId,id,{nickname:'나'}));s.leave();
   assert.equal(slot.previewServerId,slot.candidates[(at+1)%slot.candidates.length]);assert.equal(slot.revision,revision+1);assert.equal(slot.opacity,1);assert.equal(slot.phase,'dwell');assert.equal(s.snapshot.focus,null);assert.equal(s.promptSlot,null);
   assert.deepEqual(s.servers.get(id).participants,people);assert.deepEqual(s.slots.filter(v=>v!==slot).map(v=>[v.previewServerId,v.revision]),others);
  }
  const next=slot.previewServerId;s.tick(9999);assert.equal(slot.previewServerId,next);assert.equal(slot.phase,'dwell');s.tick(1);assert.equal(slot.phase,'out');assert.equal(s.leave(),null,'a duplicate leave cannot advance again');
 }
});
test('leaving a user-only created room immediately shows an occupied preview while preserving its empty history',()=>{
 const s=setup(),slot=s.slots[1],first=slot.candidates[0],oldServers=s.snapshot.servers;
 const joined=s.create(slot.slotId,slot.previewServerId,{nickname:'나'});s.focus(slot.slotId);s.tick(60000);assert.equal(s.leave().serverId,joined.serverId);
 assert.equal(slot.previewServerId,first);assert.ok(s.servers.get(first).participants.length>=2);assert.equal(s.servers.get(joined.serverId).participants.length,0);assert.equal(s.servers.size,19);assert.deepEqual(s.snapshot.servers.slice(0,18),oldServers);assert.equal(s.snapshot.slots[1].pinned,false);
});
