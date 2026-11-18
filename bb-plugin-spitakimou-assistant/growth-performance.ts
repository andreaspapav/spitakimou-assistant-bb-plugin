import {randomUUID} from 'node:crypto';
import {Growth,weekId} from './growth.ts';
import {body} from './publishing-provider.ts';
import type {StoredJob} from './publishing.ts';
import {metricDefinitionSchema,type MetricDefinition,type PerformancePost,type PerformanceSnapshot,type WeeklyReview} from './growth-contract.ts';
export interface AnalyticsReader{call(name:string,args:Record<string,unknown>):Promise<unknown>}
const DAY=86400000;
export function metricNumber(value:unknown){return typeof value==='number'&&Number.isFinite(value)?value:typeof value==='string'&&/^-?\d+(\.\d+)?$/.test(value)?Number(value):null;}
export function publicationTime(value:unknown){if(typeof value!=='string'||!/^\d{14}$/.test(value))throw new Error('Unknown provider publication time');const v=value,iso=`${v.slice(0,4)}-${v.slice(4,6)}-${v.slice(6,8)}T${v.slice(8,10)}:${v.slice(10,12)}:${v.slice(12)}.000Z`;if(new Date(iso).toISOString()!==iso)throw new Error('Invalid publication time');return iso;}
export function discoverMetrics(value:unknown,platform:string,connector:string){
  if(!Array.isArray(value))throw new Error('Metric discovery did not return definitions');
  const defs=value.map(v=>metricDefinitionSchema.parse(v)).filter(d=>d.network===platform&&d.connector===connector&&!/deprecated|do not use/i.test(d.metricLabel+' '+d.description));
  const select=(test:(d:MetricDefinition)=>boolean)=>{const d=defs.find(test);if(!d)throw new Error('Required post identity definition unavailable');return d;};
  const identity=[select(d=>/Date.*[Tt]ime/.test(d.metricLabel)),select(d=>/^(content|text|description)$/.test(d.metricName)),select(d=>/^(postId|reelId|id)(:|$)/.test(d.metricName)),select(d=>/^(url|link|reelUrl)$/.test(d.metricName))];
  const type=defs.find(d=>d.metricName==='type');if(type)identity.push(type);
  const values=defs.filter(d=>['comments','engagement','interactions','likes','reach','saved','shares','views','follows','reactions','linkclicks','impressions','impressionsUnique','spend','impressionsPaid','reachPaid','impressionsUniquePaid','actions','videoViews'].includes(d.metricName));
  return {identity,values,selected:[...identity,...values],definitions:defs};
}
export function snapshotTargets(ageHours:number,existing:PerformanceSnapshot[]){
  return [24,168,672].filter(h=>ageHours>=h&&!existing.some(s=>s.targetHours===h&&s.status!=='unavailable')).map(h=>({hours:h,timely:ageHours<=h+({24:6,168:24,672:48}[h]??0)}));
}
function postUrl(value:unknown,platform:string){if(typeof value!=='string')return null;try{const u=new URL(value);return u.protocol==='https:'&&!u.username&&!u.password&&u.hostname.replace(/^www\./,'')===platform+'.com'?u.href:null;}catch{return null;}}
export function matchPublication(jobs:StoredJob[],platform:string,text:string,at:string,url:string|null){
  if(!url)return null;const hits=jobs.filter(j=>j.platform===platform&&j.providerId&&j.scheduledVerifiedAt&&j.snapshot.input.caption===text&&Math.abs(Date.parse(j.at)-Date.parse(at))<15*60000&&(!j.publicationUrl||j.publicationUrl===url));return hits.length===1?hits[0]:null;
}
function meta(g:Growth,job:StoredJob|null){if(!job)return {contentId:null,jobId:null,family:'unknown',topic:'Historical post — content metadata unknown',template:'unknown',language:'unknown',objective:'unknown'};const input=job.snapshot.input;const item=g.batches().flatMap(b=>b.items).find(i=>i.contentId===job.contentId);return {contentId:job.contentId,jobId:job.id,family:input.family,topic:item?.topic??input.headline,template:`${input.family}-feed@${input.templateVersion}`,language:input.language,objective:input.objective};}
export async function syncPerformance(g:Growth,reader:AnalyticsReader,now=new Date()){
  const attemptedAt=now.toISOString(),prior=g.db.get('growth-sync')??{},errors:string[]=[],seen=new Set<string>();let connectors=0;
  // Persist attempted state first: a killed process leaves a visible interrupted attempt.
  const lease=g.db.transaction(()=>{const l=g.db.get('growth-sync-lease');if(l?.until>Date.now())return false;g.db.set('growth-sync-lease','singleton',{until:Date.now()+15*60000});return true;});
  if(!lease)return {ok:false,state:'running',error:'Performance sync already running'};
  g.db.set('growth-sync','singleton',{...prior,state:'running',attemptedAt,error:null});
  try{
    const brands=body(await reader.call('getBrandSettings',{}));if(!brands?.data?.some((b:any)=>String(b.id)==='8183987'&&b.label==='spitakimou.cy'&&b.networksData?.instagramData==='spitakimou.cy'&&b.networksData?.facebookData==='100968922499497'))throw new Error('Brand identity unavailable');
    for(const platform of ['instagram','facebook'] as const)for(const connector of ['posts','reels']){
      try{const defs=discoverMetrics(body(await reader.call('getAnalyticsAvailableMetrics',{network:platform,connector})),platform,connector);
        g.db.set('growth-definitions',platform+'-'+connector,{observedAt:attemptedAt,platform,connector,definitions:defs.definitions});
        const from=prior.syncedAt?new Date(now.getTime()-90*DAY).toISOString():'2020-01-01T00:00:00Z';
        const result=body(await reader.call('getAnalyticsDataByMetrics',{brandId:'8183987',metrics:defs.selected.map(d=>d.fieldId),from,to:attemptedAt}));
        if(!Array.isArray(result?.rows))throw new Error('Unrecognized metrics rows');if(result.rows.length>500)errors.push(`${platform}/${connector}: more than 500 rows; discovery is partial.`);
        let invalid=0;
        for(const row of result.rows.slice(0,500)){
          if(!Array.isArray(row)||row.length!==defs.selected.length){invalid++;continue;}
          try{const [time,caption,id,urlValue]=row;const format=defs.identity.length===5?row[4]:connector;if(typeof caption!=='string'||!['string','number'].includes(typeof id)||!String(id).trim())throw new Error('Missing post identity');
            const at=publicationTime(time);if(Date.parse(at)>now.getTime())throw new Error('Future post');
            const url=postUrl(urlValue,platform),postId=String(id),key=`${platform}:${postId}`,old=g.db.get<PerformancePost>('growth-post',key),job=matchPublication(g.db.jobs<StoredJob>(),platform,caption,at,url);
            const metrics=defs.values.map((d,i)=>{const value=metricNumber(row[i+defs.identity.length]);return {fieldId:d.fieldId,name:d.metricLabel,definition:d.description,aggregation:d.dataAggregation,value,unavailable:value===null?'Provider returned no numeric value':null,measurement:d.metricName==='engagement'?'cumulative-ratio' as const:'cumulative' as const,scope:/paid.*organic|organic.*paid/i.test(d.description)?'combined' as const:/paid|spend/i.test(d.metricName)?'paid' as const:/organic/i.test(d.description)?'organic' as const:'unknown' as const};});
            const spend=metrics.find(m=>/spend|spent/i.test(m.name)),paid=spend?.value!==null&&spend?.value!==undefined&&spend.value>0?'known' as const:old?.paid??'unknown';
            const post:PerformancePost={id:key,platform,postId,text:caption.slice(0,5000),url,publishedAt:at,...meta(g,job),format:typeof format==='string'?format:connector,paid,paidEvidence:paid==='known'?'Positive spend returned by Metricool':'No complete promotion evidence; zero spend alone does not establish absence',discoveredAt:old?.discoveredAt??attemptedAt,lastSeenAt:attemptedAt};
            if(old?.contentId&&!post.contentId)Object.assign(post,{contentId:old.contentId,jobId:old.jobId,family:old.family,topic:old.topic,template:old.template,language:old.language,objective:old.objective});
            g.db.set('growth-post',key,post);seen.add(key);
            const existing=g.records<PerformanceSnapshot>('growth-snapshot').filter(s=>s.postKey===key),ageHours=(now.getTime()-Date.parse(at))/3600000;
            const targets=snapshotTargets(ageHours,existing);const timely=targets.filter(t=>t.timely);
            if(timely.length||!existing.length||ageHours<720&&!existing.some(s=>s.observedAt.slice(0,10)===attemptedAt.slice(0,10))){
              const available=metrics.some(m=>m.value!==null),snapshot:PerformanceSnapshot={id:randomUUID(),postKey:key,observedAt:attemptedAt,ageHours,targetHours:timely[0]?.hours??null,timely:timely.length>0,status:available?metrics.some(m=>m.value===null)?'partial':'available':'unavailable',reason:available?null:'Provider returned no numeric metrics',rangeStart:from,rangeEnd:attemptedAt,metrics};g.db.set('growth-snapshot',snapshot.id,snapshot);
            }
            for(const target of targets.filter(t=>!t.timely))if(!existing.some(s=>s.targetHours===target.hours)){
              const missing:PerformanceSnapshot={id:randomUUID(),postKey:key,observedAt:attemptedAt,ageHours,targetHours:target.hours,timely:false,status:'unavailable',reason:'Target age was missed; current cumulative values cannot reconstruct it.',rangeStart:from,rangeEnd:attemptedAt,metrics:[]};g.db.set('growth-snapshot',missing.id,missing);
            }
          }catch{invalid++;}
        }
        if(invalid)errors.push(`${platform}/${connector}: ${invalid} rows have unsupported identity/schema; retained history is incomplete.`);connectors++;
      }catch{errors.push(`${platform}/${connector}: metric discovery or read unavailable; previous history retained.`);}
    }
    // Missing rows may mean deletion, delayed data or retention. Never classify them as zero/deleted.
    for(const post of g.records<PerformancePost>('growth-post'))if(!seen.has(post.id)&&(now.getTime()-Date.parse(post.publishedAt))<31*DAY){const existing=g.records<PerformanceSnapshot>('growth-snapshot').filter(s=>s.postKey===post.id);for(const t of snapshotTargets((now.getTime()-Date.parse(post.publishedAt))/3600000,existing))if(!existing.some(s=>s.targetHours===t.hours&&s.observedAt.slice(0,10)===attemptedAt.slice(0,10))){const s:PerformanceSnapshot={id:randomUUID(),postKey:post.id,observedAt:attemptedAt,ageHours:(now.getTime()-Date.parse(post.publishedAt))/3600000,targetHours:t.hours,timely:t.timely,status:'unavailable',reason:'Post not returned: delayed, deleted, partial sync or retention; cause unknown.',rangeStart:new Date(now.getTime()-90*DAY).toISOString(),rangeEnd:attemptedAt,metrics:[]};g.db.set('growth-snapshot',s.id,s);}}
    const state=errors.length?'partial':'success';g.db.set('growth-sync','singleton',{state,attemptedAt,syncedAt:connectors?attemptedAt:prior.syncedAt??null,error:errors.join(' ')||null,connectors,postsReturned:seen.size,coverage:'Incomplete provider discovery; absence is never proof that a post did not exist.',retention:'Initial discovery since 2020; subsequent reads cover 90 days. Provider retention may be shorter.'});
    return {ok:!errors.length,state,postsReturned:seen.size,errors};
  }catch{g.db.set('growth-sync','singleton',{...prior,state:'failed',attemptedAt,error:'Metricool read or account verification failed. Previous results retained.'});return {ok:false,state:'failed',postsReturned:0,errors:['Metricool read failed']};}
  finally{g.db.set('growth-sync-lease','singleton',null);}
}
export function performanceReview(g:Growth,now=new Date()):WeeklyReview{
  const periodStart=new Date(now.getTime()-84*DAY).toISOString(),periodEnd=now.toISOString();
  const posts=g.records<PerformancePost>('growth-post'),snaps=g.records<PerformanceSnapshot>('growth-snapshot');
  const groups=new Map<string,{post:PerformancePost;snap:PerformanceSnapshot;value:number;metric:string}[]>();
  for(const post of posts){if(!post.contentId||Date.parse(post.publishedAt)<Date.parse(periodStart))continue;const eligible=snaps.filter(s=>s.postKey===post.id&&s.timely&&s.targetHours===168&&s.status!=='unavailable').sort((a,b)=>b.observedAt.localeCompare(a.observedAt));const snap=eligible[0];if(!snap)continue;
    const visit=/visit|traffic|click|website/i.test(post.objective);const metric=snap.metrics.find(m=>m.value!==null&&(m.measurement==='cumulative'||m.measurement==='cumulative-ratio')&&(visit?/link clicks/i.test(m.name):/interactions organic|post engagement|feed posts > engagement/i.test(m.name)));
    if(!metric)continue;const key=JSON.stringify([post.platform,post.format,post.paid,post.objective,metric.fieldId,metric.definition,metric.measurement,metric.scope,post.family,post.template,post.language]);const entries=groups.get(key)??[];entries.push({post,snap,value:metric.value!,metric:metric.name});groups.set(key,entries);
  }
  const findings=[...groups].map(([,rows])=>({group:[rows[0].post.platform,rows[0].post.format,rows[0].post.paid,rows[0].post.objective,rows[0].post.family,rows[0].post.template,rows[0].post.language].join(' · '),cohort:JSON.stringify([rows[0].post.platform,rows[0].post.format,rows[0].post.paid,rows[0].post.objective,rows[0].snap.metrics.find(m=>m.name===rows[0].metric)?.fieldId,rows[0].snap.metrics.find(m=>m.name===rows[0].metric)?.definition,rows[0].snap.metrics.find(m=>m.name===rows[0].metric)?.measurement,rows[0].snap.metrics.find(m=>m.name===rows[0].metric)?.scope]),family:rows[0].post.family,paid:rows[0].post.paid,metric:rows[0].metric,objective:rows[0].post.objective,n:rows.length,ageHours:168,mean:rows.reduce((a,r)=>a+r.value,0)/rows.length,contentIds:rows.map(r=>r.post.contentId!),start:rows.map(r=>r.post.publishedAt).sort()[0],end:rows.map(r=>r.post.publishedAt).sort().at(-1)!,note:rows.length<5?'Sparse sample; no winning strategy established.':'Observational mean; promotion and audience differences can confound results.'}));
  const review:WeeklyReview={id:weekId(now),createdAt:periodEnd,periodStart,periodEnd,sampleSize:new Set(findings.flatMap(f=>f.contentIds)).size,findings,well:[],under:[],experiments:[],limitations:['Only comparable seven-day snapshots from the past 84 days are used. No comparison of raw views across networks.','Historical posts without approved content metadata are retained but excluded from family/language conclusions.','Promotion unknown remains distinct from absent. Unknown promotion cannot establish a winning strategy.','No validated enquiry conversion configuration exists; key events are not automatically enquiries.']};
  // Compare family groups only within the same platform, format, paid status, objective and metric.
  const compatible=new Map<string,typeof findings>();for(const f of findings){const key=f.cohort;const list=compatible.get(key)??[];list.push(f);compatible.set(key,list);}
  for(const list of compatible.values()){const eligible=list.filter(f=>f.n>=5&&f.paid!=='unknown').sort((a,b)=>b.mean-a.mean);if(eligible.length<2)continue;const high=eligible[0],low=eligible.at(-1)!;if(high.mean===low.mean)continue;review.well.push(`${high.group}: ${high.mean.toFixed(2)} ${high.metric}, n=${high.n}, vs ${low.mean.toFixed(2)} (n=${low.n}), seven-day age; ${high.start.slice(0,10)}–${high.end.slice(0,10)}.`);review.under.push(`${low.group}: lower observed ${low.metric}; observational evidence, no causal claim.`);
    if(review.experiments.length<2)review.experiments.push({family:low.family,variable:'hook',hypothesis:'A more specific opening may improve the objective metric; test before adopting.',change:'Change only the opening hook; preserve brand, format, language, objective and comparison age.',baselineIds:low.contentIds.slice(0,12)});
  }
  if(!review.well.length){review.well.push('Insufficient comparable evidence to identify strong performance.');review.under.push('Insufficient comparable evidence to identify underperformance.');review.experiments.push({family:'article',variable:'hook',hypothesis:'Provisional test: a practical question opening may encourage guide visits. No performance advantage is established.',change:'Alternate question and statement openings across comparable articles; hold format/language/objective fixed and measure seven-day Facebook link clicks.',baselineIds:[]});}
  g.db.set('growth-review','singleton',review);g.db.set('growth-review-history',review.id,review);return review;
}
