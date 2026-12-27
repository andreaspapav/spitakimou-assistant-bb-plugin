import {useCallback,useEffect,useState,type ReactNode} from 'react';
import {useRpc,useRealtime,UrlLink} from '@get-bb/plugin-sdk/app';
import type {rpcContract} from './server';
import type {Rankings,RankingReport} from './rankings';
const LEVELS=[['first','Position 1'],['top3','Top 3'],['top10','Top 10']] as const;
const GROUPS=[['city','City'],['ptype','Property type'],['sale','Sale or rent'],['lang','Language']] as const;
const VIEWS=[['scoreboard','Scoreboard'],['check','Monthly check'],['diagnosis','Diagnosis & actions']] as const;
const CAUSES:Record<string,[string,string]>={wrong_page:['Wrong page','amber'],not_ranking:['Not ranking','amber'],supply_gap:['Supply gap','neutral'],page_quality:['Page quality','green'],unclear:['Unclear','neutral']};
const ALERTS:Record<string,string>={lost_first:'Lost position 1',target_out_of_top20:'Target page left the top 20',different_page:'Google shows a different page'};
const REASONS:Record<string,string>={not_first:'Not first',dropped:'Dropped',control:'Control (we win)'};
const SHOWN=50;
const pct=(v:number|null)=>v===null?'n/a':(v*100).toFixed(1)+'%';
const when=(v:string)=>new Date(v).toLocaleString(undefined,{dateStyle:'medium',timeStyle:'short',timeZone:'Europe/Nicosia'});
const message=(e:unknown)=>e instanceof Error&&e.message?e.message:'That did not work. Try again.';
function Section({title,children,action}:{title:string,children:ReactNode,action?:ReactNode}){return <section className="sk-card"><div className="sk-heading"><h2>{title}</h2>{action}</div>{children}</section>;}
function Tag({children,tone='neutral'}:{children:ReactNode,tone?:string}){return <span className={'sk-tag sk-'+tone}>{children}</span>;}
function Searches({rows,total}:{rows:RankingReport['lost'],total:number}){return <>{rows.slice(0,SHOWN).map(s=><div className="sk-check" key={s.id}><span>{s.text}{s.wrong_page&&<small>Google shows {s.top_page}, not {s.target}</small>}</span><span>{s.impressions} imp · pos {s.position.toFixed(1)}</span></div>)}{total>Math.min(SHOWN,rows.length)&&<p className="sk-muted">Showing the {Math.min(SHOWN,rows.length)} searches with most impressions of {total}. The full list is in reports/seo-ranking-latest.csv.</p>}</>;}

function Scoreboard({data,city,setCity}:{data:Rankings,city:string,setCity:(c:string)=>void}){
  const r=data.reports[city]??data.reports.all,o=r.overall;
  return <>
    <div className="sk-heading"><div><h2>Share of demand won</h2><p>Search Console {r.period.start} → {r.period.end} · fetched {when(r.period.fetched_at)}</p></div>
      <label>City <select value={city} onChange={e=>setCity(e.target.value)}><option value="all">All cities</option>{data.cities.map(c=><option key={c} value={c}>{c}</option>)}</select></label></div>
    {r.truncated&&<p role="alert" className="sk-warning">The row limit was reached, so these figures are incomplete.</p>}
    <div className="sk-metrics">{LEVELS.map(([key,label])=><section className="sk-metric" key={key}><span>{label}</span><strong>{pct(o[key].share)}</strong><small>{o[key].impressions.toLocaleString()} of {o.impressions.toLocaleString()} impressions · {o[key].searches} of {o.searches} searches</small></section>)}</div>
    <p className="sk-muted">Impressions of searches where Spitakimou’s average position is within that level, divided by the impressions of every tracked search. Searches where no Spitakimou page appeared have no impressions and are listed under Not ranking.{r.site_impressions!==null&&r.site_impressions>0&&` Tracked searches are ${((o.impressions/r.site_impressions)*100).toFixed(1)}% of the site’s ${r.site_impressions.toLocaleString()} impressions.`}</p>
    <div className="sk-grid">{GROUPS.map(([key,label])=>city!=='all'&&key==='city'?null:<Section title={'By '+label.toLowerCase()} key={key}>{Object.entries(r.breakdowns[key]??{}).map(([name,g])=><div className="sk-check" key={name}><span>{name==='any'?'not stated':name} · {g.searches} searches · {g.impressions.toLocaleString()} imp</span><span>{pct(g.first.share)} · {pct(g.top3.share)} · {pct(g.top10.share)}</span></div>)}<p className="sk-muted">Position 1 · top 3 · top 10</p></Section>)}</div>
    <Section title={`Won (${r.won_count})`}>{r.won.length?<Searches rows={r.won} total={r.won_count}/>:<p>No tracked search has an average position of 1.</p>}</Section>
    <Section title={`Lost (${r.lost_count})`}><p className="sk-muted">Searches where a Spitakimou page appeared but not first.</p><Searches rows={r.lost} total={r.lost_count}/></Section>
    <Section title={`Not ranking (${r.not_ranking_count})`}><p className="sk-muted">Searches the site should rank for that had no Search Console impressions in the period. The full list is in reports/seo-ranking-not-ranking.csv.</p>{r.not_ranking.map(s=><div className="sk-check" key={s.text+s.city+s.area}><span>{s.text}<small>{s.city}</small></span><small>{s.target}</small></div>)}{r.not_ranking_count>r.not_ranking.length&&<p className="sk-muted">Showing {r.not_ranking.length} of {r.not_ranking_count}.</p>}</Section>
    {city==='all'&&<Section title="Queries outside the search list"><p className="sk-muted">Search Console queries that do not name a known place together with sale, rent or a property type, so are not tracked here.</p>{r.unmatched.map(u=><div className="sk-check" key={u.reason}><span>{u.reason.replaceAll('_',' ')}<small>{u.examples.join(' · ')}</small></span><span>{u.queries} queries · {u.impressions.toLocaleString()} imp</span></div>)}</Section>}
  </>;
}

function MonthlyCheck({data,bookmarkletPage,run,busy}:{data:Rankings,bookmarkletPage:string,run:(step:'checklist')=>void,busy:boolean}){
  const rpc=useRpc<typeof rpcContract>(),[code,setCode]=useState(''),[paste,setPaste]=useState(''),[note,setNote]=useState(''),[saving,setSaving]=useState(false);
  const copy=async(reset:boolean)=>{if(reset&&!window.confirm('Reset the bookmarklet? The old one will stop saving captures.'))return;try{const r=await rpc.call('rankings_bookmarklet',{reset});setCode(r.code);await navigator.clipboard.writeText(r.code).then(()=>setNote(reset?'New bookmarklet copied. Replace the old bookmark’s address with it.':'Bookmarklet code copied.'),()=>setNote('Select the code below and copy it.'));}catch(e){setNote(message(e));}};
  const save=async()=>{setSaving(true);try{const r=await rpc.call('rankings_capture',{text:paste});setPaste('');setNote(`Saved “${r.query}”: ${r.winner} ranks first${r.ourPosition?`, Spitakimou at ${r.ourPosition}`:', Spitakimou not in the results'}.${r.searchId===null?' This search is not in the search list.':''}`);}catch(e){setNote(message(e));}finally{setSaving(false);}};
  const c=data.check,done=c?c.items.filter(i=>i.capture).length:0;
  return <>
    <Section title="How the monthly check works">
      <p>Open each search below in a private window, so Google’s results are not shaped by your account, and click the Spitakimou bookmarklet. It reads the organic results, skips ads, the map pack and the AI Overview, and opens a page where you check and save them. Each search takes about 15–20 seconds.</p>
      <div className="sk-connect-actions"><UrlLink className="sk-button sk-primary" href={bookmarkletPage} target="_blank" rel="noopener noreferrer">Get the bookmarklet</UrlLink><button className="sk-button" onClick={()=>copy(false)}>Copy bookmarklet code</button><button className="sk-button" onClick={()=>copy(true)}>Reset bookmarklet</button></div>
      {code&&<textarea readOnly value={code} rows={3} style={{width:'100%',fontSize:11}} onFocus={e=>e.currentTarget.select()} aria-label="Bookmarklet code"/>}
      <p className="sk-muted">If no tab opens after clicking the bookmarklet, the results are on your clipboard. Paste them here instead:</p>
      <textarea value={paste} onChange={e=>setPaste(e.target.value)} rows={3} style={{width:'100%'}} placeholder="Paste the copied capture" aria-label="Paste a capture"/>
      <div className="sk-connect-actions"><button className="sk-button sk-primary" disabled={!paste.trim()||saving} onClick={save}>{saving?'Saving…':'Save pasted capture'}</button>{note&&<p role="status">{note}</p>}</div>
    </Section>
    <Section title={c?`Searches for ${c.month} (${done} of ${c.items.length} captured)`:'This month’s searches'} action={!c&&<button className="sk-button" disabled={busy} onClick={()=>run('checklist')}>Create this month’s list</button>}>
      {!c?<p>No list yet. It is created by the weekly update, or create it now from the latest Search Console data.</p>:<>
        <p className="sk-muted">Chosen from Search Console data ending {c.period_end}: searches with most impressions where Spitakimou is not first, the biggest drops since the last list, and a few we win as a control.</p>
        {c.items.map(i=><div className="sk-check" key={i.searchId}><span>{i.text}<small>{REASONS[i.reason]??i.reason} · {i.city} · {i.impressions} imp · pos {i.position.toFixed(1)}{i.capture&&` · captured ${when(i.capture.captured_at)}: ${i.capture.winner_site==='spitakimou'?'Spitakimou first':`${i.capture.winner} first, ${i.capture.our_position?`we are ${i.capture.our_position}`:'we are not in the top 10'}`}`}</small></span>
          <span>{i.capture?<Tag tone={i.capture.winner_site==='spitakimou'?'green':'amber'}>Captured</Tag>:<UrlLink className="sk-button" href={i.google} target="_blank" rel="noopener noreferrer">Open in Google</UrlLink>}</span></div>)}
      </>}
    </Section>
    <Section title="Recent captures">{data.captures.length?data.captures.slice(0,15).map(x=><div className="sk-check" key={x.id}><span>{x.query}<small>{when(x.captured_at)} · {x.route==='fragment'?'saved from capture page':'pasted'}{x.tracked?'':' · not in the search list'}</small><small>{x.results.slice(0,5).map(r=>`${r.position}. ${r.domain}`).join(' · ')}</small></span><span>{x.results.find(r=>r.site==='spitakimou')?.position?`We are ${x.results.find(r=>r.site==='spitakimou')!.position}`:'We are not shown'}</span></div>):<p>No captures yet.</p>}</Section>
  </>;
}

function Diagnosis({data,run,busy}:{data:Rankings,run:(step:'diagnose')=>void,busy:boolean}){
  const rpc=useRpc<typeof rpcContract>(),[note,setNote]=useState('');
  const decide=async(id:number,status:'approved'|'rejected'|'done')=>{try{await rpc.call('rankings_action',{id,status});setNote('');}catch(e){setNote(message(e));}};
  const sc=data.sc_causes;
  return <>
    <Section title="Captured searches we lose" action={<button className="sk-button" disabled={busy||!data.captures.length} onClick={()=>run('diagnose')}>{busy?'Working…':'Run diagnosis'}</button>}>
      <p className="sk-muted">For each captured search where a competitor ranks first, the tracker reads the winning page and our target page, runs URL Inspection when our page is absent, and sorts the loss into a cause. Many property sites block automated reading; then the title captured from Google is used and supply cannot be compared.</p>
      {data.diagnoses.length?data.diagnoses.map(d=><div className="sk-check" key={d.capture_id}><span>{d.query}<small>{d.detail}</small>{d.pages.map(p=><small key={p.role}>{p.role==='ours'?'Our page':'Winner'}: {p.status==='ok'?`${p.title??'no title'} · ${p.listings??'?'} listings · ${p.words??'?'} words`:`${p.status}${p.title?` · captured title “${p.title}”`:''}`}</small>)}</span><Tag tone={CAUSES[d.cause]?.[1]}>{CAUSES[d.cause]?.[0]??d.cause}</Tag></div>):<p>No diagnoses yet. Capture searches in the monthly check, then run the diagnosis.</p>}
    </Section>
    <div className="sk-grid">
      <Section title={`Wrong page in Search Console (${sc.wrong_page_count})`}>{sc.wrong_page_count>sc.wrong_page.length&&<p className="sk-muted">The {sc.wrong_page.length} with most impressions.</p>}{sc.wrong_page.length?sc.wrong_page.map(w=><div className="sk-check" key={w.text}><span>{w.text}<small>Shows {w.top_page}; target {w.target}</small></span><span>{w.impressions} imp</span></div>):<p>None in the latest period.</p>}</Section>
      <Section title={`Position drops (${sc.dropped_count})`}>{sc.dropped_count>sc.dropped.length&&<p className="sk-muted">The {sc.dropped.length} largest.</p>}{sc.dropped.length?sc.dropped.map(w=><div className="sk-check" key={w.text}><span>{w.text}<small>Compared with the period ending {sc.previous_end}</small></span><span>{w.before} → {w.now}</span></div>):<p>{sc.previous_end?'No drops of a position or more.':'Needs a second weekly update to compare.'}</p>}</Section>
    </div>
    <Section title="Actions">
      <p className="sk-muted">The monthly agent run proposes actions from the scoreboard and diagnoses. Approve website changes before they become website tasks; supply gaps go to agency recruiting. Four weeks after each action is proposed, the tracker records how its target searches moved.</p>
      {note&&<p role="alert" className="sk-warning">{note}</p>}
      {data.actions.length?data.actions.map(a=><div className="sk-check" key={a.id}><span><strong>{a.title}</strong><small>{a.kind==='supply'?'Supply':'Website'} · proposed {when(a.created_at)} · review {a.review_date}{a.reviewed_at?' (reviewed)':''}</small><small>{a.detail}</small>
        {a.targets.map(x=><small key={x.text}>{x.text}: {x.baseline_position===null?'not shown':x.baseline_position.toFixed(1)} → {x.position===null?'not shown':x.position.toFixed(1)}</small>)}</span>
        <span className="sk-connect-actions"><Tag tone={a.status==='approved'||a.status==='done'?'green':a.status==='proposed'?'amber':'neutral'}>{a.status}</Tag>
          {a.status==='proposed'&&<><button className="sk-button sk-primary" onClick={()=>decide(a.id,'approved')}>Approve</button><button className="sk-button" onClick={()=>decide(a.id,'rejected')}>Reject</button></>}
          {a.status==='approved'&&<><button className="sk-button" onClick={()=>decide(a.id,'done')}>Mark done</button><button className="sk-button" onClick={()=>decide(a.id,'rejected')}>Drop</button></>}</span></div>):<p>No actions proposed yet.</p>}
    </Section>
  </>;
}

export function RankingsArea(){
  const rpc=useRpc<typeof rpcContract>(),[state,setState]=useState<{data:Rankings|null,bookmarkletPage:string}|undefined>(undefined),[error,setError]=useState(''),[city,setCity]=useState('all'),[view,setView]=useState<typeof VIEWS[number][0]>('scoreboard'),[busy,setBusy]=useState(false),[note,setNote]=useState('');
  const load=useCallback(()=>{rpc.call('rankings').then(x=>{setState(x);setError('');},e=>setError(message(e)||'The ranking data could not load.'));},[rpc]);
  useEffect(load,[load]);useRealtime('rankings-changed',load);
  const run=async(step:'report'|'checklist'|'diagnose')=>{setBusy(true);setNote(step==='diagnose'?'Reading pages and checking Google’s index; this can take a few minutes…':'Working…');try{setNote((await rpc.call('rankings_run',{step})).message);}catch(e){setNote(message(e));}finally{setBusy(false);load();}};
  if(error&&!state)return <p role="alert" className="sk-warning">{error}</p>;
  if(state===undefined)return <p role="status">Loading rankings…</p>;
  const data=state.data;
  if(!data)return <Section title="Rankings"><p>No ranking data yet. The weekly update creates it, or run <code>seo_tracker.py sync</code> in the assistant data directory.</p></Section>;
  return <>
    {error&&<p role="alert" className="sk-warning">{error}</p>}
    {data.alerts.length>0&&<Section title={`Alerts (${data.alerts.length})`}>{data.alerts.map(a=><div className="sk-check" key={a.kind+a.text}><span>{a.text}<small>{a.detail}</small></span><Tag tone="amber">{ALERTS[a.kind]??a.kind}</Tag></div>)}<p className="sk-muted">From the latest weekly update. Phone alerts start once the notification command is fixed.</p></Section>}
    <nav className="sk-tabs" aria-label="Rankings sections">{VIEWS.map(([id,label])=><button key={id} aria-current={view===id?'page':undefined} className={view===id?'active':''} onClick={()=>setView(id)}>{label}{id==='check'&&data.check?` (${data.check.items.filter(i=>i.capture).length}/${data.check.items.length})`:''}{id==='diagnosis'&&data.actions.some(a=>a.status==='proposed')?' •':''}</button>)}</nav>
    {note&&<p role="status" className="sk-muted">{note}</p>}
    {view==='scoreboard'&&<Scoreboard data={data} city={city} setCity={setCity}/>}
    {view==='check'&&<MonthlyCheck data={data} bookmarkletPage={state.bookmarkletPage} run={run} busy={busy}/>}
    {view==='diagnosis'&&<Diagnosis data={data} run={run} busy={busy}/>}
  </>;
}
