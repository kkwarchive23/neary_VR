import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
const catalog=JSON.parse(await readFile(new URL('../public/audio/npcs/catalog.json',import.meta.url)));
test('published Korean voice bank has two distinct synthetic candidates for all ten target gender/age combinations',()=>{
 assert.equal(catalog.language,'ko');assert.equal(catalog.privateSpeechMode,'normal-conversation');assert.equal(catalog.voices.length,20);assert.equal(new Set(catalog.voices.map(v=>v.id)).size,20);
 for(const gender of ['male','female'])for(const age of [20,30,40,50,60])assert.equal(catalog.voices.filter(v=>v.gender===gender&&v.ageGroup===age).length,2);
 const normals=Object.entries(catalog.lines).filter(([,l])=>l.mode==='normal').map(([id])=>id);
 for(const voice of catalog.voices){assert.equal(voice.ageVerified,false);for(const line of normals)assert.ok(voice.clips[line]);assert.equal(voice.privateConversationSupported,true);assert.ok(voice.clips['whisper-hello']);assert.ok(voice.clips['whisper-chat']);}
 assert.equal(catalog.models.design.license,'Apache-2.0');assert.equal(catalog.models.base.license,'Apache-2.0');
 for(const model of Object.values(catalog.models))assert.match(model.revision,/^[a-f0-9]{40}$/);
});
test('all deployed audio files are real small MP4/AAC assets matching their transcript catalogue and source hashes',async()=>{
 let bytes=0,privateLines=0;const normalHashes=new Set();
 for(const voice of catalog.voices)for(const [line,clip]of Object.entries(voice.clips)){
  assert.ok(catalog.lines[line]);assert.match(clip.file,/^audio\/npcs\/[a-z0-9-]+\/[a-z0-9-]+\.m4a$/);const data=await readFile(new URL('../public/'+clip.file,import.meta.url));assert.equal(data.subarray(4,8).toString(),'ftyp');assert.equal(data.length,clip.bytes);assert.equal(createHash('sha256').update(data).digest('hex'),clip.sha256);assert.ok(data.length>1000&&data.length<150000);assert.ok(clip.duration>.3&&clip.duration<12);bytes+=data.length;
  assert.equal(catalog.lines[line].mode,'normal','private conversations use normal speech too');if(line.startsWith('whisper-'))privateLines++;
  if(line==='cards-hello')normalHashes.add(clip.sha256);
 }
 assert.equal(normalHashes.size,20,'the twenty entries contain different generated audio');assert.equal(privateLines,40);assert.ok(bytes<8_000_000,'no multi-gigabyte runtime model bank');
});
