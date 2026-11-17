import {readFile,writeFile,mkdir,rename} from 'node:fs/promises';
import {join} from 'node:path';
import {parseEnv} from 'node:util';
import {randomBytes,timingSafeEqual,createHash} from 'node:crypto';
import {Client} from '@modelcontextprotocol/sdk/client/index.js';
import {StreamableHTTPClientTransport} from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import {auth, type OAuthClientProvider} from '@modelcontextprotocol/sdk/client/auth.js';

const SCOPE='zohomail.accounts.read zohomail.folders.read zohomail.messages.read ZohoMCP.tool.execute';
export type ZohoStatus={state:string;checkedAt:string;message:string;accountCount?:number;toolCount?:number};
type Store={endpointHash?:string;client?:any;tokens?:any;discovery?:any;verifier?:string;pending?:{state:string;browser:string;expires:number}};
export function authorizationUrls(value:string){
  const url=new URL(value);
  if(url.protocol!=='https:'||url.username||url.password||url.search||url.hash||url.pathname!=='/')throw new Error('Configure the public HTTPS BB origin.');
  const base=url.origin+'/api/v1/plugins/spitakimou-assistant/http/zoho';
  return {start:base+'/start',callback:base+'/callback'};
}
const callbackMessages={
  cancelled:'Zoho sign-in was cancelled. Start again from the dashboard when ready.',
  expired:'This sign-in has expired or was replaced by a newer attempt. Start again from the dashboard.',
  missing_browser:'The sign-in browser cookie is missing. Start again using the dashboard’s Connect Zoho Mail link and finish in that browser.',
  mismatch:'The sign-in does not match this browser’s latest request. Start again from the dashboard.',
  missing_code:'Zoho returned without an authorization code. Start again from the dashboard.',
  exchange_failed:'Zoho returned successfully, but the authorization exchange failed. The connection diagnostics have been saved for review.',
};
export class ZohoCallbackError extends Error{
  readonly reason:keyof typeof callbackMessages;
  constructor(reason:keyof typeof callbackMessages){super(callbackMessages[reason]);this.reason=reason;}
}
export function callbackProblem(pending:Store['pending'],state:string,browser:string,code:string,cancelled=false,now=Date.now()):keyof typeof callbackMessages|null{
  if(cancelled)return 'cancelled';
  if(!pending||pending.expires<now)return 'expired';
  if(!browser)return 'missing_browser';
  if(!validCallback(pending,state,browser,now))return 'mismatch';
  return code?null:'missing_code';
}
export function validEndpoint(value:string){
  const url=new URL(value);
  if(url.protocol!=='https:'||!(url.hostname==='mcp.zoho.eu'||/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.zohomcp\.eu$/.test(url.hostname))||url.username||url.password||url.hash||(url.port&&url.port!=='443'))throw new Error('Use the EU Zoho MCP URL from its Connect page.');
  return url;
}
export function validCallback(pending:Store['pending'],state:string,browser:string,now=Date.now()){
  if(!pending||pending.expires<now||!state||!browser)return false;
  const equal=(a:string,b:string)=>{const x=Buffer.from(a),y=Buffer.from(b);return x.length===y.length&&timingSafeEqual(x,y);};
  return equal(pending.state,state)&&equal(pending.browser,browser);
}
export function isReadTool(name:string){
  const normalized=name.toLowerCase().replace(/[^a-z]/g,'');
  return !/(send|create|delete|update|move|mark|set|add|remove|admin|forward|reply|draft|execute|modify)/.test(normalized)
    &&/^(zohomail)?(get|list|search|fetch)(all)?(mail)?(accounts?|folders?|messages?|emails?|threads?|mails?|attachments?)(content)?$/.test(normalized);
}
export function verifiedAccountCount(result:any):number{
  if(result?.isError)throw new Error('Mailbox read rejected');
  let response=result?.structuredContent;
  if(!response){
    const texts=(result?.content??[]).filter((x:any)=>x.type==='text');
    for(const text of texts){try{response=JSON.parse(text.text);break;}catch{/* Ignore non-JSON text. */}}
  }
  if(!response)throw new Error('Mailbox response could not be verified');
  if(typeof response.status==='string'&&response.status!=='success')throw new Error('Mailbox read rejected');
  // Zoho MCP wraps the Mail API response, whose data can group accounts by role.
  const envelope=response.data?.status?.code!==undefined&&response.data?.data!==undefined?response.data:response;
  const code=envelope.status?.code;
  if(code!==undefined&&Number(code)!==200)throw new Error('Mailbox read rejected');
  const data=Array.isArray(envelope)?envelope:envelope.data??envelope.accounts??envelope.result?.data;
  const isAccount=(account:any)=>account&&typeof account==='object'&&['string','number'].includes(typeof account.accountId)&&String(account.accountId).length>0;
  const accounts=Array.isArray(data)?data:[data?.primaryAccount,...(Array.isArray(data?.secondaryAccounts)?data.secondaryAccounts:[])];
  const ids=new Set(accounts.filter(isAccount).map((account:any)=>String(account.accountId)));
  if(!ids.size)throw new Error('No accessible mailbox accounts returned');
  return ids.size;
}
async function save(path:string,value:unknown){
  await mkdir(join(path,'..'),{recursive:true,mode:0o700});
  const temporary=path+'.'+randomBytes(6).toString('hex')+'.tmp';
  await writeFile(temporary,JSON.stringify(value,null,2)+'\n',{mode:0o600});await rename(temporary,path);
}
async function json(path:string):Promise<any>{try{return JSON.parse(await readFile(path,'utf8'));}catch{return {};}}
const safeFetch:typeof fetch=async(input,init)=>{
  const url=new URL(typeof input==='string'?input:input instanceof URL?input.href:input.url);
  const host=url.hostname;
  if(url.protocol!=='https:'||!(host==='mcp.zoho.eu'||host==='accounts.zoho.eu'||/^[a-z0-9-]+\.zohomcp\.eu$/.test(host)))throw new Error('Unrecognized Zoho authorization host');
  return fetch(input,{...init,redirect:'error',signal:AbortSignal.any([AbortSignal.timeout(20000),...(init?.signal?[init.signal]:[])])});
};
export class ZohoConnection{
  private active:Promise<ZohoStatus>|null=null;
  private controller=new AbortController();
  private root:()=>Promise<string>;
  private publicOrigin:()=>Promise<string>;
  private changed:()=>void;
  constructor(root:()=>Promise<string>,publicOrigin:()=>Promise<string>,changed:()=>void,fetchFn?:typeof fetch){this.root=root;this.publicOrigin=publicOrigin;this.changed=changed;if(fetchFn)this.fetch=fetchFn;}
  dispose(){this.controller.abort();}
  private fetch:typeof fetch=(input,init)=>safeFetch(input,{...init,signal:AbortSignal.any([this.controller.signal,...(init?.signal?[init.signal]:[])])});
  async endpoint(){const values=parseEnv(await readFile(join(await this.root(),'.env.integrations'),'utf8'));return validEndpoint(values.ZOHO_MAIL_MCP_URL??'');}
  private async store(){const root=await this.root(),endpointHash=createHash('sha256').update((await this.endpoint()).href).digest('hex');
    const saved=await json(join(root,'private','zoho-oauth.json')) as Store;
    return {path:join(root,'private','zoho-oauth.json'),value:saved.endpointHash===endpointHash?saved:{endpointHash}};}
  private async provider(store:{path:string;value:Store}):Promise<OAuthClientProvider&{authorizationUrl?:string}>{
    const origin=await this.publicOrigin();
    const redirectUrl=authorizationUrls(origin).callback;
    const persist=()=>save(store.path,store.value);
    const provider:OAuthClientProvider&{authorizationUrl?:string}={redirectUrl,
      clientMetadata:{client_name:'Spitakimou Assistant',redirect_uris:[redirectUrl],grant_types:['authorization_code','refresh_token'],response_types:['code'],token_endpoint_auth_method:'none',scope:SCOPE},
      state:()=>{if(!store.value.pending)throw new Error('Browser authorization needed');return store.value.pending.state;},
      clientInformation:()=>store.value.client,
      saveClientInformation:async value=>{store.value.client=value;await persist();},
      tokens:()=>store.value.tokens,
      saveTokens:async value=>{store.value.tokens=value;await persist();},
      redirectToAuthorization:async url=>{if(url.origin!=='https://mcp.zoho.eu'&&url.origin!=='https://accounts.zoho.eu')throw new Error('Unexpected authorization page');provider.authorizationUrl=url.href;},
      saveCodeVerifier:async value=>{store.value.verifier=value;await persist();},
      codeVerifier:()=>{if(!store.value.verifier)throw new Error('Authorization expired');return store.value.verifier;},
      discoveryState:()=>store.value.discovery,
      saveDiscoveryState:async value=>{store.value.discovery=value;await persist();},
      invalidateCredentials:async scope=>{if(scope==='all')store.value={endpointHash:store.value.endpointHash};else if(scope==='client')delete store.value.client;else if(scope==='tokens')delete store.value.tokens;else if(scope==='verifier')delete store.value.verifier;else if(scope==='discovery')delete store.value.discovery;await persist();},
    };return provider;
  }
  private async status(state:string,message:string,extra:Partial<ZohoStatus>={}){
    const status={state,checkedAt:new Date().toISOString(),message,...extra};
    if(this.controller.signal.aborted)return status;
    await save(join(await this.root(),'reports','zoho-status.json'),status);this.changed();return status;
  }
  async begin(){
    const endpoint=await this.endpoint(),store=await this.store();
    const browser=randomBytes(32).toString('hex');
    store.value.pending={state:randomBytes(32).toString('hex'),browser,expires:Date.now()+15*60000};
    await save(store.path,store.value);
    const provider=await this.provider(store);
    // Existing access stays intact until new consent succeeds.
    const oldTokens=provider.tokens;
    provider.tokens=()=>undefined;
    await auth(provider,{serverUrl:endpoint,scope:SCOPE,resourceMetadataUrl:new URL('/.well-known/oauth-protected-resource',endpoint),fetchFn:this.fetch});
    provider.tokens=oldTokens;
    if(!provider.authorizationUrl)throw new Error('Zoho did not provide an authorization page');
    await this.status('authorization_required','Finish Zoho sign-in and consent to verify mailbox access.');
    return {url:provider.authorizationUrl,browser};
  }
  async callback(state:string,browser:string,code:string,cancelled=false){
    const store=await this.store();
    // Diagnostics contain only flags and fixed categories, never callback values or provider errors.
    const diagnostic={checkedAt:new Date().toISOString(),statePresent:!!state,browserPresent:!!browser,codePresent:!!code,pendingPresent:!!store.value.pending};
    const record=(stage:string,reason:string)=>save(join(store.path,'..','..','reports','zoho-callback-status.json'),{...diagnostic,stage,reason});
    const problem=callbackProblem(store.value.pending,state,browser,code,cancelled);
    if(problem){await record('validation',problem);await this.status('authorization_required',callbackMessages[problem]);throw new ZohoCallbackError(problem);}
    // Consume once; PKCE verifier is retained only through the exchange.
    delete store.value.pending;await save(store.path,store.value);
    const endpoint=await this.endpoint(),provider=await this.provider(store);
    try{await auth(provider,{serverUrl:endpoint,authorizationCode:code,scope:SCOPE,resourceMetadataUrl:new URL('/.well-known/oauth-protected-resource',endpoint),fetchFn:this.fetch});}
    catch{await record('token_exchange','exchange_failed');await this.status('authorization_required',callbackMessages.exchange_failed);throw new ZohoCallbackError('exchange_failed');}
    delete store.value.verifier;await save(store.path,store.value);
    await record('token_exchange','completed');
    return this.check();
  }
  private async connect(){
    const endpoint=await this.endpoint(),store=await this.store();
    if(!store.value.tokens)throw Object.assign(new Error('Authorization needed'),{needsAuthorization:true});
    const client=new Client({name:'Spitakimou Assistant',version:'0.1.0'});
    const provider=await this.provider(store);
    const transport=new StreamableHTTPClientTransport(endpoint,{authProvider:provider,fetch:this.fetch});
    try{await client.connect(transport);return client;}catch(error){await transport.close();throw error;}
  }
  async check(){if(this.active)return this.active;this.active=this.checkNow();try{return await this.active;}finally{this.active=null;}}
  private async checkNow():Promise<ZohoStatus>{
    try{await this.endpoint();}catch{return this.status('not_configured','Add the complete EU Zoho MCP URL through BB’s secure form.');}
    const store=await this.store();if(!store.value.tokens)return this.status('authorization_required','URL saved. Click Connect Zoho Mail to sign in and grant access.');
    let client:Client|undefined;
    try{
      client=await this.connect();const tools=[];let cursor:string|undefined;const seen=new Set<string>();
      do{const page=await client.listTools(cursor?{cursor}:{});tools.push(...page.tools);cursor=page.nextCursor;if(cursor){if(seen.has(cursor)||seen.size>=50)throw new Error('Tool discovery incomplete');seen.add(cursor);}}while(cursor);
      await save(join(await this.root(),'reports','zoho-tool-inventory.json'),{status:'tool_discovery_succeeded',tools});
      const accountTool=tools.find(t=>isReadTool(t.name)&&/(get|list)(all)?(mail)?accounts/.test(t.name.toLowerCase().replace(/[^a-z]/g,'')));
      if(!accountTool)return this.status('needs_mail_tool','Zoho authorized, but a List/Get Accounts Mail tool is needed to verify mailbox access.',{toolCount:tools.length});
      const required=(accountTool.inputSchema.required??[]) as string[];
      if(required.length)return this.status('needs_mail_tool','The account-listing tool requires input. Review the selected Zoho Mail tools.',{toolCount:tools.length});
      const result=await client.callTool({name:accountTool.name,arguments:{}});
      // Keep mailbox identities in memory; persist only the verified count.
      const accountCount=verifiedAccountCount(result);
      return this.status('connected','EU mailbox access verified. The assistant can use the selected read tools.',{toolCount:tools.length,accountCount});
    }catch(error:any){
      const authError=error?.name==='UnauthorizedError'||error?.needsAuthorization===true||error?.code===401;
      return this.status(authError?'authorization_required':'error',authError?'Zoho authorization needs attention. Click Connect Zoho Mail again.':'Zoho mailbox verification failed. Check the selected Mail tools and their authorization, then retry.');
    }finally{await client?.close().catch(()=>{});}
  }
  async listTools(){return (await json(join(await this.root(),'reports','zoho-tool-inventory.json'))).tools??[];}
  async readTool(name:string,args:Record<string,unknown>){
    const tools=await this.listTools();
    if(!isReadTool(name)||!tools.some((x:any)=>x.name===name))throw new Error('Only verified Zoho Mail read tools can be called through this connection.');
    const client=await this.connect();try{return await client.callTool({name,arguments:args});}finally{await client.close();}
  }
}
