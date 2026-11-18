import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,rm,stat} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {PublishingConnection,publishingConnectionUrls} from './publishing-connection.ts';

test('Metricool OAuth requests separate publishing scope, PKCE, browser-bound state, private storage and rejects replay',async()=>{
  const root=await mkdtemp(join(tmpdir(),'metricool-test-'));let challenge='',exchanges=0;
  const mock:typeof fetch=async(input,init)=>{
    const url=new URL(typeof input==='string'?input:input instanceof URL?input.href:input.url);
    if(url.pathname==='/.well-known/oauth-protected-resource/mcp')return Response.json({resource:'https://ai.metricool.com/mcp',authorization_servers:['https://ai.metricool.com']});
    if(url.pathname==='/.well-known/oauth-authorization-server')return Response.json({issuer:'https://ai.metricool.com',authorization_endpoint:'https://app.metricool.com/oauth/authorize',token_endpoint:'https://app.metricool.com/oauth/token',registration_endpoint:'https://app.metricool.com/oauth/register',response_types_supported:['code'],code_challenge_methods_supported:['S256'],token_endpoint_auth_methods_supported:['none']});
    if(url.pathname==='/oauth/register'){const body=JSON.parse(String(init?.body));assert.equal(body.scope,'mcp:read mcp:write');assert.deepEqual(body.redirect_uris,[publishingConnectionUrls('https://papas.getbb.app').callback]);return Response.json({...body,client_id:'client'});}
    if(url.pathname==='/oauth/token'){const body=new URLSearchParams(String(init?.body));assert.equal(createHash('sha256').update(body.get('code_verifier')!).digest('base64url'),challenge);exchanges++;return Response.json({access_token:'secret',token_type:'Bearer'});}
    if(url.pathname==='/mcp'){
      if(init?.method==='DELETE')return new Response(null,{status:200});
      if(init?.method==='GET')return new Response(null,{status:405});
      const request=JSON.parse(String(init?.body));if(request.id===undefined)return new Response(null,{status:202});
      const result=request.method==='initialize'?{protocolVersion:'2025-03-26',capabilities:{tools:{}},serverInfo:{name:'fixture',version:'1'}}:{tools:[]};
      return Response.json({jsonrpc:'2.0',id:request.id,result});
    }
    throw new Error('unexpected endpoint');
  };
  const connection=new PublishingConnection(async()=>root,async()=>'https://papas.getbb.app',()=>{},mock);
  try{const start=await connection.begin(),url=new URL(start.url);challenge=url.searchParams.get('code_challenge')!;
    assert.equal(url.searchParams.get('code_challenge_method'),'S256');assert.equal(url.searchParams.get('scope'),'mcp:read mcp:write');
    const state=url.searchParams.get('state')!;
    await assert.rejects(()=>connection.callback(state,'wrong','code'));
    assert.equal(exchanges,0);
    assert.equal((await connection.callback(state,start.browser,'code')).state,'authorized');
    await assert.rejects(()=>connection.callback(state,start.browser,'code'));assert.equal(exchanges,1);
    assert.equal((await stat(join(root,'private','metricool-publishing-oauth.json'))).mode&0o777,0o600);
    assert.equal((await readFile(join(root,'reports','metricool-publishing-status.json'),'utf8')).includes('secret'),false);
  }finally{connection.dispose();await rm(root,{recursive:true,force:true});}
});
