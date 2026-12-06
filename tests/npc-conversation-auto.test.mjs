import test from 'node:test';
import assert from 'node:assert/strict';
import {createAutoConversation} from '../src/npc-conversation-auto.js';
test('accepted conversation connects once; planning and frame updates do not restart it',()=>{
 const s=createAutoConversation();s.context(null);assert.equal(s.shouldStart,false);
 s.context('whisper:a');assert.ok(s.shouldStart);s.starting();
 for(let i=0;i<100;i++){s.context('whisper:a');assert.equal(s.shouldStart,false);}
 s.stop();s.context(null);assert.equal(s.shouldStart,false);s.context('meeting:b');assert.ok(s.shouldStart);
});
test('connection errors retry with backoff only while the same conversation remains active',()=>{
 let t=0;const s=createAutoConversation({now:()=>t});s.context('meeting:a');s.starting();s.failed(true);
 t=1499;assert.equal(s.shouldStart,false);t=1500;assert.ok(s.shouldStart);s.starting();s.failed(true);
 t=4499;assert.equal(s.shouldStart,false);t=4500;assert.ok(s.shouldStart);s.stop();s.context(null);t=100000;assert.equal(s.shouldStart,false);
});
test('permission rejection does not continuously prompt, and explicit grant can resume',()=>{
 const s=createAutoConversation();s.context('whisper:a');s.starting();s.failed(false);assert.equal(s.shouldStart,false);
 s.resume();assert.ok(s.shouldStart);s.starting();assert.equal(s.shouldStart,false);
});
test('focus/visibility suspension never resumes from a timer or a returning context alone',()=>{
 const s=createAutoConversation();s.context('whisper:a');s.starting();s.suspend();s.stop();s.context(null);s.context('whisper:a');assert.equal(s.shouldStart,false);
 s.context('meeting:b');assert.equal(s.shouldStart,false);s.resume();assert.ok(s.shouldStart);
});
test('leaving and returning to the same room needs a fresh interaction; disposal is permanent',()=>{
 const s=createAutoConversation();s.context('meeting:a');s.starting();s.stop();s.context(null);s.context('meeting:a');assert.equal(s.shouldStart,false);
 s.resume();assert.ok(s.shouldStart);s.dispose();s.context('whisper:b');s.resume();assert.equal(s.shouldStart,false);
});
