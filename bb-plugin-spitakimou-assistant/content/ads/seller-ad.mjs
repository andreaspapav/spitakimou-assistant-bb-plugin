// Standalone ad creative: "Become a seller" (private sellers). Usage: node seller-ad.mjs OUT_DIR
// Renders EN/EL in feed 1080x1350, square 1080x1080 and landscape 1200x628 using the brand fonts/logo. No photos, no AI imagery.
import {readFileSync,mkdirSync} from 'node:fs';import {dirname,join} from 'node:path';import {fileURLToPath} from 'node:url';import puppeteer from 'puppeteer-core';
const here=dirname(fileURLToPath(import.meta.url)),brand=join(here,'../brand'),out=process.argv[2];if(!out)throw new Error('OUT_DIR required');mkdirSync(out,{recursive:true});
const b64=f=>readFileSync(join(brand,f)).toString('base64');
const font=(n,f,w)=>`@font-face{font-family:${n};src:url(data:font/woff2;base64,${b64(f)});font-weight:${w};}`;
const logo='data:image/svg+xml;base64,'+b64('logo.svg');
const T={en:{eyebrow:'Now open to private sellers',h1:'Your home.',h2:'Your listing.',sub:'No longer just for estate agents. Owners can list directly on Spitakimou.',cta:'Become a seller',steps:['Apply','Verify ID','Prove ownership','Go live'],tag:'By owner',sign:'FOR SALE',url:'spitakimou.com.cy/en/list-your-property'},
 el:{eyebrow:'Πλέον και για ιδιώτες πωλητές',h1:'Το σπίτι σας.',h2:'Η αγγελία σας.',sub:'Όχι μόνο για μεσίτες. Οι ιδιοκτήτες καταχωρίζουν απευθείας στο Spitakimou.',cta:'Γίνετε πωλητής',steps:['Αίτηση','Ταυτότητα','Ιδιοκτησία','Δημοσίευση'],tag:'Από ιδιοκτήτη',sign:'ΠΩΛΕΙΤΑΙ',url:'spitakimou.com.cy/el/list-your-property'}};
const sizes={feed:[1080,1350],square:[1080,1080],wide:[1200,628]};
const css=`${font('C','fonts/commissioner-latin.woff2',800)}${font('C','fonts/commissioner-greek.woff2',800)}${font('M','fonts/manrope-latin.woff2',500)}${font('M','fonts/manrope-greek.woff2',500)}
*{box-sizing:border-box;margin:0}body{font-family:M,sans-serif;color:#faf7f2;background:#161b2b;overflow:hidden}
.ad{position:relative;width:100vw;height:100vh;overflow:hidden;background:radial-gradient(120% 80% at 90% 0%,#3a1f49 0%,#161b2b 55%)}
.arc{position:absolute;right:-34%;bottom:-26%;width:78%;aspect-ratio:1;border-radius:50%;background:conic-gradient(from 200deg,#f9b728,#f38321,#dc3a41,#983e92,#64ba46,#f9b728);filter:blur(0);opacity:.95}
.arc:after{content:'';position:absolute;inset:7%;border-radius:50%;background:#161b2b}
.logo{position:absolute;background:#faf7f2;border-radius:22px;padding:14px 24px;box-shadow:0 10px 30px #0006}.logo img{display:block;height:100%}
.eyebrow{display:inline-block;background:#f9b728;color:#161b2b;font:800 var(--e)/1 C;padding:.55em 1em;border-radius:99px;letter-spacing:.01em}
h1{font:800 var(--h)/.98 C;letter-spacing:-.02em}h1 b{display:block;font-weight:800;background:linear-gradient(90deg,#f9b728,#f38321 55%,#dc3a41);-webkit-background-clip:text;color:transparent;padding-bottom:.08em}
.sub{font:500 var(--s)/1.35 M;color:#e6e1d8;max-width:var(--sw)}
.cta{display:inline-flex;align-items:center;gap:.6em;background:#c92d35;color:#fff;font:800 var(--c)/1 C;padding:.7em 1.2em;border-radius:99px;box-shadow:0 14px 34px #c92d3566}
.steps{display:flex;gap:10px;flex-wrap:wrap}.steps span{font:800 var(--t)/1 C;border:2px solid #faf7f244;border-radius:99px;padding:.6em 1em;color:#faf7f2}.steps i{font-style:normal;color:#f9b728;margin-right:.5em}
.url{font:500 var(--u)/1 M;color:#b9b6c2}
.sign{position:absolute;filter:drop-shadow(0 24px 30px #0008)}
.col{position:absolute;display:flex;flex-direction:column}
.feed{--e:27px;--h:128px;--s:38px;--sw:500px;--c:42px;--t:24px;--u:26px}
.feed .logo{left:64px;top:56px;height:92px}.feed .col{left:64px;top:210px;gap:34px;width:960px}.feed .sign{right:30px;bottom:110px;width:470px}.feed .steps{margin-top:8px;max-width:560px}.feed .url{position:absolute;left:64px;bottom:60px}.feed .ctab{margin-top:6px}
.square{--e:24px;--h:104px;--s:32px;--sw:470px;--c:38px;--t:21px;--u:23px}
.square .logo{left:56px;top:48px;height:78px}.square .col{left:56px;top:170px;gap:26px;width:900px}.square .sign{right:24px;bottom:90px;width:400px}.square .steps{max-width:480px}.square .url{position:absolute;left:56px;bottom:48px}
.wide{--e:19px;--h:74px;--s:23px;--sw:520px;--c:27px;--t:16px;--u:18px}
.wide .logo{left:40px;top:34px;height:58px;padding:10px 18px;border-radius:16px}.wide .col{left:40px;top:116px;gap:16px;width:700px}.wide .sign{right:26px;bottom:34px;width:300px}.wide .steps{display:none}.wide .url{position:absolute;left:40px;bottom:30px}.wide .arc{width:62%;right:-14%;bottom:-40%}
`;
const sign=t=>`<svg class="sign" viewBox="0 0 420 560" xmlns="http://www.w3.org/2000/svg"><rect x="196" y="40" width="28" height="520" rx="6" fill="#d8cfc0"/><rect x="40" y="60" width="340" height="250" rx="28" fill="#faf7f2"/><rect x="40" y="60" width="340" height="40" rx="28" fill="#c92d35"/><rect x="40" y="82" width="340" height="18" fill="#c92d35"/><text x="210" y="184" text-anchor="middle" font-family="C" font-weight="800" font-size="${t.sign.length>8?48:62}" fill="#161b2b">${t.sign}</text><rect x="110" y="214" width="200" height="52" rx="26" fill="#f9b728"/><text x="210" y="251" text-anchor="middle" font-family="C" font-weight="800" font-size="${t.tag.length>10?24:28}" fill="#161b2b">${t.tag}</text><circle cx="210" cy="30" r="14" fill="#faf7f2"/></svg>`;
const html=(l,k)=>{const t=T[l];return `<!doctype html><meta charset=utf-8><html lang=${l}><style>${css}</style><body><div class="ad ${k}"><div class="arc"></div><div class="logo"><img src="${logo}"></div>${sign(t)}<div class="col"><span class="eyebrow" style="align-self:flex-start">${t.eyebrow}</span><h1>${t.h1}<b>${t.h2}</b></h1><p class="sub">${t.sub}</p><div class="steps">${t.steps.map((s,i)=>`<span><i>${i+1}</i>${s}</span>`).join('')}</div><span class="cta ctab" style="align-self:flex-start">${t.cta} <svg width="1em" height="1em" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round"><path d="M5 12h14M13 6l6 6-6 6"/></svg></span></div><div class="url">${t.url}</div></div></body></html>`;};
const br=await puppeteer.launch({executablePath:process.env.SPITAKIMOU_CHROME||'/usr/bin/google-chrome',args:['--no-sandbox']});
for(const l of Object.keys(T))for(const [k,[w,h]] of Object.entries(sizes)){const p=await br.newPage();await p.setViewport({width:w,height:h});await p.setContent(html(l,k));await p.evaluate(()=>document.fonts.ready);await p.screenshot({path:join(out,`seller-ad-${l}-${k}.png`)});await p.close();}
await br.close();
