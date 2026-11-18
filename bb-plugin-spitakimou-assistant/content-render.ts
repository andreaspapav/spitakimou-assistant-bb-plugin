import {readFile,mkdir,writeFile,rm} from 'node:fs/promises';
import {existsSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
import puppeteer from 'puppeteer-core';
import {sourceWarnings,type DraftInput,type Draft,assetSchema} from './content-schema.ts';
import {ContentStore} from './content-store.ts';
const assetsRoot=fileURLToPath(new URL(existsSync(fileURLToPath(new URL('./content/brand/tokens.json',import.meta.url)))?'./content/':'../content/',import.meta.url));
export function escapeHtml(value:string){return value.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!));}
const fit=(value:string,cls:string,min=28,tag='p')=>`<${tag} class="${cls}" data-fit data-min="${min}">${escapeHtml(value)}</${tag}>`;
export async function slideHtml(input:DraftInput,index:number,store:ContentStore){
 const slide=input.slides[index];if(!slide)throw new Error('Slide missing');const tokens=JSON.parse(await readFile(join(assetsRoot,'brand/tokens.json'),'utf8'));const css=await readFile(join(assetsRoot,'templates/feed.css'),'utf8');const logo=(await readFile(join(assetsRoot,'brand/logo.svg'))).toString('base64');
 let fonts='';for(const [font,stem] of [['Manrope','manrope'],['Commissioner','commissioner']]){for(const subset of ['latin','latin-ext','greek']){const bytes=await readFile(join(assetsRoot,`brand/fonts/${stem}-${subset}.woff2`));const range=subset==='greek'?'U+0370-03FF':subset==='latin-ext'?'U+0100-02FF,U+1E00-1EFF':'U+0000-00FF,U+0300-036F,U+2000-206F,U+20AC,U+2190-21FF';fonts+=`@font-face{font-family:${font};font-style:normal;font-weight:100 900;src:url(data:font/woff2;base64,${bytes.toString('base64')}) format('woff2');unicode-range:${range}}`;}}
 let image='',imageAsset=null;if(slide.imageId){try{const {asset,bytes}=await store.asset(slide.imageId);imageAsset=asset;image=`<img class="photo" alt="${escapeHtml(asset.credit)}" src="data:${asset.mime};base64,${bytes.toString('base64')}">`;}catch{throw new Error(`Slide ${index+1}: image is missing or damaged. Choose an available asset.`);}}
 if(input.family==='listing'&&imageAsset?.kind!=='photo')throw new Error(`Slide ${index+1}: listings need a real property photo.`);
 if(input.family==='tutorial'&&imageAsset?.kind!=='screenshot')throw new Error(`Slide ${index+1}: tutorial steps need actual website screenshots.`);
 const el=input.language==='el';const labels={listing:el?'ΑΚΙΝΗΤΑ':'PROPERTY DISCOVERY',tutorial:el?'ΠΩΣ ΛΕΙΤΟΥΡΓΕΙ':'HOW TO',feature:el?'ΣΤΟ SPITAKIMOU':'ON SPITAKIMOU',article:el?'ΟΔΗΓΟΣ ΑΚΙΝΗΤΩΝ':'THE PROPERTY GUIDE',news:el?'ΝΕΑ ΑΚΙΝΗΤΩΝ':'PROPERTY BRIEF',faq:el?'ΣΥΧΝΕΣ ΕΡΩΤΗΣΕΙΣ':'YOUR QUESTIONS'};
 const eyebrow=fit(slide.eyebrow||(input.family==='tutorial'?`${el?'ΒΗΜΑ':'STEP'} ${String(index+1).padStart(2,'0')}`:labels[input.family]),'eyebrow',22);
 const heading=fit(slide.headline,'headline',38,'h1'),body=slide.body?fit(slide.body,'body',28):'';
 const points=slide.points.length?`<div class="points">${slide.points.map((p,i)=>`<div class="point"><b>${String(i+1).padStart(2,'0')}</b>${fit(p,'',28)}</div>`).join('')}</div>`:'';
 const note=fit(slide.footnote||(input.family==='news'?input.sources.map(s=>`${s.label}${s.publishedAt?' · '+s.publishedAt:''}`).join(' / '):''),'footnote',23);
 let inner='';switch(input.family){case 'listing':inner=`${eyebrow}${heading}${image}${fit(slide.location,'location',26)}${fit(slide.price,'price',42)}${points}${note}`;break;case 'tutorial':inner=`${eyebrow}${heading}${image}${body}${note}`;break;case 'feature':inner=`${eyebrow}${heading}${body}${image}${note}`;break;case 'article':inner=`${eyebrow}${heading}${body}${points}${image}${note}`;break;case 'news':inner=`${eyebrow}${heading}${body}${points}${note}`;break;case 'faq':inner=`${eyebrow}<div class="question">Q.</div>${heading}<div class="answer"><h2>${el?'Η ΑΠΑΝΤΗΣΗ':'THE ANSWER'}</h2>${body}${points}</div>${note}`;break;}
 const warning=sourceWarnings(input).join(' · ');const source=input.family==='listing'?`${el?'Ελέγχθηκε':'Checked'} ${input.sources[0]?.checkedAt.slice(0,10)??'—'} · ${input.sources[0]?.sourceId??''}`:'spitakimou.com.cy';
 const vars=Object.entries(tokens.colors).map(([k,v])=>`--${k}:${v}`).join(';');
 return `<!doctype html><html lang="${input.language}"><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; font-src data:; style-src 'unsafe-inline'"><title>${escapeHtml(input.headline)}</title><style>:root{${vars}}${fonts}${css}body{width:${input.dimensions.width}px;height:${input.dimensions.height}px}article{transform:scale(${Math.min(input.dimensions.width/1080,input.dimensions.height/1350)});transform-origin:top left;margin-left:${(input.dimensions.width-1080*Math.min(input.dimensions.width/1080,input.dimensions.height/1350))/2}px;margin-top:${(input.dimensions.height-1350*Math.min(input.dimensions.width/1080,input.dimensions.height/1350))/2}px}</style><article class="${input.family}">${warning?`<div class="warning">${escapeHtml(warning)}</div>`:''}<header><img alt="Spitakimou" src="data:image/svg+xml;base64,${logo}"><span>${labels[input.family]}</span></header><div class="content">${inner}</div><div class="cta" data-fit data-min="26">${escapeHtml(input.cta)} ↗</div><footer><span>${escapeHtml(source)}</span><span>${String(index+1).padStart(2,'0')} / ${String(input.slides.length).padStart(2,'0')}</span></footer></article></html>`;
}
let rendering=false;
export async function renderDraft(store:ContentStore,id:string,expectedRevision:number):Promise<Draft>{
 if(rendering)throw new Error('Another draft is rendering. Please retry shortly.');rendering=true;
 let browser;let draft:Draft|undefined;const renderId=randomUUID();try{
  draft=await store.get(id);if(draft.revision!==expectedRevision)throw new Error('Draft changed. Reload before regenerating.');
  const output=await store.safe(`drafts/${id}/${renderId}`);await mkdir(output,{mode:0o700});await writeFile(join(output,'input.json'),JSON.stringify(draft.input,null,2),{mode:0o600});
  browser=await puppeteer.launch({executablePath:process.env.SPITAKIMOU_CHROME||'/usr/bin/google-chrome',headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--disable-background-networking'],timeout:20000});
  const page=await browser.newPage();await page.setViewport({...draft.input.dimensions,deviceScaleFactor:1});await page.setRequestInterception(true);page.on('request',req=>{if(req.url().startsWith('data:'))void req.continue();else void req.abort();});page.setDefaultTimeout(10000);
  for(let index=0;index<draft.input.slides.length;index++){
   const html=await slideHtml(draft.input,index,store);await page.setContent(html,{waitUntil:'load',timeout:12000});await page.evaluate(async()=>{await document.fonts.ready;await Promise.all([...document.images].map(img=>img.decode()));});
   const errors=await page.evaluate(()=>{const issues:string[]=[];for(const element of document.querySelectorAll<HTMLElement>('[data-fit]')){let size=parseFloat(getComputedStyle(element).fontSize);const min=Number(element.dataset.min);while((element.scrollHeight>element.clientHeight+1||element.scrollWidth>element.clientWidth+1)&&size>min){size-=1;element.style.fontSize=size+'px';}if(element.scrollHeight>element.clientHeight+1||element.scrollWidth>element.clientWidth+1)issues.push(element.className||'text');}
    const article=document.querySelector('article')!;const ar=article.getBoundingClientRect();for(const element of article.querySelectorAll<HTMLElement>('.content,.cta,footer,.photo,[data-fit]')){const r=element.getBoundingClientRect();if(r.bottom>ar.bottom+1||r.right>ar.right+1||r.left<ar.left-1)issues.push(element.className+' outside canvas');}return issues;});
   if(errors.length)throw new Error(`Slide ${index+1}: text does not fit (${[...new Set(errors)].join(', ')}). Shorten the text or add a slide.`);
   await writeFile(join(output,`slide-${index+1}.html`),await page.content(),{mode:0o600});await page.evaluate(()=>new Promise<void>(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))));await page.screenshot({path:join(output,`slide-${index+1}.png`),type:'png'});
  }
  return await store.finish(id,draft.revision,{renderState:'rendered',renderedRevision:draft.revision,renderId,previewCount:draft.input.slides.length,error:null});
 }catch(e){const message=e instanceof Error&&/^(Slide|Draft)/.test(e.message)?e.message:'Rendering failed. Check Chrome availability and image files, then retry.';if(draft&&draft.revision===expectedRevision)return await store.finish(id,draft.revision,{renderState:'error',renderId:draft.renderId,renderedRevision:draft.renderedRevision,previewCount:draft.previewCount,error:message});throw e;
 }finally{await browser?.close();rendering=false;}}
