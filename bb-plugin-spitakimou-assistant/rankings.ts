import {spawn} from 'node:child_process';
import {existsSync} from 'node:fs';
import {join} from 'node:path';
import {randomBytes,timingSafeEqual} from 'node:crypto';
import {z} from 'zod';

// Ranking tracker glue. The Python scripts in business-ops own the SQLite database; the plugin only
// runs them, serves the capture page and passes captures through after checking the bookmarklet secret.

const str=z.string().nullable();
const level=z.object({impressions:z.number(),share:z.number().nullable(),searches:z.number()});
const share=z.object({searches:z.number(),impressions:z.number(),first:level,top3:level,top10:level});
const rankedSearch=z.object({id:z.number(),text:z.string(),impressions:z.number(),clicks:z.number(),position:z.number(),target:z.string(),target_position:z.number().nullable(),
  top_page:str,wrong_page:z.boolean(),city:z.string(),area:z.string(),ptype:z.string(),sale:z.string(),lang:z.string()});
const rankingReport=z.object({period:z.object({start:z.string(),end:z.string(),fetched_at:z.string()}),site_impressions:z.number().nullable(),truncated:z.boolean(),overall:share,
  breakdowns:z.record(z.string(),z.record(z.string(),share)),won:z.array(rankedSearch),lost:z.array(rankedSearch),won_count:z.number(),lost_count:z.number(),
  not_ranking:z.array(z.object({text:z.string(),target:z.string(),city:z.string(),area:z.string(),ptype:z.string(),sale:z.string(),lang:z.string()})),not_ranking_count:z.number(),
  unmatched:z.array(z.object({reason:z.string(),queries:z.number(),impressions:z.number(),examples:z.array(z.string())}))});
const capture=z.object({id:z.number(),captured_at:z.string(),route:z.string(),winner:str,winner_site:str,our_position:z.number().nullable()});
const target=z.object({text:z.string(),baseline_position:z.number().nullable(),baseline_impressions:z.number(),position:z.number().nullable(),impressions:z.number()});
export const rankingsSchema=z.object({cities:z.array(z.string()),reports:z.record(z.string(),rankingReport),
  alerts:z.array(z.object({kind:z.string(),detail:z.string(),created_at:z.string(),text:z.string(),city:z.string()})),
  check:z.object({month:z.string(),period_end:z.string(),items:z.array(z.object({searchId:z.number(),text:z.string(),lang:z.string(),city:z.string(),reason:z.string(),
    impressions:z.number(),position:z.number(),google:z.string().url(),capture:capture.nullable()}))}).nullable(),
  captures:z.array(z.object({id:z.number(),query:z.string(),captured_at:z.string(),route:z.string(),tracked:z.boolean(),
    results:z.array(z.object({position:z.number(),domain:z.string(),site:z.string(),title:z.string()}))})),
  diagnoses:z.array(z.object({capture_id:z.number(),cause:z.string(),detail:z.string(),created_at:z.string(),query:z.string(),captured_at:z.string(),ads:z.number(),map_pack:z.number(),ai_overview:z.number(),
    pages:z.array(z.object({role:z.string(),url:z.string(),status:z.string(),title:str,listings:z.number().nullable(),words:z.number().nullable()}))})),
  sc_causes:z.object({wrong_page:z.array(z.object({text:z.string(),impressions:z.number(),top_page:str,target:z.string()})),
    dropped:z.array(z.object({text:z.string(),impressions:z.number(),before:z.number(),now:z.number()})),wrong_page_count:z.number(),dropped_count:z.number(),previous_end:str.optional()}),
  actions:z.array(z.object({id:z.number(),created_at:z.string(),title:z.string(),detail:z.string(),kind:z.string(),status:z.string(),review_date:z.string(),
    decided_at:str,reviewed_at:str,targets:z.array(target)}))});
export type Rankings=z.infer<typeof rankingsSchema>;
export type RankingReport=z.infer<typeof rankingReport>;

export class TrackerError extends Error {}

/** Runs seo_tracker.py or seo_check.py and returns the JSON printed on the last line of output. */
export function runTracker(root:string,script:'seo_tracker.py'|'seo_check.py',args:string[],input?:string,timeoutMs=120000):Promise<any>{
  const venv=join(root,'.venv','bin','python');
  const python=existsSync(venv)?venv:'python3';
  return new Promise((resolve,reject)=>{
    const child=spawn(python,[join(root,script),...args,'--root',root],{cwd:root,stdio:['pipe','pipe','pipe'],timeout:timeoutMs});
    let out='',err='';
    child.stdout.on('data',d=>{if(out.length<2_000_000)out+=d;});
    child.stderr.on('data',d=>{if(err.length<20_000)err+=d;});
    child.on('error',()=>reject(new TrackerError('The ranking tracker could not start.')));
    child.on('close',code=>{
      const last=out.trim().split('\n').pop()??'';
      let parsed:any=null;try{parsed=JSON.parse(last);}catch{}
      if(code===0)return resolve(parsed??{output:out.slice(-4000)});
      reject(new TrackerError(parsed?.error&&typeof parsed.error==='string'?parsed.error.slice(0,300):'The ranking tracker failed. Check the assistant data directory.'));
    });
    child.stdin.end(input??'');
  });
}

export function captureUrls(publicOrigin:string){
  const base=publicOrigin.replace(/\/$/,'')+'/api/v1/plugins/spitakimou-assistant/http/rankings';
  return {capture:base+'/capture',bookmarklet:base+'/bookmarklet'};
}

export function newSecret(){return randomBytes(24).toString('hex');}
export function secretMatches(expected:string|null,given:unknown){
  if(!expected||typeof given!=='string'||given.length!==expected.length)return false;
  return timingSafeEqual(Buffer.from(expected),Buffer.from(given));
}

/** Reads the organic results of a Google results page. Kept as plain JS source: it runs in the owner's browser,
 * joined onto one line, so it must not contain // comments. */
export const EXTRACT_SOURCE=String.raw`function(doc,loc){
var params=new URLSearchParams(loc.search);
if(!/(^|\.)google\.[a-z.]+$/.test(loc.hostname)||loc.pathname!=='/search')return {error:'Open a Google search results page first.'};
var box=doc.querySelector('textarea[name=q],input[name=q]');
var query=(params.get('q')||(box&&box.value)||'').trim();
var hl=(params.get('hl')||doc.documentElement.lang||'').slice(0,2).toLowerCase();
var TITLES='h3,[role=heading][aria-level="3"]';
var ADS='#tads,#tadsb,#bottomads,[data-text-ad]';
var BLOCKS='g-scrolling-carousel,.related-question-pair,[data-initq],g-accordion-expander';
function anchorOf(h){var a=h.closest('a[href]');if(a)return a;var p=h.parentElement;for(var i=0;i<3&&p;i++,p=p.parentElement){var c=p.querySelectorAll('a[href]');if(c.length===1)return c[0];}return null;}
function titled(root){var n=0;root.querySelectorAll(TITLES).forEach(function(h){if(anchorOf(h))n++;});return n;}
/* The AI Overview is found by its label. Only the largest block around the label that still holds
   fewer than three titled links is skipped, so a page-wide wrapper can never hide the organic results. */
var aiBoxes=[];
var labels=doc.querySelectorAll('h1,h2,h3,[role=heading],span,div');
for(var i=0;i<labels.length&&i<8000;i++){var el=labels[i];if(el.childElementCount>0)continue;
  if(!/^(AI Overview|AI Mode|Επισκόπηση( από)? AI|Επισκόπηση τεχνητής νοημοσύνης)$/i.test((el.textContent||'').trim()))continue;
  var boxEl=null,up=el.parentElement;while(up&&up!==doc.body&&titled(up)<3){boxEl=up;up=up.parentElement;}
  aiBoxes.push(boxEl||el);}
/* People also ask, carousels and expanders are skipped only when the block is small: on some pages one of
   these markers sits on a wrapper around every result. Ad blocks are always skipped. */
function inBlock(a){var b=a.closest(BLOCKS);while(b){if(titled(b)<3)return true;b=b.parentElement&&b.parentElement.closest(BLOCKS);}return false;}
function fromCite(a){
  var c=a.querySelector('cite');var p=a.parentElement;for(var i=0;!c&&i<4&&p;i++,p=p.parentElement)c=p.querySelector('cite');
  if(!c)return null;
  var parts=(c.textContent||'').split(/\s*\u203a\s*/).map(function(x){return x.trim();}).filter(Boolean);
  if(!parts.length)return null;
  var origin=/^https?:\/\//.test(parts[0])?parts[0]:'https://'+parts[0];
  var path=[];for(var j=1;j<parts.length;j++){if(/\.\.\.|\u2026/.test(parts[j]))break;path.push(encodeURIComponent(parts[j]));}
  try{return new URL(origin.replace(/\/$/,'')+'/'+path.join('/'));}catch(e){return null;}
}
var dropped={};
function drop(r){dropped[r]=(dropped[r]||0)+1;}
function collect(useAi){
  var root=doc.querySelector('#rso');if(!root||titled(root)<3)root=doc.querySelector('#search')||doc.body;
  var out=[],seen={};dropped={};
  root.querySelectorAll(TITLES).forEach(function(h){
    var a=anchorOf(h);if(!a)return drop('noLink');
    if(a.closest(ADS))return drop('ad');
    if(inBlock(a))return drop('block');
    if(useAi&&aiBoxes.some(function(b){return b.contains(a);}))return drop('ai');
    var u,approx=false;try{u=new URL(a.getAttribute('href'),loc.href);}catch(e){return drop('badUrl');}
    if(/(^|\.)google\./.test(u.hostname)&&u.pathname==='/url'){var real=u.searchParams.get('q')||u.searchParams.get('url');if(real){try{u=new URL(real);}catch(e){return drop('redirect');}}}
    if(/(^|\.)google\.[a-z.]+$/.test(u.hostname)&&/^\/(url|goto)$/.test(u.pathname)){
      /* Signed-out pages link through an opaque Google redirect. The address line under the title
         ("https://site › path › more") is then the only record of the destination. */
      var shown=fromCite(a);if(!shown)return drop('redirect');u=shown;approx=true;}
    if(!/^https?:$/.test(u.protocol))return drop('protocol');
    if(/(^|\.)google\.[a-z.]+$/.test(u.hostname)||/(^|\.)(googleusercontent|gstatic)\.com$/.test(u.hostname))return drop('googleLink');
    u.hash='';var key=approx?'goto:'+a.getAttribute('href'):u.href;if(seen[key])return drop('duplicate');seen[key]=1;
    var title=(h.textContent||'').replace(/\s+/g,' ').trim();if(!title)return drop('noTitle');
    out.push(approx?{url:u.href,title:title,approx:true}:{url:u.href,title:title});
  });
  return out;
}
var out=collect(true);
if(out.length<3&&aiBoxes.length)out=collect(false);
if(out.length<3){
  var diag={v:'diag1',rso:!!doc.querySelector('#rso'),search:!!doc.querySelector('#search'),h3:doc.querySelectorAll('h3').length,ah3:doc.querySelectorAll('a h3').length,
    headings3:doc.querySelectorAll('[role=heading][aria-level="3"]').length,titled:titled(doc.body),ads:doc.querySelectorAll(ADS).length,blocks:[].slice.call(doc.querySelectorAll(BLOCKS)).map(function(b){return titled(b);}),dropped:dropped,ai:aiBoxes.length,
    aiBoxTitled:aiBoxes.map(function(b){return titled(b);}),links:doc.querySelectorAll('a[href]').length,
    sample:[].slice.call(doc.querySelectorAll('a[href] h3, h3')).slice(0,4).map(function(h){var a=h.closest('a');var href=a?(a.getAttribute('href')||''):'';
      return {inA:!!a,cls:(h.className||'').toString().slice(0,40),parent:(h.parentElement&&h.parentElement.tagName)||'',href:href.slice(0,1)==='/'?href.split('?')[0]:/^https?:/.test(href)?'external':href.slice(0,12)};})};
  return {error:'Only '+out.length+' organic results were found, so nothing was captured. A short diagnostic of the page layout (no page content) was copied to your clipboard; paste it to your assistant.',diagnostic:JSON.stringify(diag)};
}
var ads=doc.querySelectorAll('#tads [data-text-ad],#tadsb [data-text-ad],#bottomads [data-text-ad]').length||(doc.querySelector('#tads,#tadsb')?1:0);
var map=!!doc.querySelector('#lu_map,[data-local-attribute],.rllt__details,g-map');
return {v:1,query:query,hl:hl,url:loc.href,capturedAt:new Date().toISOString(),results:out.slice(0,10),ads:ads>0,mapPack:map,aiOverview:aiBoxes.length>0};
}`;

/** The bookmarklet: extracts, copies the capture to the clipboard and opens the capture page with it in the URL fragment. */
export function bookmarklet(captureUrl:string,secret:string){
  const body=`(function(){var r=(${EXTRACT_SOURCE})(document,location);if(r.error){if(r.diagnostic){try{navigator.clipboard.writeText(r.diagnostic);}catch(e){}}alert('Spitakimou: '+r.error);return;}
r.k=${JSON.stringify(secret)};var s=JSON.stringify(r);
function fallback(){var t=document.createElement('textarea');t.value=s;document.body.appendChild(t);t.select();try{document.execCommand('copy');}catch(e){}t.remove();}
try{navigator.clipboard.writeText(s).catch(fallback);}catch(e){fallback();}
var w=window.open(${JSON.stringify(captureUrl)}+'#'+encodeURIComponent(s),'_blank');
if(!w)alert('Spitakimou: '+r.results.length+' results copied. Paste them into the dashboard’s Rankings tab.');})()`;
  return 'javascript:'+encodeURIComponent(body.replace(/\n/g,''));
}

const page=(title:string,body:string)=>`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="referrer" content="no-referrer"><title>${title}</title>
<style>body{font:14px/1.6 system-ui,sans-serif;max-width:760px;margin:32px auto;padding:0 16px;color:#1c2421}h1{font-size:22px}table{border-collapse:collapse;width:100%}td{padding:6px 4px;border-bottom:1px solid #e3e7e5;vertical-align:top;overflow-wrap:anywhere}.muted{color:#66716c;font-size:12px}button,.link{padding:9px 14px;border-radius:7px;border:1px solid #187e6b;background:#187e6b;color:#fff;font-weight:600;cursor:pointer;text-decoration:none;display:inline-block}.ours{font-weight:700;color:#187e6b}.error{color:#a33}</style>${body}</html>`;

/** Public capture page: reads the capture from the URL fragment and saves it with the bookmarklet's secret. */
export function capturePage(){
  return page('Save Google capture',`<h1>Save Google capture</h1><div id="out"><p>Reading the capture…</p></div>
<script>(function(){var out=document.getElementById('out');var raw=location.hash.slice(1);history.replaceState(null,'',location.pathname);
function el(tag,text,cls){var e=document.createElement(tag);if(text!=null)e.textContent=text;if(cls)e.className=cls;return e;}
if(!raw){out.replaceChildren(el('p','No capture was opened. Run the Spitakimou bookmarklet on a Google results page, or paste the copied results into the dashboard.'));return;}
var data;try{data=JSON.parse(decodeURIComponent(raw));}catch(e){out.replaceChildren(el('p','The capture could not be read. Paste the copied results into the dashboard instead.','error'));return;}
out.replaceChildren();out.appendChild(el('p','Search: '+data.query+' ('+data.hl+')'));
var flags=[data.ads?'ads':null,data.mapPack?'map pack':null,data.aiOverview?'AI Overview':null].filter(Boolean);
out.appendChild(el('p',flags.length?'Also on the page, not counted as positions: '+flags.join(', ')+'.':'No ads, map pack or AI Overview were detected.','muted'));
if((data.results||[]).some(function(r){return r.approx;}))out.appendChild(el('p','Google hid the full addresses on this page, so they were rebuilt from the address line under each title. Positions and sites are exact; page paths may be shortened.','muted'));
var table=el('table');(data.results||[]).forEach(function(r,i){var tr=el('tr');var host='';try{host=new URL(r.url).hostname.replace(/^www\\./,'');}catch(e){}
tr.appendChild(el('td',String(i+1)));var td=el('td');td.appendChild(el('div',r.title||'(no title)'));td.appendChild(el('div',host,host.endsWith('spitakimou.com.cy')?'ours':'muted'));tr.appendChild(td);table.appendChild(tr);});
out.appendChild(table);var status=el('p','Check the list matches the Google page, then save.','muted');var button=el('button','Save capture');
button.onclick=function(){button.disabled=true;status.textContent='Saving…';data.route='fragment';
fetch(location.pathname,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(data),credentials:'same-origin'}).then(function(r){return r.text().then(function(t){var j;try{j=JSON.parse(t);}catch(e){j={error:r.status===401?'BB did not accept this request because this window is not signed in to BB.':'BB answered with an unexpected page ('+r.status+').'};}return {ok:r.ok,j:j};});})
.then(function(x){if(!x.ok)throw new Error(x.j.error||'Saving failed.');status.className='';status.textContent='Saved. '+x.j.winner+' ranks first'+(x.j.ourPosition?'; Spitakimou is at '+x.j.ourPosition:'; Spitakimou is not in these results')+'. You can close this tab.';button.remove();})
.catch(function(e){button.disabled=false;status.className='error';status.textContent=e.message+' The results are also on your clipboard for pasting into the dashboard.';});};
out.appendChild(button);out.appendChild(status);})();</script>`);
}

/** Owner page with the draggable bookmarklet (React cannot render javascript: links). */
export function bookmarkletPage(code:string){
  return page('Spitakimou capture bookmarklet',`<h1>Capture bookmarklet</h1>
<p>Drag this button to your bookmarks bar: <a class="link" href="${code.replace(/"/g,'&quot;')}">Spitakimou capture</a></p>
<p class="muted">Or create a bookmark by hand and paste the code from the dashboard as its address. The bookmarklet contains a private key that lets it save captures; reset it in the dashboard if it is shared.</p>
<ol><li>Open a private window and make sure bookmarks are visible in it.</li><li>Open a search with the dashboard’s “Open in Google” link.</li><li>Click the bookmarklet. A tab opens with the results; check them and save. If no tab opens, the results are on your clipboard: paste them into the dashboard.</li></ol>`);
}
