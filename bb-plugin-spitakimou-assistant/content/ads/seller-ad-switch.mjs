// Paid-social creative v3, "switch" concept: Spitakimou's "who can list" setting, private sellers just switched on.
// Usage: node seller-ad-switch.mjs OUT_DIR. EN/EL; 4:5 feed (1080x1350) and 9:16 Stories/Reels (1080x1920, top 14% / bottom 20% kept free).
// Brand fonts and logo only: no photos, generated imagery or imitation of real website screens (the panel is an illustrative control, not a capture).
import {readFileSync,mkdirSync} from 'node:fs';import {dirname,join} from 'node:path';import {fileURLToPath} from 'node:url';import puppeteer from 'puppeteer-core';
const here=dirname(fileURLToPath(import.meta.url)),brand=join(here,'../brand'),out=process.argv[2];if(!out)throw new Error('OUT_DIR required');mkdirSync(out,{recursive:true});
const b64=f=>readFileSync(join(brand,f)).toString('base64');
const font=(n,f)=>`@font-face{font-family:${n};src:url(data:font/woff2;base64,${b64('fonts/'+f)});font-weight:100 900;}`;
const logo='data:image/svg+xml;base64,'+b64('logo.svg');
const grain=`url("data:image/svg+xml;utf8,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="300" height="300"><filter id="n"><feTurbulence type="fractalNoise" baseFrequency=".9" numOctaves="3" stitchTiles="stitch"/><feColorMatrix values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 .6 0"/></filter><rect width="100%" height="100%" filter="url(#n)"/></svg>')}")`;

const T={
 en:{kicker:'Selling your home in Cyprus?',h:'List it<br>yourself.',panel:'Who can list on Spitakimou',agents:'Estate agents',agentsSub:'Agencies and their portfolios',owners:'Private sellers',ownersSub:'Owners listing their own home',neu:'New',foot:'Owners only · Every seller ID-checked'},
 el:{kicker:'Πουλάτε το σπίτι σας στην Κύπρο;',h:'Καταχωρίστε το<br>μόνοι σας.',panel:'Ποιος καταχωρίζει στο Spitakimou',agents:'Μεσιτικά γραφεία',agentsSub:'Γραφεία και το χαρτοφυλάκιό τους',owners:'Ιδιώτες πωλητές',ownersSub:'Ιδιοκτήτες με το δικό τους σπίτι',neu:'Νέο',foot:'Μόνο ιδιοκτήτες · Έλεγχος ταυτότητας'}};
const sizes={feed:[1080,1350],story:[1080,1920]};

const icon={agents:`<svg viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linejoin="round" stroke-linecap="round"><path d="M7 41V17.5L20 9l13 8.5V41M33 41V25h8v16M3 41h42M16 41v-8h8v8M15 20h10M15 26h10"/></svg>`,
 owners:`<svg viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linejoin="round" stroke-linecap="round"><path d="M6 22 24 8l18 14"/><path d="M11 18.5V40h26V18.5"/><circle cx="20" cy="29" r="4.5"/><path d="M24.5 29H32M29 29v3.5"/></svg>`,
 shield:`<svg viewBox="0 0 40 40"><path d="M20 3l14 5v10c0 9-6 16-14 19C12 34 6 27 6 18V8z" fill="#161b2b"/><path d="M13 20l5 5 9-10" fill="none" stroke="#f9b728" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round"/></svg>`};

const css=`${font('C','commissioner-latin.woff2')}${font('C','commissioner-greek.woff2')}${font('M','manrope-latin.woff2')}${font('M','manrope-greek.woff2')}
*{box-sizing:border-box;margin:0}html,body{width:100%;height:100%;overflow:hidden}body{-webkit-font-smoothing:antialiased;color:#161b2b}
.ad{position:relative;width:100%;height:100%;overflow:hidden;
 background:radial-gradient(60% 40% at 12% 6%,#fff3d0e6 0%,#fff3d000 70%),radial-gradient(55% 45% at 100% 100%,#e2483a73 0%,#e2483a00 70%),radial-gradient(40% 35% at 100% 55%,#983e9233 0%,#983e9200 70%),linear-gradient(162deg,#ffd166 0%,#f9b728 38%,#f2a320 68%,#ea8f1c 100%)}
.ad:after{content:'';position:absolute;inset:0;background:${grain};opacity:.16;mix-blend-mode:overlay;pointer-events:none}
.kicker{position:absolute;left:72px;font:600 var(--k)/1.2 M;letter-spacing:-.01em;color:#161b2bc2}
h1{position:absolute;left:66px;right:60px;font:800 var(--h)/.86 C;letter-spacing:-.045em;color:#161b2b}
.stage{position:absolute;left:50%;width:880px;margin-left:-440px;perspective:2400px}
.floor{position:absolute;left:8%;right:8%;bottom:-70px;height:120px;border-radius:50%;background:#6b3a00;filter:blur(46px);opacity:.38}
.panel{position:relative;transform:rotateX(9deg) rotateY(-11deg) rotateZ(2.4deg);transform-origin:50% 60%;border-radius:46px;padding:16px 0 14px;
 background:linear-gradient(180deg,#fffffff2,#fbf8f3eb);
 box-shadow:inset 0 1px 0 #fff,inset 0 0 0 1.5px #ffffffb3,0 2px 4px #5a320014,0 14px 28px #5a32001f,0 44px 88px #5a320033,0 90px 150px #5a280038}
.ph{padding:22px 44px 12px;font:700 22px/1 M;letter-spacing:.16em;text-transform:uppercase;color:#8d806c}
.row{position:relative;display:flex;align-items:center;gap:28px;padding:28px 40px}
.row+.row:before{content:'';position:absolute;top:0;left:168px;right:40px;height:1.5px;background:#161b2b14}
.row.hot{margin:6px 14px 0;padding:28px 26px;border-radius:34px;background:linear-gradient(180deg,#fff4d6,#ffeec2);box-shadow:inset 0 0 0 1.5px #f9b7284d}
.row.hot:before{display:none}
.tile{flex:none;width:92px;height:92px;border-radius:26px;display:grid;place-items:center;background:linear-gradient(180deg,#f3f1ec,#e6e2da);color:#545864;box-shadow:inset 0 1px 0 #fff,0 1px 2px #0000000f}
.tile svg{width:50px}
.hot .tile{background:linear-gradient(180deg,#2a3150,#161b2b);color:#f9b728;box-shadow:inset 0 1px 0 #ffffff26,0 8px 18px #161b2b40}
.txt{flex:1;min-width:0}.txt b{display:flex;align-items:center;gap:14px;font:700 var(--r)/1.1 C;letter-spacing:-.015em;color:#161b2b}
.txt span{display:block;margin-top:8px;font:500 var(--rs)/1.25 M;color:#6b6f7a}
.new{font:800 19px/1 M;letter-spacing:.12em;text-transform:uppercase;color:#fff;padding:9px 12px 8px;border-radius:10px;background:linear-gradient(180deg,#dc3a41,#b9242c);box-shadow:0 4px 10px #c92d3559}
.tg{flex:none;position:relative;width:118px;height:70px;border-radius:35px;background:linear-gradient(180deg,#3fcf68,#2db255);box-shadow:inset 0 2px 4px #0000002e,inset 0 -1px 0 #ffffff40}
.tg i{position:absolute;top:5px;right:5px;width:60px;height:60px;border-radius:50%;background:radial-gradient(circle at 50% 30%,#fff,#f1f1f1 70%,#e6e6e6);box-shadow:0 4px 10px #00000040,0 1px 2px #00000033}
.hot .tg:before,.hot .tg:after{content:'';position:absolute;border-radius:50%;border:3px solid #2db255;top:50%;right:35px;transform:translate(50%,-50%)}
.hot .tg:before{width:118px;height:118px;opacity:.35}.hot .tg:after{width:150px;height:150px;opacity:.16}
.foot{position:absolute;left:64px;right:64px;display:flex;align-items:center;justify-content:space-between;gap:24px}
.logo{flex:none;height:var(--lg);padding:14px 22px;border-radius:20px;background:#faf7f2;box-shadow:inset 0 1px 0 #fff,0 10px 26px #5a32002e}.logo img{display:block;height:100%}
.trust{display:flex;align-items:center;gap:12px;font:700 26px/1.2 M;color:#161b2bd9;text-align:right}.trust svg{flex:none;width:34px;height:34px}
.feed{--k:42px;--h:212px;--r:46px;--rs:27px;--lg:84px}.feed .kicker{top:96px}.feed h1{top:160px}.feed .stage{top:670px}.feed .foot{bottom:56px}
.story{--k:46px;--h:226px;--r:48px;--rs:28px;--lg:90px}.story .kicker{top:330px}.story h1{top:400px}.story .stage{top:940px}.story .foot{top:1440px}
html[lang=el] .feed{--h:124px;--k:40px}html[lang=el] .feed .stage{top:520px}
html[lang=el] .story{--h:134px}html[lang=el] .story .stage{top:850px}html[lang=el] .story .foot{top:1360px}
`;
const html=(l,k)=>{const t=T[l];return `<!doctype html><html lang="${l}"><meta charset="utf-8"><style>${css}</style><body><div class="ad ${k}">
<p class="kicker">${t.kicker}</p><h1>${t.h}</h1>
<div class="stage"><div class="floor"></div><div class="panel"><p class="ph">${t.panel}</p>
<div class="row"><span class="tile">${icon.agents}</span><div class="txt"><b>${t.agents}</b><span>${t.agentsSub}</span></div><span class="tg"><i></i></span></div>
<div class="row hot"><span class="tile">${icon.owners}</span><div class="txt"><b>${t.owners}<em class="new">${t.neu}</em></b><span>${t.ownersSub}</span></div><span class="tg"><i></i></span></div>
</div></div>
<div class="foot"><span class="logo"><img src="${logo}"></span><span class="trust">${icon.shield}${t.foot}</span></div></div></body></html>`;};

const br=await puppeteer.launch({executablePath:process.env.SPITAKIMOU_CHROME||'/usr/bin/google-chrome',args:['--no-sandbox']});
for(const l of Object.keys(T))for(const [k,[w,h]] of Object.entries(sizes)){
 const p=await br.newPage();await p.setViewport({width:w,height:h});await p.setContent(html(l,k));await p.evaluate(()=>document.fonts.ready);
 // Report copy that is clipped, leaves the canvas or collides with the next block, instead of shipping it.
 const issues=await p.evaluate(()=>{const r=s=>document.querySelector(s).getBoundingClientRect(),out=[];
  for(const e of document.querySelectorAll('h1,.kicker,.txt b,.txt span,.trust'))if(e.scrollWidth>e.clientWidth+1||e.getBoundingClientRect().right>innerWidth-40)out.push('overflow '+(e.className||e.tagName));
  if(r('h1').bottom>r('.panel').top-20)out.push('headline meets panel');if(r('.panel').bottom>r('.foot').top-30)out.push('panel meets footer');return out;});
 if(issues.length)console.warn(`${l}-${k}: ${issues.join(', ')}`);
 await p.screenshot({path:join(out,`seller-ad-v3-switch-${l}-${k}.png`)});await p.close();}
await br.close();
