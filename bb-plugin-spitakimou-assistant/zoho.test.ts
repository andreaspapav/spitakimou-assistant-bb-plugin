import test from 'node:test';
import assert from 'node:assert/strict';
import {validEndpoint,validCallback,isReadTool,authorizationUrls,callbackProblem,ZohoConnection,verifiedAccountCount} from './zoho.ts';
import {mkdtemp,writeFile,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
test('Zoho only sends credentials to EU MCP servers',()=>{
  assert.equal(validEndpoint('https://assistant-123.zohomcp.eu/mcp/secret/message').hostname,'assistant-123.zohomcp.eu');
  for(const url of ['http://assistant.zohomcp.eu/mcp/x','https://assistant.zohomcp.eu.attacker.test/mcp/x','https://user:pass@assistant.zohomcp.eu/mcp/x','https://assistant.zohomcp.com/mcp/x'])assert.throws(()=>validEndpoint(url));
});
test('OAuth callback is browser-bound, state-bound and expires',()=>{
  const pending={state:'valid-state',browser:'valid-browser',expires:200};
  assert.equal(validCallback(pending,'valid-state','valid-browser',100),true);
  assert.equal(validCallback(pending,'valid-state','wrong-browser',100),false);
  assert.equal(validCallback(pending,'wrong-state','valid-browser',100),false);
  assert.equal(validCallback(pending,'valid-state','valid-browser',300),false);
  assert.equal(validCallback(undefined,'valid-state','valid-browser',100),false);
});
test('mail mutation tools are blocked even when remotely selected',()=>{
  for(const name of ['ZohoMail_getAccounts','ZohoMail_getFolders','ZohoMail_searchEmails','ZohoMail_getMessageContent','ZohoMail_list_accounts','ZohoMail_list_folders','ZohoMail_list_mails','ZohoMail_get_mail','ZohoMail_list_mail_attachments','ZohoMail_get_mail_attachment'])assert.equal(isReadTool(name),true,name);
  for(const name of ['ZohoMail_sendMail','ZohoMail_createDraft','ZohoMail_deleteMessage','ZohoMail_markMessage','ZohoMail_adminGetAccounts','execute','ZohoMail_reply_to_mail','unrelated_get_accounts'])assert.equal(isReadTool(name),false,name);
});
test('mailbox verification accepts Zoho MCP primaryAccount envelopes and API arrays',()=>{
  const body={status:'success',data:{status:{code:200},data:{primaryAccount:{accountId:'test-account',emailAddress:'private@example.test'}}}};
  assert.equal(verifiedAccountCount({structuredContent:body}),1);
  assert.equal(verifiedAccountCount({content:[{type:'text',text:JSON.stringify(body)}]}),1);
  assert.equal(verifiedAccountCount({structuredContent:{data:[{accountId:'test-account'}]}}),1);
  assert.equal(verifiedAccountCount({structuredContent:{data:{primaryAccount:{accountId:'one'},secondaryAccounts:[{accountId:'two'},{accountId:'one'}]}}}),2);
  for(const result of [{isError:true,structuredContent:body},{structuredContent:{...body,status:'error'}},{structuredContent:{data:{status:{code:401},data:{primaryAccount:{accountId:'one'}}}}},{structuredContent:{data:[{emailAddress:'no-id@example.test'}]}},{structuredContent:{data:[]}}])assert.throws(()=>verifiedAccountCount(result));
});
test('sign-in and callback always use the same public HTTPS origin',()=>{
  const urls=authorizationUrls('https://papas.getbb.app/');
  assert.equal(new URL(urls.start).origin,new URL(urls.callback).origin);
  assert.equal(urls.start,'https://papas.getbb.app/api/v1/plugins/spitakimou-assistant/http/zoho/start');
  for(const origin of ['http://localhost:38886','https://user:pass@example.com','https://example.com/path','https://example.com/?secret=value'])assert.throws(()=>authorizationUrls(origin));
});
test('callback failures identify the failed step without revealing credentials',()=>{
  const pending={state:'state',browser:'browser',expires:200};
  assert.equal(callbackProblem(pending,'state','','code',false,100),'missing_browser');
  assert.equal(callbackProblem(pending,'other','browser','code',false,100),'mismatch');
  assert.equal(callbackProblem(pending,'state','browser','',false,100),'missing_code');
  assert.equal(callbackProblem(pending,'state','browser','code',true,100),'cancelled');
  assert.equal(callbackProblem(pending,'state','browser','code',false,300),'expired');
});
test('OAuth consent roundtrip exchanges PKCE code, verifies mailbox and rejects replay',async()=>{
  const root=await mkdtemp(join(tmpdir(),'spitakimou-zoho-test-'));
  let challenge='',exchanged=false,accountRead=false;
  const endpoint='https://test.zohomcp.eu/mcp/test-key/message';
  const response=(body:unknown)=>Response.json(body);
  const mockFetch:typeof fetch=async(input,init)=>{
    const url=new URL(typeof input==='string'?input:input instanceof URL?input.href:input.url);
    if(url.pathname==='/.well-known/oauth-protected-resource')return response({resource:endpoint,authorization_servers:['https://mcp.zoho.eu']});
    if(url.pathname==='/.well-known/oauth-authorization-server')return response({issuer:'https://mcp.zoho.eu',authorization_endpoint:'https://mcp.zoho.eu/authorize',token_endpoint:'https://mcp.zoho.eu/token',registration_endpoint:'https://mcp.zoho.eu/register',response_types_supported:['code'],code_challenge_methods_supported:['S256'],token_endpoint_auth_methods_supported:['none']});
    if(url.pathname==='/register')return response({...JSON.parse(String(init?.body)),client_id:'test-client'});
    if(url.pathname==='/token'){
      const body=new URLSearchParams(String(init?.body));
      assert.equal(body.get('code'),'test-code');
      assert.equal(createHash('sha256').update(body.get('code_verifier')!).digest('base64url'),challenge);
      assert.equal(body.get('redirect_uri'),authorizationUrls('https://papas.getbb.app').callback);
      exchanged=true;return response({access_token:'test-token',token_type:'Bearer',refresh_token:'test-refresh',expires_in:3600});
    }
    if(url.href===endpoint){
      if(init?.method==='DELETE')return new Response(null,{status:200});
      if(init?.method==='GET')return new Response(null,{status:405});
      const request=JSON.parse(String(init?.body));
      assert.equal(new Headers(init?.headers).get('authorization'),'Bearer test-token');
      if(request.id===undefined)return new Response(null,{status:202});
      let result:unknown;
      if(request.method==='initialize')result={protocolVersion:'2025-03-26',capabilities:{tools:{}},serverInfo:{name:'test',version:'1'}};
      else if(request.method==='tools/list')result={tools:[{name:'ZohoMail_getAccounts',inputSchema:{type:'object'}}]};
      else if(request.method==='tools/call'){accountRead=true;result={content:[{type:'text',text:JSON.stringify({data:[{accountId:'private-test-account'}]})}]};}
      else throw new Error('Unexpected test MCP method');
      return response({jsonrpc:'2.0',id:request.id,result});
    }
    throw new Error('Unexpected test endpoint');
  };
  const connection=new ZohoConnection(async()=>root,async()=>'https://papas.getbb.app',()=>{},mockFetch);
  try{
    await writeFile(join(root,'.env.integrations'),'ZOHO_MAIL_MCP_URL='+endpoint+'\n');
    const start=await connection.begin(),url=new URL(start.url);
    challenge=url.searchParams.get('code_challenge')!;
    await assert.rejects(()=>connection.callback(url.searchParams.get('state')!,'','test-code'),{reason:'missing_browser'});
    const status=await connection.callback(url.searchParams.get('state')!,start.browser,'test-code');
    assert.equal(status.state,'connected');assert.equal(status.accountCount,1);assert.equal(exchanged,true);assert.equal(accountRead,true);
    const diagnostic=await readFile(join(root,'reports','zoho-callback-status.json'),'utf8');
    assert.equal(JSON.parse(diagnostic).reason,'completed');
    for(const secret of ['test-code','test-token','test-refresh','private-test-account',start.browser,url.searchParams.get('state')!])assert.equal(diagnostic.includes(secret),false);
    await assert.rejects(()=>connection.callback(url.searchParams.get('state')!,start.browser,'test-code'),{reason:'expired'});
  }finally{connection.dispose();await rm(root,{recursive:true,force:true});}
});
