import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {parseMetricoolTime,parsePosts,syncSocial} from './social.ts';

test('Metricool timestamps are UTC and invalid or unzoned values fail closed',()=>{
  assert.equal(parseMetricoolTime('20240117060024'),'2024-01-17T06:00:24.000Z');
  for(const value of ['20240230060024','2024-01-17T06:00:24',null])assert.throws(()=>parseMetricoolTime(value));
});
test('history parser rejects failures and non-Meta links',()=>{
  assert.throws(()=>parsePosts({isError:true}));
  assert.throws(()=>parsePosts({content:[{type:'text',text:'{}'}]}));
  assert.equal(parsePosts({content:[{type:'text',text:JSON.stringify({rows:[['20240117060024','post','https://evil.example/post']]})}]})[0].url,null);
});
test('failed sync preserves prior successful data and reports failure',async()=>{
  const root=await mkdtemp(join(tmpdir(),'social-test-'));
  try{const mock:any={readTool:async()=>{throw new Error('offline')}};const result=await syncSocial(mock,root,new Date('2026-11-18T00:00:00Z'));
    assert.equal(result.state,'failed');assert.equal(result.syncedAt,undefined);
    assert.equal(JSON.parse(await readFile(join(root,'reports/social-sync.json'),'utf8')).state,'failed');
  }finally{await rm(root,{recursive:true,force:true});}
});
