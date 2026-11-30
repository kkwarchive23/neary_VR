import * as THREE from 'three';
import { MeshBVH, acceleratedRaycast } from 'three-mesh-bvh';
import { createSmokedWoodMaterial } from './terrace-smoked-wood.js';

// Transfer typed buffers rather than converting millions of vertices to JSON.
// This keeps geometry, UVs and physical material values exactly as generated.
export function packGeometry(geometry) {
  const attribute = a => a && ({ array: a.array, itemSize: a.itemSize, normalized: a.normalized });
  return { uuid: geometry.uuid, name: geometry.name, userData: geometry.userData,
    attributes: Object.fromEntries(Object.entries(geometry.attributes).map(([key, a]) => [key, attribute(a)])),
    index: attribute(geometry.index), groups: geometry.groups, drawRange: geometry.drawRange };
}
export function unpackGeometry(data) {
  const geometry = new THREE.BufferGeometry();
  geometry.uuid = data.uuid; geometry.name = data.name; geometry.userData = data.userData;
  for (const [key, a] of Object.entries(data.attributes)) geometry.setAttribute(key, new THREE.BufferAttribute(a.array, a.itemSize, a.normalized));
  if (data.index) geometry.setIndex(new THREE.BufferAttribute(data.index.array, 1));
  geometry.groups = data.groups; geometry.drawRange = data.drawRange;
  return geometry;
}
export function packSpace(model, prepared, collider, floor) {
  const geometries = new Map(), materials = new Map(), meta = { textures: {}, images: {} };
  function node(object) {
    if (object.geometry) geometries.set(object.geometry.uuid, packGeometry(object.geometry));
    for (const material of object.material ? [].concat(object.material) : []) {
      if (materials.has(material.uuid)) continue;
      const data = material.toJSON(meta);
      data.userData = { ...data.userData }; delete data.userData.woodPhoto;
      materials.set(material.uuid, data);
    }
    return { uuid: object.uuid, name: object.name, position: object.position.toArray(), quaternion: object.quaternion.toArray(), scale: object.scale.toArray(), userData: object.userData,
      visible: object.visible, castShadow: object.castShadow, receiveShadow: object.receiveShadow, renderOrder: object.renderOrder,
      geometry: object.geometry?.uuid, material: Array.isArray(object.material) ? object.material.map(m => m.uuid) : object.material?.uuid,
      children: object.children.map(node) };
  }
  const tree = node(model);
  const refs = value => {
    if (value?.isObject3D) return { objectRef: value.uuid };
    if (Array.isArray(value)) return value.map(refs);
    if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).filter(([key]) => key !== 'mesh').map(([key, item]) => [key, refs(item)]));
    return value;
  };
  const collision = mesh => ({ geometry: packGeometry(mesh.geometry), bvh: MeshBVH.serialize(mesh.geometry.boundsTree, { cloneBuffers: false }) });
  return { tree, geometries: [...geometries.values()], materials: [...materials.values()],
    textures: Object.values(meta.textures), images: Object.values(meta.images),
    prepared: refs({ seating: prepared.seating, furniture: prepared.furniture, digitalWall: prepared.digitalWall }),
    collider: collision(collider), floor: collision(floor) };
}
export function transferBuffers(data) {
  const buffers = new Set();
  function visit(value) {
    if (value instanceof ArrayBuffer) buffers.add(value);
    else if (ArrayBuffer.isView(value)) buffers.add(value.buffer);
    else if (value && typeof value === 'object') Object.values(value).forEach(visit);
  }
  visit(data); return [...buffers];
}
export function unpackSpace(data, model) {
  const loader = new THREE.ObjectLoader(), images = loader.parseImages(data.images);
  const textures = loader.parseTextures(data.textures, images), materials = loader.parseMaterials(data.materials, textures);
  for (const material of Object.values(materials)) {
    if (!material.userData.smokedWood) continue;
    const wood = createSmokedWoodMaterial({ role: material.userData.terraceChair ? 'chair' : 'desk' });
    material.onBeforeCompile = wood.onBeforeCompile; material.customProgramCacheKey = wood.customProgramCacheKey;
    material.userData.woodPhoto = wood.userData.woodPhoto;
  }
  const geometries = new Map(data.geometries.map(g => [g.uuid, unpackGeometry(g)])), objects = new Map();
  function node(source, target = null) {
    const material = Array.isArray(source.material) ? source.material.map(id => materials[id]) : materials[source.material];
    const object = target ?? (source.geometry ? new THREE.Mesh(geometries.get(source.geometry), material) : new THREE.Group());
    object.uuid = source.uuid; object.name = source.name; object.userData = source.userData;
    object.position.fromArray(source.position); object.quaternion.fromArray(source.quaternion); object.scale.fromArray(source.scale);
    for (const key of ['visible', 'castShadow', 'receiveShadow', 'renderOrder']) object[key] = source[key];
    objects.set(object.uuid, object); source.children.forEach(child => object.add(node(child))); return object;
  }
  const oldMaterials = new Set();
  model.traverse(mesh => { if (mesh.isMesh) { mesh.geometry.dispose(); [].concat(mesh.material).forEach(m => oldMaterials.add(m)); } });
  oldMaterials.forEach(m => m.dispose()); model.clear(); node(data.tree, model); model.updateMatrixWorld(true);
  const refs = value => value?.objectRef ? objects.get(value.objectRef) : Array.isArray(value) ? value.map(refs)
    : value && typeof value === 'object' ? Object.fromEntries(Object.entries(value).map(([key, item]) => [key, refs(item)])) : value;
  const collision = source => {
    const geometry = unpackGeometry(source.geometry); geometry.boundsTree = MeshBVH.deserialize(source.bvh, geometry);
    const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide })); mesh.raycast = acceleratedRaycast; return mesh;
  };
  return { prepared: refs(data.prepared), collider: collision(data.collider), floor: collision(data.floor) };
}
