import {taggedDestination,platformCaption} from './growth-attribution.ts';
import {createHash,randomUUID} from 'node:crypto';
import {ContentStore} from './content-store.ts';
import {sourceWarnings,type Draft} from './content-schema.ts';
import {TigrisDelivery,type MediaDelivery} from './publishing-media.ts';
import {PublishingDB} from './publishing-db.ts';
import {accounts,intentSchema,nicosiaTime,SCHEDULE_HORIZON_DAYS,type Intent,type Job,type Platform,type Review} from './publishing-schema.ts';
export interface Provider {
 ready():Promise<boolean>;
 verify():Promise<void>;
 create(job:StoredJob):Promise<{id:string|null;url:string|null;receipt:unknown}>;
 reconcile(job:StoredJob):Promise<{state:'scheduled'|'published'|'failed'|'uncertain';id?:string;url?:string;publicationUrl?:string;error?:string;receipt?:unknown}>;
}
export type Snapshot={id:string;revision:number;renderId:string|null;input:Draft['input'];hashes:string[];assets:unknown[];intent:Intent|null;at:string};
type Approval={version:string;approvedAt:string;rightsNote:string;snapshot:Snapshot};
export type StoredJob=Job&{snapshot:Snapshot;media:string[];expires:number;receipt?:unknown;scheduledVerifiedAt?:string;attemptId:string};
const hash=(v:unknown)=>createHash('sha256').update(typeof v==='string'||Buffer.isBuffer(v)?v:JSON.stringify(v)).digest('hex');
const now=()=>new Date().toISOString();
function errorText(error:unknown){return error instanceof Error?error.message.slice(0,600):'Request failed. Retry the check.';}
export class Publisher {
 db:PublishingDB;store:ContentStore;delivery:MediaDelivery;connectionUrl:string;provider:Provider;
 constructor(root:string,provider:Provider,delivery:MediaDelivery=new TigrisDelivery(async()=>null),connectionUrl=''){this.db=new PublishingDB(root);this.store=new ContentStore(root);this.provider=provider;this.delivery=delivery;this.connectionUrl=connectionUrl;}
 close(){this.db.close();}
 async snapshot(id:string){
  const d=await this.store.get(id),intent=this.db.get<Intent>('intent',id);const issues=sourceWarnings(d.input);let at='';
  if(d.input.attribution){try{const expected=taggedDestination(d.input.attribution.destinationUrl,id);if(JSON.stringify(expected)!==JSON.stringify(d.input.attribution)||!d.input.caption.includes(expected.taggedUrl))issues.push('Campaign destination/tags changed or are missing from the approved caption. Regenerate attribution before review.');}catch{issues.push('Campaign destination or content ID is invalid.');}}
  if(!intent)issues.push('Choose and save the publishing date and destination accounts.');
  else {try{at=nicosiaTime(intent.localTime);}catch(e){issues.push(errorText(e));}if(intent.revision!==d.revision)issues.push('Draft revision changed. Save a new publishing plan.');}
  if(at){if(Date.parse(at)<Date.now()+5*60000)issues.push('Choose a time at least five minutes in the future.');if(Date.parse(at)>Date.now()+SCHEDULE_HORIZON_DAYS*86400000)issues.push(`Choose a time within ${SCHEDULE_HORIZON_DAYS} days.`);if(sourceWarnings(d.input,Date.parse(at)).length)issues.push('Source checks will be stale at publication. Recheck or choose an earlier time.');}
  if(d.renderState!=='rendered'||d.renderedRevision!==d.revision||!d.renderId||d.previewCount!==d.input.slides.length)issues.push('The final render failed or is outdated. Save and regenerate.');
  const hashes:string[]=[],assets:unknown[]=[];
  try{if(!d.renderId)throw new Error();const saved=JSON.parse((await this.store.read(`drafts/${id}/${d.renderId}/input.json`)).toString());if(JSON.stringify(saved)!==JSON.stringify(d.input))throw new Error();
   for(let i=0;i<d.input.slides.length;i++){const bytes=await this.store.preview(id,d.renderId,i);if(!bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])))throw new Error();if(bytes.length>8*1024*1024)issues.push(`Slide ${i+1} exceeds the 8 MB delivery limit.`);if(bytes.readUInt32BE(16)!==d.input.dimensions.width||bytes.readUInt32BE(20)!==d.input.dimensions.height)throw new Error();hashes.push(hash(bytes));}
  }catch{issues.push('Rendered files are missing, damaged, or do not match the saved input. Regenerate.');}
  for(const imageId of [...new Set(d.input.slides.map(s=>s.imageId).filter(Boolean))]){try{const {asset}=await this.store.asset(imageId!);assets.push(asset);if(asset.kind==='illustration')issues.push('Illustrative media cannot be published. Replace it with verified original media.');}catch{issues.push('An original media asset is missing or damaged.');}}
  const selected=intent?.destinations??[];
  if(new Set(d.input.platforms).size!==d.input.platforms.length)issues.push('Remove duplicate platforms.');
  if(intent&&(new Set(selected.map(x=>x.platform)).size!==selected.length||selected.some(x=>accounts[x.platform].id!==x.accountId)||JSON.stringify(selected.map(x=>x.platform).sort())!==JSON.stringify([...d.input.platforms].sort())))issues.push('Destinations must match the draft and verified Spitakimou accounts.');
  if(selected.some(x=>x.platform==='instagram')){const ratio=d.input.dimensions.width/d.input.dimensions.height;if(ratio<0.8||ratio>1.91||d.input.dimensions.width>1440)issues.push('Instagram feed images must have a 4:5 to 1.91:1 ratio and width at most 1440 px.');if((d.input.caption.match(/#[\p{L}\p{N}_]+/gu)??[]).length>5)issues.push('Instagram permits at most five hashtags.');if([...d.input.caption].length>2200)issues.push('Instagram caption exceeds 2,200 characters.');}
  if(selected.some(x=>x.platform==='facebook')&&!d.input.caption.trim())issues.push('Facebook feed posts require a caption.');
  const snapshot:Snapshot={id,revision:d.revision,renderId:d.renderId,input:d.input,hashes,assets,intent,at};
  return {snapshot,issues:[...new Set(issues)],version:hash(snapshot)};
 }
 async plan(raw:unknown){const intent=intentSchema.parse(raw);await this.store.get(intent.id);nicosiaTime(intent.localTime);for(const dest of intent.destinations)if(dest.accountId!==accounts[dest.platform].id)throw new Error('Incorrect destination account. Only verified Spitakimou accounts are allowed.');
  this.db.transaction(()=>{if(this.db.jobs<StoredJob>(intent.id).some(j=>['submitting','scheduled','published','uncertain'].includes(j.state)))throw new Error('This draft has an existing provider attempt. Resolve or cancel it in Metricool before planning another submission.');const old=this.db.get('intent',intent.id);if(JSON.stringify(old)!==JSON.stringify(intent))this.db.set('approval',intent.id,null);this.db.set('intent',intent.id,intent);});return this.review(intent.id);
 }
 async review(id:string):Promise<Review>{const {snapshot:s,issues,version}=await this.snapshot(id),approval=this.db.get<Approval>('approval',id),approved=approval?.version===version;return {id,revision:s.revision,version,renderId:s.renderId,hashes:s.hashes,caption:s.input.caption,captions:(s.intent?.destinations??[]).map(x=>({platform:x.platform,text:platformCaption(s.input,x.platform)})),destinations:s.intent?.destinations??[],localTime:s.intent?.localTime??'',at:s.at,timezone:'Europe/Nicosia',issues:[...issues,...(!approved?['Media rights need owner review and evidence for this exact artwork.']:[])],approved:!!approved&&issues.length===0,approvedAt:approved?approval.approvedAt:null,rightsNote:approved?approval.rightsNote:'',jobs:this.db.jobs<StoredJob>(id).map(publicJob),paused:this.db.get('pause')?.paused??true,deliveryReady:await this.delivery.ready(),writeReady:await this.provider.ready(),connectionUrl:this.connectionUrl,lastReconciledAt:this.db.get('reconciler')?.at??null,reconciliationError:this.db.get('reconciler')?.error??null};}
 /** Owner-only HTTP handler calls this. No CLI/RPC/tool exposes approval. */
 async approve(id:string,version:string,rightsNote:string){if(rightsNote.trim().length<20||rightsNote.length>1000)throw new Error('Record the rights basis for the brand, fonts and each original image (20–1,000 characters).');const check=await this.snapshot(id);if(check.version!==version)throw new Error('Artwork or plan changed. Reload and review the exact version.');if(check.issues.length)throw new Error(check.issues.join(' '));await this.provider.verify();
  // Re-read after the network check; a concurrent edit cannot inherit approval.
  const latest=await this.snapshot(id);if(latest.version!==version||latest.issues.length)throw new Error('Content changed during review. Reload.');
  this.db.set('approval',id,{version,approvedAt:now(),rightsNote:rightsNote.trim(),snapshot:latest.snapshot} satisfies Approval);return this.review(id);
 }
 pause(paused:boolean){this.db.set('pause','singleton',{paused,at:now()});return {paused};}
 async preflight(job:StoredJob){for(let i=0;i<job.media.length;i++){const response=await fetch(job.media[i],{redirect:'error',credentials:'omit',signal:AbortSignal.timeout(20000)});if(!response.ok||!response.headers.get('content-type')?.startsWith('image/png'))throw new Error('Approved media cannot be fetched anonymously. Check Tigris signed URL access and permissions.');const length=Number(response.headers.get('content-length'));if(length>8*1024*1024)throw new Error('Delivery response too large.');const reader=response.body?.getReader();if(!reader)throw new Error('Empty delivery response');const chunks:Uint8Array[]=[];let size=0;for(;;){const part=await reader.read();if(part.done)break;size+=part.value.length;if(size>8*1024*1024){await reader.cancel();throw new Error('Delivery response too large.');}chunks.push(part.value);}if(hash(Buffer.concat(chunks))!==job.snapshot.hashes[i])throw new Error('Public media bytes differ from approved artwork.');}}
 async submit(id:string,version:string){
  const approval=this.db.get<Approval>('approval',id),check=await this.snapshot(id);if(!approval||approval.version!==version||check.version!==version||check.issues.length)throw new Error('Current exact version must have owner approval and fresh sources. '+check.issues.join(' '));
  if(this.db.get('pause')?.paused??true)throw new Error('Publishing is paused. Resume new submissions in the dashboard. Already scheduled posts are unaffected.');
  await this.provider.verify();if(!await this.provider.ready())throw new Error('Reconnect Metricool publishing with read and write permission.');
  const latest=await this.snapshot(id);if(latest.version!==version||latest.issues.length)throw new Error('Content changed or became stale. Review again.');
  // One transaction protects double clicks, concurrent processes and every revision of a destination.
  this.db.transaction(()=>{if(this.db.get<Approval>('approval',id)?.version!==version)throw new Error('Owner approval was revoked. Review again.');if(this.db.get('pause')?.paused??true)throw new Error('Publishing is paused.');
   for(const dest of approval.snapshot.intent!.destinations){const jobs=this.db.jobs<StoredJob>(id),existing=jobs.find(j=>j.revision===approval.snapshot.revision&&j.platform===dest.platform);if(existing)continue;if(jobs.some(j=>j.platform===dest.platform&&j.state!=='cancelled'&&(j.submittedAt||j.state!=='failed')))throw new Error('An earlier version already has an attempt for this destination. Reconcile it first.');
    const job:StoredJob={id:randomUUID(),contentId:id,revision:approval.snapshot.revision,version,platform:dest.platform,state:'approved',at:approval.snapshot.at,updatedAt:now(),providerId:null,providerUrl:null,publicationUrl:null,error:null,checkedAt:null,submittedAt:null,snapshot:approval.snapshot,media:[],expires:Date.parse(approval.snapshot.at)+7*86400000,attemptId:randomUUID()};this.db.put(job);
   }
  });
  for(const candidate of this.db.jobs<StoredJob>(id).filter(j=>j.version===version)){
   const job=this.db.transaction(()=>{const current=this.db.jobs<StoredJob>(id).find(j=>j.id===candidate.id)!;if(this.db.get<Approval>('approval',id)?.version!==version)return null;if(current.state!=='approved'&&!(current.state==='failed'&&!current.submittedAt))return null;if(this.db.get('pause')?.paused??true)return null;const claimed={...current,attemptId:randomUUID(),state:'submitting' as const,updatedAt:now(),error:null};this.db.put(claimed);return claimed;});if(!job)continue;
   try{if(!job.media.length){job.media=await this.delivery.prepare(job,this.store);job.updatedAt=now();this.db.transaction(()=>{const current=this.db.jobs<StoredJob>(id).find(j=>j.id===job.id);if(current?.attemptId!==job.attemptId||current.state!=='submitting')throw new Error('Preparation lease expired. Retry safely.');this.db.put(job);});}await this.preflight(job);const current=await this.snapshot(id);if(current.version!==version||current.issues.length)throw new Error('Content changed before provider submission. Review again.');if(this.db.get('pause')?.paused??true)throw new Error('New submissions paused before provider call.');
    this.db.transaction(()=>{const current=this.db.jobs<StoredJob>(id).find(j=>j.id===job.id);if(current?.attemptId!==job.attemptId||current.state!=='submitting'||current.submittedAt)throw new Error('Submission claim changed. Reconcile status.');if(this.db.get('pause')?.paused??true)throw new Error('Publishing paused before submission.');job.submittedAt=now();job.updatedAt=now();this.db.put(job);}); // The attempt exists durably BEFORE the non-idempotent write.
    const result=await this.provider.create(job);Object.assign(job,{providerId:result.id,providerUrl:result.url,receipt:result.receipt,state:'uncertain',error:'Submission received. Saved provider payload has not yet been confirmed.',updatedAt:now()});this.db.transaction(()=>{const current=this.db.jobs<StoredJob>(id).find(j=>j.id===job.id);if(current?.attemptId===job.attemptId&&!['published','scheduled','cancelled'].includes(current.state))this.db.put(job);});
    await this.reconcileOne(job);
   }catch(e){Object.assign(job,{state:job.submittedAt?'uncertain':'failed',error:job.submittedAt?'Metricool may have accepted this request. Reconcile before any further action; it will not be submitted again.':errorText(e),updatedAt:now()});this.db.transaction(()=>{const current=this.db.jobs<StoredJob>(id).find(j=>j.id===job.id);if(current?.attemptId===job.attemptId&&!['scheduled','published','cancelled'].includes(current.state))this.db.put(job);});}
  }
  return this.review(id);
 }
 async reconcileOne(job:StoredJob){const before=JSON.stringify(job);const result=await this.provider.reconcile(job);this.db.transaction(()=>{if(JSON.stringify(this.db.jobs<StoredJob>(job.contentId).find(j=>j.id===job.id))!==before)return;Object.assign(job,{state:result.state,...('at' in result&&result.at?{at:result.at}:{}),...(result.state==='scheduled'?{scheduledVerifiedAt:now()}:{}),providerId:result.id??job.providerId,providerUrl:result.url??job.providerUrl,publicationUrl:result.publicationUrl??job.publicationUrl,error:result.error??null,checkedAt:now(),updatedAt:now(),receipt:result.receipt??job.receipt});this.db.put(job);});}
 async reconcile(){let error:string|null=null;for(const candidate of this.db.jobs<StoredJob>()){
   if(['approved','cancelled','published'].includes(candidate.state)||candidate.state==='failed'&&!candidate.submittedAt)continue;
   // A second worker must never reconcile/overwrite a live request. Requests time out at 20 s;
   // reserve two minutes for preflight, response persistence and plugin shutdown.
   if(candidate.state==='submitting'&&Date.now()-Date.parse(candidate.updatedAt)<180000)continue;
   if(candidate.state==='submitting'){const before=JSON.stringify(candidate);const recovered=this.db.transaction(()=>{if(JSON.stringify(this.db.jobs<StoredJob>(candidate.contentId).find(j=>j.id===candidate.id))!==before)return false;candidate.state=candidate.submittedAt?'uncertain':'failed';candidate.error=candidate.submittedAt?'Interrupted submission. Checking Metricool; no automatic resend.':'Interrupted before provider submission. You can retry.';this.db.put(candidate);return true;});if(!recovered||!candidate.submittedAt)continue;}
   try{await this.reconcileOne(candidate);}catch{error='Metricool reconciliation failed. Check authorization and retry; no posts were resubmitted.';this.db.transaction(()=>{const current=this.db.jobs<StoredJob>(candidate.contentId).find(j=>j.id===candidate.id);if(current?.attemptId!==candidate.attemptId||current.updatedAt!==candidate.updatedAt||current.state!==candidate.state)return;candidate.error=error;candidate.checkedAt=now();this.db.put(candidate);});}
  }this.db.set('reconciler','singleton',{at:now(),error});return {ok:!error};}
 cancel(id:string,version:string){this.db.transaction(()=>{const approval=this.db.get<Approval>('approval',id);if(approval?.version!==version)throw new Error('Approval version changed. Reload.');const jobs=this.db.jobs<StoredJob>(id).filter(j=>j.version===version);if(jobs.some(j=>j.submittedAt||j.state==='submitting'))throw new Error('Metricool MCP has no cancellation tool. Open the provider record and cancel there. Queue disappearance alone cannot confirm cancellation.');for(const j of jobs){j.state='cancelled';j.updatedAt=now();j.error='Cancelled locally before any provider submission.';this.db.put(j);}this.db.set('approval',id,null);});}
}
function publicJob(job:StoredJob):Job {const {id,contentId,revision,version,platform,state,at,updatedAt,providerId,providerUrl,publicationUrl,error,checkedAt,submittedAt}=job;return {id,contentId,revision,version,platform,state,at,updatedAt,providerId,providerUrl,publicationUrl,error,checkedAt,submittedAt};}
