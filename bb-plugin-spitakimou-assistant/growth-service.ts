import type {BbPluginApi} from '@get-bb/plugin-sdk';
import {z} from 'zod';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {join,dirname} from 'node:path';
import {createHash} from 'node:crypto';
import {stat} from 'node:fs/promises';
import {Growth,weekId} from './growth.ts';
import {performanceReview,syncPerformance,type AnalyticsReader} from './growth-performance.ts';
import {generationConfigSchema,batchSchema,performancePostSchema,snapshotSchema,weeklyReviewSchema,type GenerationConfig} from './growth-contract.ts';
import {sourceWarnings} from './content-schema.ts';
import {CronExpressionParser} from 'cron-parser';
const run=promisify(execFile);
const project='proj_5x2rusdkjs';
const resultSchema=z.object({ok:z.literal(true),channels:z.array(z.enum(['web','desktop','mobile']))});
export const growthStatusSchema=z.object({config:generationConfigSchema,batches:z.array(batchSchema),posts:z.array(performancePostSchema),snapshots:z.array(snapshotSchema),review:weeklyReviewSchema.nullable(),sync:z.any().nullable(),attribution:z.any().nullable(),automation:z.any().nullable(),notifications:z.array(z.any()),definitions:z.array(z.any()),queue:z.array(z.object({id:z.string(),headline:z.string(),state:z.string(),platforms:z.array(z.string()),at:z.string().nullable()}))});
export type GrowthStatus=z.infer<typeof growthStatusSchema>;
export class GrowthService {
  private bb:BbPluginApi;private root:()=>Promise<string>;private reader:AnalyticsReader;
  constructor(bb:BbPluginApi,root:()=>Promise<string>,reader:AnalyticsReader){this.bb=bb;this.root=root;this.reader=reader;}
  async with<T>(fn:(g:Growth)=>Promise<T>|T){const g=new Growth(await this.root());try{return await fn(g);}finally{g.close();}}
  async command(args:string[]){const {stdout}=await run(process.env.BB_CLI||'bb',args,{timeout:20000,maxBuffer:300000});return JSON.parse(stdout);}
  async status():Promise<GrowthStatus>{return this.with(async g=>{const {drafts}=await g.store.list();let automation=g.db.get('growth-automation');if(automation){try{const a=await this.command(['automation','show',automation.id,'--project',project,'--json']);automation={...automation,enabled:a.enabled,trigger:a.trigger,nextRunAt:a.nextRunAt,lastRunStatus:a.lastRunStatus,lastError:a.lastError,model:a.execution?.model??automation.model,reasoning:a.execution?.reasoningLevel??automation.reasoning};}catch{automation={...automation,statusError:'Actual automation state could not be checked.'};}}return {config:g.config(),batches:g.batches().slice(0,16),posts:g.records('growth-post').slice(0,500),snapshots:g.records('growth-snapshot').slice(0,500),review:g.db.get('growth-review'),sync:g.db.get('growth-sync'),attribution:g.db.get('growth-attribution'),automation,notifications:g.records('growth-notification').slice(0,20),definitions:g.records('growth-definitions'),queue:drafts.map(d=>{const jobs=g.db.jobs(d.id),approval=g.db.get('approval',d.id),intent=g.db.get('intent',d.id);const exact=approval?.snapshot?.revision===d.revision&&approval?.snapshot?.renderId===d.renderId&&JSON.stringify(approval?.snapshot?.input)===JSON.stringify(d.input)&&JSON.stringify(approval?.snapshot?.intent)===JSON.stringify(intent)&&!sourceWarnings(d.input).length;const state=jobs.length?jobs.map((j:any)=>`${j.platform}: ${j.state}`).join(' · '):exact?'Owner-approved version — open final review':'Awaiting owner review';return {id:d.id,headline:d.input.headline,state,platforms:d.input.platforms,at:intent?.localTime??null};})};});}
  async configure(raw:unknown){const config=generationConfigSchema.parse(raw);CronExpressionParser.parse(config.cron,{tz:config.timezone});
    await this.with(async g=>{const a=g.db.get('growth-automation');if(a){
      // Source config is the generation gate even if a schedule update fails.
      if(config.paused)g.configure(config);
      await this.command(['automation','update',a.id,'--project',project,'--cron',config.cron,'--timezone',config.timezone,'--json']);
      if(!config.paused&&!a.verifiedInitial)throw new Error('Inspect a completed initial automation batch and record verification before enabling recurrence.');
      await this.command(['automation',config.paused?'pause':'resume',a.id,'--project',project,'--json']);
      g.db.set('growth-automation','singleton',{...a,enabled:!config.paused,cron:config.cron});
    }g.configure(config);});this.bb.realtime.publish('content-changed',{});return config;
  }
  async installAutomation(raw:unknown){const input=z.object({provider:z.literal('codex'),model:z.string().min(1).max(100),reasoning:z.string().max(20),environment:z.string().regex(/^env_[a-z0-9]+$/)}).strict().parse(raw);
    return this.with(async g=>{if(g.db.get('growth-automation'))throw new Error('Generation automation already exists. Configure it in Content.');
      const config=g.config();const prompt=`Run the weekly Spitakimou content workflow in this checkout. Read AGENTS.md and bb-plugin-spitakimou-assistant/skills/spitakimou-content/SKILL.md, then bb-plugin-spitakimou-assistant/GENERATION.md. This is a generation-only run authorized by the owner. Use the installed bb spitakimou-assistant growth CLI. Start with growth runtime, then growth prepare --owner YOUR_ACTUAL_BB_THREAD_ID. Use growth context (compact) and, for each item you write, growth source ITEM_KEY for its full checked page; check the current config and stop if paused or the batch is already completed/partial. Research only bounded public sources and generate the planned items through growth accept, each with the required performance tags; reuse registered unchanged images with rights notes or import fresh genuine screenshots/photos. No approval, publishing, OAuth, instrumentation, brand/template/source-code edits, automations changes or messages to other threads. Stop when the saved workload deadline is reached and use growth finish to explain gaps. Visually inspect each final PNG. The plan is seven daily listing posts plus one other post; generate fewer if reliable sources/assets are missing, and never replace a planned listing with another property. Render locally with existing Chrome. Finish the batch, and call growth review. No per-draft notifications. The service sends one batch notification. Never touch or republish the pending pilot.`;
      const a=await this.command(['automation','create','--project',project,'--name','Spitakimou weekly content generation','--disabled','--cron',config.cron,'--timezone',config.timezone,'--provider',input.provider,'--model',input.model,'--reasoning',input.reasoning,'--permission-mode','auto','--environment',input.environment,'--prompt',prompt,'--json']);
      const id=a.id??a.automation?.id;if(typeof id!=='string')throw new Error('Automation created but ID was not returned. Inspect automation list before retrying.');
      const record={id,...input,enabled:false,cron:config.cron,timezone:config.timezone,verifiedInitial:false,createdAt:new Date().toISOString()};g.db.set('growth-automation','singleton',record);return record;
    });
  }
  async verifyInitial(){return this.with(async g=>{const a=g.db.get('growth-automation');if(!a)throw new Error('Create the automation first.');const runs=await this.command(['automation','runs',a.id,'--project',project,'--limit','5','--json']);const rows=Array.isArray(runs)?runs:runs.runs??[];
      const b=g.batches().find(b=>['completed','partial'].includes(b.state)&&b.items.some(i=>i.state==='rendered'));if(!b)throw new Error('No inspected rendered initial batch.');
      if(!rows.some((r:any)=>r.status==='succeeded'&&(r.threadId===b.ownerThread||r.targetThreadId===b.ownerThread)))throw new Error('Initial batch must be produced by a successful run of this automation in its actual environment.');
      const record={...a,verifiedInitial:true,verifiedAt:new Date().toISOString(),batchId:b.id};g.db.set('growth-automation','singleton',record);return record;
    });}
  async runtime(){return this.with(async g=>{await g.store.init();await stat('/usr/bin/google-chrome');await stat(join(dirname(g.root),'bb-plugin-spitakimou-assistant','content','BRAND.md'));return {ok:true,root:g.root,chrome:'/usr/bin/google-chrome',node:process.version,config:g.config(),week:weekId()};});}
  async attribution(g:Growth){try{const {stdout}=await run(join(g.root,'.venv','bin','python'),[join(g.root,'content_attribution.py'),'--root',g.root],{timeout:60000,maxBuffer:300000});const data=JSON.parse(stdout);g.db.set('growth-attribution','singleton',data);g.db.set('growth-attribution-history',new Date().toISOString().slice(0,10),data);return data.state!=='failed';}catch{const old=g.db.get('growth-attribution');g.db.set('growth-attribution','singleton',{...old,state:'failed',attemptedAt:new Date().toISOString(),error:'Google campaign read unavailable; previous results retained.'});return false;}}
  async sync(){return this.with(async g=>{const metrics=await syncPerformance(g,this.reader);const google=await this.attribution(g);performanceReview(g);await this.notify(g);this.bb.realtime.publish('content-changed',{});return {...metrics,google};});}
  async notify(g:Growth){
    const sends:{key:string;title:string;body:string}[]=[];
    for(const b of g.batches()){
      if(['completed','partial'].includes(b.state))sends.push({key:'batch:'+b.id,title:'Spitakimou: content ready for review',body:`${b.items.filter(i=>i.state==='rendered').length}/${b.config.batchSize} drafts prepared. ${b.gaps.length?'Source gaps recorded. ':''}Open BB → Spitakimou → Content.`});
      if(b.state==='failed')sends.push({key:'generation:'+b.id+':'+b.error,title:'Spitakimou: generation needs attention',body:'The batch could not finish. Saved progress is retained. Open BB → Spitakimou → Content.'});
    }
    const agentError=g.db.get('growth-agent-error');if(agentError?.error)sends.push({key:'agent:'+agentError.error,title:'Spitakimou: weekly generation failed',body:'The scheduled agent could not complete. Open BB → Spitakimou → Content for the actual run status.'});
    const sync=g.db.get('growth-sync');if(sync?.error)sends.push({key:'sync:'+sync.error,title:'Spitakimou: performance sync needs attention',body:sync.error.slice(0,110)+' Open BB → Spitakimou → Content.'});
    const ga=g.db.get('growth-attribution');if(ga?.state==='failed')sends.push({key:'attribution:failed',title:'Spitakimou: attribution sync needs attention',body:'Google campaign read failed; previous data retained. Open BB → Spitakimou → Content.'});
    for(const s of sends){const id=createHash('sha256').update(s.key).digest('hex');const claimed=g.db.transaction(()=>{if(g.db.get('growth-notification',id))return false;g.db.set('growth-notification',id,{key:s.key,at:new Date().toISOString(),state:'attempted',error:null});return true;});if(!claimed)continue;
      try{const r=await this.bb.sdk.plugins.callRpc({pluginId:'push-notifications',method:'notifications.send',input:{title:s.title,body:s.body},outputSchema:resultSchema});g.db.set('growth-notification',id,{key:s.key,at:new Date().toISOString(),state:r.channels.length?'delivered':'unavailable',error:r.channels.length?null:'No channel accepted the alert.'});}
      catch{g.db.set('growth-notification',id,{key:s.key,at:new Date().toISOString(),state:'uncertain',error:'Notification delivery could not be confirmed. Automatic retry suppressed to avoid duplicates.'});}
    }
  }
  async finish(id:string,gap:string){return this.with(async g=>{const b=g.finish(id,gap);performanceReview(g);await this.notify(g);this.bb.realtime.publish('content-changed',{});return b;});}
  async recover(){return this.with(async g=>{g.recover();const a=g.db.get('growth-automation');if(a){try{const live=await this.command(['automation','show',a.id,'--project',project,'--json']);g.db.set('growth-agent-error','singleton',{error:live.lastRunStatus==='failed'?'Scheduled generation failed: '+(live.lastError??'Unknown agent failure'):null});}catch{g.db.set('growth-agent-error','singleton',{error:'Generation automation state could not be checked.'});}}await this.notify(g);});}
}
