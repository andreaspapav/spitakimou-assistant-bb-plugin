import type {ListingMeta,SourceDocument} from './growth-contract.ts';
import {extractDocument,fetchHtml} from './growth-sources.ts';

// Listings come from public results pages (structured JSON-LD) and are shortlisted before any detail page is read. Never a database.
const origin='https://www.spitakimou.com.cy';
export const districts=['nicosia','limassol','larnaca','paphos','famagusta'] as const;
export const deals=[['sale','for-sale'],['rent','to-rent']] as const;
const POOL_FETCHERS=4,SHORTLIST_FACTOR=2,MAX_DEEP_PAGE=60;

export type PoolListing={url:string;title:string;type:ListingMeta['type'];area:string;district:string;deal:'sale'|'rent';price:number;image:string};
type History={url:string;district:string;deal:string;type:string;agency:string|null;priceBand:string}[];

export const listingType=(title:string):ListingMeta['type']=>/goodwill|business transfer/i.test(title)?'excluded':/\b(land|plot|field)\b/i.test(title)?'plot':/apartment|flat|studio|penthouse/i.test(title)?'flat':/house|villa|maisonette|bungalow/i.test(title)?'house':'other';
export const priceBand=(deal:'sale'|'rent',price:number)=>deal==='sale'?(price<150000?'under-150k':price<300000?'150-300k':price<600000?'300-600k':'over-600k'):(price<800?'under-800':price<1500?'800-1500':'over-1500');

export function parseResults(html:string,deal:'sale'|'rent',district:string):PoolListing[]{
  const out:PoolListing[]=[];
  for(const m of html.matchAll(/<script type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g)){
    let json:any;try{json=JSON.parse(m[1]);}catch{continue;}
    for(const node of json['@graph']??[json]){for(const el of node?.mainEntity?.itemListElement??[]){
      const i=el.item;const price=Number(i?.offers?.price);const url=typeof i?.url==='string'?i.url:'';
      if(!url.startsWith(origin+'/en/listings/')||!(price>0)||typeof i.image!=='string'||!i.image.startsWith('https://'))continue;
      const title=String(i.name??'').replace(/\s+,/g,',').trim();const parts=title.split(',').map(s=>s.trim());
      out.push({url,title,type:listingType(title),area:parts.filter(p=>p.toLowerCase()!==district&&p!==parts[0]).join(', '),district,deal,price,image:i.image});
    }}
  }
  return out;
}
export const lastPage=(html:string)=>Math.max(1,...[...html.matchAll(/[?&]page=(\d+)/g)].map(m=>Number(m[1])));

export function parseDetail(html:string){
  let ld:any=null;for(const m of html.matchAll(/<script type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g)){try{const j=JSON.parse(m[1]);if(j['@type']==='RealEstateListing'){ld=j;break;}}catch{}}
  const agency=(html.match(/Listed by<\/h4>[\s\S]{0,1500}?alt="([^"]+?)(?:&#x27;|')s logo"/)?.[1]??null)?.replace(/&amp;/g,'&')??null;
  const prop=(n:string)=>{const v=(ld?.additionalProperty??[]).find((p:any)=>p.name===n)?.value;return typeof v==='number'?v:null;};
  const image=typeof ld?.image==='string'?ld.image:null;
  return {datePosted:typeof ld?.datePosted==='string'?ld.datePosted:null,description:typeof ld?.description==='string'?ld.description:'',bedrooms:prop('Bedrooms'),image,photos:image?galleryPhotos(html,image):[],price:Number(ld?.offers?.price)||null,agency};
}

// The page's route data lists the listing's gallery as consecutive image URLs that start with the structured-data image.
// Read only that run, in gallery order, so photos of similar listings elsewhere on the page are never picked up.
export function galleryPhotos(html:string,primary:string,max=12):string[]{
  // The structured-data copy of the image is followed by other fields; keep the longest run of image URLs that starts with it.
  const data=html.replace(/\\"/g,'"');let best:string[]=[];
  for(let at=data.indexOf(`"${primary}"`);at>=0;at=data.indexOf(`"${primary}"`,at+1)){
    const run=data.slice(at).match(/^(?:"https:\/\/[^"\s]+\.(?:jpe?g|png|webp)(?:\?[^"\s]*)?",?)+/i)?.[0]??'';
    const urls=[...new Set([...run.matchAll(/"(https:[^"]+)"/g)].map(m=>m[1]))];if(urls.length>best.length)best=urls;}
  return best.length?best.slice(0,max):[primary];
}

const slotPenalty=(h:{district:string;deal:string;type:string;agency:string|null;priceBand:string}[],c:{district:string;deal:string;type:string;agency:string|null;priceBand:string},w:{district:number;type:number;agency:number;band:number})=>
  h.filter(x=>x.district===c.district).length*w.district+h.filter(x=>x.type===c.type).length*w.type+(c.agency?h.filter(x=>x.agency===c.agency).length*w.agency:0)+h.filter(x=>x.priceBand===c.priceBand&&x.deal===c.deal).length*w.band;

// Cheap score from the results page only; used to choose which details are worth reading.
export function shortlist(pool:PoolListing[],history:History,size:number){
  const used=new Set(history.map(h=>h.url));const seen=new Set<string>();
  const fresh=pool.filter(p=>p.type!=='excluded'&&!used.has(p.url)&&!seen.has(p.url)&&seen.add(p.url));
  const picked:PoolListing[]=[];const chosen:History=[...history];
  while(picked.length<size&&picked.length<fresh.length){
    let best:PoolListing|null=null,bestScore=-Infinity;
    for(const p of fresh){if(picked.includes(p))continue;const meta={district:p.district,deal:p.deal,type:p.type,agency:null,priceBand:priceBand(p.deal,p.price)};
      const s=50+(p.type==='other'?-15:0)-slotPenalty(chosen.slice(-40),meta,{district:5,type:4,agency:0,band:3});if(s>bestScore){best=p;bestScore=s;}}
    if(!best)break;picked.push(best);chosen.push({url:best.url,district:best.district,deal:best.deal,type:best.type,agency:null,priceBand:priceBand(best.deal,best.price)});
  }
  return picked;
}

export function scoreDetail(p:PoolListing,d:ReturnType<typeof parseDetail>,now:number){
  const reasons:string[]=[];let score=50;
  const age=d.datePosted?(now-Date.parse(d.datePosted))/86400000:Infinity;
  if(age<=7){score+=10;reasons.push('posted within 7 days');}else if(age<=30){score+=5;reasons.push('posted within 30 days');}else if(!d.datePosted)reasons.push('posting date unknown');
  const len=d.description.trim().length;if(len>=250){score+=8;reasons.push('detailed description');}else if(len<80){score-=15;reasons.push('thin description');}
  if((p.type==='house'||p.type==='flat')&&d.bedrooms)score+=4;
  if(!d.image)score-=30;else if(d.photos.length<4){score-=10;reasons.push('fewer than four gallery photos for a carousel');}if(!d.agency)score-=3;if(p.type==='other'){score-=15;reasons.push('non-residential type');}
  return {score,reasons,datePosted:d.datePosted};
}

// Greedy choice with hard caps first, relaxed only if the pool cannot fill the quota.
export function selectListings(metas:ListingMeta[],history:History,quota:number){
  const caps={district:Math.ceil(quota/3),agency:2,rent:Math.ceil(quota*0.35)};const chosen:ListingMeta[]=[];
  for(const strict of [true,false]){
    while(chosen.length<quota){
      let best:ListingMeta|null=null,bestScore=-Infinity;
      for(const m of metas){if(chosen.includes(m))continue;
        if(strict&&(chosen.filter(x=>x.district===m.district).length>=caps.district||(m.agency&&chosen.filter(x=>x.agency===m.agency).length>=caps.agency)||(m.deal==='rent'&&chosen.filter(x=>x.deal==='rent').length>=caps.rent)))continue;
        const s=m.score-slotPenalty(history.slice(-40),m,{district:2,type:2,agency:4,band:1})-slotPenalty(chosen,m,{district:6,type:5,agency:8,band:4});
        if(s>bestScore){best=m;bestScore=s;}}
      if(!best)break;chosen.push(best);
    }
  }
  return chosen;
}

export async function collectListings(opts:{week:string;quota:number;history:History;fetcher?:typeof fetch;now?:number}){
  const fetcher=opts.fetcher??fetch,now=opts.now??Date.now(),gaps:string[]=[],pool:PoolListing[]=[];
  const weekNum=Math.floor(Date.parse(opts.week)/(7*86400000));
  const combos=deals.flatMap(([deal,slug])=>districts.map(d=>({deal:deal as 'sale'|'rent',slug,district:d as string})));
  let reads=0;
  const read=async(c:typeof combos[number],page:number)=>{reads++;const html=await fetchHtml(`${origin}/en/${c.slug}/property/${c.district}/all${page>1?`?page=${page}`:''}`,fetcher);return {html,items:parseResults(html,c.deal,c.district)};};
  const queue=combos.map((c,i)=>async()=>{
    try{const first=await read(c,1);pool.push(...first.items);
      // Page 1 is always read; one deeper page rotates weekly so the whole inventory is eventually seen.
      const max=Math.min(lastPage(first.html),MAX_DEEP_PAGE);if(max>1){const page=2+((weekNum*7+i*3)%(max-1));try{pool.push(...(await read(c,page)).items);}catch{gaps.push(`Listing results page ${page} unavailable for ${c.district} ${c.deal}.`);}}
    }catch{gaps.push(`Listing results unavailable for ${c.district} ${c.deal}. No listings inferred.`);}});
  await Promise.all(Array.from({length:POOL_FETCHERS},async()=>{for(let job=queue.shift();job;job=queue.shift())await job();}));
  if(!pool.length)return {documents:[] as SourceDocument[],metas:[] as ListingMeta[],gaps:[...gaps,'No public listings could be read. No listing post will be planned.'],considered:0};
  const short=shortlist(pool,opts.history,opts.quota*SHORTLIST_FACTOR);
  const documents:SourceDocument[]=[],metas:ListingMeta[]=[];
  await Promise.all(Array.from({length:POOL_FETCHERS},async()=>{for(let p=short.shift();p;p=short.shift()){
    try{const html=await fetchHtml(p.url,fetcher);const doc=extractDocument(html,p.url,new Date(now).toISOString());if(doc.text.length<100)throw new Error('thin');const d=parseDetail(html);const sc=scoreDetail(p,d,now);
      documents.push(doc);metas.push({key:doc.id,url:p.url,title:p.title,type:p.type,area:p.area,district:p.district,deal:p.deal,price:d.price??p.price,priceBand:priceBand(p.deal,d.price??p.price),agency:d.agency,bedrooms:d.bedrooms,datePosted:d.datePosted,imageUrl:d.image??p.image,photos:d.photos.length?d.photos:[d.image??p.image],score:sc.score,reasons:sc.reasons});
    }catch{gaps.push(`Listing unavailable: ${p.url}. Skipped.`);}}}));
  return {documents,metas,gaps,considered:pool.length,reads};
}
