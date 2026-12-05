// Importing this tiny coordinator never starts WebGL or imports Three on the UI
// thread. Heavy procedural geometry and both collision trees run in a worker.
let preparation;
let worker;
let status = 'idle';
const preloads = new Map();
export function startSpacePreparation() {
  if (preparation) return preparation;
  status = 'preparing';
  preparation = new Promise(resolve => {
    function finish(payload) {
      clearTimeout(timeout); window.removeEventListener('pagehide', abort); worker?.terminate(); worker = null;
      status = payload ? 'prepared' : 'fallback'; resolve(payload);
    }
    const abort = () => finish(null);
    const timeout = setTimeout(abort, 120000);
    window.addEventListener('pagehide', abort, { once: true });
    try {
      worker = new Worker(new URL('./space-preparation.worker.js', import.meta.url), { type: 'module' });
      worker.onmessage = ({ data }) => finish(data.payload ?? null);
      worker.onerror = event => { event.preventDefault(); finish(null); };
      worker.postMessage({ type: 'prepare' });
    } catch { finish(null); }
  });
  return preparation;
}
export function spacePreparationStatus() { return status; }
// Use the normal HTTP cache: no credentials, identity fields or location leave
// the forms, and failed prefetches are retried by the normal scene loader.
export async function preloadSpaceAssets(base) {
  if (preloads.has(base)) return preloads.get(base);
  const files = ['models/space.glb', ...['롤리', '마이', '시론', '뮤티'].map(name => `models/npcs/${encodeURIComponent(name)}.glb`), 'textures/wood-table-001-diffuse-2k.jpg'];
  const pending = [...files];
  const task = Promise.all(Array.from({ length: 3 }, async () => {
    while (pending.length) {
      const file = pending.shift();
      try { const response = await fetch(`${base}${file}`, { priority: 'low' }); await response.arrayBuffer(); } catch { /* normal loader owns error UI */ }
    }
  }));
  preloads.set(base, task);return task;
}
