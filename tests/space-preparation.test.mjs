import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { Group, Raycaster, Vector3 } from 'three';
import { prepareGatheringSpace } from '../src/compact-space.js';
import { collisionGeometry } from '../src/collision.js';
import { isWalkable } from '../src/prepare-space.js';
import { packSpace, unpackSpace, transferBuffers } from '../src/space-preparation-transfer.js';

const digest = array => createHash('sha256').update(Buffer.from(array.buffer, array.byteOffset, array.byteLength)).digest('hex');
function snapshot(model) {
  const meshes = [];
  model.traverse(mesh => {
    if (!mesh.isMesh) return;
    meshes.push({ name: mesh.name, matrix: mesh.matrixWorld.toArray(),
      attributes: Object.fromEntries(Object.entries(mesh.geometry.attributes).map(([key, a]) => [key, digest(a.array)])),
      index: mesh.geometry.index && digest(mesh.geometry.index.array),
      materials: [].concat(mesh.material).map(m => ({ name: m.name, color: m.color.getHex(), roughness: m.roughness, clearcoat: m.clearcoat, side: m.side })) });
  });
  return meshes;
}
test('백그라운드 공간을 전송해도 형상·배치·재질·37/44석과 실제 충돌이 보존된다', () => {
  const original = new Group(), prepared = prepareGatheringSpace(original), meshes = [], floors = [];
  original.traverse(mesh => { if (mesh.isMesh) { meshes.push(mesh); if (isWalkable(mesh)) floors.push(mesh); } });
  const before = snapshot(original), collider = collisionGeometry(meshes), floor = collisionGeometry(floors);
  const payload = packSpace(original, prepared, collider, floor), buffers = transferBuffers(payload);
  assert.ok(buffers.length > 20); assert.equal(buffers.length, new Set(buffers).size);
  const transferred = structuredClone(payload, { transfer: buffers });
  assert.equal(payload.geometries[0].attributes.position.array.byteLength, 0);
  const model = new Group(), restored = unpackSpace(transferred, model);
  assert.deepEqual(snapshot(model), before);
  assert.equal(restored.prepared.seating.seats.length, 37);
  assert.equal(restored.prepared.furniture.capacity, 44);
  for (const group of restored.prepared.furniture.groups) assert.equal(group.root, model.getObjectByName(`Gathering_${group.id}`));
  assert.equal(restored.prepared.digitalWall.screen, model.getObjectByName('Digital_screen_360'));
  const wood = model.getObjectByName('Terrace_tube_frames').material;
  assert.equal(wood.customProgramCacheKey(), 'terrace-photographic-smoked-wood-v2');
  assert.ok(wood.userData.woodPhoto.isTexture);
  for (const [x, z] of [[0, 25], [0, 20], [-4.6, -4.85], [5.35, -6.75]]) {
    const ray = new Raycaster(new Vector3(x, 15, z), new Vector3(0, -1, 0));
    for (const kind of ['collider', 'floor']) assert.ok(ray.intersectObject(restored[kind])[0], `${kind}: ${x},${z}`);
  }
});
