import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
test('local NPC service validates origins, voices, turn serialization and cancellation',()=>{
 const result=spawnSync('python3',['tools/npc-conversation/test_service.py'],{encoding:'utf8'});
 assert.equal(result.status,0,result.stderr||result.error?.message);
});
