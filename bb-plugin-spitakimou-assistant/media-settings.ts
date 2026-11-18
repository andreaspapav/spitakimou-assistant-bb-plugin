import {z} from 'zod';
import {createHash} from 'node:crypto';
import {mediaSaveSchema,mediaBucketSchema,mediaPrefix,tigrisEndpoints,type MediaStatus} from './media-contract.ts';
import {TigrisDelivery,type MediaConfig} from './publishing-media.ts';
export const mediaSettingDescriptors={
 publishingBucket:{type:'string' as const,label:'Dedicated publishing bucket name',default:'',experimental_schema:mediaBucketSchema.or(z.literal(''))},
 publishingEndpoint:{type:'select' as const,label:'Tigris S3 endpoint',options:[...tigrisEndpoints],default:tigrisEndpoints[0]},
 publishingAccessKeyId:{type:'string' as const,label:'Publishing bucket access key ID',secret:true as const},
 publishingSecretAccessKey:{type:'string' as const,label:'Publishing bucket secret access key',secret:true as const},
 publishingMediaEnabled:{type:'boolean' as const,label:'Enable media delivery (confirm credentials are scoped to this dedicated bucket)',default:false}
};
export type MediaValues={publishingBucket:string;publishingEndpoint:string;publishingAccessKeyId?:string;publishingSecretAccessKey?:string;publishingMediaEnabled:boolean};
export type MediaPatch=Partial<{[K in keyof MediaValues]:MediaValues[K]|null}>;
export type SettingsAccess={get():Promise<MediaValues>;experimental_set(patch:MediaPatch):Promise<unknown>};
type Health={binding:string;at:string;ok:boolean};
const binding=(v:MediaValues)=>createHash('sha256').update(JSON.stringify([v.publishingBucket,v.publishingEndpoint,v.publishingAccessKeyId??'',v.publishingSecretAccessKey??'',v.publishingMediaEnabled])).digest('hex');
/** Credentials are provided explicitly through protected BB settings; no filesystem discovery. */
export class MediaSetup {
 settings:SettingsAccess;health:{get():Promise<Health|null>;set(value:Health|null):Promise<unknown>};probe:(config:MediaConfig)=>Promise<unknown>;
 constructor(settings:SettingsAccess,health:MediaSetup['health'],probe:MediaSetup['probe']=async config=>new TigrisDelivery(async()=>config).check()){this.settings=settings;this.health=health;this.probe=probe;}
 private configuredConfig(v:MediaValues):MediaConfig|null{if(!v.publishingMediaEnabled||!v.publishingAccessKeyId||!v.publishingSecretAccessKey||!mediaBucketSchema.safeParse(v.publishingBucket).success||!tigrisEndpoints.includes(v.publishingEndpoint as any))return null;return {bucket:v.publishingBucket,endpoint:v.publishingEndpoint,region:'auto',accessKeyId:v.publishingAccessKeyId,secretAccessKey:v.publishingSecretAccessKey};}
 async config():Promise<MediaConfig|null>{const values=await this.settings.get(),health=await this.health.get();if(!health?.ok||health.binding!==binding(values))return null;return this.configuredConfig(values);}
 async status():Promise<MediaStatus>{const v=await this.settings.get(),configured=!!this.configuredConfig(v),health=await this.health.get(),checked=configured&&health?.binding===binding(v)?health:null;const state=!configured?'not-configured':!checked?'needs-check':checked.ok?'connected':'error';return {bucket:v.publishingBucket,endpoint:tigrisEndpoints.includes(v.publishingEndpoint as any)?v.publishingEndpoint as MediaStatus['endpoint']:tigrisEndpoints[0],enabled:v.publishingMediaEnabled,accessKeySet:!!v.publishingAccessKeyId,secretKeySet:!!v.publishingSecretAccessKey,configured,state,checkedAt:checked?.at??null,prefix:mediaPrefix,message:state==='connected'?'Bucket access verified. No image was uploaded; upload and signed download checks run only for approved artwork.':state==='error'?'Bucket access check failed. Confirm the endpoint, bucket name and bucket-scoped key permissions, then retry.':state==='needs-check'?'Settings saved. Check bucket access before preparing your approved post.':'Connect your dedicated private bucket and provide its own scoped upload credentials.'};}
 async save(raw:unknown){const parsed=mediaSaveSchema.safeParse(raw);if(!parsed.success)throw new Error('Check the bucket name, endpoint and dedicated-key confirmation. Use a new dedicated bucket; credential fields accept at most 2,048 characters.');const input=parsed.data,previous=await this.settings.get();const changed=input.bucket!==previous.publishingBucket||input.endpoint!==previous.publishingEndpoint;const anyKey=!!input.accessKeyId||!!input.secretAccessKey;
  if(anyKey&&(!input.accessKeyId||!input.secretAccessKey)||changed&&!anyKey)throw new Error('Enter both credentials for a new bucket or endpoint. Existing credentials are never moved to another bucket.');
  if(!anyKey&&(!previous.publishingAccessKeyId||!previous.publishingSecretAccessKey))throw new Error('Enter both the access key ID and secret access key.');
  await this.settings.experimental_set({publishingBucket:input.bucket,publishingEndpoint:input.endpoint,publishingMediaEnabled:true,...(anyKey?{publishingAccessKeyId:input.accessKeyId,publishingSecretAccessKey:input.secretAccessKey}:{})});await this.health.set(null);return this.status();
 }
 async check(){const before=await this.settings.get(),config=this.configuredConfig(before);if(!config)throw new Error('Save the dedicated bucket and both credentials first.');let ok=false;try{await this.probe(config);ok=true;}catch{/* Never return SDK errors, keys, request headers or signed URLs. */}if(binding(await this.settings.get())!==binding(before))throw new Error('Storage settings changed during the check. Check again.');await this.health.set({binding:binding(before),at:new Date().toISOString(),ok});return this.status();}
 async disconnect(){await this.settings.experimental_set({publishingMediaEnabled:false,publishingBucket:'',publishingAccessKeyId:null,publishingSecretAccessKey:null});await this.health.set(null);return this.status();}
}
