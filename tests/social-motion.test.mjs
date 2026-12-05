import test from 'node:test';
import assert from 'node:assert/strict';
import {Bone,BufferGeometry,Float32BufferAttribute,Uint16BufferAttribute,Matrix4,Vector3,Group,PerspectiveCamera} from 'three';
import {bowAmount,applyNpcBow,conversationPose} from '../src/social-motion.js';
import {firstPersonGeometry} from '../src/first-person-geometry.js';
import {playerHandPose} from '../src/player-embodiment-pose.js';
import {createPlayerEmbodiment} from '../src/player-embodiment.js';
test('꾸벅 인사는 한 번 고개와 상체를 숙이고 원래 포즈로 돌아가며 팔을 흔들지 않는다',()=>{
 for(const t of [0,1,-1,NaN])assert.equal(bowAmount(t),0);
 assert.ok(bowAmount(.5)>.99);assert.ok(bowAmount(.2)>0&&bowAmount(.2)<bowAmount(.5));
 const bones=['NPC_spine','NPC_head','NPC_arm_1'].map(name=>Object.assign(new Bone(),{name}));bones[2].rotation.z=-1.5;
 applyNpcBow(bones,.5);assert.equal(bones[0].rotation.x,.25);assert.equal(bones[1].rotation.x,.13);assert.equal(bones[2].rotation.z,-1.5);
});
test('대화 NPC는 시선 교환·콘텐츠·작은 손짓을 섞고 실제 발화와 청취를 반영한다',()=>{
 const modes=new Set();for(let t=0;t<40;t+=.05){const p=conversationPose(t);modes.add(p.mode);for(const key of ['attention','craftWeight','gesture'])assert.ok(p[key]>=0&&p[key]<=1);}
 for(const mode of ['eye-contact','craft','gesture'])assert.ok(modes.has(mode));
 assert.ok(conversationPose(6,0,{listening:true}).attention>conversationPose(6).attention);
 assert.ok(conversationPose(11,0,{speaking:true}).gesture>conversationPose(11).gesture);
 assert.notDeepEqual(conversationPose(2,0),conversationPose(2,2));
});
test('1인칭 전용 복제는 머리 삼각형만 제외하고 몸통·팔·손 가중치와 원본을 보존한다',()=>{
 const geometry=new BufferGeometry();geometry.setAttribute('position',new Float32BufferAttribute(new Float32Array(18),3));
 geometry.setAttribute('skinIndex',new Uint16BufferAttribute([2,0,0,0,2,0,0,0,2,0,0,0,3,0,0,0,3,0,0,0,3,0,0,0],4));
 geometry.setAttribute('skinWeight',new Float32BufferAttribute([1,0,0,0,1,0,0,0,1,0,0,0,1,0,0,0,1,0,0,0,1,0,0,0],4));geometry.setIndex([0,1,2,3,4,5]);
 const clone=firstPersonGeometry(geometry,2);assert.deepEqual([...clone.index.array],[3,4,5]);assert.deepEqual([...geometry.index.array],[0,1,2,3,4,5]);
 assert.notEqual(clone.attributes.position.array,geometry.attributes.position.array);assert.deepEqual(clone.attributes.skinWeight.array,geometry.attributes.skinWeight.array);clone.dispose();geometry.dispose();
});
test('공예·카드·낚시·불멍에서 실제 입력에 손이 반응하며 움직임으로 게임 진행을 만들지 않는다',()=>{
 const seat={position:new Vector3(0,.45,0),facing:new Vector3(0,0,1),work:{matrix:new Matrix4().makeTranslation(0,.8,.34),active:true,selection:{x:1,z:-1,cardIndex:1}}};
 for(const kind of ['knitting','blocks','beads','cards','fishing','campfire']){
  seat.work.kind=kind;seat.work.interaction=null;const idle=playerHandPose(seat,0);seat.work.interaction={type:'primary',side:'right',age:.375};const action=playerHandPose(seat,0);
  assert.ok(action.left.toArray().concat(action.right.toArray()).every(Number.isFinite));assert.ok(action.left.distanceTo(idle.left)+action.right.distanceTo(idle.right)>.005,kind);
 }
});
test('내 꾸벅 인사는 그리는 동안만 시점에 더하고 반드시 복원하며 VR 머리 추적을 변경하지 않는다',()=>{
 const scene=new Group(),camera=new PerspectiveCamera(),rig=new Group();camera.position.y=1.65;rig.add(camera);scene.add(rig);
 const renderer={xr:{isPresenting:false,getCamera:()=>camera,getSession:()=>({inputSources:[]})}};
 const library={create:()=>({root:new Group(),metrics:{support:.3},update(){},dispose(){this.root.removeFromParent();},diagnostics:{}})};
 const player=createPlayerEmbodiment({scene,camera,rig,renderer,getProfile:()=>({avatar:'cream'}),getLibrary:()=>library});
 player.update(.016,{bowProgress:.5});assert.equal(player.snapshot.visible,true);assert.equal(player.snapshot.zone,'plaza');
 const before=[camera.rotation.x,camera.position.y];player.render(()=>assert.ok(camera.rotation.x<before[0]));assert.deepEqual([camera.rotation.x,camera.position.y],before);
 assert.throws(()=>player.render(()=>{throw Error('render failed');}));assert.deepEqual([camera.rotation.x,camera.position.y],before);
 renderer.xr.isPresenting=true;player.render(()=>assert.deepEqual([camera.rotation.x,camera.position.y],before));
 player.update(.016,{bowProgress:0});assert.equal(player.snapshot.visible,false);player.dispose();
});
