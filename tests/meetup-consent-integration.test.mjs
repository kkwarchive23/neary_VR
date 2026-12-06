// Exercise the real whisper/relationship controllers, with only rendering and
// geometry discovery replaced. No browser, audio devices, API or real GLBs.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {registerHooks} from 'node:module';
import {fileURLToPath} from 'node:url';
import * as THREE from 'three';
import {createMeetupConsentState} from '../src/meetup-consent-state.js';
import {createMeetingPlaceState} from '../src/meeting-place-state.js';
import {GATHERING_LAYOUT as L} from '../src/gathering-layout.js';
let fixture;
const stub=(name)=>`export const ${name}=(...args)=>globalThis.__meetupConsentFactories.${name}(...args);`;
const overrides={
 'whisper-view.js':'createWhisperView','meetup-consent-view.js':'createMeetupConsentView','meeting-place-view.js':'createMeetingPlaceView',
 'central-meeting-view.js':'createMeetingView','meeting-creation-view.js':'createMeetingCreationView','central-meeting-actors.js':'loadMeetingActors',
 'central-meeting-scenes.js':'createMeetingScene','central-meeting-slots.js':'measureMeetingSlots','module-swipe.js':'createModuleSwipe','playable-activity.js':'createPlayableWorkbench',
};
const hook=registerHooks({load(url,context,next){const name=url.split('/').at(-1);if(url.includes('/src/')&&overrides[name])return {format:'module',source:stub(overrides[name]),shortCircuit:true};if(url.endsWith('/src/central-meetings.js'))return {format:'module',source:readFileSync(fileURLToPath(url),'utf8').replaceAll('import.meta.env.BASE_URL',"'/'"),shortCircuit:true};return next(url,context);}});
const {createWhisper}=await import('../src/whisper.js'),{createCentralMeetings}=await import('../src/central-meetings.js');hook.deregister();
function setup(){
 globalThis.document=new EventTarget();document.hidden=false;globalThis.window=new EventTarget();
 const canvas=new EventTarget();canvas.focus=()=>{};canvas.getBoundingClientRect=()=>({left:0,top:0,width:1200,height:800});canvas.style={};
 const rig=new THREE.Group(),camera=new THREE.PerspectiveCamera(60,1.5,.1,100);rig.add(camera);camera.position.y=1.6;
 fixture={canvas,rig,camera,scene:new THREE.Scene(),renderer:{domElement:canvas,xr:{isPresenting:false},shadowMap:{}},modal:[],stops:0,moves:0,pairs:0};
 const f=fixture,blank=()=>({update(){},dispose(){},activateRay:()=>false});
 globalThis.__meetupConsentFactories={
  createWhisperView(options){return f.whisperView={...blank(),options,focus(){}};},
  createMeetingView(options){return f.meetingView={...blank(),options,rayAction:()=>null};},
  createMeetingCreationView(){return {...blank(),active:false};},
  createModuleSwipe(){return {...blank(),active:false,cancel(){}};},
  createMeetupConsentView(options){
   const state=createMeetupConsentState();let callback;
   const v={open({key,onAgree}){if(!state.open(key))return false;callback=onAgree;options.onModalChange(true);return true;},close(){const active=state.active;state.close();callback=null;if(active)options.onModalChange(false);},
    act(action){const result=state.act(action);if(result?.type==='changed')return;if(result){const fn=callback;callback=null;options.onModalChange(false);if(result.type==='agreed')fn?.(result.key);}},
    update({active,key}){if(state.active&&(!active||state.snapshot.key!==key))v.close();},handleKey(e){if(e.code==='Escape')v.act('cancel');return true;},activateRay(){return state.active;},dispose(){v.close();},get active(){return state.active;},get snapshot(){return state.snapshot;}};f.consent=v;return v;
  },
  createMeetingPlaceView(){const state=createMeetingPlaceState();return f.boards={calls:[],open(params){this.calls.push(params);return state.open(params.serverId,params.group.id);},isOpen:id=>Boolean(state.get(id)?.open),voicePlan:id=>state.get(id)?.open?{phase:state.get(id).phase}:null,update(){},close:id=>state.close(id),remove:id=>state.forget(id),dismissCompletion:id=>state.dismiss(id),reanchor(){},activateRay:()=>false,dispose(){state.dispose();},get active(){return state.snapshot.some(s=>s.open);},get snapshot(){return state.snapshot;}};},
  measureMeetingSlots(){return [{slotId:'round-meeting',levelGroup:'upper',capacity:6,allowedActivities:['cards'],floorY:1,center:[0,1,0]}];},
  async loadMeetingActors(){return {dispose(){}};},
  createMeetingScene(){return {root:new THREE.Group(),opacity(){},update(){},setHeat(){},warmth:0,dispose(){this.root.removeFromParent();},diagnostics:{}};},
  createPlayableWorkbench(){return f.game={...blank(),kind:'cards',active:false,moves:3,open(){},hide(){this.active=false;},update(delta,active){this.active=active;},handleKey:()=>false,get snapshot(){return {moves:this.moves,active:this.active};},get voiceProgress(){return {phase:'playing',rounds:3};}};},
 };
 return f;
}
function whisper(mode){
 const f=setup(),y=mode==='blue'?L.pathY:1,x=mode==='blue'?L.terraceOuter+1.4:0;f.rig.position.set(x,y,0);
 const mine={id:'mine',setId:'row',tier:1,position:[x,y,0],facing:[0,0,-1]},theirs={...mine,id:'npc-seat',position:[x+.8,y,0]},person={id:'npc',name:'롤리',kind:mode==='blue'?'walker':'seated',position:new THREE.Vector3(x+.8,y,0),seat:theirs};
 const terrace={seated:mode==='terrace',seat:mine,seats:[mine,theirs],choice:'blocks'},npcs={peers:[person],pick:()=>person,hold(){},release(){},setTalking(){},greet(){},wallPair(){f.pairs++;return {player:new THREE.Vector3(x,y,1.2),npc:new THREE.Vector3(x+.8,y,1.2)};},relocate(id,p){f.moves++;person.position.copy(p);}};
 const call=createWhisper({...f,npcs,terrace,canInteract:()=>true,onModalChange:v=>f.modal.push(v),onPoseChange(){},onVoiceStop(){f.stops++;}});f.call=call;call.configure({digitalWall:{radius:L.outerRadius}});
 if(mode==='blue')assert.ok(call.activateRay(new THREE.Raycaster()));else call.update(.016,{active:true});
 f.whisperView.options.onAction('request');f.whisperView.options.onAction('accept');assert.equal(call.snapshot.phase,'active');return f;
}
test('광장/계단은 규칙을 먼저 보이고 비동의 나가기에서 통화/좌석/위치를 유지한다',()=>{
 for(const mode of ['blue','terrace']){const f=whisper(mode);try{const before=f.call.voiceContext,position=f.rig.position.clone();
  f.whisperView.options.onAction('meetup');assert.equal(f.consent.snapshot.phase,'rules');assert.equal(f.call.modalActive,true);assert.equal(f.boards.calls.length,0);assert.equal(f.pairs,0);assert.equal(f.moves,0);
  f.consent.act('secondary');assert.equal(f.consent.snapshot.phase,'declined');f.consent.act('secondary');assert.equal(f.call.modalActive,false);assert.equal(f.call.snapshot.phase,'active');assert.deepEqual(f.call.voiceContext,before);assert.ok(f.rig.position.equals(position));assert.equal(f.stops,0);assert.equal(f.boards.calls.length,0);
 }finally{f.call.dispose();}}
});
test('광장/계단은 두 화면에서 동의한 뒤에만 기존 공용 작당모의와 자동 이동을 시작한다',()=>{
 for(const mode of ['blue','terrace'])for(const declined of [false,true]){const f=whisper(mode);try{
  const id=f.call.voiceContext.id;f.whisperView.options.onAction('meetup');if(declined)f.consent.act('secondary');f.consent.act('agree');
  assert.equal(f.boards.calls.length,1);assert.equal(f.boards.snapshot[0].phase,'schedule');assert.equal(f.call.voiceContext.id,id);assert.equal(f.stops,0);assert.equal(f.call.modalActive,false);assert.equal(f.moves,mode==='blue'?1:0);assert.equal(f.pairs,mode==='blue'?1:0);
 }finally{f.call.dispose();}}
});
test('통화 종료 후 늦은 동의나 Esc는 공용 패널을 만들지 않는다',()=>{
 const f=whisper('terrace');try{f.whisperView.options.onAction('meetup');f.call.handleKey({code:'Escape'});assert.equal(f.call.snapshot.phase,'active');assert.equal(f.stops,0);f.whisperView.options.onAction('meetup');f.call.end();f.consent.act('agree');assert.equal(f.boards.calls.length,0);assert.equal(f.call.snapshot.phase,'greeting');}finally{f.call.dispose();}
});
async function central(){
 const f=setup();f.rig.position.set(0,1.025,2.5);const root=new THREE.Group();root.position.y=1;root.updateMatrixWorld(true);
 const seats=Array.from({length:6},(_,i)=>({position:[Math.sin(i*Math.PI/3)*2,.45,Math.cos(i*Math.PI/3)*2],facing:[-Math.sin(i*Math.PI/3),0,-Math.cos(i*Math.PI/3)]}));
 const room=createCentralMeetings({...f,canInteract:()=>true,onPoseChange(){},getProfile:()=>({nickname:'나'}),onModalChange:v=>f.modal.push(v),onVoiceStop(){f.stops++;}});f.room=room;
 await room.load({furniture:{groups:[{id:'round-meeting',root,seats,radius:3,x:0,z:0,floorY:1}]},floor:{},collider:new THREE.Mesh(new THREE.BoxGeometry(1,1,1),new THREE.MeshBasicMaterial())});
 room.inspectNearest();room.update(0,.016,{active:true});f.meetingView.options.onAction('join');assert.ok(room.seated);room.update(1,1,{active:true});return f;
}
test('관계방의 비동의 나가기는 방에서 퇴장하지 않고 기존 콘텐츠/그룹 통화를 복원한다',async()=>{
 const f=await central();try{
  const before=f.room.voiceContext,joined=f.room.snapshot.joined;f.meetingView.options.onAction('meetup');f.room.update(2,.016,{active:true});assert.equal(f.room.modalActive,true);assert.equal(f.boards.calls.length,0);assert.equal(f.game.snapshot.active,false);
  f.consent.act('secondary');f.consent.act('secondary');f.room.update(3,.016,{active:true});assert.equal(f.room.modalActive,false);assert.ok(f.room.seated);assert.deepEqual(f.room.snapshot.joined,joined);assert.deepEqual(f.room.voiceContext,before);assert.equal(f.game.snapshot.moves,3);assert.equal(f.game.snapshot.active,true);assert.equal(f.stops,0);
 }finally{f.room.dispose();}
});
test('관계방은 동의 후에만 같은 모듈 입구 패널을 열고, 퇴장한 뒤의 동의를 무시한다',async()=>{
 const f=await central();try{const id=f.room.voiceContext.id;f.meetingView.options.onAction('meetup');f.consent.act('secondary');f.consent.act('agree');assert.equal(f.boards.calls.length,1);assert.equal(f.room.voiceContext.id,id);assert.equal(f.boards.snapshot[0].phase,'schedule');assert.equal(f.stops,0);}finally{f.room.dispose();}
 const other=await central();try{other.meetingView.options.onAction('meetup');other.room.leave();other.consent.act('agree');assert.equal(other.boards.calls.length,0);assert.equal(other.room.seated,false);}finally{other.room.dispose();}
});
