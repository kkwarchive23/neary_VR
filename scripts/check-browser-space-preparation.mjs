import assert from 'node:assert/strict';
import { connect } from './helpers/central-browser.mjs';
import { finishEntryPreview } from './helpers/entry-flow.mjs';
const url = process.argv[2] ?? 'http://127.0.0.1:4173/';
const { ws, send, evaluate, until, errors } = await connect();
const status = value => `import(performance.getEntriesByType('resource').find(e => e.name.includes('/src/space-preparation.js')).name).then(m => m.spacePreparationStatus() === '${value}')`;
const results = [];
try {
  await send('Page.navigate', { url });
  await until('Boolean(document.querySelector("[name=email]"))', '로그인 표시');
  await until(status('prepared'), '로그인 동안 공간·충돌 생성 완료', 60000);
  assert.equal(await evaluate('Boolean(window.spaceVR)'), false);
  assert.equal(await evaluate('document.querySelectorAll("canvas").length'), 0);
  assert.equal(await evaluate('document.querySelector("#entry-root").dataset.entryStep'), 'login');
  await finishEntryPreview(evaluate, { confirmLocation: false });
  assert.equal(await evaluate('Boolean(window.spaceVR?.entered)'), false, '공간 준비로 설정 단계를 건너뛰지 않음');
  await until('document.querySelector(".entry-map")?.dataset.status === "ready"', '동네 선택 준비');
  const start = performance.now();
  await evaluate('document.querySelector(".entry-card").requestSubmit()');
  await until('Boolean(window.spaceVR?.entered)', '준비된 공간 입장', 120000);
  await until('!document.getElementById("entry-root")', '입장 UI 종료');
  assert.equal(await evaluate('document.pointerLockElement'), null);
  assert.equal(await evaluate('window.spaceVR.terraceActivity.seats.length'), 37);
  const before = await evaluate('window.spaceVR.position');
  await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'w', code: 'KeyW' });
  await new Promise(resolve => setTimeout(resolve, 500));
  await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'w', code: 'KeyW' });
  const after = await evaluate('window.spaceVR.position');
  assert.notDeepEqual(after, before, '입장 직후 별도 클릭 없이 이동');
  results.push({ mode: 'prepared-during-login', entryMs: Math.round(performance.now() - start), before, after });
  await send('Page.navigate', { url: 'about:blank' });

  // A blocked worker must leave every form usable and use the original loader
  // only after confirmation; no setup fields get lost or skipped.
  const blocker = await send('Page.addScriptToEvaluateOnNewDocument', { source: 'window.Worker=class { constructor(){throw new Error("QA worker unavailable");} };' });
  await send('Page.navigate', { url });
  await until('Boolean(document.querySelector("[name=email]"))', '폴백 로그인');
  await until(status('fallback'), 'Worker 제한 감지');
  assert.equal(await evaluate('document.querySelectorAll("canvas").length'), 0);
  await finishEntryPreview(evaluate);
  await until('Boolean(window.spaceVR?.entered)', 'Worker 제한 시 기존 경로로 입장', 120000);
  results.push({ mode: 'worker-unavailable-fallback', ready: await evaluate('window.spaceVR.ready') });
  await send('Page.removeScriptToEvaluateOnNewDocument', { identifier: blocker.identifier });
  await send('Page.navigate', { url: 'about:blank' });
  const slow = await send('Page.addScriptToEvaluateOnNewDocument', { source: 'const NativeWorker=window.Worker;window.Worker=class extends NativeWorker { postMessage(data){setTimeout(()=>super.postMessage(data),15000);} };' });
  await send('Page.navigate', { url });
  await until('Boolean(document.querySelector("[name=email]"))', '느린 준비 로그인');
  await finishEntryPreview(evaluate);
  assert.equal(await evaluate('document.querySelector("#entry-root")?.dataset.entryStep'), 'connecting');
  assert.equal(await evaluate('Boolean(window.spaceVR?.entered)'), false);
  assert.ok(await evaluate('document.querySelector("#entry-root").textContent.includes("공간에 접속하고 있어요")'));
  await until('Boolean(window.spaceVR?.entered)', '느린 준비 완료 후 자동 입장', 120000);
  results.push({ mode: 'slow-background-preparation', ready: await evaluate('window.spaceVR.ready') });
  await send('Page.removeScriptToEvaluateOnNewDocument', { identifier: slow.identifier });
  assert.deepEqual(errors, []);
  console.log(JSON.stringify({ results, errors }, null, 2));
} finally { await send('Page.navigate', { url: 'about:blank' }); ws.close(); }
