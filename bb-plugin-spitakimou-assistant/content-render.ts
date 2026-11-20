import {readFile,mkdir,writeFile,rm} from 'node:fs/promises';
import {existsSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
import puppeteer from 'puppeteer-core';
import {sourceWarnings,type DraftInput,type Draft,assetSchema} from './content-schema.ts';
import {ContentStore} from './content-store.ts';
const assetsRoot=fileURLToPath(new URL(existsSync(fileURLToPath(new URL('./content/brand/tokens.json',import.meta.url)))?'./content/':'../content/',import.meta.url));
import {escapeHtml,layout} from './content-layout.ts';
export {escapeHtml} from './content-layout.ts';
export async function slideHtml(input:DraftInput,index:number,store:ContentStore){
 const slide=input.slides[index];if(!slide)throw new Error('Slide missing');const tokens=JSON.parse(await readFile(join(assetsRoot,'brand/tokens.json'),'utf8'));const css=await readFile(join(assetsRoot,'templates/feed.css'),'utf8');const logo=(await readFile(join(assetsRoot,'brand/logo.svg'))).toString('base64');
 let fonts='';for(const [font,stem] of [['Manrope','manrope'],['Commissioner','commissioner']]){for(const subset of ['latin','latin-ext','greek']){const bytes=await readFile(join(assetsRoot,`brand/fonts/${stem}-${subset}.woff2`));const range=subset==='greek'?'U+0370-03FF':subset==='latin-ext'?'U+0100-02FF,U+1E00-1EFF':'U+0000-00FF,U+0300-036F,U+2000-206F,U+20AC,U+2190-21FF';fonts+=`@font-face{font-family:${font};font-style:normal;font-weight:100 900;src:url(data:font/woff2;base64,${bytes.toString('base64')}) format('woff2');unicode-range:${range}}`;}}
 let image='',imageAsset=null;if(slide.imageId){try{const {asset,bytes}=await store.asset(slide.imageId);imageAsset=asset;const uri=`data:${asset.mime};base64,${bytes.toString('base64')}`;image=`<div class="media" style="--img:url(${uri})"><img class="photo" alt="${escapeHtml(asset.credit)}" src="${uri}"></div>`;}catch{throw new Error(`Slide ${index+1}: image is missing or damaged. Choose an available asset.`);}}
 if(input.family==='listing'&&imageAsset?.kind!=='photo')throw new Error(`Slide ${index+1}: listings need a real property photo.`);
 if(input.family==='tutorial'&&(!slide.tutorialRole||slide.tutorialRole==='step')&&imageAsset?.kind!=='screenshot')throw new Error(`Slide ${index+1}: tutorial steps need actual website screenshots.`);
 if(input.family==='tutorial'&&imageAsset&&imageAsset.kind!=='screenshot')throw new Error(`Slide ${index+1}: tutorial images need actual website screenshots.`);
 const warning=sourceWarnings(input).join(' · ');
 const view=layout(input,index,image,logo);
 const noto=await readFile(join(assetsRoot,'brand/fonts/NotoSansDisplay-variable.ttf'));
 fonts+=`@font-face{font-family:'Noto Sans Display';font-style:normal;font-weight:100 900;font-stretch:62.5% 100%;src:url(data:font/ttf;base64,${noto.toString('base64')}) format('truetype')}`;
 const vars=Object.entries(tokens.colors).map(([k,v])=>`--${k}:${v}`).join(';');
 const scale=Math.min(input.dimensions.width/1080,input.dimensions.height/1350);
 return `<!doctype html><html lang="${input.language}"><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; font-src data:; style-src 'unsafe-inline'"><title>${escapeHtml(input.headline)}</title><style>:root{${vars}}${fonts}${css}body{width:${input.dimensions.width}px;height:${input.dimensions.height}px}article{transform:scale(${scale});transform-origin:top left;margin-left:${(input.dimensions.width-1080*scale)/2}px;margin-top:${(input.dimensions.height-1350*scale)/2}px}</style><article class="post ${input.family}${image?' has-image':''}${'cls' in view&&view.cls?' '+view.cls:''}" data-theme="${view.theme}" data-variant="${view.variant}">${warning?`<div class="warning" data-fit data-min="18">${escapeHtml(warning)}</div>`:''}${view.html}</article></html>`;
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
    for(const element of document.querySelectorAll<HTMLElement>('.content,.answer,.promo-detail,.points,.browser,.lx-chips')){if(element.scrollHeight>element.clientHeight+2||element.scrollWidth>element.clientWidth+2)issues.push(element.className+' overflow');}
    const article=document.querySelector('article')!;const ar=article.getBoundingClientRect();for(const element of article.querySelectorAll<HTMLElement>('.content,.cta,footer,.photo,[data-fit],.lx-details')){const r=element.getBoundingClientRect();if(r.bottom>ar.bottom+1||r.right>ar.right+1||r.left<ar.left-1)issues.push(element.className+' outside canvas');}return issues;});
   if(errors.length)throw new Error(`Slide ${index+1}: text does not fit (${[...new Set(errors)].join(', ')}). Shorten the text or add a slide.`);
   // Full-bleed listing photos are cropped to fill; refuse sources that would be enlarged more than twice (visibly blurry).
   const small=await page.evaluate(()=>{const img=document.querySelector<HTMLImageElement>('.lx .photo');if(!img)return null;const r=img.getBoundingClientRect();return Math.max(r.width/img.naturalWidth,r.height/img.naturalHeight)>2?`${img.naturalWidth}×${img.naturalHeight}`:null;});
   if(small)throw new Error(`Slide ${index+1}: photo is too small for a full-frame slide (${small}). Choose a larger original photo.`);
   await writeFile(join(output,`slide-${index+1}.html`),await page.content(),{mode:0o600});await page.evaluate(()=>new Promise<void>(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))));await page.screenshot({path:join(output,`slide-${index+1}.png`),type:'png'});
  }
  return await store.finish(id,draft.revision,{renderState:'rendered',renderedRevision:draft.revision,renderId,previewCount:draft.input.slides.length,error:null});
 }catch(e){const message=e instanceof Error&&/^(Slide|Draft)/.test(e.message)?e.message:'Rendering failed. Check Chrome availability and image files, then retry.';if(draft&&draft.revision===expectedRevision)return await store.finish(id,draft.revision,{renderState:'error',renderId:draft.renderId,renderedRevision:draft.renderedRevision,previewCount:draft.previewCount,error:message});throw e;
 }finally{await browser?.close();rendering=false;}}
