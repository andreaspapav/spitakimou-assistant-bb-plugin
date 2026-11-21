import test from 'node:test';
import assert from 'node:assert/strict';
import {order,slotsFor,facts,typeLabel,caption,validateCopy,imageSize,fitsFullFrame} from './listing-batch.ts';

// Synthetic listings only: real exports stay in the ignored business-ops folder.
const base={url:'https://www.spitakimou.com.cy/el/listings/x',ref:'SP-TEST',saleType:'sale',type:'flats',city:'nicosia',area:'egkomi',price:250000,price_per_m2:3165,beds:2,baths:1,size_m2:80,plot_m2:null,energy:'A',furnishing:null,photos:['https://a/1.jpg','https://a/2.jpg','https://a/3.jpg','https://a/4.jpg'],photo_count:10,description:'d',agency:'Agency A'} as any;
const listing=(over:Record<string,unknown>)=>({...base,...over});
const copy={areaEl:'Έγκωμη',locative:'στην Έγκωμη',highlight:'Κοντά σε σχολεία και καταστήματα.',extras:['Χώρος στάθμευσης'],hashtags:['#Έγκωμη','#Λευκωσία','#ΔιαμέρισμαΠροςΠώληση']};

test('schedule: 18 daily 18:00 slots, Saturday 10:00 only when needed, overflow after the window',()=>{
  const eighteen=slotsFor(18);
  assert.equal(eighteen.slots.length,18);
  assert.equal(eighteen.beyond.length,0);
  assert.ok(eighteen.slots.every(s=>s.endsWith('T18:00')));

  const twentyOne=slotsFor(21);
  assert.equal(twentyOne.slots.length,21);
  assert.deepEqual(twentyOne.beyond,['2026-12-10T18:00']);
  assert.ok(twentyOne.slots.includes('2026-11-28T10:00'));
  assert.ok(twentyOne.slots.includes('2026-12-05T10:00'));
  assert.deepEqual([...twentyOne.slots].sort(),twentyOne.slots);
});

test('order starts with the most photos and keeps every listing exactly once',()=>{
  const items=[
    listing({ref:'A',photo_count:10,description:'short'}),
    listing({ref:'B',photo_count:49,description:'x'.repeat(50),city:'limassol',agency:'Agency B'}),
    listing({ref:'C',photo_count:10,description:'x'.repeat(300),city:'larnaca',agency:'Agency C',saleType:'rent',type:'houses'}),
    listing({ref:'D',photo_count:8,description:'y',city:'paphos',agency:'Agency D',type:'land'}),
  ];
  const ordered=order(items);
  assert.equal(ordered[0].ref,'B');
  assert.deepEqual(ordered.map(x=>x.ref).sort(),['A','B','C','D']);
  assert.deepEqual(order(items).map(x=>x.ref),ordered.map(x=>x.ref));
});

test('details facts are only the present fields and skip non-class energy',()=>{
  const f=facts(listing({beds:3,baths:2,size_m2:142,plot_m2:725,energy:'In Progress',furnishing:'fully'}));
  assert.deepEqual(f.map(x=>x.label),['Υπνοδωμάτια','Μπάνια','Εσωτερικός χώρος','Οικόπεδο','Επίπλωση']);
  assert.equal(f.find(x=>x.label==='Επίπλωση')?.value,'Επιπλωμένο');
  assert.equal(facts(listing({beds:0,baths:0,size_m2:0,plot_m2:440,energy:null,furnishing:null})).map(x=>x.label).join(),'Οικόπεδο');
});

test('headline labels follow the schema families and singular bedroom wording',()=>{
  assert.equal(typeLabel(listing({beds:1})),'Διαμέρισμα 1 υπνοδωματίου');
  assert.equal(typeLabel(listing({beds:2})),'Διαμέρισμα 2 υπνοδωματίων');
  assert.equal(typeLabel(listing({type:'houses',beds:0})),'Μονοκατοικία');
  assert.equal(typeLabel(listing({type:'land',beds:0})),'Οικόπεδο');
  assert.equal(typeLabel(listing({type:'other',beds:0})),'Κτίριο κατοικιών');
});

test('captions: Greek search line with the sale VAT term or the rent term, and under 400 characters',()=>{
  const sale=caption(listing({}),copy);
  assert.match(sale.split('\n')[0],/^Διαμέρισμα 2 υπνοδωματίων προς πώληση στην Έγκωμη, Λευκωσία · €250\.000 \+ ΦΠΑ$/);
  const rent=caption(listing({saleType:'rent',price:1200,price_per_m2:null,agency:'FOX'}),copy);
  assert.match(rent.split('\n')[0],/προς ενοικίαση στην Έγκωμη, Λευκωσία · €1\.200 \/ μήνα$/);
  assert.match(sale,/Καταχώριση από Agency A \(κωδ\. SP-TEST\)\./);
  validateCopy(listing({ref:'SP-TEST'}),copy);
});

test('validation rejects over-long highlights and too many or too few hashtags',()=>{
  const x=listing({ref:'SP-TEST'});
  assert.throws(()=>validateCopy(x,{...copy,highlight:'ω'.repeat(111)}),/110 characters/);
  assert.throws(()=>validateCopy(x,{...copy,hashtags:['#ένα']}),/3–5/);
  assert.throws(()=>validateCopy(x,{...copy,hashtags:['#α','#β','#γ','#δ','#ε','#ζ']}),/3–5/);
});

test('photo sizes come from PNG and JPEG headers; a full frame needs at least half the frame in each direction',()=>{
  const png=Buffer.alloc(24);Buffer.from([137,80,78,71,13,10,26,10]).copy(png,0);png.writeUInt32BE(540,16);png.writeUInt32BE(675,20);
  assert.deepEqual(imageSize(png),{width:540,height:675});
  assert.equal(fitsFullFrame(imageSize(png)),true);
  // Minimal JPEG: SOI, then SOF0 with 585 rows and 1040 columns (the landscape case the renderer refused).
  const jpeg=Buffer.from([255,216,255,192,0,17,8,0x02,0x49,0x04,0x10,3,1,0x22,0,2,0x11,1,3,0x11,1,0x11,1]);
  assert.deepEqual(imageSize(jpeg),{width:1040,height:585});
  assert.equal(fitsFullFrame(imageSize(jpeg)),false);
  assert.equal(fitsFullFrame(null),true);
});
