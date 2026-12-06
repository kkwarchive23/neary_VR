import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {prepareGatheringSpace} from '../src/compact-space.js';
import {collisionGeometry} from '../src/collision.js';
import {isWalkable} from '../src/prepare-space.js';
import {measureMeetingSlots} from '../src/central-meeting-slots.js';
import {createMeetingState} from '../src/central-meeting-state.js';
import {loadMeetingActors} from '../src/central-meeting-actors.js';
import {createMeetingScene} from '../src/central-meeting-scenes.js';
import {terraceSeatData} from '../src/terrace-seat-data.js';
import {createTerraceNpcActivity,selectTerraceNpcSeats} from '../src/terrace-npc-activity.js';
// Node geometry tests stub embedded image decoding; Chrome verifies real textures.
const parse=async path=>{const b=await readFile(path),loader=new GLTFLoader();loader.register(()=>({name:'NodeGeometryImages',loadTexture:()=>Promise.resolve(new THREE.Texture())}));return loader.parseAsync(b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength),'');};
const {scene:model}=await parse(new URL('../public/models/space.glb',import.meta.url)),built=prepareGatheringSpace(model),floors=[];
model.traverse(m=>{if(m.isMesh&&isWalkable(m))floors.push(m);});const floor=collisionGeometry(floors),slots=measureMeetingSlots(built.furniture.groups,floor),state=createMeetingState(slots);
const library=await loadMeetingActors('',{loadAsync:path=>parse(new URL('../public/'+decodeURIComponent(path),import.meta.url))});
const hash=root=>{const h=createHash('sha256');root.updateMatrixWorld(true);root.traverse(m=>{h.update(JSON.stringify(m.matrix.toArray()));if(m.geometry)h.update(Buffer.from(m.geometry.attributes.position.array.buffer));});return h.digest('hex');};
test('built central floor raycasts classify actual 1.15m/1.43m levels without moving six modules',()=>{
 assert.deepEqual(slots.map(s=>s.levelGroup),['lower','lower','lower','upper','upper','upper']);assert.deepEqual(slots.map(s=>s.capacity),[10,8,4,6,10,6]);
 for(const s of slots)assert.ok(Math.abs(s.floorY-(s.levelGroup==='lower'?1.15:1.43))<1e-6);
 const shifted=built.furniture.groups.map(g=>({...g,root:g.root.clone(false)}));shifted[0].root.position.y+=.28;assert.throws(()=>measureMeetingSlots(shifted,floor),/바닥 높이/);
});
test('terrace NPCs sit on the actual cushions and perform three crafts on the existing tabletop without changing furniture',()=>{
 const before=hash(model),seats=selectTerraceNpcSeats(terraceSeatData(built.seating)),ray=new THREE.Raycaster(),desk=built.seating.root.getObjectByName('Terrace_gloss_desks');
 for(const [index,seat]of seats.entries()){
  const a=createTerraceNpcActivity({library,seat,index});a.update(1);const initial=a.diagnostics;
  assert.ok(Math.abs(initial.hipsSupport-seat.position[1]-.45)<.01);
  const craft=a.root.getObjectByName('Terrace_tabletop_crafts'),visible=craft.children.filter(g=>g.visible);assert.equal(visible.length,1);assert.equal(visible[0].userData.craftId,['knitting','blocks','beads'][index]);
  const p=new THREE.Vector3(...initial.workspace);ray.set(p.clone().add(new THREE.Vector3(0,.02,0)),new THREE.Vector3(0,-1,0));ray.far=.05;assert.ok(ray.intersectObject(desk)[0],'crafts are supported by the original tabletop');
  a.update(2);const moving=a.diagnostics;assert.ok(moving.hands.some((p,i)=>p.some((v,j)=>Math.abs(v-initial.hands[i][j])>.001)),'hands move while crafting');
  for(const h of moving.hands)assert.ok(new THREE.Vector3(...h).distanceTo(p)<.22,'hands stay beside their own work');
  a.update(3,{talking:true});assert.ok(a.diagnostics.hands.flat().every(Number.isFinite));a.dispose();
 }
 assert.equal(hash(model),before,'all six modules, terrace geometry, materials and transforms preserved');
});
test('six activity scenes reuse actual seats and preserve all existing furniture buffers and transforms',()=>{
 const before=hash(model),scenes=slots.map((slot,i)=>createMeetingScene(slot,state.servers.get(state.slots[i].previewServerId),built.furniture.groups[i],library));
 for(const s of scenes){s.update(1);for(const npc of s.people){assert.equal(npc.diagnostics.bones,13);assert.ok(Math.abs(npc.diagnostics.hipsSupport-npc.seat.position[1])<.01);assert.ok(npc.root.position.distanceTo(new THREE.Vector3(npc.seat.position[0],0,npc.seat.position[2]))<.001);
  const lod=npc.root.children[0].children.find(o=>o.isLOD);assert.ok(lod);assert.equal(lod.levels[1].distance,4.5);let nearTriangles=0;lod.levels[0].object.traverse(m=>{if(m.isMesh)nearTriangles+=m.geometry.index.count/3;});
  let low=Infinity,high=-Infinity,triangles=0;const p=new THREE.Vector3();lod.levels[1].object.traverse(m=>{if(!m.isSkinnedMesh)return;triangles+=m.geometry.index.count/3;if(!/shorts|trousers/i.test(m.material.name))return;for(let i=0;i<m.geometry.attributes.position.count;i++){const joints=m.geometry.attributes.skinIndex,weights=m.geometry.attributes.skinWeight;if(joints.getX(i)!==0||weights.getX(i)<.8)continue;m.getVertexPosition(i,p);m.localToWorld(p);low=Math.min(low,p.y);high=Math.max(high,p.y);}});
  assert.ok(triangles<100000,'distant seated GLBs use shared smooth lower-resolution geometry');assert.ok(nearTriangles>triangles*2,'nearby seated NPCs retain detailed source surfaces');assert.ok(low>s.root.position.y+npc.seat.position[1]-.09,`trousers do not sink through cushion ${npc.participant.name} low=${low-s.root.position.y} seat=${npc.seat.position[1]}`);assert.ok(low<s.root.position.y+npc.seat.position[1]+.06,'trousers contact the actual cushion instead of hovering');
 }}
 for(const scene of scenes){scene.opacity(.4);assert.ok(scene.people.every(a=>a.materials.every(m=>m.transparent)));scene.opacity(1);assert.ok(scene.people.every(a=>a.materials.every(m=>!m.transparent&&m.depthWrite)));for(const actor of scene.people)actor.root.traverse(m=>{if(m.isSkinnedMesh){assert.equal(m.receiveShadow,false);assert.ok(m.geometry.attributes.skinIndex.array instanceof Uint16Array);}});}
 assert.equal(hash(model),before);scenes.forEach(s=>s.dispose());assert.equal(hash(model),before);
});
test('activity props follow hands, connected rod line endpoints, paper/fire/water cannot leak across servers',()=>{
 for(let i=0;i<slots.length;i++)for(const serverId of state.slots[i].candidates){const server=state.servers.get(serverId),s=createMeetingScene(slots[i],server,built.furniture.groups[i],library),names=[];s.update(2);s.root.traverse(m=>names.push(m.name));
  if(server.activityType==='fishing'){assert.ok(names.includes('Fishing_water'));assert.ok(!names.includes('Clay_flame')&&!names.includes('Playing_card'));for(const c of s.diagnostics.rodConnections){assert.equal(c.socket,'Hand_socket_1');assert.ok(new THREE.Vector3(...c.line.slice(0,3)).distanceTo(new THREE.Vector3(...c.tip))<1e-6);assert.ok(new THREE.Vector3(...c.line.slice(3)).distanceTo(new THREE.Vector3(...c.bobber))<1e-6);}}
  if(server.activityType==='campfire'){assert.ok(names.includes('Clay_flame'));assert.ok(!names.includes('Fishing_water')&&!names.includes('Fishing_rod'));assert.ok(s.warmth>0&&s.warmth<1);}
  if(server.activityType==='cards'){for(const actor of s.people){if(actor.participant.role===0)assert.ok(actor.diagnostics.head[0]>.14,'studying cards looks down');if(actor.participant.role===2)assert.ok(actor.diagnostics.head[0]<.03,'waiting looks toward other people');}assert.ok(names.includes('Hand_connected_card_fan'));assert.ok(names.filter(n=>n==='Playing_card').length>=11);assert.ok(!names.includes('Fishing_rod')&&!names.includes('Clay_flame'));}
  s.opacity(.25);s.root.traverse(m=>{if(m.material)assert.equal(m.material.opacity,.25);});s.dispose();assert.equal(s.root.parent,null);
 }
});
test('selected first-person avatars preserve continuous weighted sleeves/arms/hands and source NPC meshes',()=>{
 const seat={position:[0,.45,0],facing:[0,0,1]};
 const npc=library.create({avatar:0,id:'reference',name:'롤리',variant:0,phase:0,role:1},seat),source=npc.root.children[0].children.find(c=>c.isLOD).levels[0].object;
 const sourceIndices=[];source.traverse(m=>{if(m.isSkinnedMesh)sourceIndices.push(m.geometry.index.array.slice());});
 const player=library.create({avatar:0,id:'me',name:'나',variant:0,phase:0,role:1},seat,{firstPerson:true,size:1.2});
 player.update(1,'knitting',{handTargets:{left:new THREE.Vector3(-.12,.84,.32),right:new THREE.Vector3(.12,.84,.32)}});
 assert.ok(player.diagnostics.hands.flat().every(Number.isFinite));assert.ok(Math.abs(player.diagnostics.hipsSupport-.45)<.01);assert.equal(player.diagnostics.firstPerson,true);
 let headTriangles=0,armTriangles=0;player.root.traverse(m=>{if(!m.isSkinnedMesh)return;const head=m.skeleton.bones.findIndex(b=>b.name==='NPC_head');for(let i=0;i<m.geometry.index.count;i++){const id=m.geometry.index.getX(i),weights=m.geometry.attributes.skinWeight,indices=m.geometry.attributes.skinIndex;for(let j=0;j<4;j++)if(weights.array[id*4+j]>.9){if(indices.array[id*4+j]===head)headTriangles++;else armTriangles++;}}});
 assert.equal(headTriangles,0);assert.ok(armTriangles>100);let i=0;source.traverse(m=>{if(m.isSkinnedMesh)assert.deepEqual(m.geometry.index.array,sourceIndices[i++]);});player.dispose();npc.dispose();
});
test('관계방에서는 실제 발언자를 바라보고 사용자 차례에는 사용자를 보며 기존 가구와 손 연결을 유지한다',()=>{
 const before=hash(model),server=state.servers.get(state.slots[0].previewServerId),scene=createMeetingScene(slots[0],server,built.furniture.groups[0],library),speaker=scene.people[1],userPosition=new THREE.Vector3(0,1.8,0);
 scene.update(1);assert.ok(scene.people.every(a=>a.diagnostics.social===null));
 for(let i=0;i<60;i++)scene.update(1+i/30,{speakingId:speaker.participant.id,userPosition});
 for(const actor of scene.people){assert.ok(actor.diagnostics.social);assert.ok(actor.diagnostics.head.every(Number.isFinite));assert.ok(actor.diagnostics.hands.flat().every(Number.isFinite));assert.ok(Math.abs(actor.diagnostics.hipsSupport-actor.seat.position[1])<.01);}
 scene.update(4,{listening:true,userPosition});assert.ok(scene.people.every(a=>a.diagnostics.social));
 scene.update(5);assert.ok(scene.people.every(a=>a.diagnostics.social===null));scene.dispose();assert.equal(hash(model),before);
});
test('repeated replacements dispose every per-scene skeleton/material/prop, retain shared avatar geometry only',()=>{
 const group=new THREE.Group();let disposed=0;
 for(let n=0;n<24;n++){const i=n%6,server=state.servers.get(state.slots[i].candidates[n%3]),s=createMeetingScene(slots[i],server,built.furniture.groups[i],library);group.add(s.root);s.root.traverse(m=>{m.material?.addEventListener('dispose',()=>disposed++);});s.update(n);s.dispose();assert.equal(group.children.length,0);}
 assert.ok(disposed>100);library.dispose();
});
