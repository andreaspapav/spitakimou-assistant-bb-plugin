import type {DraftInput} from './content-schema.ts';
// All draft text is escaped at this single boundary; no mockup example copy is rendered.
export const escapeHtml=(value:string)=>value.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!));
export const fit=(value:string,cls:string,min=28,tag='p')=>value?`<${tag} class="${cls}" data-fit data-min="${min}">${escapeHtml(value)}</${tag}>`:'';
const svg=(d:string)=>`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
export const ICONS:Record<string,string>={
 heart:svg('<path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/>'),
 search:svg('<circle cx="11" cy="11" r="8"/><path d="m21 21-4.35-4.35"/>'),
 bell:svg('<path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/>'),
 check:svg('<path d="M20 6 9 17l-5-5"/>'),
 home:svg('<path d="m3 9 9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><path d="M9 22V12h6v10"/>'),
 key:svg('<circle cx="7.5" cy="15.5" r="5.5"/><path d="m21 2-9.6 9.6"/><path d="m15.5 7.5 3 3L22 7l-3-3"/>'),
 pin:svg('<path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z"/><circle cx="12" cy="10" r="3"/>'),
 euro:svg('<path d="M4 10h12"/><path d="M4 14h9"/><path d="M19 6a7.7 7.7 0 0 0-5.2-2A7.9 7.9 0 0 0 6 12c0 4.4 3.5 8 7.8 8 2 0 3.8-.8 5.2-2"/>'),
 calendar:svg('<rect width="18" height="18" x="3" y="4" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/>'),
 shield:svg('<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>'),
 document:svg('<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M8 13h8M8 17h8"/>'),
 chart:svg('<path d="M3 3v18h18"/><path d="m7 15 4-4 3 3 5-6"/>'),
 users:svg('<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/>'),
 compass:svg('<circle cx="12" cy="12" r="10"/><path d="m16.2 7.8-2.1 6.3-6.3 2.1 2.1-6.3z"/>')
};
const TINT:Record<string,string>={heart:'#e2423a',bell:'#8b3fa6',search:'#2ea7df',check:'#2e9a4c',home:'#2e9a4c',key:'#f5821f',pin:'#e2423a',euro:'#2e9a4c',calendar:'#2ea7df',shield:'#8b3fa6',document:'#f5821f',chart:'#2ea7df',users:'#8b3fa6',compass:'#e2423a'};
const TOPICS:[RegExp,string][]=[[/αγαπημέν|αποθήκευ|favou?rite|saved?\b|wishlist/,'heart'],[/ειδοποι|alert|notif/,'bell'],[/αναζήτ|search|filter|φίλτρ/,'search'],[/οδηγ|guide|έγγραφ|paperwork|checklist/,'document'],[/μεσίτ|agent|expert|ειδικ/,'users'],[/τιμ|price|budget|κόστ|cost|€/,'euro'],[/περιοχ|χάρτ|area|map|neighbour|γειτον/,'pin'],[/ενοικ|rent|key|κλειδ/,'key'],[/σπίτι|home|property|ακίνητ/,'home'],[/ασφάλ|safe|secure|protect/,'shield'],[/ημερομην|schedule|viewing|επίσκεψ/,'calendar'],[/αγορ|market|τάση|trend|ανάλυσ/,'chart']];
const hash=(t:string)=>[...t].reduce((h,c)=>(h*31+c.charCodeAt(0))>>>0,7);
export function iconArt(slide:DraftInput['slides'][number],_language:string){
 const text=[slide.headline,slide.body,slide.eyebrow,...slide.points].join(' ').toLocaleLowerCase();const h=hash(slide.headline+slide.body);
 let icons:string[]=slide.graphic?.icons?[...slide.graphic.icons]:[];
 if(!icons.length){for(const [re,k] of TOPICS)if(re.test(text)&&!icons.includes(k))icons.push(k);const rest=['home','search','heart','compass','chart','key','shield','pin'].filter(k=>!icons.includes(k));while(icons.length<3)icons.push(rest.splice(h%rest.length,1)[0]);icons=icons.slice(0,3);}
 const layout=slide.graphic?.layout||(['orbit','diagonal','trio'] as const)[h%3];
 const tile=(k:string,cls:string)=>`<div class="${cls}" style="--tint:${TINT[k]||'#14181a'}">${ICONS[k]}</div>`;
 return `<div class="icon-art ${layout}" aria-hidden="true">${tile(icons[0],'ia-main')}${icons[1]?tile(icons[1],'ia-side one'):''}${icons[2]?tile(icons[2],'ia-side two'):''}</div>`;
}
export function layout(input:DraftInput,index:number,image:string,logo:string){
 const slide=input.slides[index],el=input.language==='el',f=input.family;
 const labels={listing:el?'Ακίνητα':'Property',tutorial:el?'Οδηγός':'How to',feature:el?'Στο Spitakimou':'On Spitakimou',article:el?'Άρθρο':'Article',news:el?'Ειδήσεις':'Property news',faq:el?'Ερωτήσεις':'Questions'};
 const heading=(cls:string)=>fit(slide.headline,cls+' cond',38,'h1');
 const body=(cls='body')=>fit(slide.body,cls,28);
 const points=slide.points.length?`<div class="points">${slide.points.map((p,i)=>`<div class="point"><b aria-hidden="true">${String(i+1).padStart(2,'0')}</b>${fit(p,'point-text',28)}</div>`).join('')}</div>`:'';
 const note=fit(slide.footnote,'footnote',23);
 const eyebrow=fit(slide.eyebrow,'eyebrow',22);
 const hints=[slide.headline,slide.eyebrow].join(' ').toLocaleLowerCase();
 // Infer labels only from explicit words in the saved copy; never infer missing facts.
 const inferredType:NonNullable<typeof slide.listing>['propertyType']=/\b(plot|land)\b|οικόπεδ|οικοπεδ|γη στο/.test(hints)?'plot':/\b(apartment|flat)\b|διαμέρισ|διαμερισ/.test(hints)?'flat':/\b(house|villa|home)\b|μονοκατοικ|κατοικία/.test(hints)?'house':'other';
 const inferredDeal:NonNullable<typeof slide.listing>['deal']=/for rent|ενοικιά|ενοικια/.test(hints)?'rent':/for sale|πωλείται|πωλειται/.test(hints)?'sale':undefined;
 const listing={propertyType:inferredType,deal:inferredDeal,...slide.listing};
 const reference=listing?.reference||input.sources[0]?.sourceId;
 const checked=input.sources[0]?.checkedAt.slice(0,10);
 const source=f==='listing'?`${el?'Ελέγχθηκε':'Checked'} ${checked||'—'}${reference?' · '+reference:''}`:f==='news'?input.sources.map(s=>`${s.label}${s.publishedAt?' · '+s.publishedAt:''}`).join(' / '):'spitakimou.com.cy';
 const date=f==='news'?input.sources.find(s=>s.publishedAt)?.publishedAt:undefined;
 const deal=listing?.deal==='rent'?(el?'Ενοικιάζεται':'For rent'):listing?.deal==='sale'?(el?'Πωλείται':'For sale'):'';
 const type=listing?.typeLabel||({plot:el?'Οικόπεδο':'Plot',flat:el?'Διαμέρισμα':'Apartment',house:el?'Κατοικία':'House',other:''}[listing?.propertyType||'other']);
 const pill=(s:string,cls='accent')=>s?fit(s,'pill '+cls,19,'span'):'';
 const header0=`<div class="logo-tab"><img alt="Spitakimou" src="data:image/svg+xml;base64,${logo}"></div><div class="tr">${f==='listing'?pill(deal)+pill(type||labels[f],'white'):pill(labels[f])+pill(date||'','white')}</div>`;
 const header=f==='listing'?'':header0;
 let inner='';
 if(f==='listing'){
  const facts=listing?.facts?.length?`<div class="facts">${listing.facts.map(p=>`<div class="fact">${fit(p.label,'k',23,'span')}${fit(p.value,'v',26,'span')}</div>`).join('')}</div>`:'';
  inner=`<section class="hero">${image}</section><div class="bar"></div><div class="content listing-panel"><div class="listing-heading">${eyebrow}<div class="loc-row">${fit(slide.location,'location',26)}<div class="loc-pills">${pill(deal)}${pill(type||labels[f],'white')}</div></div>${heading('title')}</div><div class="numbers${(listing?.facts?.length||0)>2?' wide':''}"><div>${fit(listing?.priceLabel||(listing?.deal==='rent'?(el?'Μηνιαίο ενοίκιο':'Monthly rent'):(el?'Ζητούμενη τιμή':'Asking price')),'price-label',22)}<div class="price-row">${fit(slide.price,'price cond',42)}${fit(listing?.pricePeriod||'','price-period',23,'span')}</div></div>${facts}</div>${body()}${points}${note}${fit(listing?.agency||'','agency',23)}</div>`;
 }else if(f==='tutorial'){
  const role=slide.tutorialRole||'step';
  const steps=input.slides.filter(s=>!s.tutorialRole||s.tutorialRole==='step');
  const number=input.slides.slice(0,index+1).filter(s=>!s.tutorialRole||s.tutorialRole==='step').length;
  const progress=`<div class="progress" aria-hidden="true">${steps.map((_,i)=>`<i class="${i<number?'on':''}"></i>`).join('')}</div>`;
  const browser=image?`<div class="browser"><div class="chrome"><i></i><i></i><i></i><div class="url">spitakimou.com.cy</div></div><div class="screen">${image}</div></div>`:'';
  const teaser=role==='cover'&&slide.points.length?`<div class="teaser">${slide.points.map((p,i)=>`<div class="chip"><b aria-hidden="true">${i+1}</b>${fit(p,'chip-text',24,'span')}</div>`).join('')}</div>`:'';
  inner=`${role==='step'?progress:image?'':'<div class="blob" aria-hidden="true"></div>'}<div class="content tutorial-content ${role}">${role==='step'?`<div class="step-head"><div class="step-num cond">${number}</div><div>${eyebrow}${heading('step-title')}${body('step-desc')}</div></div>`:`${eyebrow}${heading('t-h1')}${body('t-sub')}`}${role==='cover'?teaser:points}${role!=='step'&&!image?iconArt({...slide,graphic:slide.graphic||{icons:role==='cover'?['search','home','pin']:['check','key','heart']}},input.language):''}${browser}${note}</div>`;
 }else if(f==='feature'){
  // Decorative icons only (no UI recreation, no facts). A draft may choose `graphic`; otherwise the icons follow its wording and the arrangement varies by headline so posts differ.
  const art=image?'':iconArt(slide,input.language);
  const checks=slide.points.length?`<div class="points checks">${slide.points.map(p=>`<div class="point"><b aria-hidden="true">${ICONS.check}</b>${fit(p,'point-text',28)}</div>`).join('')}</div>`:'';
  inner=`<div class="blob" aria-hidden="true"></div><div class="content promo-content">${eyebrow}${heading('p-h1')}${body('p-sub')}<div class="promo-detail">${checks}${image?`<div class="device">${image}</div>`:art}</div>${note}</div>`;
 }else if(f==='article'){
  inner=`<div class="content article-content">${eyebrow}${heading('a-h1')}${body('excerpt')}${points}${image?`<div class="a-img">${image}</div>`:''}${note}</div>`;
 }else if(f==='news'){
  const stats=slide.stats?.length?`<div class="stats">${slide.stats.map(s=>`<div>${fit(s.value,'stat-value cond',42,'b')}${fit(s.label,'stat-label',23,'span')}</div>`).join('')}</div>`:'';
  inner=`<div class="content news-content">${eyebrow}${heading('n-h1')}${body('n-sum')}${stats}${points}${image?`<div class="n-img">${image}</div>`:''}${note}</div>`;
 }else{
  inner=`<div class="qmark cond" aria-hidden="true">?</div><div class="content faq-content">${eyebrow}${heading('question')}<div class="answer"><h2 class="underline">${el?'Η απάντησή μας':'Our answer'}</h2>${body()}${points}${image}</div>${note}</div>`;
 }
 const swipe=input.slides.length>1&&index===0?`<div class="swipe" aria-hidden="true"><span>${el?'Σύρετε':'Swipe'}</span>${svg('<path d="M5 12h14M13 6l6 6-6 6"/>')}</div>`:'';
 const logoImg=`<img class="cta-logo" alt="Spitakimou" src="data:image/svg+xml;base64,${logo}">`;
 const ctaParts=input.cta.split(/spitakimou/i);
 const ctaHtml=f!=='listing'?escapeHtml(input.cta):ctaParts.length>1?ctaParts.map(escapeHtml).join(logoImg):escapeHtml(input.cta)+' '+logoImg;
 const footer=`${swipe}<div class="cta${swipe?' has-swipe':''}" data-fit data-min="26">${ctaHtml}</div><footer class="foot"><span data-fit data-min="18">${escapeHtml(source)}</span><span class="page-number">${String(index+1).padStart(2,'0')} / ${String(input.slides.length).padStart(2,'0')}</span></footer>`;
 return {html:header+inner+footer,variant:listing?.propertyType||'other',theme:f==='feature'?'promo':f};
}
