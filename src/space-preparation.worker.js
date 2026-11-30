import { Group } from 'three';
import { prepareGatheringSpace } from './compact-space.js';
import { collisionGeometry } from './collision.js';
import { isWalkable } from './prepare-space.js';
import { packSpace, transferBuffers } from './space-preparation-transfer.js';

self.onmessage = () => {
  try {
    const model = new Group(), prepared = prepareGatheringSpace(model), meshes = [], floors = [];
    model.traverse(object => { if (object.isMesh) { meshes.push(object); if (isWalkable(object)) floors.push(object); } });
    const payload = packSpace(model, prepared, collisionGeometry(meshes), collisionGeometry(floors));
    self.postMessage({ payload }, transferBuffers(payload));
  } catch (error) { self.postMessage({ error: error.message }); }
};
