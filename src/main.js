import {createNpcVoiceSystem} from './npc-voice.js';
import {createNpcConnection} from './npc-conversation-provider.js';
import {createPlayerEmbodiment} from './player-embodiment.js';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { acceleratedRaycast } from 'three-mesh-bvh';
import { isWalkable } from './prepare-space.js';
import { collisionGeometry } from './collision.js';
import { createStudioRenderer } from './studio-renderer.js';
import { applyClearSky } from './clear-sky.js';
import { prepareGatheringSpace } from './compact-space.js';
import { startSpacePreparation } from './space-preparation.js';
import { unpackSpace } from './space-preparation-transfer.js';
import { GATHERING_LAYOUT, GATHERING_ENTRY } from './gathering-layout.js';
import { resetToEntrance, withinWalkBoundary } from './entrance.js';
import { entrySession } from './entry-state.js';
import { createSpaceTutorial } from './space-tutorial.js';
import { createTerraceActivity } from './terrace-activity.js';
import { handleTerraceEscape } from './terrace-navigation.js';
import { createNpcUsers } from './npc-users.js';
import { createWhisper } from './whisper.js';
import { createCentralMeetings } from './central-meetings.js';

// Entry and first-visit tutorial UI stay separate from the 3D scene.
THREE.Mesh.prototype.raycast = acceleratedRaycast;
const scene = new THREE.Scene();
applyClearSky(scene);
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75));
renderer.setSize(innerWidth, innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.9;
renderer.info.autoReset = false;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.VSMShadowMap;
renderer.xr.enabled = true;
renderer.xr.setReferenceSpaceType('local-floor');
renderer.xr.setFramebufferScaleFactor(1);
renderer.domElement.setAttribute('aria-label', '3D 가상 공간');
renderer.domElement.tabIndex = 0;
document.body.appendChild(renderer.domElement);
renderer.domElement.inert = true;

const camera = new THREE.PerspectiveCamera(68, innerWidth / innerHeight, 0.06, 240);
camera.rotation.order = 'YXZ';
const rig = new THREE.Group();
resetToEntrance(rig, camera, false, GATHERING_ENTRY);
scene.add(rig);
rig.add(camera);

const pmrem = new THREE.PMREMGenerator(renderer);
const room = new RoomEnvironment();
const environment = pmrem.fromScene(room, 0.04);
scene.environment = environment.texture;
scene.environmentIntensity = 0.45;
room.dispose();
pmrem.dispose();
scene.add(new THREE.HemisphereLight('#fff2de', '#737b83', 0.6));
const sun = new THREE.DirectionalLight('#ffe7cc', 2.6);
sun.position.set(-22, 38, 20);
sun.castShadow = true;
sun.shadow.mapSize.set(4096, 4096);
Object.assign(sun.shadow.camera, { left: -32, right: 32, top: 32, bottom: -32, near: 1, far: 130 });
sun.shadow.normalBias = 0.02;
sun.shadow.radius = 4;
sun.shadow.blurSamples = 8;
sun.shadow.bias = -0.00008;
sun.shadow.camera.updateProjectionMatrix();
scene.add(sun);
const fill = new THREE.DirectionalLight('#e5e9ed', 0.4);
fill.position.set(25, 14, -20);
scene.add(fill);
const ground = new THREE.Mesh(
  new THREE.PlaneGeometry(1000, 1000),
  new THREE.MeshStandardMaterial({ color: '#17346f', roughness: 1 }),
);
ground.rotation.x = -Math.PI / 2;
ground.position.y = -0.825;
ground.receiveShadow = true;
scene.add(ground);
const studio = createStudioRenderer(renderer, scene, camera, { displayRadius: GATHERING_LAYOUT.outerRadius - 0.15, floorY: GATHERING_LAYOUT.pathY });

const ray = new THREE.Raycaster();
ray.firstHitOnly = true;
const down = new THREE.Vector3(0, -1, 0);
const up = new THREE.Vector3(0, 1, 0);
const direction = new THREE.Vector3();
const origin = new THREE.Vector3();
const head = new THREE.Vector3();
const forward = new THREE.Vector3();
const right = new THREE.Vector3();
const step = new THREE.Vector3();
const rotation = new THREE.Quaternion();
let collider, floor, ready = false, xrSupported = false, xrStarting = false;
let lastTime = 0, snapReady = true;
const keys = new Set();
const touches = new Map();
let terraceActivity = null;
let npcUsers = null;
let centralMeetings = null;
let whisper = null;

function floorHeight(x, z, y, maxDrop = 0.6) {
  origin.set(x, y + 0.36, z);
  ray.set(origin, down);
  ray.near = 0;
  ray.far = maxDrop + 0.36;
  const hit = ray.intersectObject(floor, false)[0];
  return hit && Math.abs(hit.face.normal.y) > 0.7 ? hit.point.y + 0.025 : null;
}

function tryMove(dx, dz, delta) {
  if (!entrySession.entered || !ready || Math.abs(dx) + Math.abs(dz) < 0.00001) return;
  camera.getWorldPosition(head);
  const x = head.x, z = head.z;
  if (centralMeetings?.blocksMove(x, z, rig.position.y, x + dx, z + dz)) return;
  if (npcUsers?.blocksMove(x, z, rig.position.y, x + dx, z + dz)) return;
  if (!withinWalkBoundary(x + dx, z + dz, GATHERING_LAYOUT.walkRadius, GATHERING_ENTRY)) return;
  const height = floorHeight(x + dx, z + dz, rig.position.y);
  if (height === null || height - rig.position.y > 0.34) return;
  direction.set(dx, 0, dz);
  const distance = direction.length();
  direction.divideScalar(distance);
  // Body/shoulder/head samples prevent walking through furnishings and walls.
  right.crossVectors(direction, up).multiplyScalar(0.22);
  for (const h of [0.4, 0.95, 1.5]) {
    for (const side of [-1, 0, 1]) {
      origin.set(x + right.x * side, Math.max(rig.position.y, height) + h, z + right.z * side);
      ray.set(origin, direction);
      ray.near = 0;
      ray.far = distance + 0.27;
      if (ray.intersectObject(collider, false).length) return;
    }
  }
  rig.position.x += dx;
  rig.position.z += dz;
  // Smooth the small stair risers without adding camera bob or artificial roll.
  rig.position.y = THREE.MathUtils.damp(rig.position.y, height, 20, delta);
}

function moveRelative(x, z, delta, speed = 2.5) {
  if (!x && !z) return;
  if (centralMeetings?.seated) { centralMeetings.leave(); return; }
  if (terraceActivity?.seated) { terraceActivity.stand(); return; }
  camera.getWorldDirection(forward);
  forward.y = 0;
  forward.normalize();
  right.crossVectors(forward, up).normalize();
  step.copy(forward).multiplyScalar(z).addScaledVector(right, x);
  if (step.lengthSq() > 1) step.normalize();
  step.multiplyScalar(speed * delta);
  // Axis separation allows natural sliding along obstacles.
  tryMove(step.x, 0, delta);
  tryMove(0, step.z, delta);
}

function resetPosition() {
  centralMeetings?.leave();
  terraceActivity?.stand();
  resetToEntrance(rig, camera, renderer.xr.isPresenting, GATHERING_ENTRY);
}

async function loadSpace() {
  const loader = new GLTFLoader();
  const gltf = await loader.loadAsync(`${import.meta.env.BASE_URL}models/space.glb`);
  const model = gltf.scene;
  const background = await startSpacePreparation();
  const restored = background ? unpackSpace(background, model) : null;
  const prepared = restored?.prepared ?? prepareGatheringSpace(model);
  scene.add(model);
  model.updateMatrixWorld(true);
  const meshes = [], floors = [];
  model.traverse(object => {
    if (!object.isMesh) return;
    meshes.push(object);
    object.castShadow = true;
    object.receiveShadow = object.userData.surface !== 'digital-screen';
    if (isWalkable(object)) floors.push(object);
  });
  collider = restored?.collider ?? collisionGeometry(meshes);
  floor = restored?.floor ?? collisionGeometry(floors);
  terraceActivity.configure({ seating: prepared.seating, collider });
  await npcUsers.load({ floor, collider });
  await centralMeetings.load({ furniture: prepared.furniture, floor, collider });
  npcUsers.configureSeating({ seats: terraceActivity.seats, library: centralMeetings.actorLibrary });
  whisper.configure({ collider, digitalWall: prepared.digitalWall });
  const initialFloor = floorHeight(GATHERING_ENTRY.position[0], GATHERING_ENTRY.position[2], GATHERING_ENTRY.position[1], 2);
  if (initialFloor !== null) rig.position.y = initialFloor;
  await renderer.compileAsync(scene, camera);
  await npcUsers.warmup();
  await centralMeetings.warmup();
  await renderer.compileAsync(scene, camera);
  studio.render();
  ready = true;
  document.documentElement.dataset.scene = 'ready';
  renderer.shadowMap.autoUpdate = false;
  renderer.shadowMap.needsUpdate = true;
  window.dispatchEvent(new Event('space-ready'));
}
// The entry UI keeps its static blurred backdrop while the real room warms up.
// loadSpace renders once after compilation; there is no background frame loop.
void loadSpace().catch(error => {
  document.documentElement.dataset.scene = 'error';
  console.error('공간 모델을 불러오지 못했습니다.', error);
  window.dispatchEvent(new Event('space-error'));
});

if (navigator.xr) navigator.xr.isSessionSupported('immersive-vr')
  .then(supported => { xrSupported = supported; })
  .catch(error => console.info('WebXR:', error.message));

async function enterVR() {
  if (!entrySession.entered || !ready || tutorial.active || centralMeetings?.modalActive || whisper?.modalActive || !xrSupported || xrStarting || renderer.xr.isPresenting) return;
  xrStarting = true;
  try {
    const session = await navigator.xr.requestSession('immersive-vr', {
      requiredFeatures: ['local-floor'],
      optionalFeatures: ['bounded-floor'],
    });
    centralMeetings?.leave();
    terraceActivity?.stand();
    document.exitPointerLock?.();
    clearInput();
    camera.position.set(0, 0, 0);
    camera.rotation.set(0, 0, 0);
    session.addEventListener('end', () => {
      centralMeetings?.leave();
      terraceActivity?.stand();
      camera.position.set(0, 1.65, 0);
      camera.rotation.set(0, 0, 0);
      clearInput();
      snapReady = true;
    }, { once: true });
    await renderer.xr.setSession(session);
  } catch (error) {
    camera.position.set(0, 1.65, 0);
    console.info('VR session:', error.message);
  } finally { xrStarting = false; }
}

const controllers = [renderer.xr.getController(0), renderer.xr.getController(1)];
const controllerGrips=[renderer.xr.getControllerGrip(0),renderer.xr.getControllerGrip(1)];controllerGrips.forEach(grip=>rig.add(grip));
controllers.forEach(controller => {
  rig.add(controller);
  controller.addEventListener('selectend', () => {
    if (!entrySession.entered || !ready || !renderer.xr.isPresenting) return;
    npcVoice.gesture();
    controller.getWorldPosition(origin);
    controller.getWorldQuaternion(rotation);
    direction.set(0, 0, -1).applyQuaternion(rotation);
    ray.set(origin, direction);
    ray.near = 0.1;
    ray.far = 15;
    if (whisper?.activateRay(ray)) return;
    if (centralMeetings?.activateRay(ray)) return;
    if (terraceActivity?.activateRay(ray)) return;
    const destination = ray.intersectObject(floor, false)[0];
    if (!destination || Math.abs(destination.face.normal.y) < 0.7) return;
    const obstruction = ray.intersectObject(collider, false)[0];
    if (obstruction && obstruction.distance < destination.distance - 0.07) return;
    if (!withinWalkBoundary(destination.point.x, destination.point.z, GATHERING_LAYOUT.walkRadius, GATHERING_ENTRY)) return;
    // Ensure the landing spot has enough clear space for a standing viewer.
    for (const offset of [0, Math.PI / 2, Math.PI, Math.PI * 1.5]) {
      origin.copy(destination.point).addScaledVector(up, 0.9);
      direction.set(Math.cos(offset), 0, Math.sin(offset));
      ray.set(origin, direction);
      ray.far = 0.4;
      if (ray.intersectObject(collider, false).length) return;
    }
    centralMeetings?.leave();
    terraceActivity?.stand();
    camera.getWorldPosition(head);
    rig.position.x += destination.point.x - head.x;
    rig.position.z += destination.point.z - head.z;
    rig.position.y = destination.point.y + 0.025;
  });
});

let mouseDrag = null;
function look(dx, dy) {
  if (!entrySession.entered || tutorial.active || centralMeetings?.modalActive || whisper?.modalActive || renderer.xr.isPresenting) return;
  camera.rotation.y -= dx * 0.0022;
  camera.rotation.x = THREE.MathUtils.clamp(camera.rotation.x - dy * 0.0022, -1.45, 1.45);
}
renderer.domElement.addEventListener('pointerdown', event => {
  if (!entrySession.entered || !ready || tutorial.active || centralMeetings?.modalActive || whisper?.modalActive || renderer.xr.isPresenting) return;
  if (event.pointerType === 'mouse') {
    if (event.button !== 0) return;
    mouseDrag = { id: event.pointerId, x: event.clientX, y: event.clientY };
    renderer.domElement.setPointerCapture(event.pointerId);
    return;
  }
  touches.set(event.pointerId, { x: event.clientX, y: event.clientY });
  renderer.domElement.setPointerCapture(event.pointerId);
});
renderer.domElement.addEventListener('pointermove', event => {
  if (event.pointerType === 'mouse') {
    if (!mouseDrag || mouseDrag.id !== event.pointerId) return;
    look(event.clientX - mouseDrag.x, event.clientY - mouseDrag.y);
    mouseDrag.x = event.clientX; mouseDrag.y = event.clientY;
    return;
  }
  const previous = touches.get(event.pointerId);
  if (!previous) return;
  if (touches.size === 1) look(event.clientX - previous.x, event.clientY - previous.y);
  touches.set(event.pointerId, { x: event.clientX, y: event.clientY });
});
for (const event of ['pointerup', 'pointercancel', 'lostpointercapture']) {
  renderer.domElement.addEventListener(event, e => {
    touches.delete(e.pointerId);
    if (mouseDrag?.id === e.pointerId) mouseDrag = null;
  });
}
document.addEventListener('keydown', event => {
  if (!entrySession.entered || tutorial.active || centralMeetings?.modalActive) return;
  handleTerraceEscape(event,{terrace:terraceActivity,whisper,canvas:renderer.domElement});
},true);
document.addEventListener('keydown', event => {
  if (!entrySession.entered || tutorial.active || centralMeetings?.modalActive) return;
  if (event.isComposing || event.ctrlKey || event.metaKey || event.altKey || event.target.closest?.('input,textarea,select,[contenteditable]:not([contenteditable="false"])')) return;
  if (terraceActivity?.handlePlayKey(event) || centralMeetings?.handlePlayKey(event)) { event.preventDefault(); return; }
  if (whisper?.handleKey(event)) { event.preventDefault(); return; }
  if (centralMeetings?.handleKey(event)) { event.preventDefault(); return; }
  if (event.target.closest?.('.central-meeting-actions')) return;
  if (terraceActivity?.handleKey(event)) { event.preventDefault(); return; }
  if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(event.code)) event.preventDefault();
  keys.add(event.code);
  if (event.code === 'KeyV' && !event.repeat) void enterVR();
  if (event.code === 'KeyR' && !renderer.xr.isPresenting) resetPosition();
});
document.addEventListener('keyup', event => keys.delete(event.code));
function clearInput() {
  keys.clear();
  for (const id of touches.keys()) if (renderer.domElement.hasPointerCapture(id)) renderer.domElement.releasePointerCapture(id);
  touches.clear();
  if (mouseDrag && renderer.domElement.hasPointerCapture(mouseDrag.id)) renderer.domElement.releasePointerCapture(mouseDrag.id);
  mouseDrag = null;
}
const tutorial = createSpaceTutorial({
  layout: GATHERING_LAYOUT,
  onCreateMeeting: () => centralMeetings?.inspectNearest(),
  onModalChange(active) {
    clearInput(); renderer.domElement.inert = active;
    if (!active && entrySession.entered) renderer.domElement.focus({ preventScroll: true });
  },
});
terraceActivity = createTerraceActivity({ scene, camera, rig, renderer, canInteract: () => ready && entrySession.entered && !tutorial.active && !centralMeetings?.modalActive && !centralMeetings?.seated && !whisper?.modalActive, onPoseChange: clearInput, isOccupied: id => npcUsers?.occupied(id) ?? false, canPlay: () => !whisper?.sharedActive });
npcUsers = createNpcUsers({ scene, camera, renderer });
centralMeetings = createCentralMeetings({ scene, camera, rig, renderer, canInteract: () => ready && entrySession.entered && !tutorial.active && !terraceActivity.seated && !whisper?.active, onPoseChange: clearInput, onVoiceStop:()=>{npcConversation.stop();npcVoice.suspend();}, onLook: look, getProfile: () => entrySession.profile, onModalChange(active) { clearInput(); renderer.domElement.inert = active; if (!active && entrySession.entered) renderer.domElement.focus({ preventScroll: true }); } });
whisper = createWhisper({ scene, camera, rig, renderer, npcs: npcUsers, terrace: terraceActivity, onVoiceStop:()=>{npcConversation.stop();npcVoice.suspend();}, onVoiceStart:({userGesture})=>{if(userGesture)npcVoice.gesture();npcVoice.update(whisper.voiceContext);}, canInteract: () => ready && entrySession.entered && !tutorial.active && !centralMeetings.modalActive && !centralMeetings.seated, onPoseChange: clearInput, onModalChange(active) { clearInput(); renderer.domElement.inert = active; if (!active && entrySession.entered) renderer.domElement.focus({ preventScroll: true }); } });
let voiceStorage=null;try{voiceStorage=window.localStorage;}catch{}
const npcProvider=import.meta.env.VITE_NPC_AI_PROVIDER||'gemini';
const npcVoice=createNpcVoiceSystem({baseUrl:new URL(import.meta.env.BASE_URL,location.origin).href,storage:voiceStorage,authoredCues:npcProvider==='local'});
const npcConversation=createNpcConnection({voice:npcVoice,provider:npcProvider,localUrl:import.meta.env.VITE_NPC_AI_URL,geminiUrl:import.meta.env.VITE_GEMINI_TOKEN_URL,origin:location.origin});
const playerEmbodiment=createPlayerEmbodiment({scene,camera,rig,renderer,getProfile:()=>entrySession.profile,getLibrary:()=>centralMeetings.actorLibrary});
const voiceGesture=event=>{npcVoice.gesture();npcConversation.gesture(event);};
document.addEventListener('pointerdown',voiceGesture,{passive:true,capture:true});document.addEventListener('keydown',voiceGesture,{capture:true});
window.addEventListener('pagehide', event => { npcConversation.stop();npcVoice.suspend(); clearInput(); if (!event.persisted) { playerEmbodiment.dispose();npcConversation.dispose();npcVoice.dispose();document.removeEventListener('pointerdown',voiceGesture,{capture:true});document.removeEventListener('keydown',voiceGesture,{capture:true});scene.background?.dispose?.(); whisper.dispose(); tutorial.dispose(); terraceActivity.dispose(); npcUsers.dispose(); centralMeetings.dispose(); } });
window.addEventListener('blur', clearInput);
document.addEventListener('visibilitychange', () => { if (document.hidden) clearInput(); });
document.addEventListener('pointerlockchange', clearInput);
window.addEventListener('space-enter', () => {
  clearInput(); resetPosition(); renderer.domElement.inert = false;
  if (document.pointerLockElement) document.exitPointerLock?.();
  renderer.domElement.focus({ preventScroll: true });
});
window.addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
  studio.resize(innerWidth, innerHeight);
});

function xrInput(delta) {
  const sources = renderer.xr.getSession()?.inputSources ?? [];
  let turn = 0;
  for (const source of sources) {
    const gamepad = source.gamepad;
    if (!gamepad) continue;
    const axes = gamepad.axes;
    const x = axes.length >= 4 ? axes[2] : (axes[0] ?? 0);
    const y = axes.length >= 4 ? axes[3] : (axes[1] ?? 0);
    const deadzone = value => Math.abs(value) < 0.18 ? 0 : value;
    if (source.handedness === 'left' || source.handedness === 'none') moveRelative(deadzone(x), -deadzone(y), delta, 2);
    if (source.handedness === 'right') turn = x;
  }
  if (Math.abs(turn) < 0.3) snapReady = true;
  if (Math.abs(turn) > 0.65 && snapReady) {
    camera.getWorldPosition(head);
    rig.rotation.y -= Math.sign(turn) * Math.PI / 6;
    camera.getWorldPosition(origin);
    rig.position.x += head.x - origin.x;
    rig.position.z += head.z - origin.z;
    snapReady = false;
  }
}

// A small read-only diagnostics surface; nothing is drawn over the scene.
window.spaceVR = Object.freeze({
  get ready() { return ready; },
  get entered() { return entrySession.entered; },
  get profile() { return entrySession.entered ? entrySession.profile : null; },
  get vrSupported() { return xrSupported; },
  get presenting() { return renderer.xr.isPresenting; },
  get position() { return rig.position.toArray(); },
  get terraceActivity() { return terraceActivity?.snapshot ?? null; },
  get meetings() { return centralMeetings?.snapshot ?? null; },
  get npcs() { return npcUsers?.snapshot ?? null; },
  get whisper() { return whisper?.snapshot ?? null; },
  get npcVoice() { return npcVoice.snapshot; },
  get npcConversation() { return npcConversation.snapshot; },
  get embodiment() { return playerEmbodiment.snapshot; },
  get renderInfo() { return { calls: renderer.info.render.calls, triangles: renderer.info.render.triangles }; },
});

renderer.setAnimationLoop(time => {
  if (!entrySession.entered) { lastTime = 0; return; }
  const delta = Math.min((time - (lastTime || time)) / 1000, 0.04);
  lastTime = time;
  if (ready && entrySession.entered && !tutorial.active && !centralMeetings?.modalActive && !whisper?.modalActive) {
    if (renderer.xr.isPresenting) xrInput(delta);
    else {
      const x = Number(keys.has('KeyD') || keys.has('ArrowRight')) - Number(keys.has('KeyA') || keys.has('ArrowLeft'));
      const z = Number(keys.has('KeyW') || keys.has('ArrowUp') || touches.size >= 2) - Number(keys.has('KeyS') || keys.has('ArrowDown'));
      moveRelative(x, z, delta, keys.has('ShiftLeft') || keys.has('ShiftRight') ? 4 : 2.5);
    }
  }
  // Sample the actual camera world position after movement/collision resolves.
  // DOM tutorials are deferred while an immersive XR session is presenting.
  if (ready && entrySession.entered) terraceActivity.update(time, delta);
  if (ready) centralMeetings.update(time, delta, { active: entrySession.entered, controllers,speakingId:npcVoice.snapshot.status==='playing'?npcVoice.snapshot.playing?.npcId:null,listening:npcConversation.snapshot.state==='recording' });
  if (ready) npcUsers.update(delta, { active: entrySession.entered, player: rig.position,speakingId:npcVoice.snapshot.status==='playing'?npcVoice.snapshot.playing?.npcId:null,listening:npcConversation.snapshot.state==='recording' });
  if (ready) whisper.update(delta, { active: entrySession.entered });
  const voiceContext=ready&&entrySession.entered&&!tutorial.active&&!document.hidden&&(document.hasFocus()||renderer.xr.isPresenting)?(whisper.voiceContext??centralMeetings.voiceContext):null;
  npcVoice.update(voiceContext,delta*1000);
  npcConversation.update(voiceContext,renderer.xr.isPresenting);
  playerEmbodiment.update(delta,{seat:terraceActivity.embodiment??centralMeetings.embodiment,bowProgress:whisper.bowProgress,active:ready&&entrySession.entered&&!document.hidden,controllers:controllerGrips});
  if (ready && entrySession.entered && !renderer.xr.isPresenting) {
    camera.getWorldPosition(head);
    tutorial.observe({ x: head.x, y: rig.position.y, z: head.z }, { suppressed: terraceActivity.suppressNotices || centralMeetings.suppressNotices || whisper.suppressNotices });
  }
  renderer.info.reset();
  playerEmbodiment.render(()=>studio.render());
});

if (import.meta.env.DEV) window.__spaceQA = { scene, camera, rig, renderer, studio, npcUsers };
