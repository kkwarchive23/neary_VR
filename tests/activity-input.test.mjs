import test from 'node:test';
import assert from 'node:assert/strict';
import {createPlayableActivity} from '../src/playable-activity-state.js';
import {createActivityInput,activityKeyIntent,activityHints} from '../src/activity-input.js';
const event=(code,extra={})=>({code,...extra});

test('block keyboard moves a bounded cursor, places with Space, changes colour and undoes without consuming movement/exit keys',()=>{
 const game=createPlayableActivity('blocks'),input=createActivityInput(game);assert.ok(input.key(event('ArrowRight')));assert.ok(input.key(event('ArrowUp')));input.key(event('Space'));assert.deepEqual(game.snapshot.items[0],{x:1,y:0,z:-1,color:0});
 for(let i=0;i<8;i++)input.key(event('ArrowRight',{repeat:true}));assert.equal(input.selection.x,1);
 input.key(event('KeyC'));input.key(event('Space'));assert.equal(game.snapshot.items[1].color,1);input.key(event('KeyZ'));assert.equal(game.snapshot.items.length,1);
 assert.equal(input.key(event('Space',{repeat:true})),true);assert.equal(game.snapshot.items.length,1,'held Space cannot stack unintentionally');
 for(const code of ['Escape','KeyW','KeyA','KeyS','KeyD','KeyR','Enter'])assert.equal(input.key(event(code)),false);
 input.key(event('KeyX'));assert.equal(game.snapshot.items.length,0);assert.deepEqual(input.selection,{x:0,z:0,cardIndex:0,expanded:false});
 assert.equal(input.dispatch({type:'move',dx:NaN}),false);assert.equal(input.selection.x,0);
});
test('knitting F/J alternate real stitches, support primary intent, and consume invalid/repeated actions without standing',()=>{
 const game=createPlayableActivity('knitting'),input=createActivityInput(game);assert.ok(input.key(event('KeyJ')));assert.equal(game.snapshot.items.length,0);
 for(let i=0;i<48;i++)input.key(event(i%2?'KeyJ':'KeyF'));
 assert.equal(game.snapshot.phase,'complete');assert.ok(input.key(event('Space')));assert.equal(game.snapshot.items.length,48);
 input.key(event('KeyZ'));input.key(event('Space'));assert.equal(game.snapshot.items.length,48);
});
test('beads choose colours with arrows and thread sixteen actual beads using Space',()=>{
 const game=createPlayableActivity('beads'),input=createActivityInput(game);
 for(let i=0;i<16;i++){input.key(event('ArrowRight'));input.key(event('Space'));}
 assert.equal(game.snapshot.phase,'complete');assert.deepEqual(game.snapshot.items.map(p=>p.color),Array.from({length:16},(_,i)=>(i+1)%5));
});
test('cards select the highlighted card, play one per press and clamp after the hand shrinks',()=>{
 const game=createPlayableActivity('cards'),input=createActivityInput(game),original=game.snapshot.hand;
 input.key(event('ArrowRight'));input.key(event('ArrowRight'));input.key(event('Space'));assert.equal(game.snapshot.rounds[0].mine.id,original[2].id);
 input.key(event('Digit4'));assert.equal(game.snapshot.rounds.length,2);assert.ok(input.selection.cardIndex<game.snapshot.hand.length);
 assert.ok(input.key(event('Digit5')));assert.equal(game.snapshot.rounds.length,2);assert.equal(input.dispatch({type:'playIndex',index:'map'}),false);
 while(game.snapshot.hand.length)input.key(event('Numpad1'));
 assert.equal(game.snapshot.phase,'complete');assert.ok(input.key(event('Space',{repeat:true})));assert.equal(game.snapshot.rounds.length,5);
});
test('fishing and campfire use contextual primary actions, with paused/invalid keys handled by the caller',()=>{
 const fish=createPlayableActivity('fishing'),input=createActivityInput(fish);input.key(event('Space'));assert.equal(fish.snapshot.phase,'waiting');while(fish.snapshot.phase==='waiting')fish.tick(100);input.key(event('Space'));assert.equal(fish.snapshot.caught,1);
 const fire=createPlayableActivity('campfire'),keys=createActivityInput(fire);keys.key(event('Space'));assert.equal(fire.heat,3);keys.key(event('ArrowDown'));assert.equal(fire.heat,2);keys.key(event('ArrowUp'));assert.equal(fire.heat,3);
});
test('typing, composing, browser modifiers and focused UI controls never become game operations',()=>{
 for(const extra of [{ctrlKey:true},{metaKey:true},{altKey:true},{isComposing:true},{target:{closest:()=>({})}}])assert.equal(activityKeyIntent(event('Space',extra),'blocks'),null);
 const game=createPlayableActivity('blocks'),input=createActivityInput(game);input.key(event('Space',{ctrlKey:true}));assert.equal(game.snapshot.items.length,0);
});
test('small default hints expand only on H; switching is explicit and semantic gesture intents share the same state',()=>{
 const game=createPlayableActivity('blocks');let switched=0,changed=0;const input=createActivityInput(game,{onSwitch:()=>switched++,onChange:()=>changed++});
 assert.equal(input.selection.expanded,false);input.key(event('KeyH'));assert.equal(input.selection.expanded,true);input.key(event('KeyH',{repeat:true}));assert.equal(input.selection.expanded,true);input.key(event('KeyH'));assert.equal(input.selection.expanded,false);
 const hints=activityHints(game.snapshot,{canSwitch:true});assert.ok(hints.primary.length<=3);assert.ok(hints.extra.some(([key])=>key==='Q'));
 input.key(event('KeyQ'));assert.equal(switched,1);input.dispatch({type:'place',x:-1,z:1});assert.equal(game.snapshot.items[0].x,-1);assert.ok(changed>0);
 assert.equal(activityKeyIntent(event('KeyQ'),'cards'),null);const copy=input.selection;copy.x=99;assert.equal(input.selection.x,0);
});
