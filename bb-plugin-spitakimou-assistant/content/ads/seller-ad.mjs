// Paid-social creative for the private-seller ("Become a seller") launch. Usage: node seller-ad.mjs OUT_DIR
// Two test concepts (key: emotional hero object; switch: "agents + private sellers" news message) in EN/EL,
// 4:5 feed (1080x1350) and 9:16 Stories/Reels (1080x1920, Meta safe zones: top 14% and bottom 20% kept free of copy).
// Brand fonts/logo only: no photos, no generated imagery, no website mock-ups. Details sit in the ad text, not on the image.
import {readFileSync,mkdirSync} from 'node:fs';import {dirname,join} from 'node:path';import {fileURLToPath} from 'node:url';import puppeteer from 'puppeteer-core';
const here=dirname(fileURLToPath(import.meta.url)),brand=join(here,'../brand'),out=process.argv[2];if(!out)throw new Error('OUT_DIR required');mkdirSync(out,{recursive:true});
const b64=f=>readFileSync(join(brand,f)).toString('base64');
const font=(n,f)=>`@font-face{font-family:${n};src:url(data:font/woff2;base64,${b64('fonts/'+f)});font-weight:100 900;}`;
const logo='data:image/svg+xml;base64,'+b64('logo.svg');
const grain=`url("data:image/svg+xml;utf8,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="240" height="240"><filter id="n"><feTurbulence type="fractalNoise" baseFrequency=".85" numOctaves="2" stitchTiles="stitch"/><feColorMatrix values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 .55 0"/></filter><rect width="100%" height="100%" filter="url(#n)"/></svg>')}")`;

const T={
 en:{key:{eyebrow:'New on Spitakimou',h1:'Your home.',h2:'Your listing.',sub:'Private sellers can now list directly on Spitakimou.',tagTop:'FOR SALE',tagMain:'by owner'},
     sw:{kicker:'Selling your home in Cyprus?',h:'List it yourself.',agents:'Estate agents',owners:'Private sellers',neu:'NEW',foot:'Owners only. Every seller ID-checked.'}},
 el:{key:{eyebrow:'Νέο στο Spitakimou',h1:'Το σπίτι σας.',h2:'Η αγγελία σας.',sub:'Οι ιδιώτες πωλητές καταχωρίζουν πλέον απευθείας στο Spitakimou.',tagTop:'ΠΩΛΕΙΤΑΙ',tagMain:'από ιδιοκτήτη'},
     sw:{kicker:'Πουλάτε το σπίτι σας;',h:'Καταχωρίστε το μόνοι σας.',agents:'Μεσιτικά γραφεία',owners:'Ιδιώτες πωλητές',neu:'ΝΕΟ',foot:'Μόνο ιδιοκτήτες, με έλεγχο ταυτότητας.'}}};
const sizes={feed:[1080,1350],story:[1080,1920]};

const base=`${font('C','commissioner-latin.woff2')}${font('C','commissioner-greek.woff2')}${font('M','manrope-latin.woff2')}${font('M','manrope-greek.woff2')}
*{box-sizing:border-box;margin:0}html,body{width:100%;height:100%;overflow:hidden}body{font-family:M,sans-serif;-webkit-font-smoothing:antialiased}
.ad{position:relative;width:100%;height:100%;overflow:hidden}.ad:after{content:'';position:absolute;inset:0;background:${grain};opacity:.10;mix-blend-mode:overlay;pointer-events:none}
.logo{position:absolute;left:64px;background:#faf7f2;border-radius:22px;padding:16px 26px;box-shadow:0 12px 32px #0000004d}.logo img{display:block;height:100%}
.eyebrow{display:inline-flex;align-items:center;gap:12px;font:800 26px/1 C;letter-spacing:.06em;text-transform:uppercase}.eyebrow:before{content:'';width:12px;height:12px;border-radius:50%;background:currentColor;box-shadow:0 0 0 6px color-mix(in srgb,currentColor 25%,transparent)}
`;

// Brass key with a paper "for sale by owner" tag on a red cord. Drawn once, placed per format.
const keyArt=t=>`<svg class="hero" viewBox="0 0 1000 900" xmlns="http://www.w3.org/2000/svg">
<defs>
 <linearGradient id="brass" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff4cf"/><stop offset=".28" stop-color="#f6cf6a"/><stop offset=".55" stop-color="#c8902a"/><stop offset=".78" stop-color="#f3d27f"/><stop offset="1" stop-color="#9a6416"/></linearGradient>
 <linearGradient id="brassEdge" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#a8721e"/><stop offset="1" stop-color="#6e450c"/></linearGradient>
 <linearGradient id="paper" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffffff"/><stop offset="1" stop-color="#efe8dc"/></linearGradient>
 <filter id="sh" x="-20%" y="-20%" width="140%" height="160%"><feDropShadow dx="0" dy="34" stdDeviation="30" flood-color="#000" flood-opacity=".45"/></filter>
 <filter id="sh2" x="-20%" y="-20%" width="140%" height="160%"><feDropShadow dx="0" dy="18" stdDeviation="16" flood-color="#000" flood-opacity=".35"/></filter>
</defs>
<g filter="url(#sh)" transform="translate(120 560) rotate(-32)">
 <path fill-rule="evenodd" fill="url(#brass)" stroke="url(#brassEdge)" stroke-width="5" d="M0 0a150 150 0 1 1 300 0a150 150 0 1 1 -300 0Z M95 0a55 55 0 1 0 110 0a55 55 0 1 0 -110 0Z
  M292 -30h420a30 30 0 0 1 30 30v0a30 30 0 0 1 -30 30h-12v70h-34v-38h-30v58h-36v-58h-30v34h-34v-66h-244Z"/>
 <circle cx="150" cy="0" r="118" fill="none" stroke="#fff7dc" stroke-opacity=".55" stroke-width="6"/>
 <path d="M60 -95a130 130 0 0 1 170 -10" fill="none" stroke="#fff" stroke-opacity=".7" stroke-width="14" stroke-linecap="round"/>
 <rect x="330" y="-18" width="360" height="9" rx="4.5" fill="#fff" fill-opacity=".55"/>
 <rect x="300" y="-44" width="44" height="88" rx="14" fill="url(#brass)" stroke="url(#brassEdge)" stroke-width="5"/>
</g>
<path d="M234 552 C 300 650, 420 700, 520 640" fill="none" stroke="#c92d35" stroke-width="9" stroke-linecap="round"/>
<g filter="url(#sh2)" transform="translate(500 560) rotate(9)">
 <rect x="0" y="0" width="430" height="250" rx="34" fill="url(#paper)"/>
 <rect x="0" y="0" width="430" height="250" rx="34" fill="none" stroke="#161b2b" stroke-opacity=".08" stroke-width="3"/>
 <circle cx="48" cy="72" r="20" fill="#161b2b" fill-opacity=".9"/><circle cx="48" cy="72" r="11" fill="#2a2f40"/>
 <text x="235" y="100" text-anchor="middle" font-family="C" font-weight="800" font-size="36" letter-spacing="5" fill="#c92d35">${t.tagTop}</text>
 <text x="235" y="${t.tagMain.length>9?178:188}" text-anchor="middle" font-family="C" font-weight="800" font-size="${t.tagMain.length>9?50:76}" fill="#161b2b">${t.tagMain}</text>
</g>
</svg>`;

const keyCss=`html[lang=el] .key.feed{--h:118px}html[lang=el] .key.story{--h:124px}html[lang=el] .sw.feed{--h:132px}html[lang=el] .sw.feed .cards{top:640px}html[lang=el] .sw.story{--h:134px}
.key{background:radial-gradient(80% 55% at 70% 68%,#5a2c56 0%,#2a1f3d 38%,#161b2b 75%);color:#faf7f2}
.key .glow{position:absolute;width:900px;height:900px;border-radius:50%;background:radial-gradient(circle,#f9b72855,#f9b72800 65%)}
.key .eyebrow{color:#f9b728}
.key h1{font:800 var(--h)/.95 C;letter-spacing:-.025em}.key h1 span{display:block;background:linear-gradient(92deg,#ffd36a 0%,#f9b728 35%,#f38321 70%,#e2483a 100%);-webkit-background-clip:text;color:transparent;padding-bottom:.1em}
.key .sub{font:600 var(--s)/1.3 M;color:#e8e2f0;max-width:var(--sw)}
.key .hero{position:absolute}
.key.feed{--h:140px;--s:36px;--sw:820px}.key.feed .logo{top:56px;height:96px}.key.feed .copy{position:absolute;left:64px;top:192px;display:flex;flex-direction:column;gap:26px}
.key.feed .hero{width:840px;left:150px;top:570px}.key.feed .glow{left:260px;top:560px}
.key.story{--h:150px;--s:40px;--sw:900px}.key.story .logo{top:280px;height:100px}.key.story .copy{position:absolute;left:64px;top:410px;display:flex;flex-direction:column;gap:26px}
.key.story .hero{width:820px;left:170px;top:830px}.key.story .glow{left:190px;top:840px}`;
const keyHtml=(t,k)=>`<div class="ad key ${k}"><div class="glow"></div><div class="logo"><img src="${logo}"></div>
<div class="copy"><span class="eyebrow">${t.eyebrow}</span><h1>${t.h1}<span>${t.h2}</span></h1><p class="sub">${t.sub}</p></div>${keyArt(t)}</div>`;

// "Switch" concept: the site used to be agents-only; now private sellers too. Two toggle rows make that change readable in one glance.
const icon={agents:`<svg viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="3.4" stroke-linejoin="round" stroke-linecap="round"><path d="M8 40V18l12-8 12 8v22M32 40V24h8v16M4 40h40M16 40v-9h8v9M16 22h8"/></svg>`,
 owners:`<svg viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="3.4" stroke-linejoin="round" stroke-linecap="round"><circle cx="17" cy="24" r="9"/><circle cx="17" cy="24" r="3"/><path d="M26 24h18M38 24v7M32 24v5"/></svg>`};
const toggle=on=>`<span class="tg ${on?'on':''}"><i></i></span>`;
const swCss=`.sw{background:radial-gradient(90% 60% at 25% 20%,#ffd46e 0%,#f9b728 45%,#f2a51b 100%);color:#161b2b}
.sw .ring{position:absolute;border-radius:50%;border:var(--rw) solid transparent;background:conic-gradient(from 210deg,#64ba46,#23a2be,#983e92,#dc3a41,#f38321,#64ba46) border-box;-webkit-mask:linear-gradient(#000 0 0) padding-box exclude,linear-gradient(#000 0 0);mask:linear-gradient(#000 0 0) padding-box exclude,linear-gradient(#000 0 0);opacity:.9}
.sw .kicker{font:700 var(--k)/1.15 M;color:#3b2c0c}
.sw h1{font:800 var(--h)/.95 C;letter-spacing:-.03em;color:#161b2b}
.sw .cards{display:flex;flex-direction:column;gap:22px}
.sw .card{display:flex;align-items:center;gap:28px;background:#faf7f2;border-radius:34px;padding:36px 34px;box-shadow:0 18px 40px #6a4a0033}
.sw .card .ic{flex:none;width:76px;height:76px;border-radius:22px;display:grid;place-items:center;background:#efe8dc;color:#545864}.sw .card .ic svg{width:46px}
.sw .card b{flex:1;font:800 var(--c)/1.05 C;color:#545864}
.sw .card.hot{background:#161b2b;transform:rotate(-2.2deg) scale(1.04);box-shadow:0 30px 60px #3d270066}
.sw .card.hot .ic{background:#f9b728;color:#161b2b}.sw .card.hot b{color:#faf7f2}
.sw .new{font:800 22px/1 C;letter-spacing:.08em;background:#c92d35;color:#fff;padding:10px 14px;border-radius:12px;margin-right:6px}
.sw .tg{flex:none;width:104px;height:58px;border-radius:99px;background:#d7cfc2;position:relative}.sw .tg i{position:absolute;top:7px;left:7px;width:44px;height:44px;border-radius:50%;background:#fff;box-shadow:0 3px 8px #0003}
.sw .tg.on{background:#3fae4f}.sw .tg.on i{left:53px}
.sw .foot{display:flex;align-items:center;gap:14px;font:700 var(--f)/1.25 M;color:#3b2c0c}.sw .foot svg{flex:none;width:40px;height:40px}
.sw.feed{--k:46px;--h:196px;--c:52px;--f:31px;--rw:46px}.sw.feed .logo{top:56px;height:92px}.sw.feed .ring{width:700px;height:700px;right:-330px;top:-300px}
.sw.feed .copy{position:absolute;left:64px;top:206px;right:64px;display:flex;flex-direction:column;gap:18px}.sw.feed .cards{position:absolute;left:64px;right:64px;top:720px;gap:30px}.sw.feed .foot{position:absolute;left:64px;bottom:64px}
.sw.story{--k:48px;--h:200px;--c:50px;--f:32px;--rw:52px}.sw.story .logo{top:280px;height:100px}.sw.story .ring{width:760px;height:760px;right:-360px;top:-120px}
.sw.story .copy{position:absolute;left:64px;top:450px;right:64px;display:flex;flex-direction:column;gap:22px}.sw.story .cards{position:absolute;left:64px;right:64px;top:1010px;gap:28px}.sw.story .foot{position:absolute;left:64px;top:1400px}`;
const swHtml=(t,k)=>`<div class="ad sw ${k}"><div class="ring"></div><div class="logo"><img src="${logo}"></div>
<div class="copy"><p class="kicker">${t.kicker}</p><h1>${t.h}</h1></div>
<div class="cards"><div class="card"><span class="ic">${icon.agents}</span><b>${t.agents}</b>${toggle(true)}</div>
<div class="card hot"><span class="ic">${icon.owners}</span><b>${t.owners}</b><span class="new">${t.neu}</span>${toggle(true)}</div></div>
<p class="foot"><svg viewBox="0 0 40 40"><path d="M20 3l14 5v10c0 9-6 16-14 19C12 34 6 27 6 18V8z" fill="#161b2b"/><path d="M13 20l5 5 9-10" fill="none" stroke="#f9b728" stroke-width="3.6" stroke-linecap="round" stroke-linejoin="round"/></svg>${t.foot}</p></div>`;

const page=(l,c,k)=>`<!doctype html><html lang="${l}"><meta charset="utf-8"><style>${base}${keyCss}${swCss}</style><body>${c==='key'?keyHtml(T[l].key,k):swHtml(T[l].sw,k)}</body></html>`;
const br=await puppeteer.launch({executablePath:process.env.SPITAKIMOU_CHROME||'/usr/bin/google-chrome',args:['--no-sandbox']});
for(const l of Object.keys(T))for(const c of ['key','sw'])for(const [k,[w,h]] of Object.entries(sizes)){
 const p=await br.newPage();await p.setViewport({width:w,height:h});await p.setContent(page(l,c,k));await p.evaluate(()=>document.fonts.ready);
 // Fail loudly rather than ship clipped copy.
 const over=await p.evaluate(()=>[...document.querySelectorAll('h1,.sub,.kicker,.card b,.foot')].filter(e=>e.scrollWidth>e.clientWidth+1||e.getBoundingClientRect().right>innerWidth-40).map(e=>e.className||e.tagName));
 if(over.length)console.warn(`${l}-${c}-${k}: overflow in ${over.join(', ')}`);
 await p.screenshot({path:join(out,`seller-ad-v2-${c}-${l}-${k}.png`)});await p.close();}
await br.close();
