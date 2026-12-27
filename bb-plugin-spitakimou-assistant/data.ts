import { readFile, readdir, lstat } from 'node:fs/promises';
import { join } from 'node:path';
type Data = Record<string, any>;
export const DEFAULT_ROOT = '/home/andreas/workspace/spitakimou-assistant/business-ops';
export async function readJson(root: string, name: string): Promise<Data | null> {
  try {
    const path = join(root, name), stat = await lstat(path);
    if (!stat.isFile() || stat.size > 8_000_000) throw new Error('Invalid file');
    const data = JSON.parse(await readFile(path, 'utf8'));
    if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('Invalid data');
    return data;
  } catch (error: any) {
    if (error.code === 'ENOENT') return null;
    throw new Error(`Cannot read ${name.split('/').pop()}; saved data needs attention.`);
  }
}
export function reportFilename(id: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(id)) throw new Error('Invalid report identifier');
  return id + '-seo.md';
}
export async function readReport(root: string, id: string) {
  const path = join(root, 'reports', reportFilename(id)), stat = await lstat(path);
  if (!stat.isFile() || stat.size > 200_000) throw new Error('Report unavailable');
  return await readFile(path, 'utf8');
}
export function gaValue(report: Data | undefined, metric: string, dimension?: string, value?: string): number | null {
  if (!report) return null;
  const index = (report.metricHeaders ?? []).findIndex((x: any) => x.name === metric);
  const di = dimension ? (report.dimensionHeaders ?? []).findIndex((x: any) => x.name === dimension) : -1;
  if (index < 0 || (dimension && di < 0)) return null;
  const row = (report.rows ?? []).find((r: any) => !dimension || r.dimensionValues?.[di]?.value === value);
  const raw = row?.metricValues?.[index]?.value;
  const number = raw === undefined || raw === '' ? NaN : Number(raw);
  return Number.isFinite(number) ? number : null;
}
export function monitorView(data: Data | null, maxAgeHours: number, now = Date.now()) {
  const checkedAt = typeof data?.checked_at === 'string' ? data.checked_at : null;
  const time = checkedAt ? Date.parse(checkedAt) : NaN;
  const fresh = Number.isFinite(time) && now - time >= 0 && now - time < maxAgeHours * 3600000;
  return {checkedAt, state: !data ? 'unknown' : !fresh ? 'stale' : (data.issues?.length ?? 0) > 0 ? 'issues' : 'healthy',
    issues: (data?.issues ?? []).filter((x: any) => typeof x === 'string').slice(0, 30) as string[],
    pages: (data?.observations ?? []).filter((x: any) => typeof x.url === 'string').slice(0, 20).map((x: any) => ({
      url: String(x.url), status: typeof x.status === 'number' ? x.status : null,
      seconds: typeof x.seconds === 'number' ? x.seconds : null}))};
}
export async function loadDashboard(root: string) {
  const warnings: string[] = [];
  async function read(name: string) {
    try { return await readJson(root, name); }
    catch (error) { warnings.push((error as Error).message); return null; }
  }
  const [config, google, googleStatus, healthData, auditData,zohoStatus,metricoolStatus,social] = await Promise.all([
    read('config.json'), read('reports/google-baseline.json'), read('reports/google-status.json'),
    read('reports/health-latest.json'), read('reports/audit-latest.json'),read('reports/zoho-status.json'),read('reports/metricool-status.json'),read('reports/social-sync.json')]);
  const health = monitorView(healthData, 18), audit = monitorView(auditData, 8 * 24);
  const generatedAt = typeof google?.generated_at === 'string' ? google.generated_at : null;
  const reportStale = !generatedAt || !Number.isFinite(Date.parse(generatedAt)) || Date.now()-Date.parse(generatedAt)>9*86400000;
  const current = google?.search_console?.current?.totals?.rows?.[0] ?? {};
  const previous = google?.search_console?.previous?.totals?.rows?.[0] ?? {};
  const metric = (id:string,label:string,unit:string,a:any,b:any) => ({id,label,unit,
    current:typeof a==='number'&&Number.isFinite(a)?a:null, previous:typeof b==='number'&&Number.isFinite(b)?b:null});
  const metrics = [metric('clicks','Google Search clicks','count',current.clicks,previous.clicks),
    metric('impressions','Search impressions','count',current.impressions,previous.impressions),
    metric('position','Average search position','position',current.position,previous.position),
    metric('organic','Organic search sessions','count',
      gaValue(google?.analytics?.current?.channels,'sessions','sessionDefaultChannelGroup','Organic Search'),
      gaValue(google?.analytics?.previous?.channels,'sessions','sessionDefaultChannelGroup','Organic Search'))];
  let files:string[]=[];
  try { files=await readdir(join(root,'reports')); } catch { warnings.push('Report folder is unavailable.'); }
  const ids=files.filter(n=>/^\d{4}-\d{2}-\d{2}-seo\.md$/.test(n)).sort().reverse().slice(0,90);
  const reports=await Promise.all(ids.map(async name=>{
    const id=name.slice(0,10), data=await read('reports/'+id+'-google.json');
    return {id,title:'SEO performance',generatedAt:data?.generated_at??null,startDate:data?.periods?.current?.startDate??null,endDate:id};
  }));
  const alerts=[...health.issues.map((detail,i)=>({id:'health-'+i,title:'Website check',detail,time:health.checkedAt})),
    ...audit.issues.map((detail,i)=>({id:'audit-'+i,title:'SEO spot check',detail,time:audit.checkedAt}))];
  if(googleStatus?.status==='failed') alerts.unshift({id:'google-failed',title:'Google reporting failed',detail:'The latest refresh failed. The saved report is older; reconnect or check the service.',time:googleStatus.checked_at??null});
  if(reportStale) alerts.push({id:'report-stale',title:'SEO report needs refreshing',detail:'No report has been saved in the last nine days.',time:generatedAt});
  if(health.state==='stale') alerts.push({id:'health-stale',title:'Website check is overdue',detail:'The last check is too old to establish current website availability.',time:health.checkedAt});
  const ready=(id:string)=>String(config?.connections?.[id]??'').startsWith('verified');
  const metricoolConfigured=config?.account_setup?.metricool_social_accounts_configured_by_owner===true;
  const socialFresh=social?.state==='success'&&typeof social.syncedAt==='string'&&Number.isFinite(Date.parse(social.syncedAt))&&Date.now()-Date.parse(social.syncedAt)>=0&&Date.now()-Date.parse(social.syncedAt)<36*3600000;
  const connections=[
    {id:'search_console',name:'Google Search Console',ready:ready('search_console'),detail:'Read-only search performance and query positions.',next:''},
    {id:'analytics',name:'Google Analytics',ready:ready('analytics'),detail:'Read-only acquisition and recorded events.',next:''},
    {id:'mobile',name:'Phone notifications',ready:String(config?.connections?.mobile_push??'').includes('confirmed'),detail:'Messages are sent through BB push notifications.',next:''},
    {id:'email',name:'Zoho Mail',ready:zohoStatus?.state==='connected',detail:typeof zohoStatus?.message==='string'?zohoStatus.message:'EU mailbox · waiting for a saved URL and Zoho authorization.',
      statusLabel:zohoStatus?.state==='connected'?'Connected':zohoStatus?.state==='authorization_required'?'Authorization required':zohoStatus?.state==='error'?'Check failed':'Setup required',
      next:zohoStatus?.state==='connected'?'Read tools are ready. Agency follow-up rules and monitoring still need setup.':'Click Connect Zoho Mail to finish sign-in, then check the connection.'},
    {id:'metricool',name:'Metricool',ready:false,detail:typeof metricoolStatus?.message==='string'?metricoolStatus.message:'Authorize your existing Metricool account to verify social access.',statusLabel:metricoolStatus?.state==='authorized'?'Authorized · verification pending':metricoolStatus?.state==='error'?'Check failed':'Authorization required',next:'Social history and scheduled posts must be verified before reminders can run.'},
    {id:'instagram',name:'Instagram',ready:socialFresh,detail:social?.platforms?.instagram?'spitakimou.cy · identity verified through Metricool.':'spitakimou.cy · account identity not yet verified.',statusLabel:socialFresh?'Identity verified':social?.state==='failed'?'Sync failed':social?.syncedAt?'Sync stale':'Not verified',next:metricoolConfigured?'History coverage remains unverified; social reminders stay paused.':'Connect the professional account and confirm its linked Facebook Page.'},
    {id:'facebook',name:'Facebook Page',ready:socialFresh,detail:social?.platforms?.facebook?'Spitakimou · Page name and ID returned by Metricool.':'Spitakimou · Page identity not yet verified.',statusLabel:socialFresh?'Identity verified':social?.state==='failed'?'Sync failed':social?.syncedAt?'Sync stale':'Not verified',next:'History coverage remains unverified; social reminders stay paused.'}];
  return {updatedAt:new Date().toISOString(),generatedAt,reportStale,startDate:google?.periods?.current?.startDate??null,endDate:google?.periods?.current?.endDate??null,
    previousStartDate:google?.periods?.previous?.startDate??null,previousEndDate:google?.periods?.previous?.endDate??null,
    metrics,reports,health,audit,alerts,connections,warnings,social:social??null};
}
export async function loadRankings(root: string) {
  return await readJson(root, 'reports/seo-ranking-latest.json');
}
