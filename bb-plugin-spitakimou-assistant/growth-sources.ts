import {createHash} from 'node:crypto';
import {ContentStore} from './content-store.ts';
import type {Candidate,GenerationConfig,SourceDocument} from './growth-contract.ts';
const origin='https://www.spitakimou.com.cy';
export function publicSource(value:string){const u=new URL(value,origin);if(u.origin!==origin||u.username||u.password||/^\/(api|admin)(\/|$)/.test(u.pathname)||/\/me\//.test(u.pathname))throw new Error('Only public first-party website sources are allowed');u.hash='';return u.href;}
export function newsSource(value:string){const u=new URL(value);if(u.protocol!=='https:'||u.username||u.password||u.port||!['www.cbn.com.cy','www.centralbank.cy'].includes(u.hostname))throw new Error('Use a configured credible public news source');return u.href;}
const decode=(s:string)=>s.replace(/&amp;/g,'&').replace(/&quot;/g,'"').replace(/&#39;|&apos;/g,"'").replace(/&nbsp;/g,' ').replace(/&#x([a-f0-9]+);/gi,(_,n)=>String.fromCodePoint(parseInt(n,16))).replace(/&#(\d+);/g,(_,n)=>String.fromCodePoint(Number(n)));
export function extractDocument(html:string,url:string,checkedAt:string):SourceDocument{
  const title=decode(html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i)?.[1]?.replace(/<[^>]*>/g,' ')??html.match(/<title[^>]*>(.*?)<\/title>/i)?.[1]??url).trim();
  const text=decode(html.replace(/<(script|style|nav|footer|header)\b[^>]*>[\s\S]*?<\/\1>/gi,' ').replace(/<[^>]*>/g,' ')).replace(/\s+/g,' ').trim().slice(0,28000);
  const links=[...new Set([...html.matchAll(/(?:href=["']|"url"\s*:\s*")([^"']+)["']/g)].flatMap(m=>{try{return [publicSource(decode(m[1]))];}catch{return [];}}))].slice(0,250);
  const images=[...new Set([...html.matchAll(/(?:src|content)=["'](https:[^"']+\.(?:jpg|jpeg|png|webp)(?:\?[^"']*)?)["']/gi)].map(m=>decode(m[1])))].slice(0,30);
  const publishedAt=html.match(/"datePublished"\s*:\s*"(\d{4}-\d{2}-\d{2})/)?.[1];
  return {id:createHash('sha256').update(url).digest('hex').slice(0,20),url,title,text,checkedAt,sha256:createHash('sha256').update(html).digest('hex'),links,images,...(publishedAt?{publishedAt}:{})};
}
export async function readSource(url:string,fetcher:typeof fetch=fetch):Promise<SourceDocument>{
  url=new URL(url).hostname==='www.spitakimou.com.cy'?publicSource(url):newsSource(url);const r=await fetcher(url,{redirect:'manual',signal:AbortSignal.timeout(15000),headers:{'User-Agent':'Spitakimou-Assistant/1.0 (private content research)'}});
  if(!r.ok||!r.headers.get('content-type')?.includes('text/html'))throw new Error('Public page unavailable');
  const reader=r.body?.getReader();if(!reader)throw new Error('Empty source');let bytes=0;const parts:Uint8Array[]=[];
  for(;;){const p=await reader.read();if(p.done)break;bytes+=p.value.length;if(bytes>3_000_000){await reader.cancel();throw new Error('Source exceeds limit');}parts.push(p.value);}
  const doc=extractDocument(Buffer.concat(parts).toString(),url,new Date().toISOString());if(doc.text.length<100||/Just a moment|Checking your browser/.test(doc.title))throw new Error('Source is unavailable or challenged');return doc;
}
export async function collectSources(config:GenerationConfig,fetcher:typeof fetch=fetch){
  const documents:SourceDocument[]=[],gaps:string[]=[];
  const queue=[origin+'/en',origin+'/en/guides',origin+'/en/for-sale/property/nicosia/all',...config.extraSources,...config.newsSources];const seen=new Set<string>();
  while(queue.length&&seen.size<config.maxSources){const url=queue.shift()!;if(seen.has(url))continue;seen.add(url);
    try{const doc=await readSource(url,fetcher);documents.push(doc);
      if(/\/en\/guides\/buying/.test(new URL(url).pathname))queue.push(...doc.links.filter(x=>/\/en\/discover\//.test(x)).slice(0,2));
      if(new URL(url).pathname==='/en/guides')queue.push(...doc.links.filter(x=>/\/en\/guides\/buying\//.test(x)).slice(0,4));
      // Listing detail links are discovered from a public results page, never a database.
      if(/\/en\/for-sale/.test(url))queue.push(...doc.links.filter(x=>/\/en\/(?:listings|listing|property)\//.test(x)).slice(0,3));
    }catch{gaps.push(`Source unavailable: ${url}. No facts inferred.`);}
  }
  if(queue.some(u=>!seen.has(u)))gaps.push('Configured source-page limit reached; unread candidates have no freshness or fact-check claim.');
  if(!documents.some(d=>/\/en\/(?:listings|listing|property)\//.test(d.url)))gaps.push('No fresh individual listing with reusable photograph discovered in the bounded public pages. Add an explicit public listing URL to extra sources.');
  if(!documents.some(d=>d.publishedAt&&new URL(d.url).hostname!=='www.spitakimou.com.cy'))gaps.push('No current, dated news source available. No news invented; configure a dated CBN or Central Bank public article.');
  return {documents,gaps};
}
export function sourceCandidates(documents:SourceDocument[]):Candidate[]{
  const out:Candidate[]=[];const home=documents.find(d=>new URL(d.url).pathname==='/en');
  if(home){
    const questions=['How do I search for properties on Spitakimou?','Do I need to register to contact a property agent?','Who can list a property on Spitakimou?','What types of properties are available?','Are there any fees to use Spitakimou?','Can I save my favorite properties or searches?'];
    for(let i=0;i<questions.length;i++){const q=questions[i],at=home.text.indexOf(q);if(at<0)continue;const end=i+1<questions.length?home.text.indexOf(questions[i+1],at+q.length):at+500;out.push({key:`faq-${i}`,family:'faq',topic:q,sourceId:home.id,excerpt:home.text.slice(at,end>at?end:at+500).slice(0,1200),score:0,rationale:''});}
    for(const [key,family,topic,needle] of [['search-start','tutorial','Start a property search by area','Enter a city or area'],['saved-favourites','feature','Save favourite properties with a free account','Can I save my favorite properties or searches?']] as const){const at=home.text.indexOf(needle);if(at>=0)out.push({key,family,topic,sourceId:home.id,excerpt:home.text.slice(Math.max(0,at-100),at+600),score:0,rationale:''});}
  }
  for(const doc of documents){const path=new URL(doc.url).pathname;const newsAge=doc.publishedAt?(Date.now()-Date.parse(doc.publishedAt))/86400000:Infinity;const family=/\/guides\/buying(?:-a-home)?\/|\/discover\//.test(path)?'article':/\/en\/(listings|listing|property)\//.test(path)?'listing':new URL(doc.url).hostname!=='www.spitakimou.com.cy'&&doc.publishedAt&&newsAge>=0&&newsAge<14?'news':null;if(family)out.push({key:doc.id,family,topic:doc.title,sourceId:doc.id,excerpt:doc.text.slice(0,4000),score:0,rationale:''});}
  return out;
}
const norm=(s:string)=>s.toLowerCase().normalize('NFKD').replace(/[^\p{L}\p{N} ]/gu,' ').replace(/\s+/g,' ').trim();
export async function rankCandidates(root:string,candidates:Candidate[],documents:SourceDocument[],config:GenerationConfig,now=Date.now()){
  const store=new ContentStore(root),{drafts,errors}=await store.list();const recent=drafts.filter(d=>now-Date.parse(d.createdAt)<config.repeatDays*86400000);
  const ranked=candidates.filter(c=>{const d=documents.find(x=>x.id===c.sourceId);if(!d)return false;const maxHours=c.family==='listing'?24:c.family==='news'?72:720;return now-Date.parse(d.checkedAt)<=maxHours*3600000;}).map(c=>{
    const doc=documents.find(d=>d.id===c.sourceId)!;const exact=recent.some(d=>norm(d.input.headline)===norm(c.topic)||d.input.sources.some(s=>s.sourceId===c.key||norm(s.note).includes(norm(c.topic)))||c.family==='tutorial'&&d.input.family==='tutorial'&&d.input.sources.some(s=>s.url===doc.url));
    const familyCount=recent.filter(d=>d.input.family===c.family).length;const sameSource=recent.filter(d=>d.input.sources.some(s=>s.url===doc.url)).length;
    const publishedAge=doc.publishedAt?(now-Date.parse(doc.publishedAt))/86400000:Infinity;const freshness=publishedAge>=0&&publishedAge<14?14-publishedAge:0;
    return {...c,score:100-familyCount*8-sameSource*3-(exact?1000:0)+(c.family==='listing'?12:0)+freshness,rationale:`${exact?'Recently drafted topic; excluded. ':''}${familyCount} recent ${c.family} drafts; ${sameSource} recent uses of source. Public source checked ${doc.checkedAt}.${doc.publishedAt?' Source publication date '+doc.publishedAt+'.':''}${freshness?' Recent publication receives a bounded freshness preference.':''}`};
  }).filter(c=>c.score>-500).sort((a,b)=>b.score-a.score);
  return {candidates:ranked,errors};
}
