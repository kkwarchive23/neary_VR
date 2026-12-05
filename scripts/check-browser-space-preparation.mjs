import assert from 'node:assert/strict';
import { connect } from './helpers/central-browser.mjs';
import { finishEntryPreview } from './helpers/entry-flow.mjs';
const url = process.argv[2] ?? 'http://127.0.0.1:4173/';
const host=await connect(),{targetId}=await host.send('Target.createTarget',{url:'about:blank'}),browser=await connect(targetId);
const { ws, send, evaluate, until, errors } = browser;
const status = value => `import(performance.getEntriesByType('resource').find(e => e.name.includes('/src/space-preparation.js')).name).then(m => m.spacePreparationStatus() === '${value}')`;
const results = [];
try {
  await send('Page.navigate', { url });
  await until('Boolean(document.querySelector("[name=email]"))', '로그인 표시');
  const backdrop=await evaluate('getComputedStyle(document.querySelector(".entry-backdrop")).backgroundImage');
  await evaluate(`window.__inputPaints=[];document.querySelector('[name=password]').addEventListener('input',()=>{const start=performance.now();requestAnimationFrame(()=>window.__inputPaints.push(performance.now()-start));});document.querySelector('[name=password]').focus();true`);
  for(const text of 'background-preparation-input'){
    await send('Input.insertText',{text});await new Promise(resolve=>setTimeout(resolve,30));
  }
  await until(status('prepared'), '로그인 동안 공간·충돌 생성 완료', 60000);
  for(let burst=0;burst<4;burst++){
    for(const text of 'typing'){await send('Input.insertText',{text});await new Promise(resolve=>setTimeout(resolve,30));}
    await new Promise(resolve=>setTimeout(resolve,240));
  }
  await until('window.spaceVR?.ready','로그인 동안 NPC·GPU까지 준비 완료',60000);
  const samples=await evaluate('window.__inputPaints.slice().sort((a,b)=>a-b)'),p95=samples[Math.floor(samples.length*.95)];
  assert.ok(samples.length>=20);assert.ok(p95<150,`입력 페인트 p95 ${p95}ms`);
  assert.equal(await evaluate('Boolean(window.spaceVR.entered)'), false);
  assert.equal(await evaluate('document.body.querySelector(":scope>canvas").inert'), true);
  assert.equal(await evaluate('getComputedStyle(document.body.querySelector(":scope>canvas")).visibility'), 'hidden');
  assert.equal(await evaluate('getComputedStyle(document.querySelector(".entry-backdrop")).backgroundImage'),backdrop);
  assert.equal(await evaluate('spaceVR.npcVoice.started'),0,'입장 전 NPC 발화 없음');
  const frame=await evaluate('__spaceQA.renderer.info.render.frame');await new Promise(resolve=>setTimeout(resolve,400));
  assert.equal(await evaluate('__spaceQA.renderer.info.render.frame'),frame,'준비 후 로그인 뒤에서 계속 렌더링하지 않음');
  assert.equal(await evaluate('document.querySelector("#entry-root").dataset.entryStep'), 'login');
  await finishEntryPreview(evaluate, { confirmLocation: false });
  assert.equal(await evaluate('Boolean(window.spaceVR?.entered)'), false, '공간 준비로 설정 단계를 건너뛰지 않음');
  await until('document.querySelector(".entry-map")?.dataset.status === "ready"', '동네 선택 준비');
  const start = performance.now();
  await evaluate('document.querySelector(".entry-card").requestSubmit()');
  await until('Boolean(window.spaceVR?.entered)', '준비된 공간 입장', 120000);
  const confirmMs=Math.round(performance.now()-start);
  await until('!document.getElementById("entry-root")', '입장 UI 종료');
  const entryMs=Math.round(performance.now()-start);assert.ok(entryMs<1000,`미리 준비한 뒤 확정 ${entryMs}ms`);
  assert.equal(await evaluate('document.pointerLockElement'), null);
  assert.equal(await evaluate('window.spaceVR.terraceActivity.seats.length'), 37);
  const before = await evaluate('window.spaceVR.position');
  await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'w', code: 'KeyW' });
  await new Promise(resolve => setTimeout(resolve, 500));
  await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'w', code: 'KeyW' });
  const after = await evaluate('window.spaceVR.position');
  assert.notDeepEqual(after, before, '입장 직후 별도 클릭 없이 이동');
  results.push({ mode: 'fully-prepared-during-login', confirmMs,entryMs, inputPaintP95:p95,inputPaintMax:Math.max(...samples),before,after });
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
  await send('Page.navigate',{url:'about:blank'});
  await send('Network.enable');await send('Network.setBlockedURLs',{urls:['*models/space.glb*']});
  await send('Page.navigate',{url});await until('document.documentElement.dataset.scene==="error"','배경 준비 오류');
  assert.equal(await evaluate('document.querySelector("#entry-root").dataset.entryStep'),'login');
  assert.equal(await evaluate('document.querySelector(".entry-feedback").textContent'),'','배경 오류가 입력 화면을 바꾸지 않음');
  await finishEntryPreview(evaluate,{stopAtNickname:true});
  assert.equal(await evaluate('document.querySelector(".entry-feedback").textContent'),'');
  await evaluate('document.querySelector(".entry-card").requestSubmit();true');
  await until('document.querySelector(".entry-map")?.dataset.status==="ready"','오류 후 동네 확인');
  await evaluate('document.querySelector(".entry-card").requestSubmit();true');
  await until('Boolean(document.querySelector("[data-action=retry-space]"))','입력 완료 후 기존 재시도 안내');
  assert.equal(await evaluate('document.querySelector(".entry-card").dataset.step'),'connecting');
  assert.equal(await evaluate('Boolean(window.spaceVR?.entered)'),false);
  assert.ok(errors.every(e=>e.includes('공간 모델을 불러오지 못했습니다.')));errors.length=0;
  await send('Network.setBlockedURLs',{urls:[]});results.push({mode:'background-error-after-setup',retry:true});
  assert.deepEqual(errors, []);
  console.log(JSON.stringify({ results, errors }, null, 2));
} finally { await send('Page.navigate', { url: 'about:blank' }).catch(()=>{});await host.send('Target.closeTarget',{targetId}).catch(()=>{});ws.close();host.ws.close(); }
