import test from 'node:test';
import assert from 'node:assert/strict';
import {createTerraceActivityState,CRAFT_IDS} from '../src/terrace-activity-state.js';
import {createWhisperState,TERRACE_INVITE_SECONDS,GREETING_SECONDS} from '../src/whisper-state.js';
import {handleTerraceEscape} from '../src/terrace-navigation.js';

test('Esc는 모든 공예와 귓속말 단계에서 인사 없이 선택으로, 다음 누름에서 일어나기로 돌아간다',()=>{
  for(const craft of CRAFT_IDS)for(const phase of ['idle','offer','incoming','requesting','active','greeting']){
    const state=createTerraceActivityState(),call=createWhisperState();state.sit({id:'mine'});state.settle();state.choose(craft);
    if(phase!=='idle')call.begin('npc','terrace');
    if(phase==='incoming')call.tick(TERRACE_INVITE_SECONDS);
    if(['requesting','active'].includes(phase))call.request();
    if(phase==='active')call.accept();
    if(phase==='greeting')call.end();
    let prevented=0,stopped=0,focused=0,released=0;
    const terrace={get seated(){return state.seated;},back(){return state.rechoose()||state.stand();}},
      whisper={cancelTerrace(){if(call.cancelTerrace())released++;}},canvas={focus(){focused++;}},
      event={code:'Escape',target:{closest:()=>true},preventDefault(){prevented++;},stopImmediatePropagation(){stopped++;}};
    assert.ok(handleTerraceEscape(event,{terrace,whisper,canvas}));
    assert.equal(state.phase,'choices');assert.equal(state.choice,null);assert.equal(call.phase,'idle');assert.equal(call.partner,null);
    assert.equal(released,phase==='idle'?0:1);assert.equal(call.tick(GREETING_SECONDS),null,'예약된 인사가 다시 살아나지 않음');
    assert.ok(handleTerraceEscape({...event,repeat:true},{terrace,whisper,canvas}));assert.equal(state.phase,'choices');assert.equal(focused,1,'키를 계속 누른 동안 두 단계를 건너뛰지 않음');
    assert.ok(handleTerraceEscape(event,{terrace,whisper,canvas}));assert.equal(state.phase,'standing');assert.equal(focused,2);
    assert.equal(handleTerraceEscape(event,{terrace,whisper,canvas}),false);assert.equal(prevented,3);assert.equal(stopped,3);
  }
});

test('앉는 중 Esc는 즉시 일어나고 다른 영역/키/IME/조합키의 처리는 가로채지 않는다',()=>{
  const s=createTerraceActivityState();s.sit({id:'mine'});
  const deps={terrace:{get seated(){return s.seated;},back:()=>s.stand()},canvas:{focus(){}},whisper:{cancelTerrace(){}}};
  const e={code:'Escape',preventDefault(){},stopImmediatePropagation(){}};
  for(const extra of [{code:'Enter'},{isComposing:true},{ctrlKey:true},{metaKey:true},{altKey:true}])assert.equal(handleTerraceEscape({...e,...extra},deps),false);
  assert.equal(s.phase,'seating');assert.ok(handleTerraceEscape(e,deps));assert.equal(s.phase,'standing');
  assert.equal(handleTerraceEscape(e,deps),false);
});

test('계단 이전 단계 취소는 광장 통화와 정상 그만하기 인사·재신청을 바꾸지 않는다',()=>{
  const s=createWhisperState();s.begin('npc','blue',{from:'user'});s.request();s.accept();
  const before=s.snapshot;assert.equal(s.cancelTerrace(),null);assert.deepEqual(s.snapshot,before);
  assert.ok(s.end());assert.equal(s.phase,'greeting');assert.equal(s.tick(GREETING_SECONDS),'npc');
  assert.ok(s.begin('npc','terrace'));const first=s.sessionId;assert.deepEqual(s.cancelTerrace(),{partner:'npc',sessionId:first});
  assert.equal(s.cancelTerrace(),null);assert.ok(s.begin('npc','terrace'));assert.notEqual(s.sessionId,first);
});
