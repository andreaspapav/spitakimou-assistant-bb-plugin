import {z} from 'zod';
export const familySchema=z.enum(['listing','tutorial','feature','article','news','faq']);
export const uuid=z.string().uuid();
const text=(n:number)=>z.string().trim().max(n);
export const sourceSchema=z.object({url:z.string().url().refine(v=>new URL(v).protocol==='https:','Use an HTTPS source'),label:text(160).min(1),sourceId:text(100).optional(),publishedAt:z.iso.date().optional(),checkedAt:z.iso.datetime(),note:text(600).default('')}).strict();
export const factIcons=['bed','bath','area','veranda','energy','built','floor','parking','plot','garden','pool'] as const;

export const listingDetailsSchema=z.object({
 propertyType:z.enum(['plot','flat','house','other']).optional(),typeLabel:text(50).optional(),
 deal:z.enum(['sale','rent']).optional(),agency:text(160).optional(),reference:text(100).optional(),
 priceLabel:text(60).optional(),pricePeriod:text(30).optional(),pricePerArea:text(40).optional(),
 // Up to four facts on the legacy single card, six on a carousel details slide. `icon` is inferred from the label when omitted.
 facts:z.array(z.object({label:text(60).min(1),value:text(80).min(1),icon:z.enum(factIcons).optional()}).strict()).max(6).optional()
}).strict();
export const graphicIcons=['heart','search','bell','check','home','key','pin','euro','calendar','shield','document','chart','users','compass'] as const;
export const graphicSchema=z.object({icons:z.array(z.enum(graphicIcons)).min(1).max(3),layout:z.enum(['orbit','diagonal','trio']).optional()}).strict();
export const slideSchema=z.object({graphic:graphicSchema.optional(),listing:listingDetailsSchema.optional(),tutorialRole:z.enum(['cover','step','recap']).optional(),listingRole:z.enum(['cover','photo','details']).optional(),articleRole:z.enum(['guide']).optional(),stats:z.array(z.object({value:text(30).min(1),label:text(100).min(1)}).strict()).max(3).optional(),headline:text(180).min(1),body:text(650).default(''),points:z.array(text(160).min(1)).max(4).default([]),imageId:uuid.optional(),eyebrow:text(70).default(''),price:text(50).default(''),location:text(100).default(''),footnote:text(170).default('')}).strict();
// Closed vocabularies for performance analysis. Changing a value later splits historical groups: add values, never rename.
export const hookTypes=['question','number','promise','statement','problem','story'] as const;
export const ctaTypes=['visit-site','save','comment','share','none'] as const;
export const contentThemes=['buying','renting','selling','legal-tax','finance','location','market','website-feature','how-to','agency','lifestyle'] as const;
export const tagsSchema=z.object({hook:z.enum(hookTypes),cta:z.enum(ctaTypes),theme:z.enum(contentThemes),slide1PreviewsContent:z.boolean(),priceInHook:z.boolean().default(false)}).strict();
export type ContentTags=z.infer<typeof tagsSchema>;
export const draftInputSchema=z.object({tags:tagsSchema.optional(),attribution:z.object({contentId:uuid,destinationUrl:z.string().url(),taggedUrl:z.string().url(),source:z.literal('social'),medium:z.literal('organic_social'),campaign:z.literal('spitakimou_weekly'),limitation:text(500)}).strict().optional(),family:familySchema,objective:text(200).min(1),language:z.enum(['el','en']),platforms:z.array(z.enum(['instagram','facebook'])).min(1).max(2),headline:text(180).min(1),caption:text(2200),cta:text(100).min(1),sources:z.array(sourceSchema).max(10),sourceState:z.enum(['verified','needs-source','illustrative','needs-review']).default('needs-source'),templateVersion:z.literal('1.0.0').default('1.0.0'),dimensions:z.object({width:z.number().int().min(540).max(2160),height:z.number().int().min(540).max(2700)}).strict().default({width:1080,height:1350}),slides:z.array(slideSchema).min(1).max(8)}).strict().superRefine((x,c)=>{if(x.sourceState==='verified'&&!x.sources.length)c.addIssue({code:'custom',message:'Verified content needs at least one checked source',path:['sources']});if(x.sourceState==='verified'&&x.family==='news'&&!x.sources.some(s=>s.publishedAt))c.addIssue({code:'custom',message:'News needs a publication date',path:['sources']});if(x.sources.some(s=>Date.parse(s.checkedAt)>Date.now()+300000))c.addIssue({code:'custom',message:'Fact checks cannot be dated in the future',path:['sources']});});
export type DraftInput=z.infer<typeof draftInputSchema>;
export const draftSchema=z.object({id:uuid,templateId:z.enum(['listing-feed','tutorial-feed','feature-feed','article-feed','news-feed','faq-feed']),status:z.literal('draft'),revision:z.number().int().positive(),createdAt:z.iso.datetime(),updatedAt:z.iso.datetime(),input:draftInputSchema,renderState:z.enum(['pending','rendered','error']),renderedRevision:z.number().nullable(),renderId:uuid.nullable(),error:z.string().nullable(),previewCount:z.number().int().min(0).max(8)}).strict();
export type Draft=z.infer<typeof draftSchema>;
export const assetSchema=z.object({id:uuid,kind:z.enum(['photo','screenshot','illustration']),mime:z.enum(['image/png','image/jpeg','image/webp']),sourceUrl:z.string().url().refine(v=>new URL(v).protocol==='https:'),credit:text(240).min(1),rights:text(600).min(1),sha256:z.string().regex(/^[a-f0-9]{64}$/),createdAt:z.iso.datetime()}).strict();
export type Asset=z.infer<typeof assetSchema>;
export const families=[{id:'listing',name:'New listing',description:'A photo-led property card with price and factual highlights.'},{id:'tutorial',name:'Website tutorial',description:'Numbered steps around actual website captures.'},{id:'feature',name:'Feature promotion',description:'A focused benefit, a real interface and a direct action.'},{id:'article',name:'Article',description:'An editorial cover and a useful takeaway carousel.'},{id:'news',name:'Property news',description:'A dated news brief with visible source attribution.'},{id:'faq',name:'User question / FAQ',description:'A large question followed by a clear, useful answer.'}] as const;
export function starter(family:DraftInput['family'],language:DraftInput['language']='en'):DraftInput{return draftInputSchema.parse({family,language,objective:'Help people discover property in Cyprus',platforms:['instagram','facebook'],headline:language==='el'?'Νέο προσχέδιο':'New draft',caption:'',cta:language==='el'?'Δείτε περισσότερα στο Spitakimou':'Explore on Spitakimou',sources:[],sourceState:'needs-source',slides:[{headline:language==='el'?'Προσθέστε τον τίτλο σας':'Add your headline',body:language==='el'?'Προσθέστε τεκμηριωμένο περιεχόμενο.':'Add content backed by a checked source.'}]});}
// Owner decision, 20 Nov 2026: content on the Spitakimou website is trusted for listing posts, so listing sources neither expire
// (formerly 24 h) nor need re-review after edits. Kept switchable; set true to restore the listing checks.
export const LISTING_SOURCE_REVIEW=false;
export const sourceReviewed=(family:DraftInput['family'])=>family!=='listing'||LISTING_SOURCE_REVIEW;
export function sourceWarnings(input:DraftInput,now=Date.now()):string[]{const warnings:string[]=[];if(input.sourceState!=='verified')warnings.push(({ 'needs-source':'Needs a checked source',illustrative:'Illustrative sample', 'needs-review':'Edits need a source review'} as const)[input.sourceState]);if(!input.sources.length&&!warnings.length)warnings.push('Needs a checked source');const age=input.family==='listing'?24:input.family==='news'?72:24*30;if(sourceReviewed(input.family)&&input.sources.some(s=>now-Date.parse(s.checkedAt)>age*3600000))warnings.push('Source check is stale; recheck before use');return warnings;}

// Instagram accepts at most five hashtags; discovery comes from caption keywords, so tags stay few and specific.
export const MAX_HASHTAGS=5,LISTING_CAPTION_CHARS=400;
export const hashtags=(caption:string)=>caption.match(/(?<![\p{L}\p{N}_&\/])#[\p{L}\p{N}_]+/gu)??[];
// Caption text a reader actually reads: links and hashtags excluded.
export const captionBody=(caption:string)=>caption.replace(/https?:\/\/\S+/g,'').replace(/(?<![\p{L}\p{N}_&\/])#[\p{L}\p{N}_]+/gu,'').replace(/\s+/g,' ').trim();
// Quality hints, not blockers: a render of a thin draft succeeds, but the owner/agent sees what it lacks.
export function contentWarnings(input:DraftInput):string[]{const out:string[]=[];input.slides.forEach((s,i)=>{const n=input.slides.length>1?`Slide ${i+1}: `:'';const filled=s.points.length;
 if(input.family==='feature'&&!s.imageId&&filled<2)out.push(`${n}Feature posts need a real screenshot or at least two benefit points`);
 if(input.family==='news'&&!s.stats?.length&&!s.imageId&&filled<2)out.push(`${n}News needs sourced figures, an image or at least two takeaways`);
 if(input.family==='article'&&!s.imageId&&filled<2&&!(input.slides.length>1))out.push(`${n}Articles need at least two takeaways or an image`);
 if(input.family==='listing'&&(!s.listingRole||s.listingRole==='details')&&!s.listing?.facts?.length&&!filled)out.push(`${n}Listings need property facts (bedrooms, area, floor…)`);
 if(input.family==='listing'&&!s.listingRole&&(s.listing?.facts?.length??0)>4)out.push(`${n}A single listing card shows four facts; use a carousel details slide for more`);
 if(input.family==='faq'&&s.body.trim().length<40)out.push(`${n}FAQ answers should be a complete sentence or two`);});
 if(hashtags(input.caption).length>MAX_HASHTAGS)out.push(`Use at most ${MAX_HASHTAGS} hashtags (Instagram limit)`);
 if(input.family==='listing'&&captionBody(input.caption).length>LISTING_CAPTION_CHARS)out.push(`Listing captions should stay under ${LISTING_CAPTION_CHARS} characters of text; the slides carry the details`);
 // Listing carousel: cover (photo, location, price), photo-only slides, then one details slide.
 if(input.family==='listing'&&input.slides.some(s=>s.listingRole)){const roles=input.slides.map(s=>s.listingRole);if(roles[0]!=='cover')out.push('Listing carousels start with a cover slide');if(roles.at(-1)!=='details')out.push('Listing carousels end with a details slide');if(roles.includes(undefined))out.push('Every listing carousel slide needs a role (cover, photo or details)');}
 return out;}

// Features used to join a post with its performance. Everything but `tags` is computed from the saved draft; `tags` are agent/owner judgement. Untagged posts return tags:null and are excluded from judgement-based comparisons.
export function postFeatures(input:DraftInput){const visual=input.slides.some(s=>s.imageId)?(input.family==='listing'?'photo':'screenshot-or-photo'):input.slides.some(s=>s.graphic)?'graphic':'text';return {family:input.family,language:input.language,slideCount:input.slides.length,carousel:input.slides.length>1,captionLength:input.caption.length,hasLink:/https?:\/\//.test(input.caption),visual,platforms:[...input.platforms].sort(),sourceState:input.sourceState,tags:input.tags??null};}
