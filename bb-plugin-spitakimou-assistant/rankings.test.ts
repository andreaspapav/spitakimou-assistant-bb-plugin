import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';
import puppeteer from 'puppeteer-core';
import {EXTRACT_SOURCE,bookmarklet,capturePage,captureUrls,secretMatches} from './rankings.ts';

const CHROME=process.env.SPITAKIMOU_CHROME||'/usr/bin/google-chrome';
// A synthetic results page with the parts the reader must skip: ads, People also ask, a carousel and an AI Overview.
const SERP=`<html lang="el"><body><div jscontroller="page" data-hveid="1"><div id="search"><div id="rso">
<div id="tads"><div data-text-ad="1"><a href="https://ads.example/x"><h3>Sponsored flats</h3></a></div></div>
<div><div><div><span>Επισκόπηση από AI</span></div><div><a href="https://ai.example/cite"><h3>Cited page</h3></a></div></div></div>
<div class="g"><a href="https://www.bazaraki.com/flats/"><h3>Flats for rent in Limassol | Bazaraki</h3></a></div>
<div class="g"><a href="/url?q=https://www.spitakimou.com.cy/el/to-rent/flats/limassol/all&sa=U"><h3>Διαμερίσματα   για ενοικίαση</h3></a></div>
<div class="related-question-pair"><a href="https://faq.example/"><h3>How much is rent?</h3></a></div>
<g-scrolling-carousel><a href="https://news.example/"><h3>News</h3></a></g-scrolling-carousel>
<div class="g"><a href="https://www.bazaraki.com/flats/#frag"><h3>Duplicate</h3></a></div>
<div class="g"><a href="https://www.google.com/maps/place/x"><h3>Maps</h3></a></div>
<div class="g"><a href="https://www.index.cy/rent/limassol"><h3>Index.cy Limassol</h3></a></div>
<div id="lu_map"></div></div></div></div></body></html>`;
const LOC={hostname:'www.google.com.cy',pathname:'/search',search:'?q=%CE%B4%CE%B9%CE%B1%CE%BC%CE%B5%CF%81%CE%AF%CF%83%CE%BC%CE%B1%CF%84%CE%B1&hl=el',href:'https://www.google.com.cy/search?q=x&hl=el'};

test('capture secret comparison rejects missing, short and wrong keys',()=>{
  assert.equal(secretMatches('a'.repeat(48),'a'.repeat(48)),true);
  assert.equal(secretMatches('a'.repeat(48),'b'.repeat(48)),false);
  assert.equal(secretMatches('a'.repeat(48),'a'),false);
  assert.equal(secretMatches(null,'a'),false);
  assert.equal(secretMatches('a'.repeat(48),undefined),false);
});

test('bookmarklet is valid JavaScript that carries the capture URL and secret',()=>{
  const urls=captureUrls('https://papas.getbb.app/');
  assert.equal(urls.capture,'https://papas.getbb.app/api/v1/plugins/spitakimou-assistant/http/rankings/capture');
  const code=bookmarklet(urls.capture,'f'.repeat(48));
  assert.ok(code.startsWith('javascript:'));
  const body=decodeURIComponent(code.slice(11));
  assert.doesNotThrow(()=>new Function(body));
  assert.ok(body.includes(urls.capture)&&body.includes('f'.repeat(48)));
  assert.ok(capturePage().includes("history.replaceState"),'the page clears the fragment holding the secret');
});

test('reader keeps organic results only and flags ads, map pack and AI Overview',{skip:!existsSync(CHROME)&&'Chrome not installed'},async()=>{
  const browser=await puppeteer.launch({executablePath:CHROME,headless:true,args:['--no-sandbox','--disable-dev-shm-usage']});
  try{
    const page=await browser.newPage();
    await page.setContent(SERP);
    const result:any=await page.evaluate((source,loc)=>(new Function('return '+source)())(document,loc),EXTRACT_SOURCE,LOC);
    assert.deepEqual(result.results.map((r:any)=>r.url),['https://www.bazaraki.com/flats/','https://www.spitakimou.com.cy/el/to-rent/flats/limassol/all','https://www.index.cy/rent/limassol']);
    assert.equal(result.results[1].title,'Διαμερίσματα για ενοικίαση');
    assert.deepEqual([result.v,result.hl,result.query,result.ads,result.mapPack,result.aiOverview],[1,'el','διαμερίσματα',true,true,true]);
    // On some pages a People-also-ask marker wraps every result; only small blocks are skipped.
    await page.setContent('<div id="rso"><div data-initq="x">'+['a','b','c','d'].map(x=>`<div><a href="https://${x}.example/"><h3>T ${x}</h3></a></div>`).join('')
      +'<div class="related-question-pair"><a href="https://faq.example/"><h3>Q</h3></a></div></div></div>');
    const wrapped:any=await page.evaluate((source,loc)=>(new Function('return '+source)())(document,loc),EXTRACT_SOURCE,LOC);
    assert.deepEqual(wrapped.results.map((r:any)=>r.url),['https://a.example/','https://b.example/','https://c.example/','https://d.example/']);
    // Signed-out google.com.cy (seen 19 December 2026): titles link to an opaque /goto redirect and the only
    // record of the destination is the shortened address line inside the link.
    const goto=(token:string,cite:string,title:string)=>`<div><a href="https://www.google.com.cy/goto?url=${token}"><h3>${title}</h3><br><div><cite role="text">${cite}</cite></div></a></div>`;
    await page.setContent('<div id="rso">'+goto('A1','https://www.bazaraki.com','Bazaraki flats')+goto('B2','https://www.bazaraki.com','Bazaraki more')
      +goto('C3','https://www.spitakimou.com.cy<span role="text"> › en › for-sale › flats › nicosia › all</span>','Ours')
      +goto('D4','https://www.spitogatos.gr<span> › Homes for sale › ...</span>','Spitogatos')+'</div>');
    const signedOut:any=await page.evaluate((source,loc)=>(new Function('return '+source)())(document,loc),EXTRACT_SOURCE,LOC);
    assert.deepEqual(signedOut.results.map((r:any)=>[r.url,r.approx]),[['https://www.bazaraki.com/',true],['https://www.bazaraki.com/',true],
      ['https://www.spitakimou.com.cy/en/for-sale/flats/nicosia/all',true],['https://www.spitogatos.gr/Homes%20for%20sale',true]]);
    // A different layout: no #rso, titles marked as level-3 headings next to their link.
    await page.setContent('<div id="search">'+['a','b','c'].map(x=>`<div><div role="heading" aria-level="3">Title ${x}</div><a href="https://${x}.example/">link</a></div>`).join('')+'</div>');
    const other:any=await page.evaluate((source,loc)=>(new Function('return '+source)())(document,loc),EXTRACT_SOURCE,LOC);
    assert.deepEqual(other.results.map((r:any)=>r.url),['https://a.example/','https://b.example/','https://c.example/']);
    await page.setContent('<div id="rso"><div class="g"><a href="https://a.example/"><h3>Only one</h3></a></div></div>');
    const thin:any=await page.evaluate((source,loc)=>(new Function('return '+source)())(document,loc),EXTRACT_SOURCE,LOC);
    assert.match(thin.error,/nothing was captured/);
    const diag=JSON.parse(thin.diagnostic);
    assert.equal(diag.titled,1);
    assert.ok(!thin.diagnostic.includes('a.example'),'the diagnostic carries no result addresses');
    const elsewhere:any=await page.evaluate((source)=>(new Function('return '+source)())(document,{hostname:'example.com',pathname:'/',search:'',href:''}),EXTRACT_SOURCE);
    assert.match(elsewhere.error,/Google search results page/);
  }finally{await browser.close();}
});
