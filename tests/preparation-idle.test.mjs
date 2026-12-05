import {test} from 'node:test';
import assert from 'node:assert/strict';
import {runPreparationTask} from '../src/preparation-idle.js';
import {preloadSpaceAssets} from '../src/space-preparation.js';

test('초기화 작업은 순서대로 실행하며 실패한 작업이 다음 준비를 막지 않는다',async()=>{
  const order=[];let release;const gate=new Promise(resolve=>{release=resolve;});
  const a=runPreparationTask(async()=>{order.push('a');await gate;order.push('a-done');return 1;});
  const b=runPreparationTask(()=>{order.push('b');return 2;});
  await new Promise(resolve=>setImmediate(resolve));assert.deepEqual(order,['a']);release();
  assert.deepEqual(await Promise.all([a,b]),[1,2]);assert.deepEqual(order,['a','a-done','b']);
  await assert.rejects(runPreparationTask(()=>{throw Error('prepare failed');}),/prepare failed/);
  assert.equal(await runPreparationTask(()=>3),3);
});

test('자산 준비는 세 요청까지만 병렬 처리하고 중복 요청·일부 실패에서도 모두 정리된다',async()=>{
  const original=globalThis.fetch,requests=[],waiting=[];let active=0,max=0;
  globalThis.fetch=(url,options)=>new Promise((resolve,reject)=>{
    active++;max=Math.max(max,active);requests.push([url,options.priority]);
    waiting.push(()=>{active--;if(url.includes('space.glb'))reject(Error('retry via normal loader'));else resolve({arrayBuffer:async()=>new ArrayBuffer(0)});});
  });
  try{
    const a=preloadSpaceAssets('/startup-test/'),b=preloadSpaceAssets('/startup-test/');
    assert.equal(requests.length,3);
    while(requests.length<6||waiting.length){waiting.splice(0).forEach(finish=>finish());await new Promise(resolve=>setImmediate(resolve));}
    await Promise.all([a,b]);assert.equal(max,3);assert.equal(requests.length,6);
    assert.equal(new Set(requests.map(([url])=>url)).size,6);assert.ok(requests.every(([,priority])=>priority==='low'));
  }finally{globalThis.fetch=original;}
});
