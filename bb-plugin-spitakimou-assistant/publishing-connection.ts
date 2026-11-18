import {readFile,writeFile,mkdir,rename} from 'node:fs/promises';
import {join,dirname} from 'node:path';
import {randomBytes} from 'node:crypto';
import {auth, type OAuthClientProvider} from '@modelcontextprotocol/sdk/client/auth.js';
import {Client} from '@modelcontextprotocol/sdk/client/index.js';
import {StreamableHTTPClientTransport} from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import {validCallback,authorizationUrls} from './zoho.ts';

const endpoint=new URL('https://ai.metricool.com/mcp');
const metadata=new URL('https://ai.metricool.com/.well-known/oauth-protected-resource/mcp');
const scope='mcp:read mcp:write';
type Store={client?:any;tokens?:any;discovery?:any;verifier?:string;pending?:{state:string;browser:string;expires:number}};
async function save(path:string,value:unknown){
  await mkdir(dirname(path),{recursive:true,mode:0o700});
  const temporary=path+'.'+randomBytes(6).toString('hex')+'.tmp';
  await writeFile(temporary,JSON.stringify(value,null,2)+'\n',{mode:0o600});await rename(temporary,path);
}
function metricoolUrls(origin:string){
  const url=authorizationUrls(origin).start.replace(/\/zoho\/start$/, '/metricool-publishing');
  return {start:url+'/start',callback:url+'/callback'};
}
export class PublishingConnection{
  private controller=new AbortController();
  private busy=false;private mode:'read'|'publishing';
  private get scope(){return this.mode==='read'?'mcp:read':scope;}
  private root:()=>Promise<string>;private origin:()=>Promise<string>;private changed:()=>void;private fetchImpl:typeof fetch;
  constructor(root:()=>Promise<string>,origin:()=>Promise<string>,changed:()=>void,fetchImpl:typeof fetch=fetch,mode:'read'|'publishing'='publishing'){this.mode=mode;this.root=root;this.origin=origin;this.changed=changed;this.fetchImpl=fetchImpl;}
  dispose(){this.controller.abort();}
  private fetch:typeof fetch=async(input,init)=>{
    const url=new URL(typeof input==='string'?input:input instanceof URL?input.href:input.url);
    if(url.protocol!=='https:'||!['ai.metricool.com','app.metricool.com'].includes(url.hostname)||url.username||url.password||url.port)throw new Error('Unexpected Metricool host');
    return this.fetchImpl(input,{...init,redirect:'error',signal:AbortSignal.any([this.controller.signal,AbortSignal.timeout(20000),...(init?.signal?[init.signal]:[])])});
  };
  private async store(){const path=join(await this.root(),'private',this.mode==='read'?'metricool-oauth.json':'metricool-publishing-oauth.json');let value:Store={};
    try{value=JSON.parse(await readFile(path,'utf8'));}catch(error:any){if(error.code!=='ENOENT')throw error;}
    return {path,value};}
  private async provider(store:{path:string;value:Store}):Promise<OAuthClientProvider&{authorizationUrl?:string}>{
    const redirectUrl=metricoolUrls(await this.origin()).callback.replace(this.mode==='read'?'/metricool-publishing/':'/unused/',this.mode==='read'?'/metricool/':'/unused/'),persist=()=>save(store.path,store.value);
    const provider:OAuthClientProvider&{authorizationUrl?:string}={redirectUrl,
      clientMetadata:{client_name:'Spitakimou Assistant',redirect_uris:[redirectUrl],grant_types:['authorization_code','refresh_token'],response_types:['code'],token_endpoint_auth_method:'none',scope:this.scope},
      state:()=>{if(!store.value.pending)throw new Error('Browser authorization needed');return store.value.pending.state;},
      clientInformation:()=>store.value.client,saveClientInformation:async value=>{store.value.client=value;await persist();},
      tokens:()=>store.value.tokens,saveTokens:async value=>{store.value.tokens={...value,scope:value.scope??store.value.tokens?.scope??this.scope};await persist();},
      redirectToAuthorization:async url=>{if(url.origin!=='https://app.metricool.com'||url.pathname!=='/oauth/authorize')throw new Error('Unexpected authorization page');provider.authorizationUrl=url.href;},
      saveCodeVerifier:async value=>{store.value.verifier=value;await persist();},codeVerifier:()=>{if(!store.value.verifier)throw new Error('Authorization expired');return store.value.verifier;},
      discoveryState:()=>store.value.discovery,saveDiscoveryState:async value=>{store.value.discovery=value;await persist();},
      invalidateCredentials:async part=>{if(part==='all')store.value={};else if(part==='client')delete store.value.client;else if(part==='tokens')delete store.value.tokens;else if(part==='verifier')delete store.value.verifier;else if(part==='discovery')delete store.value.discovery;await persist();}};
    return provider;
  }
  async begin(){
    if(this.busy)throw new Error('Another authorization is in progress');this.busy=true;
    try{const store=await this.store(),browser=randomBytes(32).toString('hex');
      store.value.pending={state:randomBytes(32).toString('hex'),browser,expires:Date.now()+900000};await save(store.path,store.value);
      const provider=await this.provider(store);provider.tokens=()=>undefined;
      await auth(provider,{serverUrl:endpoint,scope:this.scope,resourceMetadataUrl:metadata,fetchFn:this.fetch});
      if(!provider.authorizationUrl)throw new Error('Metricool did not provide an authorization page');
      return {url:provider.authorizationUrl,browser};
    }finally{this.busy=false;}
  }
  async callback(state:string,browser:string,code:string,cancelled=false){
    if(this.busy)throw new Error('Another authorization is in progress');this.busy=true;
    try{const store=await this.store();if(cancelled||!code||!validCallback(store.value.pending,state,browser))throw new Error('Sign-in expired, was cancelled, or did not match this browser. Start again.');
      delete store.value.pending;await save(store.path,store.value);
      const provider=await this.provider(store);
      await auth(provider,{serverUrl:endpoint,authorizationCode:code,scope:this.scope,resourceMetadataUrl:metadata,fetchFn:this.fetch});
      delete store.value.verifier;await save(store.path,store.value);
    }finally{this.busy=false;}
    return this.check();
  }
  async check(){
    const store=await this.store();let state='authorization_required',message='Connect Metricool to begin verifying account access.';
    if(store.value.tokens){let client:Client|undefined;try{
      client=new Client({name:'Spitakimou Assistant',version:'0.1.0'});
      await client.connect(new StreamableHTTPClientTransport(endpoint,{authProvider:await this.provider(store),fetch:this.fetch}));
      const tools=[];let cursor:string|undefined;const seen=new Set<string>();
      do{const page=await client.listTools(cursor?{cursor}:{});tools.push(...page.tools);cursor=page.nextCursor;if(cursor){if(seen.has(cursor)||seen.size>=50)throw new Error('Tool discovery incomplete');seen.add(cursor);}}while(cursor);
      await save(join(await this.root(),'reports','metricool-publishing-tool-inventory.json'),{checkedAt:new Date().toISOString(),tools});
      state=store.value.tokens?.scope?.split(' ').includes('mcp:write')?'authorized':'write_required';message=state==='authorized'?'Publishing access connected.':'Reconnect publishing and grant mcp:read and mcp:write.';
    }catch{state='error';message='Metricool authorization or tool discovery failed. Retry the connection check.';}finally{await client?.close().catch(()=>{});}}
    const status={state,message,checkedAt:new Date().toISOString()};await save(join(await this.root(),'reports','metricool-publishing-status.json'),status);this.changed();return status;
  }
  async ready(){const store=await this.store();return !!store.value.tokens?.scope?.split(' ').includes('mcp:write');}
  async call(name:string,args:Record<string,unknown>){
    if(!['getBrandSettings','getScheduledPosts','getAnalyticsAvailableMetrics','getAnalyticsDataByMetrics','createScheduledPost'].includes(name))throw new Error('Metricool operation not allowed');
    const store=await this.store();if(!store.value.tokens)throw new Error('Connect Metricool publishing in the dashboard.');if(name==='createScheduledPost'&&(this.mode==='read'||!await this.ready()))throw new Error('Metricool mcp:write permission required.');
    const client=new Client({name:'Spitakimou Assistant',version:'0.1.0'});
    try{await client.connect(new StreamableHTTPClientTransport(endpoint,{authProvider:await this.provider(store),fetch:this.fetch}));
      const result=await client.callTool({name,arguments:args});return result;
    }finally{await client.close().catch(()=>{});}
  }
}

export {metricoolUrls as publishingConnectionUrls};
