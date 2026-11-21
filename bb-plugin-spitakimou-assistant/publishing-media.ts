import {createHash} from 'node:crypto';
import {S3Client,PutObjectCommand,GetObjectCommand,HeadBucketCommand} from '@aws-sdk/client-s3';
import {getSignedUrl} from '@aws-sdk/s3-request-presigner';
import {mediaBucketSchema,tigrisEndpoints} from './media-contract.ts';
import {ContentStore} from './content-store.ts';
import type {StoredJob} from './publishing.ts';
import {SCHEDULE_HORIZON_DAYS} from './publishing-schema.ts';
export type MediaConfig={endpoint:string;bucket:string;region:string;accessKeyId:string;secretAccessKey:string};
export interface MediaDelivery {ready():Promise<boolean>;prepare(job:StoredJob,store:ContentStore):Promise<string[]>;}
export class TigrisDelivery implements MediaDelivery {
 readConfig:()=>Promise<MediaConfig|null>;transport:typeof fetch;testClient?:S3Client;
 constructor(readConfig:()=>Promise<MediaConfig|null>,options:{fetch?:typeof fetch;client?:S3Client}={}){this.readConfig=readConfig;this.transport=options.fetch??fetch;this.testClient=options.client;}
 async config(){const c=await this.readConfig();if(!c||!tigrisEndpoints.includes(c.endpoint as any)||!mediaBucketSchema.safeParse(c.bucket).success||!c.accessKeyId||!c.secretAccessKey||c.region!=='auto')throw new Error('Connect a dedicated Tigris bucket in Setup & connections.');return c;}
 async ready(){try{await this.config();return true;}catch{return false;}}
 async client(){const c=await this.config();return {bucket:c.bucket,client:this.testClient??new S3Client({region:c.region,endpoint:c.endpoint,credentials:{accessKeyId:c.accessKeyId,secretAccessKey:c.secretAccessKey},requestChecksumCalculation:'WHEN_REQUIRED',maxAttempts:2})};}
 async check(){const {client,bucket}=await this.client();try{await client.send(new HeadBucketCommand({Bucket:bucket}),{abortSignal:AbortSignal.timeout(15000)});return {ok:true};}catch{throw new Error('Tigris bucket access could not be verified. Check private publishing media configuration.');}finally{client.destroy();}}
 key(job:StoredJob,index:number){return `spitakimou-content-approved/${job.contentId}/${job.version}/${index+1}-${job.snapshot.hashes[index]}.png`;}
 async prepare(job:StoredJob,store:ContentStore){
  if(Date.parse(job.at)>Date.now()+SCHEDULE_HORIZON_DAYS*86400000)throw new Error(`Scheduling is limited to ${SCHEDULE_HORIZON_DAYS} days ahead. Choose an earlier time and obtain fresh approval.`);
  const {client,bucket}=await this.client();const urls:string[]=[];try{for(let index=0;index<job.snapshot.hashes.length;index++){
   const bytes=await store.read(`drafts/${job.contentId}/${job.snapshot.renderId}/slide-${index+1}.png`);if(createHash('sha256').update(bytes).digest('hex')!==job.snapshot.hashes[index])throw new Error('Approved artwork hash changed. Regenerate and review.');
   const Key=this.key(job,index);await client.send(new PutObjectCommand({Bucket:bucket,Key,Body:bytes,ContentType:'image/png',ACL:'private',CacheControl:'private, max-age=0',Metadata:{sha256:job.snapshot.hashes[index],approval:job.version}}),{abortSignal:AbortSignal.timeout(20000)});
   const url=await getSignedUrl(client,new GetObjectCommand({Bucket:bucket,Key}),{expiresIn:7*86400});
   // A bucket-wide public policy would defeat expiring delivery. Fail closed; never change it.
   const unsigned=new URL(url);unsigned.search='';const anonymous=await this.transport(unsigned,{method:'HEAD',redirect:'error',signal:AbortSignal.timeout(15000)});if(anonymous.status!==403&&anonymous.status!==401)throw new Error('The bucket exposes approved objects without a signature, or privacy could not be verified. Use a private delivery prefix/bucket; no bucket policy has been changed.');
   urls.push(url);
  }return urls;}catch(e){if(e instanceof Error&&/^(Approved|The bucket|Tigris)/.test(e.message))throw e;throw new Error('Tigris upload failed. Check bucket permissions; no Metricool submission was sent.');}finally{client.destroy();}
 }
}
