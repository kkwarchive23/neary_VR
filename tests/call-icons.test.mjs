import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
test('통화 원본 SVG 세 개의 루트 치수와 파일을 보존한다',async()=>{
  const base=new URL('../public/ui/call/',import.meta.url),source=JSON.parse(await readFile(new URL('design-source.json',base)));
  assert.deepEqual(source.buttonSize,[120,104]);assert.deepEqual(source.iconSlot,[24,16,72,72]);assert.equal(source.assets.length,3);
  for(const asset of source.assets){
    const bytes=await readFile(new URL(asset.file,base));assert.ok(bytes.length>100);assert.equal(createHash('sha256').update(bytes).digest('hex'),asset.sha256);
    const root=bytes.toString().match(/<svg\b[^>]*>/)[0];assert.match(root,/width="[\d.]+"/);assert.match(root,/height="[\d.]+"/);
  }
});
