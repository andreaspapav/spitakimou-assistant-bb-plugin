import {taggedDestination} from './growth-attribution.ts';
import {randomUUID} from 'node:crypto';
import {PublishingDB} from './publishing-db.ts';
import {ContentStore} from './content-store.ts';
import {renderDraft} from './content-render.ts';
import {sourceWarnings,hashtags,captionBody,MAX_HASHTAGS,LISTING_CAPTION_CHARS,type Draft} from './content-schema.ts';
import {generationConfigSchema,proposalSchema,type Batch,type GenerationConfig,type WeeklyReview} from './growth-contract.ts';
import {collectSources,sourceCandidates,rankCandidates} from './growth-sources.ts';
import {collectListings,selectListings} from './growth-listings.ts';

// Listing posts are carousels: cover, photo-only slides and one details slide (see CONTENT.md, Listing carousel).
const LISTING_SLIDES=6;
// The link goes above a closing hashtag line so tags stay last and the readable text stays together.
export function withLink(caption:string,url:string){const lines=caption.trim().split('\n');const last=lines.at(-1)!.trim();
  if(lines.length>1&&/^(#[\p{L}\p{N}_]+\s*)+$/u.test(last))return [...lines.slice(0,-1),url,'',last].join('\n').replace(/\n{3,}/g,'\n\n');return caption.trim()+'\n\n'+url;}

export function weekId(date=new Date()){
  const local=new Date(date.toLocaleString('en-US',{timeZone:'Europe/Nicosia'}));
  local.setDate(local.getDate()-(local.getDay()+6)%7);
  return `${local.getFullYear()}-${String(local.getMonth()+1).padStart(2,'0')}-${String(local.getDate()).padStart(2,'0')}`;
}
export class Growth {
  db:PublishingDB;store:ContentStore;root:string;
  constructor(root:string){this.root=root;this.db=new PublishingDB(root);this.store=new ContentStore(root);}
  close(){this.db.close();}
  // A config saved before listingsPerWeek existed is clamped rather than rejected, so status and the dashboard keep working.
  config(){const c=generationConfigSchema.parse(this.db.get('growth-config')??{});return {...c,listingsPerWeek:Math.min(c.listingsPerWeek,c.batchSize)};}
  configure(raw:unknown){const config=generationConfigSchema.parse(raw);if(config.listingsPerWeek>config.batchSize)throw new Error('listingsPerWeek cannot exceed items per week');this.db.set('growth-config','singleton',config);return config;}
  batches():Batch[]{return this.records<Batch>('growth-batch').sort((a,b)=>b.id.localeCompare(a.id));}
  records<T=any>(kind:string):T[]{return this.db.db.prepare('SELECT value FROM records WHERE kind=? ORDER BY rowid DESC LIMIT 5000').all(kind).map((r:any)=>JSON.parse(r.value));}
  batch(id=weekId()){const value=this.db.get<Batch>('growth-batch',id);if(!value)throw new Error('Prepare this weekly batch first.');return value;}
  put(batch:Batch){batch.updatedAt=new Date().toISOString();this.db.set('growth-batch',batch.id,batch);return batch;}
  async prepare(owner:string|null=null){
    const config=this.config();if(config.paused)throw new Error('Recurring generation is paused.');
    const id=weekId(),now=new Date().toISOString();
    const claimed=this.db.transaction(()=>{const old=this.db.get<Batch>('growth-batch',id);
      if(old&&old.state!=='collecting')return false;
      const lease=this.db.get('growth-collect-lease',id);if(lease&&lease.until>Date.now())throw new Error('Source collection is already running.');
      this.db.set('growth-collect-lease',id,{until:Date.now()+5*60000});
      this.put(old??{id,createdAt:now,updatedAt:now,deadline:new Date(Date.now()+config.maxMinutes*60000).toISOString(),state:'collecting',config,documents:[],candidates:[],items:[],gaps:[],error:null,ownerThread:owner});return true;});
    if(!claimed)return this.batch(id);
    try{const {documents,gaps}=await collectSources(config);
      // Listing history spans 60 days regardless of repeatDays so the same property is not re-posted soon.
      const batches=this.batches().filter(x=>x.id!==id),listingHistory=batches.filter(x=>Date.now()-Date.parse(x.createdAt)<60*86400000).flatMap(x=>x.items).filter(i=>i.listing).map(i=>({url:i.listing!.url,district:i.listing!.district,deal:i.listing!.deal,type:i.listing!.type,agency:i.listing!.agency,priceBand:i.listing!.priceBand}));
      const listings=config.listingsPerWeek?await collectListings({week:id,quota:config.listingsPerWeek,history:listingHistory}):{documents:[],metas:[],gaps:[],considered:0};
      documents.push(...listings.documents);gaps.push(...listings.gaps);
      const ranked=await rankCandidates(this.root,sourceCandidates(documents),documents,config);
      const b=this.batch(id);b.documents=documents;b.listingsConsidered=listings.considered;const review=this.db.get<WeeklyReview>('growth-review');const previousItems=batches.filter(x=>Date.now()-Date.parse(x.createdAt)<config.repeatDays*86400000).flatMap(x=>x.items);const recentPosts=this.records<any>('growth-post').filter(p=>Date.now()-Date.parse(p.publishedAt)<config.repeatDays*86400000);
      b.candidates=ranked.candidates.filter(c=>c.family!=='listing'||listings.metas.some(m=>m.key===c.key)).filter(c=>c.family==='listing'||!previousItems.some(i=>i.key===c.key||i.topic===c.topic)).map(c=>{const covered=c.family!=='listing'&&recentPosts.some(p=>(p.text??'').toLowerCase().includes(c.topic.toLowerCase()));const experiment=review?.experiments.some(e=>e.family===c.family);return {...c,score:c.score-(covered?1000:0)+(experiment?3:0),rationale:c.rationale+(experiment?' Small allocation to a recorded, provisional experiment.':'')};}).filter(c=>c.score>-500).sort((a,b)=>b.score-a.score);b.gaps=[...gaps,...ranked.errors];
      // Daily listings chosen by quality, freshness and variety; the remaining quota is one post from the least-used other family.
      const chosenListings=selectListings(listings.metas.filter(m=>b.candidates.some(c=>c.key===m.key)),listingHistory,config.listingsPerWeek);
      const others=[];const used=new Set<string>();for(const c of b.candidates)if(c.family!=='listing'&&!used.has(c.family)&&others.length<config.batchSize-config.listingsPerWeek){others.push(c);used.add(c.family);}
      const slot=(day:number,time:string)=>new Date(Date.now()+day*86400000).toLocaleDateString('en-CA',{timeZone:'Europe/Nicosia'})+'T'+time+' Europe/Nicosia';
      const toItem=(c:typeof b.candidates[number],proposedAt:string,listing?:typeof chosenListings[number])=>{const suggested=review?.experiments.find(e=>e.family===c.family);
        return {key:c.key,contentId:randomUUID(),family:c.family,topic:c.topic,objective:c.family==='article'||c.family==='listing'?'Qualified website visits':'Useful discovery and engagement',rationale:(listing?`Daily listing: score ${listing.score} (${listing.reasons.join(', ')||'no special signals'}); ${listing.district} ${listing.deal}, ${listing.type}, ${listing.priceBand}${listing.agency?', '+listing.agency:''}. `:'')+c.rationale+(suggested?` Proposed experiment: ${suggested.hypothesis}`:''),platforms:['instagram','facebook'],proposedAt,state:'planned' as const,error:null,...(listing?{listing}:{}),...(suggested?{experiment:{hypothesis:suggested.hypothesis,variable:suggested.variable,change:suggested.change,baselineIds:suggested.baselineIds.filter(x=>/^[a-f0-9-]{36}$/.test(x))}}:{})};};
      b.items=[...chosenListings.map((m,i)=>toItem(b.candidates.find(c=>c.key===m.key)!,slot(i+1,'18:00'),m)),...others.map((c,i)=>toItem(c,slot(3+i*2,'12:00')))];
      if(chosenListings.length<config.listingsPerWeek)b.gaps.push(`Only ${chosenListings.length}/${config.listingsPerWeek} eligible, unrepeated listings with complete data. No filler generated.`);
      if(others.length<config.batchSize-config.listingsPerWeek)b.gaps.push(`Only ${others.length}/${config.batchSize-config.listingsPerWeek} reliable non-listing posts. No filler generated.`);
      b.state=b.items.length?'ready':'partial';b.deadline=new Date(Date.now()+config.maxMinutes*60000).toISOString();return this.put(b);
    }catch{const b=this.batch(id);b.state='failed';b.error='Public source collection failed. Retry next run or inspect sources.';return this.put(b);}
    finally{this.db.set('growth-collect-lease',id,null);}
  }
  // Compact on purpose: full page text is fetched one item at a time with source(), so the agent does not read every page for every item.
  async context(id=weekId()){const batch=this.batch(id);const {drafts,errors}=await this.store.list();const planned=new Set(batch.items.map(i=>i.key));
    const slim={...batch,documents:batch.documents.filter(d=>batch.candidates.some(c=>planned.has(c.key)&&c.sourceId===d.id)).map(d=>({id:d.id,url:d.url,title:d.title,checkedAt:d.checkedAt,sha256:d.sha256,publishedAt:d.publishedAt,chars:d.text.length})),candidates:batch.candidates.filter(c=>planned.has(c.key)).map(c=>({...c,excerpt:c.excerpt.slice(0,1500)}))};
    const recentDrafts=drafts.sort((a,b)=>b.createdAt.localeCompare(a.createdAt)).slice(0,40).map(d=>({id:d.id,headline:d.input.headline,family:d.input.family,language:d.input.language,caption:d.input.caption.slice(0,160),sources:d.input.sources.map(s=>s.url)}));
    return {batch:slim,recentDrafts,errors,review:this.db.get<WeeklyReview>('growth-review'),publishedEvidence:this.records<any>('growth-post').filter(p=>Date.now()-Date.parse(p.publishedAt)<90*86400000).map(p=>({...p,text:(p.text??'').slice(0,200)})),recent:this.db.jobs().map((j:any)=>({contentId:j.contentId,platform:j.platform,state:j.state,at:j.at,publicationUrl:j.publicationUrl})),instructions:'Generate ONLY planned items. Run growth source KEY for the full checked page of the item you are writing. Preserve facts and rights. Save through growth accept, which cannot approve or publish. Timing is a proposal, never a publishing intent. When unavailable, mark a gap using growth finish.'};}
  source(key:string,id=weekId()){const b=this.batch(id);const item=b.items.find(i=>i.key===key);const candidate=b.candidates.find(c=>c.key===key);const doc=candidate&&b.documents.find(d=>d.id===candidate.sourceId);if(!item||!doc)throw new Error('Item is not in this weekly plan.');return {item,document:doc};}
  async accept(raw:unknown,renderer=renderDraft){
    const p=proposalSchema.parse(raw);const b=this.batch(p.batchId);if(this.config().paused)throw new Error('Generation is paused.');
    const item=b.items.find(i=>i.key===p.key),candidate=b.candidates.find(c=>c.key===p.key);if(!item||!candidate)throw new Error('Item is not in this weekly plan.');
    if(item.state==='rendered')return this.store.get(item.contentId);
    if(['completed','partial'].includes(b.state))throw new Error('Batch has finished; do not create additional drafts.');
    if(Date.now()>Date.parse(b.deadline))throw new Error('Batch workload deadline expired. Finish with a gap; no extra drafts.');
    const doc=b.documents.find(d=>d.id===candidate.sourceId)!;const input=p.input;
    if(input.family!==item.family||input.slides.length>(input.family==='listing'?LISTING_SLIDES:b.config.maxSlides)||input.platforms.length!==2||!input.platforms.includes('instagram')||!input.platforms.includes('facebook'))throw new Error('Keep the planned family, both platforms and configured slide limit.');
    if(sourceWarnings(input).length||!input.caption.trim()||!input.sources.some(s=>s.url===doc.url&&s.checkedAt===doc.checkedAt))throw new Error('Complete caption and checked source from the saved research are required.');
    if(b.config.language!=='mixed'&&input.language!==b.config.language)throw new Error('Use the configured language.');
    for(const slide of input.slides){if(input.family==='listing'&&!slide.imageId)throw new Error('Every listing slide needs an unchanged property photograph.');if(input.family==='tutorial'&&!slide.imageId)throw new Error('Every tutorial step needs an actual website screenshot.');if(slide.imageId){const {asset}=await this.store.asset(slide.imageId);if(input.family==='listing'&&asset.kind!=='photo'||input.family==='tutorial'&&asset.kind!=='screenshot'||asset.kind==='illustration')throw new Error('Use genuine original assets with provenance.');}}
    if(hashtags(input.caption).length>MAX_HASHTAGS)throw new Error(`Use at most ${MAX_HASHTAGS} specific hashtags.`);
    if(input.family==='listing'&&captionBody(input.caption).length>LISTING_CAPTION_CHARS)throw new Error(`Keep listing captions under ${LISTING_CAPTION_CHARS} characters of text; the details slide carries the facts.`);
    if(input.family==='listing'&&(input.slides.length<3||input.slides[0].listingRole!=='cover'||input.slides.at(-1)!.listingRole!=='details'||input.slides.some((x,i)=>i>0&&i<input.slides.length-1&&x.listingRole!=='photo')))throw new Error('Listing posts are carousels: a cover, 1–4 photo slides, then a details slide.');
    const claim=randomUUID();this.db.transaction(()=>{const lease=this.db.get('growth-item-lease',item.contentId);if(lease&&lease.until>Date.now())throw new Error('This item is already being generated.');this.db.set('growth-item-lease',item.contentId,{claim,until:Date.now()+3*60000});});
    try{
      let draft:Draft;try{draft=await this.store.get(item.contentId);}catch(e:any){if(e.code!=='ENOENT')throw e;const tagged=structuredClone(input);if(new URL(doc.url).hostname==='www.spitakimou.com.cy'){tagged.attribution=taggedDestination(doc.url,item.contentId);tagged.caption=withLink(tagged.caption,tagged.attribution.taggedUrl);}else{delete tagged.attribution;tagged.caption=withLink(tagged.caption,doc.url);}draft=await this.store.save(tagged,undefined,undefined,item.contentId);}
      // A restart adopts only this batch's reserved UUID and never rewrites it.
      this.db.transaction(()=>{const latest=this.batch(b.id);const current=latest.items.find(i=>i.key===p.key)!;Object.assign(current,{state:'saved',objective:draft.input.objective,experiment:p.experiment??current.experiment,error:null});latest.state='generating';this.put(latest);});
      if(draft.renderState!=='rendered'||draft.renderedRevision!==draft.revision)draft=await renderer(this.store,draft.id,draft.revision);
      this.db.transaction(()=>{const done=this.batch(b.id);const saved=done.items.find(i=>i.key===p.key)!;saved.state=draft.renderState==='rendered'?'rendered':'failed';saved.error=draft.error;this.put(done);});return draft;
    }catch(e){this.db.transaction(()=>{const failed=this.batch(b.id);const current=failed.items.find(i=>i.key===p.key)!;current.state='failed';current.error=e instanceof Error?e.message.slice(0,500):'Generation failed';this.put(failed);});throw e;}
    finally{this.db.transaction(()=>{if(this.db.get('growth-item-lease',item.contentId)?.claim===claim)this.db.set('growth-item-lease',item.contentId,null);});}
  }
  finish(id=weekId(),gap=''){return this.db.transaction(()=>{const b=this.batch(id);if(gap&&!b.gaps.includes(gap))b.gaps.push(gap.slice(0,1000));const done=b.items.filter(i=>i.state==='rendered').length;b.state=done===b.config.batchSize?'completed':done||!b.error?'partial':'failed';return this.put(b);});}
  recover(){for(const b of this.batches()){if(['collecting','ready','generating'].includes(b.state)&&Date.now()>Date.parse(b.deadline)+5*60000){b.state='failed';b.error='Generation did not finish within its bounded workload. Saved drafts retained; no automatic publishing.';this.put(b);}}}
}
