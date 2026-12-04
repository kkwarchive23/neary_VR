import test from 'node:test';
import assert from 'node:assert/strict';
import {createPlazaInviteClock,plazaApproachGoal} from '../src/plaza-invitations.js';
test('광장 무작위 신청은 일정 시간 뒤 한 명만 고르고 대화/숨김/다른 조닝 중에는 진행하지 않는다',()=>{
 let value=0;const timer=createPlazaInviteClock({random:()=>value});assert.equal(timer.remaining,18);
 assert.equal(timer.update(100,false,['a']),null);assert.equal(timer.remaining,18);assert.equal(timer.update(17,true,['a','b']),null);assert.equal(timer.update(1,true,['a','b']),'a');
 value=.99;timer.update(0,false);assert.ok(timer.remaining>31&&timer.remaining<32);assert.equal(timer.update(32,true,['a','b']),'b');assert.equal(timer.update(0,true,['a','b']),null);assert.equal(timer.update(Infinity,true,['a']),null);
});
test('NPC 터치 목표는 약 1m 간격을 유지하며 광장 밖·너무 먼 상대·관통 거리를 제외한다',()=>{
 const player={x:23,y:3.875,z:0},npc={x:23,y:3.85,z:5},goal=plazaApproachGoal(player,npc);assert.ok(goal);assert.ok(Math.abs(Math.hypot(goal.x-player.x,goal.z-player.z)-1)<1e-9);assert.ok(Math.hypot(goal.x-npc.x,goal.z-npc.z)<5);
 for(const n of [{x:23,y:3.85,z:.4},{x:23,y:3.85,z:10},{x:19,y:3.85,z:0},{x:23,y:2,z:2}])assert.equal(plazaApproachGoal(player,n),null);
});
