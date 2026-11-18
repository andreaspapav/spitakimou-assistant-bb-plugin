import {readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {ContentStore} from './content-store.ts';
import {renderDraft} from './content-render.ts';
import {starter,familySchema} from './content-schema.ts';
const args=process.argv.slice(2);const rootIndex=args.indexOf('--root');const root=rootIndex<0?process.env.SPITAKIMOU_ROOT:args.splice(rootIndex,2)[1];
if(!root)throw new Error('Set SPITAKIMOU_ROOT to the durable business-ops directory, or pass --root PATH.');
const store=new ContentStore(resolve(root));
const [command,arg,arg2]=args;
let result:unknown;
if(command==='list')result=await store.list();
else if(command==='get')result=await store.get(arg);
else if(command==='starter')result=starter(familySchema.parse(arg));
else if(command==='save'){const payload=JSON.parse(await readFile(arg,'utf8'));result=await store.save(payload.input??payload,payload.id,payload.revision);}
else if(command==='render'){const draft=await store.get(arg);result=await renderDraft(store,draft.id,draft.revision);if((result as any).renderState==='error')process.exitCode=1;}
else if(command==='asset'){const metadata=JSON.parse(await readFile(arg2,'utf8'));result=await store.addAsset(await readFile(arg),metadata);}
else throw new Error('Commands: list | get ID | starter FAMILY | save INPUT.json | render ID | asset IMAGE METADATA.json; all accept --root PATH');
console.log(JSON.stringify(result,null,2));
