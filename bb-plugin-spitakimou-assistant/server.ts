import { defineRpcContract, type BbPluginApi } from '@get-bb/plugin-sdk';
import { z } from 'zod';
import {projectAgentConfiguration} from './agent-scope';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { DEFAULT_ROOT, loadDashboard, loadRankings, readReport } from './data';
import {ZohoConnection,ZohoCallbackError,authorizationUrls} from './zoho';
import {MetricoolConnection,metricoolUrls} from './metricool';
import {syncSocial} from './social';
import {Publisher,type StoredJob} from './publishing';
import {TigrisDelivery} from './publishing-media';
import {MediaSetup,mediaSettingDescriptors} from './media-settings';
import {mediaStatusSchema} from './media-contract';
import {PublishingConnection,publishingConnectionUrls} from './publishing-connection';
import {MetricoolPublisher} from './publishing-provider';
import {intentSchema,reviewSchema,platformSchema,jobStates} from './publishing-schema';
import {assertOwnerBrowser,issueReviewToken,consumeReviewToken} from './owner-review';
import {ContentStore} from './content-store';
import {renderDraft} from './content-render';
import {draftSchema,draftInputSchema,assetSchema,uuid} from './content-schema';
import {join} from 'node:path';
import {GrowthService,growthStatusSchema} from './growth-service';
import {generationConfigSchema} from './growth-contract';
import {performanceReview} from './growth-performance';
import {rankingsSchema,runTracker,captureUrls,newSecret,secretMatches,bookmarklet,capturePage,bookmarkletPage,TrackerError} from './rankings';
const str=z.string().nullable();
const monitor=z.object({checkedAt:str,state:z.string(),issues:z.array(z.string()),pages:z.array(z.object({url:z.string(),status:z.number().nullable(),seconds:z.number().nullable()}))});
const post=z.object({at:z.string(),text:z.string(),url:str});
const social=z.object({state:z.string(),attemptedAt:z.string(),syncedAt:z.string().optional(),error:str,queueEnd:z.string().optional(),queueState:z.string().optional(),platforms:z.object({instagram:z.object({name:z.string(),recent:z.array(post)}),facebook:z.object({name:z.string(),recent:z.array(post)})}).optional()}).nullable();
const dashboardSchema=z.object({social,zohoStartUrl:z.string().url(),metricoolStartUrl:z.string().url(),updatedAt:z.string(),generatedAt:str,reportStale:z.boolean(),startDate:str,endDate:str,previousStartDate:str,previousEndDate:str,
  metrics:z.array(z.object({id:z.string(),label:z.string(),unit:z.string(),current:z.number().nullable(),previous:z.number().nullable()})),
  reports:z.array(z.object({id:z.string(),title:z.string(),generatedAt:str,startDate:str,endDate:z.string(),read:z.boolean()})),
  health:monitor,audit:monitor,alerts:z.array(z.object({id:z.string(),title:z.string(),detail:z.string(),time:str})),
  connections:z.array(z.object({id:z.string(),name:z.string(),ready:z.boolean(),detail:z.string(),next:z.string(),statusLabel:z.string().optional()})),warnings:z.array(z.string()),
  schedules:z.array(z.object({id:z.string(),name:z.string(),enabled:z.boolean(),cron:z.string(),timezone:z.string(),nextRunAt:z.number().nullable(),lastRunStatus:str}))});
export const rpcContract=defineRpcContract({
  rankings:{input:z.null(),output:z.object({data:rankingsSchema.nullable(),bookmarkletPage:z.string().url()})},
  rankings_bookmarklet:{input:z.object({reset:z.boolean()}).strict(),output:z.object({code:z.string()})},
  rankings_capture:{input:z.object({text:z.string().max(100000)}).strict(),output:z.object({id:z.number(),query:z.string(),winner:z.string(),ourPosition:z.number().nullable(),searchId:z.number().nullable()})},
  rankings_run:{input:z.object({step:z.enum(['report','checklist','diagnose'])}).strict(),output:z.object({ok:z.boolean(),message:z.string()})},
  rankings_action:{input:z.object({id:z.number().int().positive(),status:z.enum(['approved','rejected','done'])}).strict(),output:z.object({id:z.number(),status:z.string()})},
  growth_status:{input:z.null(),output:growthStatusSchema},
  growth_configure:{input:generationConfigSchema,output:generationConfigSchema},
  growth_sync:{input:z.null(),output:z.object({ok:z.boolean(),google:z.boolean()}).passthrough()},
  growth_review:{input:z.null(),output:z.object({ok:z.boolean()})},
  growth_recover:{input:z.null(),output:z.object({ok:z.boolean()})},
  media_status:{input:z.null(),output:mediaStatusSchema},
  media_check:{input:z.null(),output:mediaStatusSchema},
  media_disconnect:{input:z.null(),output:mediaStatusSchema},
  publishing_review:{input:z.object({id:uuid}).strict(),output:reviewSchema},
  publishing_plan:{input:intentSchema,output:reviewSchema},
  publishing_submit:{input:z.object({id:uuid,version:z.string().regex(/^[a-f0-9]{64}$/)}).strict(),output:reviewSchema},
  publishing_cancel:{input:z.object({id:uuid,version:z.string()}).strict(),output:reviewSchema},
  publishing_pause:{input:z.object({paused:z.boolean()}).strict(),output:z.object({paused:z.boolean()})},
  publishing_reconcile:{input:z.null(),output:z.object({ok:z.boolean()})},
  publishing_overview:{input:z.null(),output:z.record(z.string(),z.array(z.object({platform:platformSchema,state:z.enum(jobStates)})))},
  content_list:{input:z.null(),output:z.object({drafts:z.array(draftSchema),errors:z.array(z.string())})},
  content_get:{input:z.object({id:uuid}).strict(),output:draftSchema},
  content_save:{input:z.object({id:uuid.optional(),revision:z.number().int().positive().optional(),input:draftInputSchema}).strict(),output:draftSchema},
  content_render:{input:z.object({id:uuid,revision:z.number().int().positive()}).strict(),output:draftSchema},
  content_assets:{input:z.null(),output:z.array(assetSchema)},
  dashboard:{input:z.null(),output:dashboardSchema},
  report:{input:z.object({id:z.string().regex(/^\d{4}-\d{2}-\d{2}$/)}).strict(),output:z.object({id:z.string(),markdown:z.string()})},
  mark_read:{input:z.object({id:z.string().regex(/^\d{4}-\d{2}-\d{2}$/)}).strict(),output:z.object({ok:z.boolean()})},
  zoho_check:{input:z.null(),output:z.object({state:z.string(),checkedAt:z.string(),message:z.string(),accountCount:z.number().optional(),toolCount:z.number().optional()})},
  metricool_check:{input:z.null(),output:z.object({state:z.string(),checkedAt:z.string(),message:z.string()})},
  social_sync:{input:z.null(),output:z.object({ok:z.boolean()})}});
export type Dashboard=z.infer<typeof dashboardSchema>;
export default async function plugin(bb:BbPluginApi){
  bb.agents.configure(projectAgentConfiguration);
  const settings=bb.settings.define({...mediaSettingDescriptors,businessOpsRoot:{type:'string',label:'Assistant data directory',default:DEFAULT_ROOT},publicOrigin:{type:'string',label:'Public BB origin for Zoho sign-in',default:'https://papas.getbb.app'}});
  const mediaSetup=new MediaSetup(settings,{get:async()=>await bb.storage.kv.get('publishing-media-health')??null,set:value=>bb.storage.kv.set('publishing-media-health',value)});
  settings.onChange(()=>{bb.realtime.publish('media-changed',{});bb.realtime.publish('content-changed',{});});
  const zoho=new ZohoConnection(async()=>(await settings.get()).businessOpsRoot,async()=>(await settings.get()).publicOrigin,()=>bb.realtime.publish('changed',{}));
  const metricool=new MetricoolConnection(async()=>(await settings.get()).businessOpsRoot,async()=>(await settings.get()).publicOrigin,()=>bb.realtime.publish('changed',{}));
  const publishingConnection=new PublishingConnection(async()=>(await settings.get()).businessOpsRoot,async()=>(await settings.get()).publicOrigin,()=>bb.realtime.publish('content-changed',{}));
  bb.onDispose(()=>publishingConnection.dispose());
  const publishingReads=new PublishingConnection(async()=>(await settings.get()).businessOpsRoot,async()=>(await settings.get()).publicOrigin,()=>{},undefined,'read');
  bb.onDispose(()=>publishingReads.dispose());
  const growth=new GrowthService(bb,async()=>(await settings.get()).businessOpsRoot,{call:(name,args)=>publishingReads.call(name,args)});
  async function withPublisher<T>(fn:(publisher:Publisher)=>Promise<T>|T):Promise<T>{const config=await settings.get();const publisher=new Publisher(config.businessOpsRoot,new MetricoolPublisher(publishingConnection,{readTool:async(name,args)=>await publishingConnection.ready()?publishingConnection.call(name,args):publishingReads.call(name,args)}),new TigrisDelivery(()=>mediaSetup.config()),publishingConnectionUrls(config.publicOrigin).start);try{return await fn(publisher);}finally{publisher.close();}}
  async function changed<T>(fn:(publisher:Publisher)=>Promise<T>|T){const result=await withPublisher(fn);bb.realtime.publish('content-changed',{});return result;}
  bb.onDispose(()=>zoho.dispose());
  bb.onDispose(()=>metricool.dispose());
  let socialRun:Promise<any>|null=null;
  async function sync(){if(!socialRun)socialRun=syncSocial(metricool,(await settings.get()).businessOpsRoot).finally(()=>{socialRun=null;});const result=await socialRun;bb.realtime.publish('changed',{});return result;}
  const run=promisify(execFile);
  async function schedules(){try{
    const {stdout}=await run(process.env.BB_CLI||'bb',['automation','list','--project','proj_personal','--json'],{timeout:10000,maxBuffer:200000});
    return JSON.parse(stdout).filter((x:any)=>x.name.startsWith('Spitakimou')).map((x:any)=>({id:x.id,name:x.name,enabled:x.enabled,cron:x.trigger.cron,timezone:x.trigger.timezone,nextRunAt:x.nextRunAt??null,lastRunStatus:x.lastRunStatus??null}));
  }catch{return null;}}
  async function dashboard():Promise<Dashboard>{
    const {businessOpsRoot,publicOrigin}=await settings.get();
    const [data,read,scheduleRows]=await Promise.all([loadDashboard(businessOpsRoot),bb.storage.kv.get<string[]>('readReports'),schedules()]);
    const parsedSocial=social.safeParse(data.social);
    return {...data,social:parsedSocial.success?parsedSocial.data:null,zohoStartUrl:authorizationUrls(publicOrigin).start,metricoolStartUrl:metricoolUrls(publicOrigin).start,reports:data.reports.map(r=>({...r,read:(read??[]).includes(r.id)})),schedules:scheduleRows??[],warnings:[...data.warnings,...(scheduleRows===null?['Schedules could not be checked.']:[])]};
  }
  const content=async()=>new ContentStore((await settings.get()).businessOpsRoot);
  // Ranking tracker. Python owns the database; every write is followed by a dashboard refresh.
  let trackerQueue:Promise<unknown>=Promise.resolve();
  async function tracker(script:'seo_tracker.py'|'seo_check.py',args:string[],input?:string,timeout?:number){
    const root=(await settings.get()).businessOpsRoot;
    const job=trackerQueue.then(()=>runTracker(root,script,args,input,timeout));
    trackerQueue=job.catch(()=>{});
    try{return await job;}finally{bb.realtime.publish('rankings-changed',{});}
  }
  async function captureSecret(reset=false){let secret=await bb.storage.kv.get<string>('rankings-capture-secret');if(!secret||reset){secret=newSecret();await bb.storage.kv.set('rankings-capture-secret',secret);}return secret;}
  bb.rpc.register(rpcContract,{
    growth_status:()=>growth.status(),growth_configure:input=>growth.configure(input),growth_sync:()=>growth.sync(),growth_recover:async()=>{await growth.recover();return {ok:true};},growth_review:async()=>{await growth.with(g=>performanceReview(g));return {ok:true};},
    media_status:()=>mediaSetup.status(),
    media_check:async()=>{const result=await mediaSetup.check();bb.realtime.publish('media-changed',{});bb.realtime.publish('content-changed',{});return result;},
    media_disconnect:async()=>{const result=await mediaSetup.disconnect();bb.realtime.publish('media-changed',{});bb.realtime.publish('content-changed',{});return result;},
    publishing_review:({id})=>withPublisher(p=>p.review(id)),
    publishing_plan:input=>changed(p=>p.plan(input)),
    publishing_submit:({id,version})=>changed(p=>p.submit(id,version)),
    publishing_cancel:({id,version})=>changed(async p=>{p.cancel(id,version);return p.review(id);}),
    publishing_pause:({paused})=>changed(p=>p.pause(paused)),
    publishing_reconcile:()=>changed(p=>p.reconcile()),
    publishing_overview:()=>withPublisher(p=>{const out:Record<string,{platform:any;state:any}[]>={};for(const j of p.db.jobs<StoredJob>())(out[j.contentId]??=[]).push({platform:j.platform,state:j.state});return out;}),
    content_list:async()=> (await content()).list(),
    content_get:async({id})=> (await content()).get(id),
    content_assets:async()=> (await content()).assets(),
    content_save:async({id,revision,input})=>{const result=await (await content()).save(input,id,revision);bb.realtime.publish('content-changed',{});return result;},
    content_render:async({id,revision})=>{const result=await renderDraft(await content(),id,revision);bb.realtime.publish('content-changed',{});return result;},
    rankings:async()=>{const {businessOpsRoot,publicOrigin}=await settings.get();const data=await loadRankings(businessOpsRoot);const parsed=rankingsSchema.safeParse(data);if(data&&!parsed.success)throw new Error('Saved ranking data needs attention.');return {data:parsed.success?parsed.data:null,bookmarkletPage:captureUrls(publicOrigin).bookmarklet};},
    rankings_bookmarklet:async({reset})=>{const secret=await captureSecret(reset);return {code:bookmarklet(captureUrls((await settings.get()).publicOrigin).capture,secret)};},
    rankings_capture:async({text})=>{let payload:any;try{payload=JSON.parse(text.trim());}catch{throw new Error('Paste the text the bookmarklet copied.');}
      if(!payload||typeof payload!=='object'||Array.isArray(payload))throw new Error('Paste the text the bookmarklet copied.');
      delete payload.k;payload.route='paste';return await tracker('seo_check.py',['capture'],JSON.stringify(payload));},
    rankings_run:async({step})=>{const result=step==='report'?await tracker('seo_tracker.py',['report']):step==='checklist'?await tracker('seo_check.py',['checklist']):await tracker('seo_check.py',['diagnose'],undefined,600000);
      return {ok:true,message:step==='checklist'?`This month’s list has ${result.searches} searches.`:step==='diagnose'?`Diagnosed ${result.diagnosed} of ${result.captures} captured searches.`:'Rankings rebuilt from stored data.'};},
    rankings_action:async({id,status})=>await tracker('seo_check.py',['decide','--input-json',JSON.stringify({id,status})]),
    dashboard,zoho_check:()=>zoho.check(),metricool_check:()=>metricool.check(),social_sync:async()=>({ok:(await sync()).state==='success'}),report:async({id})=>({id,markdown:await readReport((await settings.get()).businessOpsRoot,id)}),
    mark_read:async({id})=>{await readReport((await settings.get()).businessOpsRoot,id);const read=await bb.storage.kv.get<string[]>('readReports')??[];
      await bb.storage.kv.set('readReports',[id,...read.filter(x=>x!==id)].slice(0,90));bb.realtime.publish('changed',{});return {ok:true};}});
  bb.cli.register({name:'spitakimou-assistant',summary:'Read the Spitakimou dashboard and saved SEO reports',commands:[
    {name:'growth',summary:'Weekly plans, draft generation and read-only performance',usage:'bb spitakimou-assistant growth status|runtime|prepare|context|source ITEM_KEY|accept --input-json JSON|finish|sync|review|configure|automation|verify-initial'},
    {name:'content',summary:'List, inspect, save or render content drafts',usage:'bb spitakimou-assistant content list|get ID|save --input-json JSON|render ID --revision N'},
    {name:'publishing',summary:'Review status or submit an owner-approved exact version; agents cannot approve',usage:'bb spitakimou-assistant publishing review ID|plan --input-json JSON|submit ID VERSION|reconcile'},
    {name:'rankings',summary:'Ranking tracker: status, agent context, diagnosis and action proposals; only the owner decides actions',usage:'bb spitakimou-assistant rankings status|context|report|checklist|diagnose|propose --input-json JSON'},
    {name:'status',summary:'Dashboard data',usage:'bb spitakimou-assistant status [--json]'},
    {name:'report',summary:'Read a saved report',usage:'bb spitakimou-assistant report YYYY-MM-DD [--json]'},
    {name:'zoho',summary:'Verify mailbox access or list selected tools',usage:'bb spitakimou-assistant zoho check|tools --json'},
    {name:'metricool',summary:'Check or sync Metricool',usage:'bb spitakimou-assistant metricool check|sync --json'}],
    async run(argv){const args=argv.filter(x=>x!=='--json');
      if(args[0]==='growth'){
        let value;const at=args.indexOf('--input-json');const payload=()=>{if(at<0||!args[at+1]||args[at+1].length>40000)throw new Error('Supply bounded --input-json.');return JSON.parse(args[at+1]);};
        if(args[1]==='status')value=await growth.status();
        else if(args[1]==='runtime')value=await growth.runtime();
        else if(args[1]==='prepare'){const ownerAt=args.indexOf('--owner');value=await growth.with(g=>g.prepare(ownerAt>=0?z.string().regex(/^thr_[a-z0-9]+$/).parse(args[ownerAt+1]):null));}
        else if(args[1]==='context')value=await growth.with(g=>g.context(args[2]));
        else if(args[1]==='source'){if(!args[2])throw new Error('Use growth source ITEM_KEY [BATCH_ID]');value=await growth.with(async g=>g.source(args[2],args[3]?.startsWith('--')?undefined:args[3]));}
        else if(args[1]==='accept')value=await growth.with(g=>g.accept(payload()));
        else if(args[1]==='finish'){const p=at>=0?payload():{};value=await growth.finish(p.batchId,p.gap??'');}
        else if(args[1]==='sync')value=await growth.sync();
        else if(args[1]==='review')value=await growth.with(g=>performanceReview(g));
        else if(args[1]==='configure')value=await growth.configure(payload());
        else if(args[1]==='automation')value=await growth.installAutomation(payload());
        else if(args[1]==='verify-initial')value=await growth.verifyInitial();
        else throw new Error('Use growth status|runtime|prepare|context|source ITEM_KEY|accept|finish|sync|review|configure|automation|verify-initial');
        bb.realtime.publish('content-changed',{});return {exitCode:0,stdout:JSON.stringify(value)};
      }
      if(args[0]==='rankings'){let value;
        if(args[1]==='status'){const data=rankingsSchema.safeParse(await loadRankings((await settings.get()).businessOpsRoot));if(!data.success)throw new Error('No ranking data yet. Run the weekly tracker.');
          const r=data.data.reports.all;value={period:r.period,overall:r.overall,won:r.won_count,lost:r.lost_count,notRanking:r.not_ranking_count,alerts:data.data.alerts,check:data.data.check&&{month:data.data.check.month,searches:data.data.check.items.length,captured:data.data.check.items.filter(i=>i.capture).length},actions:data.data.actions.map(a=>({id:a.id,title:a.title,status:a.status,review_date:a.review_date}))};}
        else if(args[1]==='context')value=await tracker('seo_check.py',['context']);
        else if(args[1]==='report')value=await tracker('seo_tracker.py',['report']);
        else if(args[1]==='checklist')value=await tracker('seo_check.py',['checklist']);
        else if(args[1]==='diagnose')value=await tracker('seo_check.py',['diagnose'],undefined,600000);
        else if(args[1]==='propose'){const at=args.indexOf('--input-json');if(at<0||!args[at+1]||args[at+1].length>6000)throw new Error('Supply bounded --input-json with title, detail, kind and searches.');value=await tracker('seo_check.py',['propose','--input-json',args[at+1]]);}
        else throw new Error('Use rankings status|context|report|checklist|diagnose|propose. Only the owner approves, rejects or completes actions, in the dashboard.');
        return {exitCode:0,stdout:JSON.stringify(value).slice(0,60000)};
      }
      if(args[0]==='publishing'){let value;
        if(args[1]==='review')value=await withPublisher(p=>p.review(args[2]));
        else if(args[1]==='plan'){const at=args.indexOf('--input-json');if(at<0||!args[at+1]||args[at+1].length>5000)throw new Error('Supply --input-json with id, revision, localTime and destinations.');value=await changed(p=>p.plan(JSON.parse(args[at+1])));}
        else if(args[1]==='submit')value=await changed(p=>p.submit(args[2],args[3]));
        else if(args[1]==='reconcile')value=await changed(p=>p.reconcile());
        else throw new Error('Use publishing review|plan|submit|reconcile. Owner approval is available only in the dashboard.');
        return {exitCode:0,stdout:JSON.stringify(value)};
      }
      if(args[0]==='content'){const store=await content();let value;
        if(args[1]==='list')value=await store.list();
        else if(args[1]==='get')value=await store.get(args[2]);
        else if(args[1]==='save'){const at=args.indexOf('--input-json');if(at<0||!args[at+1]||args[at+1].length>30000)throw new Error('Supply bounded --input-json with {input, id?, revision?}');const payload=JSON.parse(args[at+1]);value=await store.save(payload.input,payload.id,payload.revision);}
        else if(args[1]==='render'){const at=args.indexOf('--revision');if(at<0)throw new Error('Supply --revision N from content get');value=await renderDraft(store,args[2],Number(args[at+1]));}
        else throw new Error('Use content list|get|save|render');
        bb.realtime.publish('content-changed',{});return {exitCode:0,stdout:JSON.stringify(value)};
      }if(args[0]==='status')return {exitCode:0,stdout:JSON.stringify(await dashboard())};
      if(args[0]==='zoho'&&args[1]==='check')return {exitCode:0,stdout:JSON.stringify(await zoho.check())};
      if(args[0]==='metricool'&&args[1]==='check')return {exitCode:0,stdout:JSON.stringify(await metricool.check())};
      if(args[0]==='metricool'&&args[1]==='sync'){const result=await sync();return {exitCode:result.state==='success'?0:1,stdout:JSON.stringify({state:result.state,attemptedAt:result.attemptedAt,syncedAt:result.syncedAt??null})};}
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
  // Review nonces bind the browser confirmation to the exact saved version. They are
  // single-use, expire after ten minutes, and never enter agent CLI/RPC interfaces.
  bb.http.route('POST','/publishing-media/settings',async c=>{c.header('Cache-Control','no-store');try{assertOwnerBrowser(c.req.header('origin'),c.req.header('sec-fetch-site'),c.req.url,(await settings.get()).publicOrigin);const result=await mediaSetup.save(await c.req.json());return c.json(result);}catch(e){return c.json({error:e instanceof Error&&/^(Check the bucket|Enter both|Storage settings)/.test(e.message)?e.message:'Storage settings could not be saved. Use the owner setup page and try again.'},400);}});
  bb.http.route('POST','/content/review-token',async c=>{try{assertOwnerBrowser(c.req.header('origin'),c.req.header('sec-fetch-site'),c.req.url,(await settings.get()).publicOrigin);const input=z.object({id:uuid,version:z.string().regex(/^[a-f0-9]{64}$/)}).strict().parse(await c.req.json());const token=await withPublisher(p=>issueReviewToken(p,input.id,input.version));c.header('Cache-Control','no-store');c.header('Set-Cookie',`spitakimou_review=${token}; Path=/api/v1/plugins/spitakimou-assistant/http/content; HttpOnly; SameSite=Strict; Max-Age=600${c.req.header('origin')?.startsWith('https:')?'; Secure':''}`);return c.json({token});}catch(e){return c.json({error:e instanceof Error?e.message:'Owner review failed'},400);}});
  bb.http.route('POST','/content/approve',async c=>{try{assertOwnerBrowser(c.req.header('origin'),c.req.header('sec-fetch-site'),c.req.url,(await settings.get()).publicOrigin);const input=z.object({id:uuid,version:z.string().regex(/^[a-f0-9]{64}$/),token:z.string().regex(/^[a-f0-9]{64}$/),rightsNote:z.string().min(20).max(1000),confirmed:z.literal(true)}).strict().parse(await c.req.json());const cookie=(c.req.header('cookie')??'').split(';').map(x=>x.trim()).find(x=>x.startsWith('spitakimou_review='))?.slice(18);const result=await changed(async p=>{consumeReviewToken(p,input.id,input.version,input.token,cookie??'');return p.approve(input.id,input.version,input.rightsNote);});return c.json(result);}catch(e){return c.json({error:e instanceof Error?e.message:'Approval failed.'},400);}});
  bb.http.route('GET','/metricool-publishing/start',async c=>{try{const result=await publishingConnection.begin();c.header('Cache-Control','no-store');c.header('Set-Cookie',`spitakimou_publishing_browser=${result.browser}; Path=/api/v1/plugins/spitakimou-assistant/http/metricool-publishing; HttpOnly; Secure; SameSite=Lax; Max-Age=900`);return c.redirect(result.url,303);}catch{return c.text('Publishing sign-in could not start. Existing read connection is unchanged.',502);}});
  bb.http.route('GET','/metricool-publishing/callback',async c=>{c.header('Cache-Control','no-store');c.header('Referrer-Policy','no-referrer');const cookie=(c.req.header('cookie')??'').split(';').map(x=>x.trim()).find(x=>x.startsWith('spitakimou_publishing_browser='))?.split('=')[1]??'';c.header('Set-Cookie','spitakimou_publishing_browser=; Path=/api/v1/plugins/spitakimou-assistant/http/metricool-publishing; HttpOnly; Secure; SameSite=Lax; Max-Age=0');try{await publishingConnection.callback(c.req.query('state')??'',cookie,c.req.query('code')??'',!!c.req.query('error'));return c.redirect('/plugins/spitakimou-assistant/dashboard/content',303);}catch{return c.text('Publishing authorization failed. Retry from Content studio; your existing read connection is retained.',400);}});
  // Performance sync, generation status and reconciliation run on demand from the dashboard;
  // they are not scheduled, so an idle BB does no periodic work for this plugin.
  // Startup recovery also runs without an open chat; it never creates new provider posts.
  bb.background.service('content-publication-recovery',{async start(signal){if(!signal.aborted)await changed(p=>p.reconcile());}});
  // The capture page is opened from a private window where the owner may not be signed in to BB, so these two
  // routes skip BB's own sign-in; saving requires the bookmarklet's secret. Remote access through BB Connect
  // still needs a Connect sign-in in that window, so the page sends its same-origin cookies when saving.
  bb.http.route('GET','/rankings/capture',c=>{c.header('Cache-Control','no-store');c.header('Referrer-Policy','no-referrer');c.header('X-Frame-Options','DENY');
    c.header('Content-Security-Policy',"default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'");return c.html(capturePage());},{auth:'none'});
  bb.http.route('POST','/rankings/capture',async c=>{c.header('Cache-Control','no-store');
    try{const text=await c.req.text();if(text.length>100000)throw new Error('The capture is too large.');
      let payload:any;try{payload=JSON.parse(text);}catch{throw new Error('The capture could not be read.');}
      if(!payload||typeof payload!=='object'||!secretMatches(await bb.storage.kv.get<string>('rankings-capture-secret')??null,payload.k))return c.json({error:'This bookmarklet is out of date. Copy it again from the dashboard.'},403);
      delete payload.k;payload.route='fragment';return c.json(await tracker('seo_check.py',['capture'],JSON.stringify(payload)));}
    catch(e){return c.json({error:e instanceof TrackerError||e instanceof Error?e.message:'Saving failed.'},400);}},{auth:'none'});
  bb.http.route('GET','/rankings/bookmarklet',async c=>{c.header('Cache-Control','no-store');c.header('X-Frame-Options','DENY');return c.html(bookmarkletPage(bookmarklet(captureUrls((await settings.get()).publicOrigin).capture,await captureSecret())));});
  bb.http.route('GET','/content/preview',async c=>{
    c.header('Cache-Control','private, no-store');c.header('X-Content-Type-Options','nosniff');
    try{const bytes=await (await content()).preview(c.req.query('id')??'',c.req.query('renderId')??'',Number(c.req.query('index')??'invalid'));c.header('Content-Type','image/png');return c.body(new Uint8Array(bytes));}catch{return c.text('Preview unavailable. Regenerate this draft.',404);}
  });
  bb.http.route('GET','/metricool/start',async c=>{
    c.header('Cache-Control','no-store');c.header('Referrer-Policy','no-referrer');
    try{const result=await metricool.begin();c.header('Set-Cookie',`spitakimou_metricool_browser=${result.browser}; Path=/api/v1/plugins/spitakimou-assistant/http/metricool; HttpOnly; Secure; SameSite=Lax; Max-Age=900`);return c.redirect(result.url,303);}
    catch{return c.html('<h1>Metricool sign-in could not start</h1><p>Return to the dashboard and retry.</p><a href="/plugins/spitakimou-assistant/dashboard/connections">Return to Spitakimou</a>',502);}
  });
  bb.http.route('GET','/metricool/callback',async c=>{
    c.header('Cache-Control','no-store');c.header('Referrer-Policy','no-referrer');
    const cookie=(c.req.header('cookie')??'').split(';').map(x=>x.trim()).find(x=>x.startsWith('spitakimou_metricool_browser='))?.split('=')[1]??'';
    c.header('Set-Cookie','spitakimou_metricool_browser=; Path=/api/v1/plugins/spitakimou-assistant/http/metricool; HttpOnly; Secure; SameSite=Lax; Max-Age=0');
    try{const result=await metricool.callback(c.req.query('state')??'',cookie,c.req.query('code')??'',!!c.req.query('error'));
      return c.html(`<meta name="viewport" content="width=device-width,initial-scale=1"><h1>Metricool authorization received</h1><p>${result.message}</p><a href="/plugins/spitakimou-assistant/dashboard/connections">Return to Spitakimou dashboard</a>`);}
    catch{return c.html('<meta name="viewport" content="width=device-width,initial-scale=1"><h1>Metricool authorization was not completed</h1><p>The sign-in expired, did not match this browser, or the token exchange failed. Start again from the dashboard.</p><a href="/plugins/spitakimou-assistant/dashboard/connections">Return to Spitakimou dashboard</a>',400);}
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
}
