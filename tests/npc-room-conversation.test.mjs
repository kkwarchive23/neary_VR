import test from 'node:test';
import assert from 'node:assert/strict';
import {createRoomConversation} from '../src/npc-room-conversation.js';
const people=Array.from({length:9},(_,i)=>({id:'npc-'+i,name:['롤리','마이','시론','뮤티'][i%4]}));
test('관계방의 2~9명은 공유 맥락으로 공평하게 발언하고 한 사용자 발화에는 최대 두 NPC가 답한다',()=>{
 for(let n=2;n<=9;n++){
  const room=createRoomConversation(people.slice(0,n));let current=room.first;
  for(let round=0;round<12;round++){
   room.beginUser();room.input('오늘 산책했어요.');
   room.output('산책하기 좋은 날이네요.');let next=room.complete(current);assert.equal(next.respond,true);assert.notEqual(next.speaker.id,current.id);
   const shared=room.seed(next.speaker,true);assert.ok(shared.includes('오늘 산책했어요.'));assert.ok(shared.includes('산책하기 좋은 날이네요.'));assert.ok(shared.includes(current.id));
   current=next.speaker;room.output('저도 바깥 공기가 좋더라고요.');next=room.complete(current);assert.equal(next.respond,false);current=next.speaker;
  }
  const counts=Object.values(room.snapshot.turns);assert.ok(counts.every(c=>c>0));assert.ok(Math.max(...counts)-Math.min(...counts)<=1);assert.ok(room.snapshot.historyCount<=24);
 }
});
test('끼어든 사용자 발화가 이전 답변/후속 턴을 대체하고 잘린 대사는 공유하지 않는다',()=>{
 const room=createRoomConversation(people.slice(0,3));room.beginUser();room.input('안녕하세요');room.output('안녕하세요 중간에 끊긴 말');const serial=room.snapshot.serial;
 room.beginUser();room.interrupt();room.input('아까 말고 새로운 질문이에요');room.output('새 질문에 답할게요');const next=room.complete(room.first);
 assert.ok(room.snapshot.serial>serial);const seed=room.seed(next.speaker,true);assert.ok(!seed.includes('중간에 끊긴 말'));assert.ok(seed.includes('새로운 질문'));assert.equal(next.respond,true);
 assert.equal(room.complete(next.speaker),null,'새 발언이 없으면 연쇄 응답하지 않는다');
 assert.ok(!JSON.stringify(room.snapshot).includes('새 질문'),'진단에 대사를 노출하지 않는다');
});
test('전사 누적/중복 패킷을 합치고 새 관계방은 이전 방의 기억을 공유하지 않는다',()=>{
 const room=createRoomConversation(people.slice(0,2));room.input('오늘');room.input('오늘 산책');room.input('오늘 산책');room.output('좋네요');room.output('좋네요');room.complete(room.first);
 const seed=room.seed(people[1],false);assert.equal((seed.match(/오늘 산책/g)||[]).length,1);assert.equal((seed.match(/좋네요/g)||[]).length,1);
 assert.equal(createRoomConversation(people).snapshot.historyCount,0);
});

test('사용자 전사가 모델 전사보다 늦게 와도 기존 NPC 답변을 지우거나 발언 순서를 초기화하지 않는다',()=>{
 const room=createRoomConversation(people.slice(0,3));room.beginUser();room.input('오늘');room.output('좋은 하루였겠어요.');room.input(' 산책했어요.');
 const next=room.complete(room.first),seed=room.seed(next.speaker,true);assert.ok(seed.includes('오늘 산책했어요.'));assert.ok(seed.includes('좋은 하루였겠어요.'));assert.equal(next.respond,true);assert.equal(room.snapshot.serial,1);
});

test('사용자 전사 전체가 답변 뒤에 도착해도 공유 기록 순서를 보존한다',()=>{
 const room=createRoomConversation(people.slice(0,2));room.beginUser();room.output('먼저 도착한 답변');room.input('나중에 도착한 질문');const next=room.complete(room.first);const seed=room.seed(next.speaker,true);assert.ok(seed.indexOf('나중에 도착한 질문')<seed.indexOf('먼저 도착한 답변'));assert.equal(room.snapshot.serial,1);
});
