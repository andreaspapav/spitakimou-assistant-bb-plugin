import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,symlink,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {gaValue,monitorView,reportFilename,readReport,loadDashboard} from './data.ts';
import {experimental_scanPublicSdkOnly} from '@get-bb/plugin-sdk/testing';
import {fileURLToPath} from 'node:url';

test('plugin uses the public SDK and declared React runtime',()=>{
  const result=experimental_scanPublicSdkOnly(fileURLToPath(new URL('.',import.meta.url)),{allow:[/^cron-parser$/,/^@aws-sdk\/(client-s3|s3-request-presigner)$/,/^puppeteer-core$/,/^react$/,/^@modelcontextprotocol\/sdk\/client\/(index|auth|streamableHttp)\.js$/]});
  assert.deepEqual(result.violations,[]);
  assert.deepEqual(result.privateDependencies,[]);
});

test('missing metrics are not zero and zero observations stay zero',()=>{
  assert.equal(gaValue(undefined,'sessions'),null);
  assert.equal(gaValue({metricHeaders:[{name:'sessions'}]},'sessions'),null);
  assert.equal(gaValue({metricHeaders:[{name:'sessions'}],rows:[{metricValues:[{value:'0'}]}]},'sessions'),0);
});
test('old or unknown checks cannot claim current availability',()=>{
  const now=Date.parse('2026-11-17T20:00:00Z');
  assert.equal(monitorView(null,18,now).state,'unknown');
  assert.equal(monitorView({checked_at:'2026-11-15T00:00:00Z',issues:[]},18,now).state,'stale');
  assert.equal(monitorView({checked_at:'2026-11-17T19:00:00Z',issues:[]},18,now).state,'healthy');
});
test('report access rejects traversal, private files and symlinks',async()=>{
  for(const value of ['../../private/google-token','latest','.env.google','2026-11-14/../../private'])assert.throws(()=>reportFilename(value));
  const root=await mkdtemp(join(tmpdir(),'spitakimou-test-'));
  try{await mkdir(join(root,'reports'));await writeFile(join(root,'private-value'),'secret');await symlink(join(root,'private-value'),join(root,'reports','2026-11-14-seo.md'));
    await assert.rejects(()=>readReport(root,'2026-11-14'));
  }finally{await rm(root,{recursive:true,force:true});}
});
test('dashboard projects only safe fields and reports missing data honestly',async()=>{
  const root=await mkdtemp(join(tmpdir(),'spitakimou-test-'));
  try{await mkdir(join(root,'reports'));await writeFile(join(root,'config.json'),JSON.stringify({client_secret:'never-return-this',connections:{search_console:'verified_read_access'}}));
    const result=await loadDashboard(root);
    assert.equal(JSON.stringify(result).includes('never-return-this'),false);
    assert.equal(result.health.state,'unknown');assert.equal(result.metrics[0].current,null);
    assert.equal(result.connections.find(c=>c.id==='email')?.ready,false);
    assert.equal(result.reportStale,true);
  }finally{await rm(root,{recursive:true,force:true});}
});
test('Zoho is connected only after live read verification; auth errors replace green state',async()=>{
  const root=await mkdtemp(join(tmpdir(),'spitakimou-test-'));
  try{await mkdir(join(root,'reports'));await writeFile(join(root,'config.json'),'{}');
    const path=join(root,'reports','zoho-status.json');
    await writeFile(path,JSON.stringify({state:'authorization_required',message:'URL saved; finish consent.'}));
    assert.equal((await loadDashboard(root)).connections.find(c=>c.id==='email')?.ready,false);
    await writeFile(path,JSON.stringify({state:'connected',message:'Mailbox read verified.'}));
    assert.equal((await loadDashboard(root)).connections.find(c=>c.id==='email')?.ready,true);
    await writeFile(path,JSON.stringify({state:'error',message:'Read failed.'}));
    assert.equal((await loadDashboard(root)).connections.find(c=>c.id==='email')?.ready,false);
  }finally{await rm(root,{recursive:true,force:true});}
});
