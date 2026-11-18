import {writeFile,rename,mkdir,readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {randomBytes} from 'node:crypto';
import type {MetricoolConnection} from './metricool.ts';

type Post={at:string;text:string;url:string|null};
export function parseMetricoolTime(value:unknown):string {
  if(typeof value!=='string'||!/^\d{14}$/.test(value))throw new Error('Invalid Metricool timestamp');
  const v=value, iso=`${v.slice(0,4)}-${v.slice(4,6)}-${v.slice(6,8)}T${v.slice(8,10)}:${v.slice(10,12)}:${v.slice(12,14)}.000Z`;
  const date=new Date(iso);if(!Number.isFinite(date.getTime())||date.toISOString()!==iso)throw new Error('Invalid Metricool timestamp');return iso;
}
export function parsePosts(result:any):Post[]{
  if(result?.isError)throw new Error('Metricool history failed');
  const value=JSON.parse(result?.content?.find((x:any)=>x.type==='text')?.text??'null');
  if(!Array.isArray(value?.rows))throw new Error('Unexpected history response');
  return value.rows.map((row:any)=>{if(!Array.isArray(row)||row.length<3||typeof row[1]!=='string')throw new Error('Unexpected history row');
    const at=parseMetricoolTime(row[0]);let url:string|null=null;
    if(row[2]){const parsed=new URL(row[2]);if(parsed.protocol==='https:'&&['www.instagram.com','www.facebook.com','instagram.com','facebook.com'].includes(parsed.hostname))url=parsed.href;}
    return {at,text:row[1].slice(0,500),url};});
}
function body(result:any){if(result?.isError)throw new Error('Metricool read failed');return JSON.parse(result?.content?.find((x:any)=>x.type==='text')?.text??'null');}
async function save(path:string,value:unknown){await mkdir(join(path,'..'),{recursive:true,mode:0o700});const tmp=path+'.'+randomBytes(6).toString('hex')+'.tmp';await writeFile(tmp,JSON.stringify(value,null,2)+'\n',{mode:0o600});await rename(tmp,path);}
export async function syncSocial(connection:MetricoolConnection,root:string,now=new Date()){
  const path=join(root,'reports','social-sync.json');let previous:any={};try{previous=JSON.parse(await readFile(path,'utf8'));}catch{}
  const result:any={...previous,attemptedAt:now.toISOString(),state:'failed',error:'Metricool sync failed; last successful results may be stale.'};
  try{
    const brands=body(await connection.readTool('getBrandSettings',{}));
    const brand=brands?.data?.find((b:any)=>b.id===8183987&&b.label==='spitakimou.cy'&&b.networksData?.instagramData==='spitakimou.cy'&&b.networksData?.facebookData==='100968922499497');
    if(!brand)throw new Error('Expected brand or accounts missing');
    const from='2020-01-01T00:00:00+00:00',to=now.toISOString().replace('.000Z','Z');
    const analytics=async(metrics:string[])=>body(await connection.readTool('getAnalyticsDataByMetrics',{brandId:String(brand.id),from,to,metrics}));
    const identity=await analytics(['BRIN01','BRIN03','BRIN10']);
    if(identity?.rows?.length!==1||JSON.stringify(identity.rows[0])!==JSON.stringify(['spitakimou.cy','Spitakimou','spitakimou.cy']))throw new Error('Account identity could not be verified');
    const history=async(metrics:string[])=>parsePosts(await connection.readTool('getAnalyticsDataByMetrics',{brandId:String(brand.id),from,to,metrics}));
    const ig=[...await history(['IGPO02','IGPO03','IGPO06']),...await history(['IGRE02','IGRE03','IGRE06'])].sort((a,b)=>b.at.localeCompare(a.at));
    const fb=[...await history(['FBPO02','FBPO03','FBPO06']),...await history(['FBRE02','FBRE05','FBRE06'])].sort((a,b)=>b.at.localeCompare(a.at));
    const end=new Date(now.getTime()+365*86400000).toISOString();
    const queue=body(await connection.readTool('getScheduledPosts',{brandId:String(brand.id),fromDate:to,toDate:end,timezone:brand.timezone}));
    if(!Array.isArray(queue?.data))throw new Error('Unexpected queue response');
    // Non-empty queue semantics must be verified before counting by platform or status.
    const queueState=queue.data.length===0?'empty':'unclassified';
    Object.assign(result,{state:'success',error:null,syncedAt:now.toISOString(),rangeStart:from,queueEnd:end,
      platforms:{instagram:{name:'spitakimou.cy',recent:ig.slice(0,5)},facebook:{name:'Spitakimou',recent:fb.slice(0,5)}},queueState});
  }catch{/* Preserve the previous successful snapshot without reporting unknown as empty. */}
  await save(path,result);return result;
}
