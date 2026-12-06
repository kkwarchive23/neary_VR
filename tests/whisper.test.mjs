import test from 'node:test';
import assert from 'node:assert/strict';
import {Vector3} from 'three';
import {adjacentSeats,blueEncounter,createWhisperState,GREETING_SECONDS,TERRACE_INVITE_SECONDS,INCOMING_TIMEOUT_SECONDS} from '../src/whisper-state.js';
import {tableWhisperAnchor,wallWhisperAnchor} from '../src/whisper-anchor.js';
import {selectTerraceNpcSeats} from '../src/terrace-npc-activity.js';
import {createMeetingPlaceState} from '../src/meeting-place-state.js';

test('광장 네 NPC의 명시적 선택은 미완료 신청·접근·터치·인사를 교체하고 자동 신청 쿨다운에 막히지 않는다',()=>{
  for(const phase of ['idle','offer','approaching','touching','greeting']){
    const s=createWhisperState();
    if(phase!=='idle')s.begin('cream','blue',{from:phase==='offer'?'user':'npc',touch:true});
    if(phase==='touching')s.touch();if(phase==='greeting')s.end();
    for(const id of ['cream','hoodie','yellow','violet','cream']){
      assert.ok(s.canSelectBlue);assert.ok(s.selectBlue(id));assert.equal(s.partner,id);
      assert.equal(s.phase,'offer');assert.equal(s.snapshot.initiator,'user');
      const session=s.sessionId;s.tick(.2);assert.ok(s.selectBlue(id));assert.equal(s.sessionId,session);assert.equal(s.elapsed,.2);
    }
    if(phase==='greeting')assert.deepEqual(s.snapshot.cooldowns,['cream']);
  }
});
test('광장 명시적 선택도 수신 확인·신청 중·통화 중과 계단의 상대는 덮어쓰지 않는다',()=>{
  for(const phase of ['incoming','requesting','active','terrace']){
    const s=createWhisperState();s.begin('cream',phase==='terrace'?'terrace':'blue',{from:phase==='incoming'?'npc':'user'});
    if(['requesting','active'].includes(phase))s.request();if(phase==='active')s.accept();
    const before=s.snapshot;assert.equal(s.canSelectBlue,false);assert.equal(s.selectBlue('hoodie'),false);assert.deepEqual(s.snapshot,before);
  }
  const s=createWhisperState();s.selectBlue('cream');const before=s.snapshot;assert.equal(s.selectBlue(null),false);assert.deepEqual(s.snapshot,before);
});

const row=(id,count,tier=0)=>Array.from({length:count},(_,i)=>({id:`${id}-${i}`,setId:id,tier,position:[i*.8,2,14],facing:[0,0,-1]}));
test('대화 상대는 같은 테이블의 바로 옆 좌석만 허용한다',()=>{
  const a=row('a',4),b=row('b',4),seats=[...a,...b];
  assert.ok(adjacentSeats(a[0],a[1],seats));assert.ok(adjacentSeats(a[2],a[1],seats));
  for(const other of [a[0],a[2],a[3],b[1],{...a[1],tier:1},{...a[1],id:'unknown'},null])assert.equal(adjacentSeats(a[0],other,seats),false);
});
test('블루레인에서 같은 높이·근접 거리인 NPC만 마주친다',()=>{
  const p={x:23,y:3.875,z:0};assert.ok(blueEncounter(p,{x:23,y:3.85,z:1.7}));assert.ok(blueEncounter(p,{x:23,y:3.85,z:3.5}));
  for(const n of [{x:23,y:3.85,z:3.7},{x:19,y:3.85,z:0},{x:23,y:2.95,z:0}])assert.equal(blueEncounter(p,n),false);
});
test('수락·거절·인사·재접근의 순서를 지키고 다른 상대를 중간에 덮어쓰지 않는다',()=>{
  const s=createWhisperState();assert.ok(s.begin('롤리','blue'));assert.equal(s.phase,'incoming');assert.equal(s.begin('마이','blue'),false);
  assert.ok(s.accept());assert.equal(s.phase,'active');assert.equal(s.snapshot.audioConnected,false);assert.ok(s.end());assert.equal(s.end(),false);
  assert.equal(s.tick(5,{active:false}),null);assert.equal(s.phase,'greeting');assert.equal(s.tick(GREETING_SECONDS,{nearIds:['롤리']}),'롤리');
  assert.equal(s.begin('롤리','blue'),false);s.tick(40,{nearIds:['롤리']});assert.equal(s.available('롤리'),false);s.tick(.1,{nearIds:[]});assert.ok(s.begin('롤리','blue'));
});
test('계단은 신청서를 보낸 후 NPC의 수락 전까지 대화 상태가 되지 않는다',()=>{
  const s=createWhisperState();s.begin('마이','terrace');assert.equal(s.phase,'offer');assert.equal(s.accept(),false);assert.ok(s.request());assert.equal(s.phase,'requesting');assert.equal(s.request(),false);assert.ok(s.accept());
});
test('같은 계단 NPC와 여러 번 종료·거절해도 분리나 30초 대기 없이 다시 신청할 수 있다',()=>{
  const s=createWhisperState();let session;
  for(let i=0;i<4;i++){
    assert.ok(s.available('마이','terrace'));assert.ok(s.begin('마이','terrace'));assert.equal(s.phase,'offer');
    assert.notEqual(s.sessionId,session);session=s.sessionId;
    if(i%2===0){assert.ok(s.request());assert.ok(s.accept());}
    else{s.tick(TERRACE_INVITE_SECONDS,{nearIds:['마이']});assert.equal(s.phase,'incoming');}
    assert.ok(s.end());assert.equal(s.tick(GREETING_SECONDS-.01,{nearIds:['마이']}),null);
    assert.equal(s.tick(.01,{nearIds:['마이']}),'마이');assert.equal(s.phase,'idle');assert.deepEqual(s.snapshot.cooldowns,[]);
  }
});
test('계단 NPC가 먼저 신청해도 수락 UI를 거쳐야 대화가 시작되고 숨김 시간은 세지 않는다',()=>{
  const s=createWhisperState();assert.ok(s.begin('롤리','terrace'));
  s.tick(TERRACE_INVITE_SECONDS-.01);assert.equal(s.phase,'offer');assert.equal(s.accept(),false);
  s.tick(100,{active:false});assert.equal(s.phase,'offer');s.tick(.01);assert.equal(s.phase,'incoming');
  s.tick(2);assert.equal(s.phase,'incoming','사용자가 수락하기 전 자동 대화 금지');
  assert.equal(s.request(),false);assert.equal(s.begin('시론','terrace'),false);assert.ok(s.accept());assert.equal(s.phase,'active');
  s.tick(TERRACE_INVITE_SECONDS*2);assert.equal(s.phase,'active','대화 중 새 신청서가 덮어쓰지 않음');
});
test('세 공예 NPC는 서로 다른 공유 책상에 앉고 바로 옆 자리를 비워둔다',()=>{
  const seats=[...row('single',1),...row('duo',2),...row('trio',3,1),...row('four',4)];const selected=selectTerraceNpcSeats(seats);
  assert.equal(selected.length,3);assert.equal(new Set(selected.map(s=>s.setId)).size,3);for(const a of selected)assert.ok(seats.some(b=>adjacentSeats(a,b,seats)&&!selected.includes(b)));
});
test('공용 작당모의 위치는 참여자 중앙의 테이블 바깥/벽면에 고정되고 사용자 시선과 무관하다',()=>{
  const seats=row('duo',2),table=tableWhisperAnchor(seats);assert.equal(table.position.y,3.3);assert.equal(table.participantCount,2);assert.ok(table.width>1.6);assert.equal(table.position.x,.4);assert.equal(table.position.z,11.9);
  const wall=wallWhisperAnchor(new Vector3(23,3.875,1),{x:23,y:3.85,z:2},25.5);assert.ok(Math.abs(Math.hypot(wall.position.x,wall.position.z)-25.32)<1e-9);assert.equal(wall.position.y,5.85);
});
test('작당모의 종료는 모든 단계에서 패널을 닫고 완료는 3초 뒤 개인 UI로 복귀한다',()=>{
  const s=createMeetingPlaceState();s.open('w','blue');assert.ok(s.close('w'));assert.equal(s.get('w').open,false);s.open('w','blue');s.act('w','place-next');s.act('w','select-time','14:00');s.act('w','schedule-complete');
  assert.deepEqual(s.tick(2999,['w']),[]);assert.ok(s.get('w').open);assert.deepEqual(s.tick(10000,[]),[]);assert.deepEqual(s.tick(1,['w']),['w']);assert.equal(s.get('w').open,false);assert.equal(s.get('w').time,'14:00');
});

test('광장에서 NPC를 선택하면 신청 UI에서 시작하고 NPC 발신은 접근·터치·사용자 수락을 순서대로 기다린다',()=>{
 const mine=createWhisperState();assert.ok(mine.begin('롤리','blue',{from:'user'}));assert.equal(mine.phase,'offer');assert.equal(mine.accept(),false);assert.ok(mine.request());assert.ok(mine.accept());mine.end();mine.tick(GREETING_SECONDS,{nearIds:['롤리']});assert.ok(mine.begin('롤리','blue',{from:'user'}),'명시적 선택은 자동 신청 쿨다운과 분리');
 const other=createWhisperState();assert.ok(other.begin('마이','blue',{from:'npc',touch:true}));assert.equal(other.phase,'approaching');other.tick(5);assert.equal(other.accept(),false);assert.equal(other.phase,'approaching');assert.ok(other.touch());other.tick(.5);assert.equal(other.phase,'touching');assert.equal(other.accept(),false);other.tick(.6);assert.equal(other.phase,'incoming');other.tick(2);assert.equal(other.phase,'incoming');assert.ok(other.accept());assert.equal(other.phase,'active');
});


test('받은 신청서만 15초에 만료되고 만료 이후 수락할 수 없으며 발신/활성 대화는 유지한다',()=>{
 for(const mode of ['blue','terrace']){
  const s=createWhisperState();s.begin('롤리',mode);if(mode==='terrace')s.tick(TERRACE_INVITE_SECONDS);
  assert.equal(s.phase,'incoming');s.tick(INCOMING_TIMEOUT_SECONDS-.001);assert.equal(s.incomingExpired,false);
  s.tick(.001);assert.equal(s.incomingExpired,true);assert.equal(s.accept(),false);assert.ok(s.end());assert.equal(s.phase,'greeting');s.tick(GREETING_SECONDS,{nearIds:['롤리']});assert.equal(s.phase,'idle');
 }
 const outgoing=createWhisperState();outgoing.begin('마이','blue',{from:'user'});outgoing.tick(30);assert.equal(outgoing.incomingExpired,false);assert.equal(outgoing.phase,'offer');outgoing.request();outgoing.tick(20);assert.ok(outgoing.accept());outgoing.tick(60);assert.equal(outgoing.phase,'active');assert.equal(outgoing.incomingExpired,false);
});
