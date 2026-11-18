import {DatabaseSync} from 'node:sqlite';
import {mkdirSync,lstatSync,chmodSync} from 'node:fs';
import {join} from 'node:path';
/** SQLite FULL sync commits every intent, approval, attempt and provider receipt before acknowledgement. */
export class PublishingDB {
 db:DatabaseSync;
 constructor(root:string){const dir=join(root,'content','publishing');mkdirSync(dir,{recursive:true,mode:0o700});for(const p of [root,join(root,'content'),dir])if(lstatSync(p).isSymbolicLink())throw new Error('Publishing symlinks are not allowed');const path=join(dir,'jobs.sqlite');try{if(lstatSync(path).isSymbolicLink())throw new Error('Publishing symlinks are not allowed');}catch(e:any){if(e.code!=='ENOENT')throw e;}this.db=new DatabaseSync(path);chmodSync(path,0o600);this.db.exec(`PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL; PRAGMA busy_timeout=5000;
 CREATE TABLE IF NOT EXISTS records (kind TEXT NOT NULL,id TEXT NOT NULL,value TEXT NOT NULL,PRIMARY KEY(kind,id));
 CREATE TABLE IF NOT EXISTS jobs (id TEXT PRIMARY KEY,contentId TEXT NOT NULL,revision INTEGER NOT NULL,platform TEXT NOT NULL,state TEXT NOT NULL,value TEXT NOT NULL,UNIQUE(contentId,revision,platform));`);}
 close(){this.db.close();}
 get<T=any>(kind:string,id='singleton'):T|null{const row=this.db.prepare('SELECT value FROM records WHERE kind=? AND id=?').get(kind,id) as any;return row?JSON.parse(row.value):null;}
 set(kind:string,id:string,value:unknown){this.db.prepare('INSERT INTO records VALUES(?,?,?) ON CONFLICT(kind,id) DO UPDATE SET value=excluded.value').run(kind,id,JSON.stringify(value));}
 jobs<T=any>(id?:string):T[]{return (id?this.db.prepare('SELECT value FROM jobs WHERE contentId=? ORDER BY rowid').all(id):this.db.prepare('SELECT value FROM jobs ORDER BY rowid').all()).map((r:any)=>JSON.parse(r.value));}
 put(job:{id:string;contentId:string;revision:number;platform:string;state:string}){this.db.prepare('INSERT INTO jobs VALUES(?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET state=excluded.state,value=excluded.value').run(job.id,job.contentId,job.revision,job.platform,job.state,JSON.stringify(job));}
 transaction<T>(fn:()=>T):T{this.db.exec('BEGIN IMMEDIATE');try{const value=fn();this.db.exec('COMMIT');return value;}catch(e){this.db.exec('ROLLBACK');throw e;}}
}
