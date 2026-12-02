import test from 'node:test';
import assert from 'node:assert/strict';
import {createPlayableActivity,PLAY_COLORS} from '../src/playable-activity-state.js';

test('blocks stack only in a selected cell, enforce bounds/height, and undo the last placement',()=>{
 const g=createPlayableActivity('blocks');assert.equal(g.act('place',{x:2,z:0}),false);assert.equal(g.act('place',{x:.5,z:0}),false);
 assert.equal(g.act('color',{color:2}),true);
 for(let i=0;i<5;i++)assert.equal(g.act('place',{x:-1,z:1}),true);
 assert.equal(g.act('place',{x:-1,z:1}),false);assert.equal(g.snapshot.items.length,5);assert.deepEqual(g.snapshot.items.map(p=>p.y),[0,1,2,3,4]);assert.ok(g.snapshot.items.every(p=>p.color===2));
 assert.equal(g.act('undo'),true);assert.equal(g.act('place',{x:1,z:-1}),true);assert.equal(g.snapshot.items.at(-1).y,0);
 g.act('reset');assert.equal(g.snapshot.items.length,0);assert.equal(g.act('undo'),false);
 for(let x=-1;x<=1;x++)for(let z=-1;z<=1;z++)for(let i=0;i<5;i++)g.act('place',{x,z});assert.equal(g.snapshot.phase,'complete');g.act('undo');assert.equal(g.snapshot.phase,'playing');
});
test('knitting requires alternating actual needle actions and records colour for every stitch',()=>{
 const g=createPlayableActivity('knitting');assert.equal(g.act('stitch',{side:'right'}),false);assert.equal(g.snapshot.items.length,0);
 for(let i=0;i<48;i++){g.act('color',{color:i%PLAY_COLORS.length});assert.equal(g.act('stitch',{side:i%2?'right':'left'}),true);}
 assert.equal(g.snapshot.phase,'complete');assert.equal(g.snapshot.items.length,48);assert.equal(g.act('stitch',{side:'left'}),false);assert.equal(g.snapshot.items.at(-1).row,5);
 g.act('undo');assert.equal(g.snapshot.phase,'playing');assert.equal(g.act('stitch',{side:'right'}),true);
});
test('beads form a sixteen-bead bracelet with chosen colours; another station cannot mutate it',()=>{
 const a=createPlayableActivity('beads'),b=createPlayableActivity('beads');
 assert.equal(a.act('color',{color:-1}),false);assert.equal(a.act('color',{color:8}),false);
 for(let i=0;i<16;i++){a.act('color',{color:i%5});assert.equal(a.act('thread'),true);}
 assert.equal(a.snapshot.phase,'complete');assert.equal(a.act('thread'),false);assert.equal(b.snapshot.items.length,0);
 const copy=a.snapshot;copy.items[0].color=99;assert.equal(a.snapshot.items[0].color,0);a.act('undo');assert.equal(a.act('thread'),true);
});
test('cards deal a real deck, consume each chosen card once, score both players and end after five rounds',()=>{
 for(const seed of [1,137,823]){
  const g=createPlayableActivity('cards',{seed,opponent:'롤리'}),same=createPlayableActivity('cards',{seed});assert.deepEqual(g.snapshot.hand,same.snapshot.hand);
  const old=g.snapshot.hand.map(c=>({...c}));assert.equal(new Set(old.map(c=>c.id)).size,5);assert.equal(g.act('play',{id:999}),false);
  for(const c of old){assert.equal(g.act('play',{id:c.id}),true);assert.equal(g.act('play',{id:c.id}),false);}
  const s=g.snapshot;assert.equal(s.phase,'complete');assert.equal(s.hand.length,0);assert.equal(s.rounds.length,5);assert.equal(new Set(s.rounds.flatMap(r=>[r.mine.id,r.theirs.id])).size,10);
  for(const r of s.rounds)assert.equal(r.result,Math.sign(r.mine.value-r.theirs.value));g.act('reset');assert.equal(g.snapshot.phase,'playing');assert.equal(g.snapshot.hand.length,5);
 }
});
test('fishing needs a cast and an active-time bite window; early and late reels cannot catch a fish',()=>{
 const g=createPlayableActivity('fishing');assert.equal(g.act('reel'),false);g.act('cast');g.act('reel');assert.equal(g.snapshot.phase,'missed');assert.equal(g.snapshot.caught,0);
 g.act('cast');while(g.snapshot.phase==='waiting')g.tick(100);assert.equal(g.snapshot.phase,'bite');assert.ok(g.act('reel'));assert.equal(g.snapshot.caught,1);
 assert.equal(g.act('reel'),false);g.act('cast');while(g.snapshot.phase==='waiting')g.tick(100);for(let i=0;i<23;i++)g.tick(100);assert.equal(g.snapshot.phase,'missed');assert.equal(g.snapshot.caught,1);
 const before=g.snapshot.elapsed;g.tick(0);g.tick(NaN);assert.equal(g.snapshot.elapsed,before);
});
test('campfire responds to adding and lowering wood, with bounded warmth and restart',()=>{
 const g=createPlayableActivity('campfire');for(let i=0;i<10;i++)g.act('log');assert.equal(g.snapshot.heat,5);for(let i=0;i<10;i++)g.act('lower');assert.equal(g.snapshot.heat,1);g.act('reset');assert.equal(g.snapshot.heat,2);
});
