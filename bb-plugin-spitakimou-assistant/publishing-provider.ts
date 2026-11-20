import {platformCaption} from './growth-attribution.ts';
import {accounts,type Platform} from './publishing-schema.ts';
import {type Provider,type StoredJob} from './publishing.ts';
import {PublishingConnection} from './publishing-connection.ts';
function parsePosts(result:any):{text:string;at:string;url:string|null}[]{const value=body(result);if(!Array.isArray(value?.rows))throw new Error('Unrecognized publication history');return value.rows.map((r:any)=>{if(!Array.isArray(r)||typeof r[0]!=='string'||!/^\d{14}$/.test(r[0])||typeof r[1]!=='string')throw new Error('Unrecognized publication row');const v=r[0],at=`${v.slice(0,4)}-${v.slice(4,6)}-${v.slice(6,8)}T${v.slice(8,10)}:${v.slice(10,12)}:${v.slice(12,14)}.000Z`;if(new Date(at).toISOString()!==at)throw new Error('Invalid publication time');let url:string|null=null;try{const u=new URL(r[2]);if(u.protocol==='https:'&&['www.instagram.com','instagram.com','www.facebook.com','facebook.com'].includes(u.hostname))url=u.href;}catch{}return {text:r[1],at,url};});}
export function body(result:any):any {if(result?.isError)throw new Error('Metricool refused this operation. Open the publishing connection and provider record.');if(result?.structuredContent)return result.structuredContent;return JSON.parse(result?.content?.find((x:any)=>x.type==='text')?.text??'null');}
export function providerLink(value:unknown){if(typeof value!=='string')return null;try{const u=new URL(value);return u.origin==='https://app.metricool.com'&&!u.username&&!u.password?u.href:null;}catch{return null;}}
export function createPayload(job:StoredJob){const platform=job.platform;return {blogId:'8183987',date:job.at,info:JSON.stringify({autoPublish:true,draft:false,text:platformCaption(job.snapshot.input,platform),media:job.media,providers:[{network:platform}],publicationDate:{dateTime:job.snapshot.intent!.localTime+':00',timezone:'Europe/Nicosia'},[platform+'Data']:{type:'POST'},shortener:false,firstCommentText:'',descendants:[],mediaAltText:job.snapshot.input.slides.map(s=>s.headline)})};}
function recordList(value:any):any[]{if(Array.isArray(value))return value;if(Array.isArray(value?.data))return value.data;if(value?.data&&typeof value.data==='object')return [value.data];if(value&&typeof value==='object'&&value.id)return [value];return [];}
/** Match the full saved payload. An unfamiliar provider shape always remains uncertain. */
export function matchesScheduled(record:any,job:StoredJob){
 const p=record.providers;if(!Array.isArray(p)||p.length!==1||p[0]?.network!==job.platform)return false;
 const date=record.publicationDate;if(!date||date.timezone!=='Europe/Nicosia'||date.dateTime!==job.snapshot.intent!.localTime+':00')return false;
 if(record.autoPublish!==true||record.draft!==false||record.text!==platformCaption(job.snapshot.input,job.platform))return false;
 const media=record.media;if(!Array.isArray(media)||media.length!==job.media.length)return false;
 return media.every((m:any,i:number)=>(typeof m==='string'?m:m?.url)===job.media[i]);
}
export class MetricoolPublisher implements Provider {
 connection:PublishingConnection;reads:{readTool(name:string,args:Record<string,unknown>):Promise<any>};
 constructor(connection:PublishingConnection,reads:{readTool(name:string,args:Record<string,unknown>):Promise<any>}){this.connection=connection;this.reads=reads;}
 ready(){return this.connection.ready();}
 async verify(){const brands=body(await this.reads.readTool('getBrandSettings',{}));const brand=brands?.data?.find((b:any)=>String(b.id)==='8183987'&&b.label==='spitakimou.cy'&&b.networksData?.instagramData===accounts.instagram.id&&b.networksData?.facebookData===accounts.facebook.id);if(!brand)throw new Error('Verified Spitakimou brand or destination accounts changed. Reconnect and check identity.');if(await this.ready()){const writable=body(await this.connection.call('getBrandSettings',{}));if(!writable?.data?.some((b:any)=>String(b.id)==='8183987'&&b.label==='spitakimou.cy'&&b.networksData?.instagramData===accounts.instagram.id&&b.networksData?.facebookData===accounts.facebook.id))throw new Error('The publishing authorization does not belong to the verified Spitakimou accounts. Reconnect the correct Metricool account.');}}
 async create(job:StoredJob){const receipt=body(await this.connection.call('createScheduledPost',createPayload(job)));const record=recordList(receipt)[0];return {id:record?.id?String(record.id):null,url:providerLink(record?.plannerUrl??receipt?.plannerUrl),receipt};}
 async reconcile(job:StoredJob){await this.verify();const from=new Date(Date.parse(job.at)-86400000).toISOString(),to=new Date(Date.parse(job.at)+86400000).toISOString();
 const queue=body(await this.reads.readTool('getScheduledPosts',{brandId:'8183987',fromDate:from,toDate:to,timezone:'Europe/Nicosia',extendedRange:false}));if(!Array.isArray(queue?.data))throw new Error('Metricool queue format is unrecognized.');
 const records=queue.data.filter((r:any)=>matchesScheduled(r,job));
 if(records.length===1){const r=records[0];if(!r.id)return {state:'uncertain' as const,error:'Saved payload matches, but Metricool returned no provider ID.',receipt:r};if(job.providerId&&String(r.id)!==job.providerId)return {state:'uncertain' as const,error:'Matching queue entry has a different provider ID. Review Metricool before proceeding.',receipt:r};return {state:'scheduled' as const,id:String(r.id),url:providerLink(r.plannerUrl)??undefined,receipt:r};}
 if(records.length>1)return {state:'uncertain' as const,error:'Multiple matching provider posts. Review and remove duplicates in Metricool; no resend will occur.'};
 if(Date.now()<Date.parse(job.at))return {state:'uncertain' as const,error:'Exact saved artwork, caption, destinations and time could not be confirmed in Metricool. Open the provider record; no resend will occur.'};
 // Analytics has incomplete coverage. A uniquely matching full caption, time and public post URL
 // is positive evidence; absence is never proof of failure, publication or cancellation.
 const metrics:Record<Platform,string[]>={instagram:['IGPO02','IGPO03','IGPO06'],facebook:['FBPO02','FBPO03','FBPO06']};const history=parsePosts(await this.reads.readTool('getAnalyticsDataByMetrics',{brandId:'8183987',from,to,metrics:metrics[job.platform]}));
 const hits=history.filter(p=>p.url&&new URL(p.url).hostname.replace(/^www\./,'')===(job.platform==='instagram'?'instagram.com':'facebook.com')&&p.text===platformCaption(job.snapshot.input,job.platform)&&p.url&&Math.abs(Date.parse(p.at)-Date.parse(job.at))<15*60000);
 if(hits.length===1&&job.providerId&&job.scheduledVerifiedAt)return {state:'published' as const,publicationUrl:hits[0].url!,receipt:{at:hits[0].at,url:hits[0].url},error:undefined};
 return {state:'uncertain' as const,error:'Publication is unverified. Metricool only lists scheduled posts and its Meta analytics may be incomplete. Review the provider record; queue disappearance is not proof of publication or cancellation.'};
 }
}
