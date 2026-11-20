import test from 'node:test';
import assert from 'node:assert/strict';
import {parseResults,parseDetail,listingType,priceBand,shortlist,selectListings,collectListings,lastPage,galleryPhotos} from './growth-listings.ts';
import type {ListingMeta} from './growth-contract.ts';
// Synthetic fixtures only: no live listing data.
const o='https://www.spitakimou.com.cy/en/listings/';
const item=(id:string,name:string,price:number,image='https://img.example/'+id+'.jpg')=>({'@type':'ListItem',item:{'@type':'Product',name,url:o+id,offers:{price},image}});
const results=(items:any[],extra='')=>`<html>${extra}<script type="application/ld+json">${JSON.stringify({'@graph':[{'@type':'SearchResultsPage',mainEntity:{itemListElement:items}}]})}</script></html>`;
const detail=(id:string,agency:string,posted='2026-11-18T02:00:00.000Z',desc='x'.repeat(300))=>`<html><h1>Listing ${id}</h1><p>${'Synthetic page text. '.repeat(10)}</p><script type="application/ld+json">${JSON.stringify({'@type':'RealEstateListing',description:desc,datePosted:posted,image:'https://img.example/'+id+'.jpg',additionalProperty:[{name:'Bedrooms',value:3}],offers:{price:200000}})}</script><h4>Listed by</h4><picture><img alt="${agency}&#x27;s logo"/></picture></html>`;
const meta=(k:string,district:string,agency:string,score=60,deal:'sale'|'rent'='sale',type:ListingMeta['type']='house'):ListingMeta=>({key:k,url:o+k,title:k,type,area:'',district,deal,price:200000,priceBand:priceBand(deal,200000),agency,bedrooms:3,datePosted:null,imageUrl:'https://img.example/'+k+'.jpg',photos:[],score,reasons:[]});

test('results parsing keeps priced, photographed residential listings and the page district',()=>{
  const html=results([item('a','3 Bedroom House , Latsia, Nicosia',250000),item('b','Land, Nicosia, Kaimakli',100000),item('c','No price',0),item('d','Goodwill , Nicosia Center',5000),item('e','Flat, X, Nicosia',90000,'http://insecure/x.jpg')],'<a href="?page=7">7</a><a href="?page=330">');
  const l=parseResults(html,'sale','nicosia');assert.deepEqual(l.map(x=>x.url.slice(o.length)),['a','b','d']);
  assert.equal(l[0].area,'Latsia');assert.equal(l[1].type,'plot');assert.equal(l[2].type,'excluded');assert.equal(lastPage(html),330);
  assert.equal(listingType('2 Bedroom Apartment , X'),'flat');assert.equal(priceBand('rent',900),'800-1500');
});
test('detail parsing reads posting date, agency and bedrooms',()=>{const d=parseDetail(detail('a','Synthetic Agency & Co'));assert.equal(d.agency,'Synthetic Agency & Co');assert.equal(d.bedrooms,3);assert.equal(d.datePosted,'2026-11-18T02:00:00.000Z');});
test('shortlist drops excluded types and listings posted within 60 days and spreads districts',()=>{
  const pool=['nicosia','nicosia','nicosia','limassol','paphos'].map((d,i)=>({url:o+'p'+i,title:'t',type:'house' as const,area:'',district:d,deal:'sale' as const,price:200000,image:'https://i/x.jpg'}));
  pool.push({...pool[0],url:o+'gw',type:'excluded' as any});
  const s=shortlist(pool,[{url:o+'p0',district:'nicosia',deal:'sale',type:'house',agency:null,priceBand:'150-300k'}],3);
  assert.ok(!s.some(x=>x.url===o+'p0'||x.url===o+'gw'));assert.ok(new Set(s.map(x=>x.district)).size>=2);
});
test('selection caps one district and agency per week and fills by relaxing when the pool is small',()=>{
  const metas=[...Array.from({length:6},(_,i)=>meta('n'+i,'nicosia','A',90-i)),meta('l1','limassol','B',50),meta('p1','paphos','C',50),meta('r1','larnaca','D',50,'rent','flat'),meta('f1','famagusta','E',50)];
  const s=selectListings(metas,[],6);assert.equal(s.length,6);assert.ok(s.filter(x=>x.district==='nicosia').length<=2);assert.ok(s.filter(x=>x.agency==='A').length<=2);assert.equal(selectListings(metas,[],7).length,7);
  assert.equal(selectListings(metas.slice(0,3),[],7).length,3);
});
test('recently featured agency, district and price band lower a candidate but never reuse a listing',()=>{
  const hist=[{url:o+'x',district:'nicosia',deal:'sale',type:'house',agency:'A',priceBand:'150-300k'}];
  const s=selectListings([meta('a','nicosia','A',60),meta('b','limassol','B',60)],hist,1);assert.equal(s[0].key,'b');
});
test('collection reads rotating results pages, shortlists, and records gaps without inventing listings',async()=>{
  const seen:string[]=[];const fetcher=(async(u:string)=>{seen.push(u);
    const body=u.includes('/listings/')?detail(u.split('/').pop()!,'Agency '+u.length%3):u.includes('famagusta')?'':results(Array.from({length:3},(_,i)=>item(`${u.length}${i}${u.includes('page=')?'p':'q'}${u.includes('to-rent')?'r':'s'}${u.split('/')[6]}`,`2 Bedroom Flat , Town, X`,100000+i)),'<a href="?page=9">');
    if(!body)return new Response('',{status:404});return new Response(body,{headers:{'content-type':'text/html'}});}) as typeof fetch;
  const r=await collectListings({week:'2026-11-16',quota:7,history:[],fetcher,now:Date.parse('2026-11-19')});
  assert.ok(seen.filter(u=>!u.includes('/listings/')).length>=10);assert.ok(r.metas.length>0&&r.metas.length<=14);assert.ok(r.gaps.some(g=>/famagusta/.test(g)));assert.ok(r.metas.every(m=>m.agency&&m.score>0));
  const none=await collectListings({week:'2026-11-16',quota:7,history:[],fetcher:(async()=>new Response('',{status:500})) as typeof fetch});assert.equal(none.metas.length,0);assert.ok(none.gaps.some(g=>/No listing post/.test(g)));
});
test('a config saved before listingsPerWeek existed is clamped, not rejected',async t=>{
  const {mkdtemp,rm}=await import('node:fs/promises');const {tmpdir}=await import('node:os');const {join}=await import('node:path');const {Growth}=await import('./growth.ts');
  const root=await mkdtemp(join(tmpdir(),'growth-config-'));const g=new Growth(root);t.after(async()=>{g.close();await rm(root,{recursive:true,force:true});});
  g.db.set('growth-config','singleton',{paused:false,batchSize:4});assert.equal(g.config().listingsPerWeek,4);assert.throws(()=>g.configure({batchSize:4,listingsPerWeek:6}),/cannot exceed/);assert.equal(g.configure({batchSize:8,listingsPerWeek:7}).listingsPerWeek,7);
});
test('gallery photos are the consecutive run that starts with the structured-data image',()=>{
  const page=`<script>{"image":"https://img.example/a1.jpg","additionalProperty":[]}</script><script>stream.enqueue("[\\"telephone\\",\\"123\\",\\"https://img.example/a1.jpg\\",\\"https://img.example/a2.jpg\\",\\"https://img.example/a3.webp?w=1\\",\\"sold\\",\\"https://img.example/other.jpg\\"]")</script>`;
  assert.deepEqual(galleryPhotos(page,'https://img.example/a1.jpg'),['https://img.example/a1.jpg','https://img.example/a2.jpg','https://img.example/a3.webp?w=1']);
  assert.deepEqual(galleryPhotos('<html></html>','https://img.example/a1.jpg'),['https://img.example/a1.jpg']);
  assert.deepEqual(parseDetail(detail('a','Synthetic Agency')).photos,['https://img.example/a.jpg']);
});
