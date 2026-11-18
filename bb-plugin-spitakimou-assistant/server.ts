import { defineRpcContract, type BbPluginApi } from '@get-bb/plugin-sdk';
import { z } from 'zod';
import {projectAgentConfiguration} from './agent-scope';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { DEFAULT_ROOT, loadDashboard, readReport } from './data';
import {ZohoConnection,ZohoCallbackError,authorizationUrls} from './zoho';
import {ContentStore} from './content-store';
import {renderDraft} from './content-render';
import {draftSchema,draftInputSchema,assetSchema,uuid} from './content-schema';
import {stat} from 'node:fs/promises';
import {join} from 'node:path';
import {setTimeout as sleep} from 'node:timers/promises';
const str=z.string().nullable();
const monitor=z.object({checkedAt:str,state:z.string(),issues:z.array(z.string()),pages:z.array(z.object({url:z.string(),status:z.number().nullable(),seconds:z.number().nullable()}))});
const dashboardSchema=z.object({zohoStartUrl:z.string().url(),updatedAt:z.string(),generatedAt:str,reportStale:z.boolean(),startDate:str,endDate:str,previousStartDate:str,previousEndDate:str,
  metrics:z.array(z.object({id:z.string(),label:z.string(),unit:z.string(),current:z.number().nullable(),previous:z.number().nullable()})),
  reports:z.array(z.object({id:z.string(),title:z.string(),generatedAt:str,startDate:str,endDate:z.string(),read:z.boolean()})),
  health:monitor,audit:monitor,alerts:z.array(z.object({id:z.string(),title:z.string(),detail:z.string(),time:str})),
  connections:z.array(z.object({id:z.string(),name:z.string(),ready:z.boolean(),detail:z.string(),next:z.string(),statusLabel:z.string().optional()})),warnings:z.array(z.string()),
  schedules:z.array(z.object({id:z.string(),name:z.string(),enabled:z.boolean(),cron:z.string(),timezone:z.string(),nextRunAt:z.number().nullable(),lastRunStatus:str}))});
export const rpcContract=defineRpcContract({
  content_list:{input:z.null(),output:z.object({drafts:z.array(draftSchema),errors:z.array(z.string())})},
  content_get:{input:z.object({id:uuid}).strict(),output:draftSchema},
  content_save:{input:z.object({id:uuid.optional(),revision:z.number().int().positive().optional(),input:draftInputSchema}).strict(),output:draftSchema},
  content_render:{input:z.object({id:uuid,revision:z.number().int().positive()}).strict(),output:draftSchema},
  content_assets:{input:z.null(),output:z.array(assetSchema)},
  dashboard:{input:z.null(),output:dashboardSchema},
  report:{input:z.object({id:z.string().regex(/^\d{4}-\d{2}-\d{2}$/)}).strict(),output:z.object({id:z.string(),markdown:z.string()})},
  mark_read:{input:z.object({id:z.string().regex(/^\d{4}-\d{2}-\d{2}$/)}).strict(),output:z.object({ok:z.boolean()})},
  zoho_check:{input:z.null(),output:z.object({state:z.string(),checkedAt:z.string(),message:z.string(),accountCount:z.number().optional(),toolCount:z.number().optional()})}});
export type Dashboard=z.infer<typeof dashboardSchema>;
export default async function plugin(bb:BbPluginApi){
  bb.agents.configure(projectAgentConfiguration);
  const settings=bb.settings.define({businessOpsRoot:{type:'string',label:'Assistant data directory',default:DEFAULT_ROOT},publicOrigin:{type:'string',label:'Public BB origin for Zoho sign-in',default:'https://papas.getbb.app'}});
  const zoho=new ZohoConnection(async()=>(await settings.get()).businessOpsRoot,async()=>(await settings.get()).publicOrigin,()=>bb.realtime.publish('changed',{}));
  bb.onDispose(()=>zoho.dispose());
  const run=promisify(execFile);
  async function schedules(){try{
    const {stdout}=await run(process.env.BB_CLI||'bb',['automation','list','--project','proj_personal','--json'],{timeout:10000,maxBuffer:200000});
    return JSON.parse(stdout).filter((x:any)=>x.name.startsWith('Spitakimou')).map((x:any)=>({id:x.id,name:x.name,enabled:x.enabled,cron:x.trigger.cron,timezone:x.trigger.timezone,nextRunAt:x.nextRunAt??null,lastRunStatus:x.lastRunStatus??null}));
  }catch{return null;}}
  async function dashboard():Promise<Dashboard>{
    const {businessOpsRoot,publicOrigin}=await settings.get();
    const [data,read,scheduleRows]=await Promise.all([loadDashboard(businessOpsRoot),bb.storage.kv.get<string[]>('readReports'),schedules()]);
    return {...data,zohoStartUrl:authorizationUrls(publicOrigin).start,reports:data.reports.map(r=>({...r,read:(read??[]).includes(r.id)})),schedules:scheduleRows??[],warnings:[...data.warnings,...(scheduleRows===null?['Schedules could not be checked.']:[])]};
  }
  const content=async()=>new ContentStore((await settings.get()).businessOpsRoot);
  bb.rpc.register(rpcContract,{
    content_list:async()=> (await content()).list(),
    content_get:async({id})=> (await content()).get(id),
    content_assets:async()=> (await content()).assets(),
    content_save:async({id,revision,input})=>{const result=await (await content()).save(input,id,revision);bb.realtime.publish('content-changed',{});return result;},
    content_render:async({id,revision})=>{const result=await renderDraft(await content(),id,revision);bb.realtime.publish('content-changed',{});return result;},
    dashboard,zoho_check:()=>zoho.check(),report:async({id})=>({id,markdown:await readReport((await settings.get()).businessOpsRoot,id)}),
    mark_read:async({id})=>{await readReport((await settings.get()).businessOpsRoot,id);const read=await bb.storage.kv.get<string[]>('readReports')??[];
      await bb.storage.kv.set('readReports',[id,...read.filter(x=>x!==id)].slice(0,90));bb.realtime.publish('changed',{});return {ok:true};}});
  bb.cli.register({name:'spitakimou-assistant',summary:'Read the Spitakimou dashboard and saved SEO reports',commands:[
    {name:'content',summary:'List, inspect, save or render content drafts',usage:'bb spitakimou-assistant content list|get ID|save --input-json JSON|render ID --revision N'},
    {name:'status',summary:'Dashboard data',usage:'bb spitakimou-assistant status [--json]'},
    {name:'report',summary:'Read a saved report',usage:'bb spitakimou-assistant report YYYY-MM-DD [--json]'},
    {name:'zoho',summary:'Verify mailbox access or list selected tools',usage:'bb spitakimou-assistant zoho check|tools --json'}],
    async run(argv){const args=argv.filter(x=>x!=='--json');
      if(args[0]==='content'){const store=await content();let value;
        if(args[1]==='list')value=await store.list();
        else if(args[1]==='get')value=await store.get(args[2]);
        else if(args[1]==='save'){const at=args.indexOf('--input-json');if(at<0||!args[at+1]||args[at+1].length>30000)throw new Error('Supply bounded --input-json with {input, id?, revision?}');const payload=JSON.parse(args[at+1]);value=await store.save(payload.input,payload.id,payload.revision);}
        else if(args[1]==='render'){const at=args.indexOf('--revision');if(at<0)throw new Error('Supply --revision N from content get');value=await renderDraft(store,args[2],Number(args[at+1]));}
        else throw new Error('Use content list|get|save|render');
        bb.realtime.publish('content-changed',{});return {exitCode:0,stdout:JSON.stringify(value)};
      }if(args[0]==='status')return {exitCode:0,stdout:JSON.stringify(await dashboard())};
      if(args[0]==='zoho'&&args[1]==='check')return {exitCode:0,stdout:JSON.stringify(await zoho.check())};
      if(args[0]==='zoho'&&args[1]==='tools')return {exitCode:0,stdout:JSON.stringify(await zoho.listTools())};
      if(args[0]==='report'&&args[1]){const markdown=await readReport((await settings.get()).businessOpsRoot,args[1]);return {exitCode:0,stdout:argv.includes('--json')?JSON.stringify({id:args[1],markdown}):markdown};}
      return {exitCode:0,stdout:'bb spitakimou-assistant status [--json]\nbb spitakimou-assistant report YYYY-MM-DD [--json]'};}});
  bb.agents.registerTool({name:'spitakimou_mail_read',description:'Use Spitakimou’s verified EU Zoho Mail connection. Check status, list tool schemas, or call a selected read-only Mail tool. Sending, deleting and changing mail are blocked.',
    parameters:z.object({operation:z.enum(['status','tools','read']),tool:z.string().optional(),arguments:z.record(z.string(),z.unknown()).optional()}),
    async execute(input){try{
      if(input.operation==='status')return JSON.stringify(await zoho.check());
      if(input.operation==='tools')return JSON.stringify(await zoho.listTools());
      if(!input.tool)throw new Error('Choose a Mail read tool first.');
      return JSON.stringify(await zoho.readTool(input.tool,input.arguments??{}));
    }catch{return {content:[{type:'text',text:'Zoho Mail could not complete this read. Check the connection in the Spitakimou dashboard.'}],isError:true};}}});
  bb.http.route('GET','/content/preview',async c=>{
    c.header('Cache-Control','private, no-store');c.header('X-Content-Type-Options','nosniff');
    try{const bytes=await (await content()).preview(c.req.query('id')??'',c.req.query('renderId')??'',Number(c.req.query('index')??'invalid'));c.header('Content-Type','image/png');return c.body(new Uint8Array(bytes));}catch{return c.text('Preview unavailable. Regenerate this draft.',404);}
  });
  bb.http.route('GET','/zoho/start',async c=>{
    c.header('Cache-Control','no-store');c.header('Referrer-Policy','no-referrer');
    try{const result=await zoho.begin();c.header('Set-Cookie',`spitakimou_zoho_browser=${result.browser}; Path=/api/v1/plugins/spitakimou-assistant/http/zoho; HttpOnly; Secure; SameSite=Lax; Max-Age=900`);return c.redirect(result.url,303);}
    catch{return c.html('<h1>Zoho sign-in could not start</h1><p>Your saved URL is retained. Return to the dashboard and retry.</p><a href="/plugins/spitakimou-assistant/dashboard/connections">Return to Spitakimou</a>',502);}
  });
  bb.http.route('GET','/zoho/callback',async c=>{
    c.header('Cache-Control','no-store');c.header('Referrer-Policy','no-referrer');
    const cookie=(c.req.header('cookie')??'').split(';').map(x=>x.trim()).find(x=>x.startsWith('spitakimou_zoho_browser='))?.split('=')[1]??'';
    c.header('Set-Cookie','spitakimou_zoho_browser=; Path=/api/v1/plugins/spitakimou-assistant/http/zoho; HttpOnly; Secure; SameSite=Lax; Max-Age=0');
    try{const result=await zoho.callback(c.req.query('state')??'',cookie,c.req.query('code')??'',!!c.req.query('error'));
      const title=result.state==='connected'?'Zoho Mail connected':'Zoho authorization saved';
      return c.html(`<meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title><h1>${title}</h1><p>${result.message}</p><a href="/plugins/spitakimou-assistant/dashboard/connections">Return to Spitakimou dashboard</a>`);}
    catch(error){const message=error instanceof ZohoCallbackError?error.message:'The connection could not be completed. Return to the dashboard to check its status.';
      return c.html(`<meta name="viewport" content="width=device-width,initial-scale=1"><h1>Zoho authorization was not completed</h1><p>${message}</p><a href="/plugins/spitakimou-assistant/dashboard/connections">Return to Spitakimou dashboard</a>`,400);}
  });
  bb.background.service('zoho-credential-watch',{async start(signal){let stamp=-1;
    while(!signal.aborted){try{const root=(await settings.get()).businessOpsRoot;const current=(await stat(join(root,'.env.integrations'))).mtimeMs;
      if(current!==stamp){stamp=current;await zoho.check();}
    }catch{/* No URL yet; dashboard retains its pending state. */}
      try{await sleep(15000,undefined,{signal});}catch{return;}
    }
  }});
}
