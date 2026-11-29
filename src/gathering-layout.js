import { entranceConfig } from './entrance.js';
import { gatheringIsRaised } from './gathering-floor.js';

export const GATHERING_LAYOUT = Object.freeze({
  centralRadius: 12.5, tierDepth: 2.8, terraceOuter: 20.9,
  pathWidth: 4.6, outerRadius: 25.5, walkRadius: 24.7,
  floorY: 1.15, pathY: 3.85, stepCount: 9, screenHeight: 4.8,
  floorScale: 12.5 / 26.2,
});
export const GATHERING_ENTRY = entranceConfig(GATHERING_LAYOUT.outerRadius, GATHERING_LAYOUT.pathY);
// Match the reference composition with rigid translations and rotations.
// Keep all furniture dimensions, seats and the original split-level floor.
export const GATHERING_ZONES = [
  { id: 'tiered-forum', kind: 'forum', capacity: 10, x: -4.6, z: -4.85, radius: 3.4, rotationY: 10 * Math.PI / 180 },
  { id: 'grand-lounge', kind: 'sofa', capacity: 8, x: -5.3, z: 6.7, radius: 2.35, opening: Math.PI, rotationY: 135 * Math.PI / 180 },
  { id: 'reading-nook', kind: 'sofa', capacity: 4, x: -8.3, z: 1.2, radius: 1.75, faceCenter: true, rotationY: 95 * Math.PI / 180 },
  { id: 'round-meeting', kind: 'meeting', capacity: 6, x: 5.35, z: -6.75, radius: 2.75, rotationY: 20 * Math.PI / 180 },
  { id: 's-curve-meeting', kind: 'meeting', capacity: 10, x: 2, z: 0.1, radius: 3.05, sCurve: true, rotationY: 80 * Math.PI / 180 },
  { id: 'conversation-nook', kind: 'sofa', capacity: 6, x: 8.4, z: 3.1, radius: 1.85, table: true, faceCenter: true, rotationY: -55 * Math.PI / 180 },
];
export function gatheringFloorY(x, z) {
  return GATHERING_LAYOUT.floorY + (gatheringIsRaised(x, z) ? 0.28 : 0);
}
