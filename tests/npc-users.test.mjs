import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {Group,Mesh,Box3,Vector3} from 'three';
import {acceleratedRaycast} from 'three-mesh-bvh';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {prepareGatheringSpace} from '../src/compact-space.js';
import {isWalkable} from '../src/prepare-space.js';
import {collisionGeometry} from '../src/collision.js';
import {createNpcNavigation,createNpcWalker,NPC_HEIGHT,NPC_LANE_RADII} from '../src/npc-navigation.js';
import {prepareNpcAppearance} from '../src/npc-appearance.js';
import {applyNpcBow} from '../src/social-motion.js';
import {AVATARS} from '../src/entry-state.js';
import {npcShadowReceiver} from '../src/npc-shadows.js';

Mesh.prototype.raycast=acceleratedRaycast;
const bytes=await readFile(new URL('../public/models/space.glb',import.meta.url));
const model=(await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),'')).scene;
prepareGatheringSpace(model);const meshes=[],floors=[];
model.traverse(m=>{if(m.isMesh){meshes.push(m);if(isWalkable(m))floors.push(m);}});
const floor=collisionGeometry(floors),navigation=createNpcNavigation({floor,collider:collisionGeometry(meshes)});

test('실제 바닥과 가구 충돌을 검사한 NPC 경로는 중앙으로 들어가지 않고 모든 외곽 층을 연결한다',()=>{
  assert.equal(navigation.rings.length,4);
  for(const node of navigation.nodes){
    assert.ok(Math.hypot(node.x,node.z)>12.5+.8);
    assert.ok(Math.abs(navigation.floorAt(node.x,node.z)-node.y)<.0001);
    for(const edge of node.edges)assert.equal(navigation.clearSegment(node,navigation.nodes[edge.to]),true,`몸통 여유 ${node.id} -> ${edge.to}`);
  }
  for(const from of navigation.rings)for(const to of navigation.rings){
    const route=navigation.path(from[23].id,to[80].id);assert.ok(route.length>0);
    assert.equal(route.at(-1).id,to[80].id);
    assert.ok(route.every(n=>Math.hypot(n.x,n.z)>=NPC_LANE_RADII[0]-.002));
  }
});

test('10분 동안 네 NPC가 서로를 피해 실제 통로·계단에서 이동하고 중앙 경계를 넘지 않는다',()=>{
  let seed=78;const random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
  const actors=[0,1,2,3].map(i=>createNpcWalker(navigation,i,{random})),heights=new Set();
  for(let tick=0;tick<12000;tick++)for(const actor of actors){
    actor.update(.05,{others:actors.filter(a=>a!==actor).map(a=>a.position)});
    const p=actor.position;heights.add(Math.round(p.y*10));
    assert.ok(Math.hypot(p.x,p.z)>=NPC_LANE_RADII[0]-.003&&Math.hypot(p.x,p.z)<=NPC_LANE_RADII[3]+.001);
    assert.ok(Math.abs(p.y-navigation.floorAt(p.x,p.z))<.31,'실제 바닥에서 계단 한 단 이상 뜨거나 빠지지 않음');
    for(const other of actors.filter(a=>a!==actor))if(Math.abs(p.y-other.position.y)<.65)assert.ok(Math.hypot(p.x-other.position.x,p.z-other.position.z)>.86,'같은 층에서 서로 관통하지 않음');
  }
  actors.forEach(a=>assert.ok(a.distance>30,'각 NPC가 실제 경로를 이동'));
  assert.ok(heights.size>5,'넓은 단만 맴돌지 않고 연결 계단에서도 활동');
});

test('사용자 앞에서는 멈추며 숨김·입장 전에는 NPC 이동을 중단한다',()=>{
  const actor=createNpcWalker(navigation,0,{random:()=>.3});actor.update(1);actor.update(.1);assert.ok(actor.route.length);
  const next=actor.route[0],player=new Vector3(next.x,actor.position.y,next.z),before=actor.position.clone();actor.update(.1,{player});assert.deepEqual(actor.position.toArray(),before.toArray());
  actor.update(10,{active:false});assert.deepEqual(actor.position.toArray(),before.toArray());
  actor.update(.1);assert.ok(actor.position.distanceTo(before)>.01);
});

test('첨부 캐릭터 이름은 수정된 아바타 순서와 일치하며 원본 GLB와 재질을 유지한다',async()=>{
  assert.deepEqual(AVATARS.map(a=>a.nickname),['롤리','마이','시론','뮤티']);
  const manifest=JSON.parse(await readFile(new URL('../public/models/npcs/source.json',import.meta.url)));
  for(const avatar of AVATARS){
    const bytes=await readFile(new URL(`../public/models/npcs/${avatar.nickname}.glb`,import.meta.url));assert.equal(createHash('sha256').update(bytes).digest('hex'),manifest[avatar.nickname].sha256);
    const json=JSON.parse(bytes.subarray(20,20+bytes.readUInt32LE(12)).toString());assert.equal(json.skins?.length??0,0);assert.equal(json.animations?.length??0,0);
    if(json.images?.length){assert.ok(json.images.every(image=>image.bufferView!==undefined),'뮤티 원본 내장 텍스처 보존');continue;}
    const gltf=await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),'');
    const materials=[],positions=[],sourceGeometries=[];gltf.scene.traverse(m=>{if(m.isMesh){materials.push(m.material);sourceGeometries.push(m.geometry);positions.push(m.geometry.attributes.position.array.slice());}});
    const appearance=prepareNpcAppearance(gltf.scene),bounds=new Box3().setFromObject(appearance.root,true);assert.ok(Math.abs(bounds.min.y)<.002&&Math.abs(bounds.max.y-NPC_HEIGHT)<.025);
    assert.ok(appearance.triangles.far<appearance.triangles.near*.15,'원본 근접 모델은 보존하고 먼 캐릭터만 부드러운 경량 메시 사용');
    assert.ok(appearance.width>.8&&appearance.width<1.2);appearance.update(3,true,.1);assert.ok(appearance.stride>0);appearance.update(3,false,1);assert.ok(appearance.stride<.001);
    let i=0;gltf.scene.traverse(m=>{if(m.isMesh){assert.equal(m.material,materials[i]);assert.equal(m.geometry.index,sourceGeometries[i].index,'근접 모델 원본 삼각형과 UV/재질 유지');assert.deepEqual(sourceGeometries[i].attributes.position.array,positions[i],'원본 버퍼는 수정하지 않고 별도 포즈 버퍼 사용');i++;}});
  }
});

test('관절 보정은 얼굴·머리 원형을 유지하고 양손을 머리 폭 안쪽의 몸 옆으로 내린다',async()=>{
  for(const name of ['롤리','마이','시론']){
    const b=await readFile(new URL(`../public/models/npcs/${name}.glb`,import.meta.url));
    const model=(await new GLTFLoader().parseAsync(b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength),'')).scene;
    const appearance=prepareNpcAppearance(model),hands=[],point=new Vector3();
    assert.equal(appearance.rig.bones.length,13);assert.ok(appearance.rig.meshes.every(m=>m.isSkinnedMesh));
    for(const mesh of appearance.rig.meshes){
      const geometry=mesh.geometry,p=geometry.attributes.position,weights=geometry.attributes.skinWeight,ids=geometry.attributes.skinIndex,used=new Set(geometry.index.array);
      for(const index of used){const sum=weights.getX(index)+weights.getY(index)+weights.getZ(index)+weights.getW(index);assert.ok(Math.abs(sum-1)<.00001);for(let k=0;k<4;k++)assert.ok(Number.isInteger(ids.array[index*4+k])&&ids.array[index*4+k]<13);}
      if(/skin/i.test(mesh.material.name))for(const index of used){
        if(Math.abs(p.getX(index))<.48||p.getY(index)>.08||p.getY(index)<-.20)continue;
        mesh.getVertexPosition(index,point);point.applyMatrix4(mesh.matrixWorld);hands.push(point.clone());
      }
      assert.equal(typeof mesh.material.onBeforeCompile,'function');
      if(/hair/i.test(mesh.material.name)){
        const indices=[...used],a=indices[100],b=indices.at(-100),raw=new Vector3().fromBufferAttribute(p,a).distanceTo(new Vector3().fromBufferAttribute(p,b));
        const posed=mesh.getVertexPosition(a,new Vector3()).distanceTo(mesh.getVertexPosition(b,new Vector3()));assert.ok(Math.abs(raw-posed)<.00001,'머리카락을 팔 포즈와 함께 늘이거나 변형하지 않음');
      }
    }
    assert.ok(hands.length>10);for(const p of hands){assert.ok(Math.abs(p.x)<.30,'팔이 옆으로 벌어지지 않음');assert.ok(p.y>.12&&p.y<.5,'손이 어깨 높이에 남지 않음');}
  }
});

test('보행 전 주기에서 무릎을 굽히고 발바닥은 접지하며 정지 시 부드럽게 수렴한다',async()=>{
  const b=await readFile(new URL('../public/models/npcs/롤리.glb',import.meta.url)),model=(await new GLTFLoader().parseAsync(b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength),'')).scene,appearance=prepareNpcAppearance(model);
  const shoes=appearance.rig.meshes.filter(m=>/shoes/i.test(m.material.name)),point=new Vector3();
  for(let phase=0;phase<12;phase++){
    appearance.update(phase*.46/12,true,1);const sole=[Infinity,Infinity];
    for(const mesh of shoes){const p=mesh.geometry.attributes.position;for(const i of new Set(mesh.geometry.index.array)){mesh.getVertexPosition(i,point);point.applyMatrix4(mesh.matrixWorld);const side=p.getX(i)<0?0:1;sole[side]=Math.min(sole[side],point.y);}}
    assert.ok(sole.every(y=>y>-.003&&y<.04));assert.ok(Math.min(...sole)<.003,'적어도 한 발이 바닥에 접지');
    assert.ok(appearance.rig.legs.some(leg=>leg.knee.rotation.x>.2));assert.equal(appearance.body.rotation.z,0,'머리/어깨를 통째로 좌우에 흔들지 않음');
  }
  const before=appearance.stride;appearance.update(.5,false,.05);assert.ok(appearance.stride>0&&appearance.stride<before);appearance.update(.5,false,1);assert.ok(appearance.stride<.001);
});

test('꾸벅 인사는 프레임마다 기준 자세에서 시작하고 반복 인사 후에도 정상 보행으로 복귀한다',async()=>{
  const b=await readFile(new URL('../public/models/npcs/롤리.glb',import.meta.url));
  const model=(await new GLTFLoader().parseAsync(b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength),'')).scene;
  const appearance=prepareNpcAppearance(model),spine=appearance.rig.bones.find(b=>b.name==='NPC_spine'),head=appearance.rig.bones.find(b=>b.name==='NPC_head');
  for(let cycle=0;cycle<3;cycle++){
    for(let frame=0;frame<=108;frame++){
      appearance.update(cycle,false,1/60);const amount=applyNpcBow(appearance.rig.bones,frame/108);
      assert.ok(Math.abs(spine.rotation.x-.25*amount)<1e-9,'상체 숙임이 이전 프레임에 누적되지 않음');
      assert.ok(Math.abs(head.rotation.x-.13*amount)<1e-9,'고개 숙임이 이전 프레임에 누적되지 않음');
    }
    for(let frame=0;frame<120;frame++){
      appearance.update(cycle+frame*.01,true,1/60);
      assert.equal(spine.rotation.x,0,'인사 종료 후 상체 원상 복귀');assert.equal(head.rotation.x,0,'인사 종료 후 고개 원상 복귀');
    }
    assert.ok(appearance.stride>.99,'복귀한 자세로 다시 걷기');
  }
  applyNpcBow(appearance.rig.bones,.4);assert.ok(spine.rotation.x>.2);
  appearance.update(4,true,1/60);
  assert.equal(spine.rotation.x,0,'도중에 취소된 인사도 다음 보행에 남지 않음');assert.equal(head.rotation.x,0);
});

test('NPC 그림자는 임의 평면 대신 실제 블루레일·좁은 계단·넓은 단의 표면을 따른다',()=>{
  const original=floor.geometry.attributes.position,positions=new Set();for(let i=0;i<original.count;i++)positions.add([original.getX(i),original.getY(i),original.getZ(i)].join(','));
  for(const p of [new Vector3(0,3.85,22.8),new Vector3(0,2.65,16.9),new Vector3(-4,2.05,14.2)]){
    const receiver=npcShadowReceiver(floor,p),v=receiver.attributes.position,n=receiver.attributes.normal,heights=new Set();assert.ok(v.count>0&&v.count<20000);
    for(let i=0;i<v.count;i++){assert.ok(positions.has([v.getX(i),v.getY(i),v.getZ(i)].join(',')),'실제 바닥/수직 단의 원래 삼각형만 사용');assert.ok(Number.isFinite(n.getX(i)+n.getY(i)+n.getZ(i)));heights.add(v.getY(i).toFixed(2));}
    if(p.z===16.9)assert.ok(heights.size>3,'그림자가 단차 위에 떠 있는 사각 평면으로 보이지 않음');receiver.dispose();
  }
});

test('광장 신청 NPC는 검사된 짧은 경로로 접근하고 원래 통행 그래프에 다시 합류한다',async()=>{
 const {plazaApproachGoal}=await import('../src/plaza-invitations.js');const actor=createNpcWalker(navigation,3,{random:()=>.2}),p=actor.position.clone(),a=Math.atan2(p.z,p.x)-.12,r=Math.hypot(p.x,p.z),player=new Vector3(Math.cos(a)*r,p.y+.025,Math.sin(a)*r),goal=plazaApproachGoal(player,p);assert.ok(goal);assert.ok(navigation.clearSegment(p,goal));const before=actor.distance;
 for(let i=0;i<140;i++){actor.update(.05,{player,approachTarget:goal});assert.ok(Math.hypot(actor.position.x-player.x,actor.position.z-player.z)>=.95);assert.ok(Math.abs(actor.position.y-navigation.floorAt(actor.position.x,actor.position.z))<.01);}
 assert.ok(actor.distance>before+1);assert.ok(Math.hypot(actor.position.x-goal.x,actor.position.z-goal.z)<.03);assert.ok(actor.rejoin());for(let i=0;i<300;i++){actor.update(.05);assert.ok(Math.hypot(actor.position.x,actor.position.z)>13.3);}assert.ok(actor.route.length||!actor.moving);
});
