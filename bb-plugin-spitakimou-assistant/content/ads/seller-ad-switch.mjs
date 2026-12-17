// Paid-social creative v3, "switch" concept: Spitakimou's "who can list" setting, private sellers just switched on.
// Usage: node seller-ad-switch.mjs OUT_DIR [--video]. --video also writes 8 s MP4s (30 fps, H.264) of the same layouts. EN/EL; 4:5 feed (1080x1350) and 9:16 Stories/Reels (1080x1920, top 14% / bottom 20% kept free).
// Brand fonts and logo only: no photos, generated imagery or imitation of real website screens (the panel is an illustrative control, not a capture).
import {readFileSync,mkdirSync} from 'node:fs';import {dirname,join} from 'node:path';import {fileURLToPath} from 'node:url';import puppeteer from 'puppeteer-core';
const here=dirname(fileURLToPath(import.meta.url)),brand=join(here,'../brand'),out=process.argv[2];if(!out)throw new Error('OUT_DIR required');mkdirSync(out,{recursive:true});
const b64=f=>readFileSync(join(brand,f)).toString('base64');
const font=(n,f)=>`@font-face{font-family:${n};src:url(data:font/woff2;base64,${b64('fonts/'+f)});font-weight:100 900;}`;
const logo='data:image/svg+xml;base64,'+b64('logo.svg');
const grain=`url("data:image/svg+xml;utf8,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="300" height="300"><filter id="n"><feTurbulence type="fractalNoise" baseFrequency=".9" numOctaves="3" stitchTiles="stitch"/><feColorMatrix values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 .6 0"/></filter><rect width="100%" height="100%" filter="url(#n)"/></svg>')}")`;

const T={
 en:{kicker:'Selling your home in Cyprus?',h:'List it<br>yourself.',panel:'Who can list on',now:'Now on',agents:'Estate agents',agentsSub:'Agencies and their portfolios',owners:'Private sellers',ownersSub:'Owners listing their own home',neu:'New',foot:'Owners only · Every seller ID-checked',idc:'Every seller ID-checked',fee:'€50',feeTag:'+ VAT',feeLine:'One-time fee · No commission · Until sold or rented',feeA:'+ VAT, paid once',feeB:'no commission',feeC:'listed until sold or rented'},
 el:{kicker:'Πουλάτε το σπίτι σας στην Κύπρο;',h:'Καταχωρίστε το<br>μόνοι σας.',panel:'Ποιος καταχωρίζει στο',now:'Τώρα στο',agents:'Μεσιτικά γραφεία',agentsSub:'Γραφεία και το χαρτοφυλάκιό τους',owners:'Ιδιώτες πωλητές',ownersSub:'Ιδιοκτήτες με το δικό τους σπίτι',neu:'Νέο',foot:'Μόνο ιδιοκτήτες · Έλεγχος ταυτότητας',idc:'Έλεγχος ταυτότητας για κάθε πωλητή',fee:'€50',feeTag:'+ ΦΠΑ',feeLine:'Μία πληρωμή · Χωρίς προμήθεια · Μέχρι να πουληθεί',feeA:'+ ΦΠΑ, μία πληρωμή',feeB:'χωρίς προμήθεια',feeC:'μέχρι την πώληση ή ενοικίαση'}};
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
.ph{display:flex;align-items:center;gap:16px;padding:20px 44px 8px;font:700 22px/1 M;letter-spacing:.16em;text-transform:uppercase;color:#8d806c}.ph img{height:50px;margin-top:-4px}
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
.foot{position:absolute;left:64px;right:64px;display:flex;justify-content:center}
.trust{display:flex;align-items:center;gap:12px;font:700 28px/1.2 M;color:#161b2bd9}.trust svg{flex:none;width:36px;height:36px}
.feed{--k:42px;--h:212px;--r:46px;--rs:27px}.feed .kicker{top:96px}.feed h1{top:160px}.feed .stage{top:660px}.feed .foot{bottom:64px}
html[lang=el] .feed{--h:124px;--k:40px}html[lang=el] .feed .stage{top:520px}
.st{--k:48px;--h:238px}html[lang=el] .st{--h:132px;--k:44px}html[lang=el] .st .stack{top:720px}.st .kicker{top:300px}.st h1{top:370px}
.st .stack{position:absolute;left:64px;right:64px;top:850px}
.st .ghost{position:absolute;left:56px;right:56px;top:0;display:flex;align-items:center;gap:24px;padding:26px 34px 70px;border-radius:40px;background:#fbf8f3c7;box-shadow:0 20px 50px #5a320026;transform:rotate(1.6deg)}
.st .ghost .tile{width:72px;height:72px;border-radius:20px}.st .ghost .tile svg{width:40px}
.st .ghost b{flex:1;font:700 38px/1.1 C;color:#545864}.st .ghost .tg{transform:scale(.8);transform-origin:right center}
.st .card{position:absolute;left:0;right:0;top:118px;padding:44px 52px 50px;border-radius:52px;transform:rotate(-1.8deg);
 background:linear-gradient(180deg,#fffffff7,#fbf8f3f0);box-shadow:inset 0 1px 0 #fff,inset 0 0 0 1.5px #ffffffb3,0 2px 4px #5a320014,0 18px 36px #5a320024,0 60px 110px #5a320038,0 110px 180px #5a280033}
.st .chead{display:flex;align-items:center;justify-content:space-between}
.st .on{display:flex;align-items:center;gap:16px;font:700 24px/1 M;letter-spacing:.16em;text-transform:uppercase;color:#8d806c}.st .on img{height:58px;margin-top:-5px}
.st .new{font-size:22px;padding:11px 15px 10px}
.st .title{margin-top:34px;font:800 108px/.95 C;letter-spacing:-.035em;color:#161b2b}html[lang=el] .st .title{font-size:96px}
.st .csub{margin-top:14px;font:500 36px/1.25 M;color:#6b6f7a}
.st .cfoot{display:flex;align-items:center;justify-content:space-between;margin-top:30px;padding-top:28px;border-top:1.5px solid #161b2b14}
.st .trust{font-size:27px;max-width:580px}
.st .big{width:216px;height:128px;border-radius:64px}.st .big i{top:9px;right:9px;width:110px;height:110px}
.st .big:before,.st .big:after{content:'';position:absolute;border-radius:50%;border:4px solid #2db255;top:50%;right:64px;transform:translate(50%,-50%)}
.st .big:before{width:180px;height:180px;opacity:.3}.st .big:after{width:236px;height:236px;opacity:.13}
.seal{position:absolute;z-index:3;right:-34px;top:-118px;width:220px;height:220px;border-radius:50%;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:4px;transform:rotate(-12deg);
 background:radial-gradient(circle at 34% 28%,#2f375a,#161b2b 62%);box-shadow:inset 0 2px 0 #ffffff26,0 18px 36px #3d270059,0 50px 80px #3d270040}
.seal:before{content:'';position:absolute;inset:12px;border-radius:50%;border:2px dashed #f9b72873}
.seal b{font:800 92px/.9 C;letter-spacing:-.04em;background:linear-gradient(180deg,#ffd978,#f9b728 60%,#e9951c);-webkit-background-clip:text;color:transparent}
.seal span{font:800 26px/1 M;letter-spacing:.08em;text-transform:uppercase;color:#faf7f2}
.st .fee{display:flex;align-items:center;gap:22px}
.st .fee b{font:800 112px/.85 C;letter-spacing:-.045em;background:linear-gradient(180deg,#2f375a,#161b2b);-webkit-background-clip:text;color:transparent}
.st .fee>span{font:700 26px/1.3 M;color:#161b2b}.st .fee i{font-style:normal;font-weight:500;color:#6b6f7a}
`;
const VIDEO_SECONDS=8,FPS=30;
// Storyboard: headline rises, panel slides up, the Private sellers switch flips on (2.6 s), NEW pops, €50 seal drops (3.5 s), fee line, hold.
const animCss=`
@keyframes fadeUp{from{opacity:0;translate:0 44px}to{opacity:1;translate:0 0}}
@keyframes rise{from{opacity:0;translate:0 280px}to{opacity:1;translate:0 0}}
@keyframes float{from{translate:0 0}to{translate:0 -12px}}
@keyframes tgOn{from{background-color:#cfc8bb}to{background-color:#2db255}}
@keyframes knob{from{translate:var(--kx) 0}to{translate:0 0}}
@keyframes ring{0%{scale:.45;opacity:0}18%{opacity:.5}100%{scale:1.2;opacity:0}}
@keyframes pop{0%{scale:0;opacity:0}100%{scale:1;opacity:1}}
@keyframes seal{0%{scale:2.4;rotate:40deg;opacity:0}100%{scale:1;rotate:0deg;opacity:1}}
@keyframes hl{0%,49%{background:transparent;box-shadow:none}}
.v .kicker{animation:fadeUp .7s cubic-bezier(.2,.8,.2,1) .15s both}
.v h1{animation:fadeUp .9s cubic-bezier(.2,.8,.2,1) .4s both}
.v .stage{animation:rise 1s cubic-bezier(.2,.9,.25,1) 1.1s both}
.v .panel{animation:float 2.2s ease-in-out 4.6s infinite alternate}
.v .hot .tg{background:#2db255;animation:tgOn .4s ease-out 2.6s both}
.v .hot .tg i{--kx:-48px;animation:knob .45s cubic-bezier(.3,.7,.3,1.25) 2.6s both}
.v .hot .tg:before{animation:ring 1.8s ease-out 2.8s infinite backwards}.v .hot .tg:after{animation:ring 1.8s ease-out 3.05s infinite backwards}
.v .row.hot{animation:hl .5s 2.55s both}
.v .new{animation:pop .5s cubic-bezier(.3,1.6,.5,1) 3s both}
.v .seal{animation:seal .75s cubic-bezier(.3,1.45,.5,1) 3.5s both}
.v .foot{animation:fadeUp .7s cubic-bezier(.2,.8,.2,1) 4.3s both}
.v.st .ghost{animation:rise .9s cubic-bezier(.2,.9,.25,1) 1.05s both}
.v.st .card{animation:rise 1s cubic-bezier(.2,.9,.25,1) 1.35s both}
.v.st .big{background:#2db255;animation:tgOn .4s ease-out 2.6s both}
.v.st .big i{--kx:-88px;animation:knob .5s cubic-bezier(.3,.7,.3,1.25) 2.6s both}
.v.st .big:before{animation:ring 1.8s ease-out 2.8s infinite backwards}.v.st .big:after{animation:ring 1.8s ease-out 3.05s infinite backwards}
.v.st .fee b{display:inline-block;animation:pop .6s cubic-bezier(.3,1.5,.5,1) 3.5s both}
.v.st .fee>span{animation:fadeUp .6s cubic-bezier(.2,.8,.2,1) 3.85s both}
`;
const seal=t=>`<div class="seal"><b>${t.fee}</b><span>${t.feeTag}</span></div>`;
const feedHtml=t=>`<p class="kicker">${t.kicker}</p><h1>${t.h}</h1>
<div class="stage"><div class="floor"></div>${seal(t)}<div class="panel"><p class="ph">${t.panel}<img src="${logo}" alt="Spitakimou"></p>
<div class="row"><span class="tile">${icon.agents}</span><div class="txt"><b>${t.agents}</b><span>${t.agentsSub}</span></div><span class="tg"><i></i></span></div>
<div class="row hot"><span class="tile">${icon.owners}</span><div class="txt"><b>${t.owners}<em class="new">${t.neu}</em></b><span>${t.ownersSub}</span></div><span class="tg"><i></i></span></div>
</div></div>
<div class="foot"><span class="trust">${t.feeLine}</span></div>`;
const storyHtml=t=>`<p class="kicker">${t.kicker}</p><h1>${t.h}</h1>
<div class="stack"><div class="ghost"><span class="tile">${icon.agents}</span><b>${t.agents}</b><span class="tg"><i></i></span></div>
<div class="card"><div class="chead"><span class="on">${t.now}<img src="${logo}" alt="Spitakimou"></span><em class="new">${t.neu}</em></div>
<p class="title">${t.owners}</p><p class="csub">${t.ownersSub}</p>
<div class="cfoot"><span class="fee"><b>${t.fee}</b><span>${t.feeA}<br>${t.feeB}<br><i>${t.feeC}</i></span></span><span class="tg big"><i></i></span></div></div></div>`;
const html=(l,k,video=false)=>`<!doctype html><html lang="${l}"><meta charset="utf-8"><style>${css}${video?animCss:''}</style><body><div class="ad ${k==='story'?'st':'feed'}${video?' v':''}">${(k==='story'?storyHtml:feedHtml)(T[l])}</div></body></html>`;

const br=await puppeteer.launch({executablePath:process.env.SPITAKIMOU_CHROME||'/usr/bin/google-chrome',args:['--no-sandbox']});
for(const l of Object.keys(T))for(const [k,[w,h]] of Object.entries(sizes)){
 const p=await br.newPage();await p.setViewport({width:w,height:h});await p.setContent(html(l,k));await p.evaluate(()=>document.fonts.ready);
 // Report copy that is clipped, leaves the canvas or collides with the next block, instead of shipping it.
 const issues=await p.evaluate(()=>{const r=s=>document.querySelector(s).getBoundingClientRect(),out=[];
  for(const e of document.querySelectorAll('h1,.kicker,.txt b,.txt span,.trust,.title,.csub,.fee span'))if(e.scrollWidth>e.clientWidth+1||e.getBoundingClientRect().right>innerWidth-40)out.push('overflow '+(e.className||e.tagName));
  const below=(a,b,gap,msg)=>{if(document.querySelector(a)&&document.querySelector(b)&&r(a).bottom>r(b).top-gap)out.push(msg);};
  below('h1','.panel',20,'headline meets panel');below('.panel','.foot',30,'panel meets footer');below('h1','.ghost',24,'headline meets cards');
  if(document.querySelector('.card')&&r('.card').bottom>innerHeight*.8)out.push('card enters bottom safe zone');return out;});
 if(issues.length)console.warn(`${l}-${k}: ${issues.join(', ')}`);
 await p.screenshot({path:join(out,`seller-ad-v3-switch-${l}-${k}.png`)});await p.close();}
// Video: pause every CSS animation, seek it frame by frame and pipe JPEG frames to ffmpeg.
if(process.argv.includes('--video')){const {spawn}=await import('node:child_process');
 for(const l of Object.keys(T))for(const [k,[w,h]] of Object.entries(sizes)){
  const p=await br.newPage();await p.setViewport({width:w,height:h});await p.setContent(html(l,k,true));await p.evaluate(()=>document.fonts.ready);
  const file=join(out,`seller-ad-v3-switch-${l}-${k}.mp4`);
  const ff=spawn('ffmpeg',['-y','-loglevel','error','-f','image2pipe','-framerate',String(FPS),'-i','-','-c:v','libx264','-preset','slow','-crf','17','-pix_fmt','yuv420p','-movflags','+faststart',file],{stdio:['pipe','inherit','inherit']});
  const done=new Promise((ok,bad)=>ff.on('close',c=>c?bad(new Error(`ffmpeg exited ${c} for ${file}`)):ok()));
  for(let f=0;f<VIDEO_SECONDS*FPS;f++){
   await p.evaluate(ms=>document.getAnimations().forEach(a=>{a.pause();a.currentTime=ms;}),f*1000/FPS);
   const buf=await p.screenshot({type:'jpeg',quality:94});if(!ff.stdin.write(buf))await new Promise(r=>ff.stdin.once('drain',r));}
  ff.stdin.end();await done;await p.close();console.log('wrote',file);}}
await br.close();
