// Batch listing carousels from a website export: order and slots, slides, drafts, renders and publishing plans.
// Deterministic except for the reviewed copy file (Greek area, locative, highlight, extras, hashtags). Never approves.
// Usage (from this plugin directory):
//   node --experimental-strip-types listing-batch.ts --listings LISTINGS.json --copy COPY.json --out DIR [--root BUSINESS_OPS] [--dry-run] [--exported-at ISO]
import {readFile,writeFile,mkdir,stat} from 'node:fs/promises';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {resolve,join} from 'node:path';
import {ContentStore} from './content-store.ts';
import {renderDraft} from './content-render.ts';
import {draftInputSchema,captionBody,contentWarnings,hashtags,LISTING_CAPTION_CHARS,uuid} from './content-schema.ts';
import {taggedDestination} from './growth-attribution.ts';
import {withLink} from './growth.ts';

const exec=promisify(execFile);
const SCHEDULE={start:'2026-11-22',end:'2026-12-09',dailyTime:'18:00',saturdayTime:'10:00'};
const DESTINATIONS=[{platform:'instagram',accountId:'spitakimou.cy'},{platform:'facebook',accountId:'100968922499497'}];
const CTA='Όλη η αγγελία στο spitakimou.com.cy';
const FOOTNOTE='Ζητούμενη τιμή, χωρίς ΦΠΑ';
const RIGHTS='Owner-confirmed 19 Nov 2026: every listing on Spitakimou is shared with the site with the agency\'s permission to advertise it; photo unchanged, watermark kept.';
const CITY:Record<string,string>={nicosia:'Λευκωσία',limassol:'Λεμεσός',larnaca:'Λάρνακα',paphos:'Πάφος',famagusta:'Αμμόχωστος'};
// "Πλήρως επιπλωμένο" overflows the fact card at its minimum size, so the shorter form is used (owner text is shortened, as the render rule asks).
const FURNISHING:Record<string,string>={fully:'Επιπλωμένο',semi:'Ημιεπιπλωμένο',un:'Χωρίς έπιπλα',apli:'Μόνο ηλεκτρικές συσκευές'};
const DAY=864e5;

type Listing={id:string;url:string;ref:string;saleType:'sale'|'rent';type:'flats'|'houses'|'land'|'other';city:string;area:string;price:number;price_per_m2:number|null;beds:number;baths:number;size_m2:number;plot_m2:number|null;energy:string|null;furnishing:string|null;photos:string[];photo_count:number;description:string;agency:string};
type Copy={areaEl:string;locative:string;highlight:string;extras:string[];hashtags:string[]};

const grouped=(n:number)=>String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g,'.');
const money=(n:number)=>`€${grouped(n)}`;
const bedsWord=(n:number)=>n===1?'1 υπνοδωματίου':`${n} υπνοδωματίων`;
const iso=(t:number)=>new Date(t).toISOString().slice(0,10);
const deal=(x:Listing)=>x.saleType==='rent'?{verb:'ενοικίαση',eyebrow:'Ενοικιάζεται',period:'/ μήνα'}:{verb:'πώληση',eyebrow:'Πωλείται',period:'+ ΦΠΑ'};
const cityEl=(x:Listing)=>{const c=CITY[x.city];if(!c)throw new Error(`${x.ref}: unknown city ${x.city}`);return c;};
const classOf=(x:Listing)=>x.saleType==='rent'?'rent':x.type==='land'?'land':'sale';

export function typeLabel(x:Listing){
  if(x.type==='land')return 'Οικόπεδο';
  if(x.type==='other')return 'Κτίριο κατοικιών';
  const base=x.type==='flats'?'Διαμέρισμα':'Μονοκατοικία';
  return x.beds?`${base} ${bedsWord(x.beds)}`:base;
}

// Pixel size from the PNG or JPEG header; null when unknown (the renderer still checks it).
export function imageSize(bytes:Buffer):{width:number;height:number}|null{
  if(bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])))return {width:bytes.readUInt32BE(16),height:bytes.readUInt32BE(20)};
  if(bytes[0]!==255||bytes[1]!==216)return null;
  let i=2;
  while(i+3<bytes.length){
    if(bytes[i]!==255){i++;continue;}
    const m=bytes[i+1];
    if(m===255){i++;continue;}
    if((m>=0xc0&&m<=0xcf)&&m!==0xc4&&m!==0xc8&&m!==0xcc)return {height:bytes.readUInt16BE(i+5),width:bytes.readUInt16BE(i+7)};
    if(m===0xd8||m===0x01||(m>=0xd0&&m<=0xd7)){i+=2;continue;}
    i+=2+bytes.readUInt16BE(i+2);
  }
  return null;
}
// The renderer refuses a full-frame photo enlarged more than twice (content-render.ts); the default frame is 1080×1350.
export const fitsFullFrame=(size:{width:number;height:number}|null,frame={width:1080,height:1350})=>!size||(size.width*2>=frame.width&&size.height*2>=frame.height);

export function facts(x:Listing){
  const out:{label:string;value:string;icon:string}[]=[];
  if(x.beds>0)out.push({label:'Υπνοδωμάτια',value:String(x.beds),icon:'bed'});
  if(x.baths>0)out.push({label:'Μπάνια',value:String(x.baths),icon:'bath'});
  if(x.size_m2>0)out.push({label:'Εσωτερικός χώρος',value:`${grouped(x.size_m2)} τ.μ.`,icon:'area'});
  if(x.plot_m2)out.push({label:'Οικόπεδο',value:`${grouped(x.plot_m2)} τ.μ.`,icon:'plot'});
  // Only real energy classes; the export's "In Progress" is not a class and is left off.
  if(x.energy&&/^[A-G]$/.test(x.energy))out.push({label:'Ενεργειακή κλάση',value:x.energy,icon:'energy'});
  if(x.furnishing){const f=FURNISHING[x.furnishing];if(!f)throw new Error(`${x.ref}: unknown furnishing ${x.furnishing}`);out.push({label:'Επίπλωση',value:f,icon:'built'});}
  return out.slice(0,6);
}

export function caption(x:Listing,c:Copy){
  const d=deal(x);
  const line1=`${typeLabel(x)} προς ${d.verb} ${c.locative}, ${cityEl(x)} · ${money(x.price)} ${d.period}`;
  const line3=`Σύρετε για φωτογραφίες και λεπτομέρειες. Καταχώριση από ${x.agency} (κωδ. ${x.ref}).`;
  return [line1,c.highlight,line3,c.hashtags.join(' ')].join('\n');
}

// Cover, photo-only slides in agency order, then one details slide over photo 2 (photos[1]).
export function slides(x:Listing,c:Copy,ids:string[]){
  const n=ids.length,d=deal(x),type=typeLabel(x),location=`${c.areaEl}, ${cityEl(x)}`,price=money(x.price);
  const ppa=x.price_per_m2?`${money(x.price_per_m2)} / τ.μ.`:undefined;
  const out:Record<string,unknown>[]=[{listingRole:'cover',headline:`${type}, ${location}`,imageId:ids[0],location,price,listing:{pricePeriod:d.period}}];
  for(let i=1;i<n;i++)out.push({listingRole:'photo',headline:type,imageId:ids[i]});
  out.push({listingRole:'details',headline:type,eyebrow:d.eyebrow,location,price,footnote:FOOTNOTE,points:c.extras,imageId:ids[1],
    listing:{deal:x.saleType,typeLabel:type,agency:x.agency,reference:x.ref,pricePeriod:d.period,...(ppa?{pricePerArea:ppa}:{}),facts:facts(x)}});
  return out;
}

export function draftInput(x:Listing,c:Copy,ids:string[],checkedAt:string){
  const d=deal(x);
  return {family:'listing',objective:`Carousel for Spitakimou listing ${x.ref}`,language:'el',platforms:['instagram','facebook'],
    headline:`${typeLabel(x)} προς ${d.verb} ${c.locative}, ${cityEl(x)}`,caption:caption(x,c),cta:CTA,
    sources:[{url:x.url,label:`Αγγελία ${x.ref}`,checkedAt,note:'Website listing export (owner).'}],sourceState:'verified',
    tags:{hook:'statement',cta:'visit-site',theme:x.saleType==='rent'?'renting':'buying',slide1PreviewsContent:true,priceInHook:true},
    slides:slides(x,c,ids)};
}

// Consecutive posts should differ in city, agency and deal type where possible; rentals and land spread evenly.
export function order(listings:Listing[]){
  const pool=[...listings].sort((a,b)=>b.photo_count-a.photo_count||b.description.length-a.description.length||a.ref.localeCompare(b.ref));
  const totals:Record<string,number>={};for(const x of pool)totals[classOf(x)]=(totals[classOf(x)]??0)+1;
  const placed:Record<string,number>={};const out:Listing[]=[];let prev:Listing|null=null;
  const less=(a:number[],b:number[])=>{for(let k=0;k<a.length;k++)if(a[k]!==b[k])return a[k]<b[k];return false;};
  while(pool.length){
    // The largest remaining agency goes first among equals, so a dominant agency is spread out instead of bunched at the end.
    const remainingAgency:Record<string,number>={};for(const x of pool)remainingAgency[x.agency]=(remainingAgency[x.agency]??0)+1;
    // The first slot takes the strongest listing; the rules below apply from the second slot.
    let best:number=prev?-1:0,bestKey:number[]=[];
    if(prev)pool.forEach((x,i)=>{
      const penalty=prev?(x.city===prev.city?1:0)+(x.agency===prev.agency?1:0)+(x.saleType===prev.saleType&&x.type===prev.type?1:0):0;
      const sameClass=prev&&classOf(prev)===classOf(x)?1:0;
      const key=[penalty,sameClass,-remainingAgency[x.agency],(placed[classOf(x)]??0)/totals[classOf(x)],i];
      if(best<0||less(key,bestKey)){best=i;bestKey=key;}
    });
    const [next]=pool.splice(best,1);out.push(next);placed[classOf(next)]=(placed[classOf(next)]??0)+1;prev=next;
  }
  return out;
}

// Daily 18:00 across the window, then Saturday 10:00 extras only if needed, then one more daily slot per remaining listing.
export function slotsFor(count:number){
  const window:string[]=[],saturdays:string[]=[];
  for(let t=Date.parse(`${SCHEDULE.start}T00:00:00Z`);t<=Date.parse(`${SCHEDULE.end}T00:00:00Z`);t+=DAY){
    window.push(`${iso(t)}T${SCHEDULE.dailyTime}`);
    if(new Date(t).getUTCDay()===6)saturdays.push(`${iso(t)}T${SCHEDULE.saturdayTime}`);
  }
  const slots=[...window];
  for(const s of saturdays)if(slots.length<count)slots.push(s);
  let next=Date.parse(`${SCHEDULE.end}T00:00:00Z`)+DAY;
  const beyond:string[]=[];
  while(slots.length<count){const s=`${iso(next)}T${SCHEDULE.dailyTime}`;slots.push(s);beyond.push(s);next+=DAY;}
  return {slots:slots.sort().slice(0,count),beyond};
}

export function validateCopy(x:Listing,c:Copy|undefined){
  if(!c)throw new Error(`${x.ref}: no copy`);
  if(!c.areaEl.trim()||!c.locative.trim())throw new Error(`${x.ref}: area and locative required`);
  if([...c.highlight].length>110)throw new Error(`${x.ref}: highlight over 110 characters`);
  if(c.extras.length<1||c.extras.length>4||c.extras.some(e=>[...e].length>40))throw new Error(`${x.ref}: 1–4 extras, each at most 40 characters`);
  if(c.hashtags.length<3||c.hashtags.length>5||c.hashtags.some(h=>!/^#[\p{L}\p{N}_]+$/u.test(h)))throw new Error(`${x.ref}: 3–5 single-word hashtags required`);
  const body=captionBody(caption(x,c));
  if(body.length>LISTING_CAPTION_CHARS)throw new Error(`${x.ref}: caption text ${body.length} characters`);
  if(hashtags(caption(x,c)).length!==c.hashtags.length)throw new Error(`${x.ref}: hashtag parse mismatch`);
}

function args(argv:string[]){
  const out:Record<string,string|boolean>={};
  for(let i=0;i<argv.length;i++){const a=argv[i];if(a==='--dry-run')out.dryRun=true;else if(a.startsWith('--'))out[a.slice(2)]=argv[++i];}
  return out;
}

async function main(){
  const a=args(process.argv.slice(2));
  if(!a.listings||!a.copy||!a.out)throw new Error('Usage: --listings FILE --copy FILE --out DIR [--root DIR] [--dry-run] [--exported-at ISO]');
  const listings:Listing[]=JSON.parse(await readFile(String(a.listings),'utf8'));
  const copyFile=JSON.parse(await readFile(String(a.copy),'utf8'));
  const copy:Record<string,Copy>=copyFile.listings;
  const checkedAt=a['exported-at']?String(a['exported-at']):(await stat(String(a.listings))).mtime.toISOString();
  const out=resolve(String(a.out));await mkdir(out,{recursive:true});
  const ids=new Set(listings.map(x=>x.id));if(ids.size!==listings.length)throw new Error('Duplicate listing IDs');

  const ordered=order(listings);
  const {slots,beyond}=slotsFor(ordered.length);
  const schedule=ordered.map((x,i)=>({n:i+1,localTime:slots[i],id:x.id,ref:x.ref,city:cityEl(x),area:copy[x.ref]?.areaEl??x.area,saleType:x.saleType,type:x.type,agency:x.agency,photos:Math.min(x.photos.length,7)}));
  await writeFile(join(out,'schedule.json'),JSON.stringify({window:SCHEDULE,checkedAt,beyondWindow:beyond,schedule},null,2)+'\n',{mode:0o600});

  // Consecutive-post check, reported rather than hidden.
  let clashes=0;for(let i=1;i<ordered.length;i++){const p=ordered[i-1],x=ordered[i];if(p.city===x.city||p.agency===x.agency||(p.saleType===x.saleType&&p.type===x.type))clashes++;}

  const resultsPath=join(out,'results.json');
  const results:Record<string,any>=await readFile(resultsPath,'utf8').then(t=>JSON.parse(t),()=>({}));
  const store=a.dryRun?null:new ContentStore(resolve(String(a.root??process.env.SPITAKIMOU_ROOT??'')));
  const bb=process.env.BB_CLI||'bb';

  for(const [i,x] of ordered.entries()){
    const row=schedule[i];
    const prior=results[x.id];
    if(prior?.status==='planned'){console.log(`${row.n} ${x.ref} already planned`);continue;}
    try{
      validateCopy(x,copy[x.ref]);
      if(a.dryRun){
        // Placeholder asset IDs: the real run imports photos and replaces them.
        const placeholder=Array.from({length:Math.min(x.photos.length,7)},()=>crypto.randomUUID());
        const input=draftInputSchema.parse(draftInput(x,copy[x.ref],placeholder,checkedAt));
        const warn=contentWarnings(input);
        console.log(`${row.n} ${x.ref} ok · ${[...input.caption].length} chars · ${input.slides.length} slides${warn.length?' · '+warn.join('; '):''}`);
        continue;
      }
      // Photos: reuse imported assets by URL; a failed download is dropped and reported.
      const existing=new Map((await store!.assets()).filter(s=>s.kind==='photo').map(s=>[s.sourceUrl,s.id]));
      const photoIds:string[]=[],dropped:string[]=[];
      for(const url of x.photos){
        try{
          const known=existing.get(url);
          const bytes=known?(await store!.asset(known)).bytes:Buffer.from(await (await fetch(url,{signal:AbortSignal.timeout(30000)})).arrayBuffer());
          // Too small for a full frame: dropped before import, so the next usable photo takes its place in agency order.
          const size=imageSize(bytes);
          if(!fitsFullFrame(size)){dropped.push(`${url}: ${size!.width}×${size!.height} too small for a full frame`);continue;}
          let id=known;
          if(!id){const asset=await store!.addAsset(bytes,{kind:'photo',sourceUrl:url,credit:x.agency,rights:RIGHTS});id=asset.id;existing.set(url,id);}
          photoIds.push(id);
        }catch(e){dropped.push(`${url}: ${(e as Error).message}`);}
      }
      if(photoIds.length<4){results[x.id]={ref:x.ref,status:'skipped',reason:`${photoIds.length} usable photos`,dropped};await writeFile(resultsPath,JSON.stringify(results,null,2));console.log(`${row.n} ${x.ref} skipped`);continue;}

      // Save, attribute, save again with the link in place, render, then save the plan.
      const input0=draftInput(x,copy[x.ref],photoIds,checkedAt);
      let draftId:string=prior?.draftId;
      let revision:number;
      if(!draftId){const d=await store!.save(input0);draftId=d.id;revision=d.revision;}
      else{const d=await store!.get(draftId);revision=(await store!.save(input0,draftId,d.revision)).revision;}
      uuid.parse(draftId);
      const attribution=taggedDestination(x.url,draftId);
      const input1={...input0,attribution,caption:withLink(input0.caption,attribution.taggedUrl)};
      const saved=await store!.save(input1,draftId,revision);
      const rendered=await renderDraft(store!,draftId,saved.revision);
      if(rendered.renderState!=='rendered'){results[x.id]={ref:x.ref,status:'render-failed',draftId,revision:saved.revision,error:rendered.error,dropped};await writeFile(resultsPath,JSON.stringify(results,null,2));console.log(`${row.n} ${x.ref} render failed: ${rendered.error}`);continue;}
      const localTime=row.localTime;
      const plan=await exec(bb,['spitakimou-assistant','publishing','plan','--input-json',JSON.stringify({id:draftId,revision:rendered.revision,localTime,destinations:DESTINATIONS}),'--json']);
      results[x.id]={ref:x.ref,status:'planned',draftId,revision:rendered.revision,localTime,previews:rendered.previewCount,dropped,plan:plan.stdout.slice(0,500)};
      await writeFile(resultsPath,JSON.stringify(results,null,2));
      console.log(`${row.n} ${x.ref} planned ${localTime} draft ${draftId} rev ${rendered.revision}`);
    }catch(e){
      results[x.id]={ref:x.ref,status:'failed',error:(e as Error).message.slice(0,500)};
      await writeFile(resultsPath,JSON.stringify(results,null,2));
      console.log(`${row.n} ${x.ref} failed: ${(e as Error).message}`);
    }
  }
  console.log(`consecutive clashes: ${clashes}; slots beyond window: ${beyond.join(', ')||'none'}`);
}

if(process.argv[1]?.endsWith('listing-batch.ts'))await main();
