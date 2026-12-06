import test from 'node:test';
import assert from 'node:assert/strict';
import {createMeetupConsentState,MEETUP_CONSENT_DESIGNS as designs} from '../src/meetup-consent-state.js';
import {handleTerraceEscape} from '../src/terrace-navigation.js';
test('사전 동의는 개인별/시도별이며 비동의 후 나가기는 동의 이벤트를 만들지 않는다',()=>{
 const mine=createMeetupConsentState(),other=createMeetupConsentState();assert.ok(mine.open('call'));assert.equal(other.active,false);
 assert.equal(mine.open('other-call'),false);assert.equal(mine.act('secondary').type,'changed');assert.equal(mine.snapshot.phase,'declined');
 assert.deepEqual(mine.act('secondary'),{type:'cancelled',key:'call'});assert.equal(mine.active,false);assert.equal(mine.act('agree'),null);
 assert.ok(mine.open('call'));assert.equal(mine.snapshot.phase,'rules','동일 통화에서 재시도해도 사전 동의부터 시작');assert.equal(mine.act('cancel').type,'cancelled');
});
test('두 화면의 동의 버튼은 정확히 한 번만 승인하고 취소·퇴장 후의 늦은 승인을 무시한다',()=>{
 for(const declined of [false,true]){const state=createMeetupConsentState();state.open('room');if(declined)state.act('secondary');assert.deepEqual(state.act('agree'),{type:'agreed',key:'room'});assert.equal(state.act('agree'),null);assert.equal(state.active,false);}
 const state=createMeetupConsentState();state.open('old');state.close();assert.equal(state.act('agree'),null);state.open('new');assert.equal(state.snapshot.key,'new');
});
test('피그마 두 화면의 독립 크기·문구를 유지한다',()=>{
 assert.equal(designs.rules.node,'462:57');assert.equal(designs.declined.node,'462:69');assert.deepEqual([designs.rules.width,designs.rules.height],[594,256]);assert.deepEqual([designs.declined.width,designs.declined.height],[594,230]);
 assert.equal(designs.rules.body.split('\n').length,2);assert.equal(designs.rules.secondary,'비동의');assert.equal(designs.declined.secondary,'나가기');
});
test('사전 동의 중 Esc는 계단의 콘텐츠/통화를 취소하지 않고 개인 창이 처리하게 양보한다',()=>{
 let changed=false;const event={code:'Escape',preventDefault(){changed=true;},stopImmediatePropagation(){changed=true;}};
 assert.equal(handleTerraceEscape(event,{terrace:{seated:true,back(){changed=true;}},whisper:{consentActive:true,cancelTerrace(){changed=true;}}}),false);assert.equal(changed,false);
});
