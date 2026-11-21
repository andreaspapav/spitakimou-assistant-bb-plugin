import {z} from 'zod';
import {uuid} from './content-schema.ts';
export const platformSchema=z.enum(['instagram','facebook']);
// Metricool copies approved media when a post is created (receipts for the 20 Nov reference post list its static.metricool.com URLs),
// so the signed links only need to be valid at submission. Raised from six days by owner authorisation, 21 Nov 2026.
export const SCHEDULE_HORIZON_DAYS=21;
export type Platform=z.infer<typeof platformSchema>;
export const accounts={instagram:{id:'spitakimou.cy',label:'Instagram @spitakimou.cy'},facebook:{id:'100968922499497',label:'Facebook Spitakimou'}} as const;
export const intentSchema=z.object({id:uuid,revision:z.number().int().positive(),localTime:z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/),destinations:z.array(z.object({platform:platformSchema,accountId:z.string()}).strict()).min(1).max(2)}).strict();
export type Intent=z.infer<typeof intentSchema>;
export const jobStates=['approved','submitting','scheduled','published','failed','uncertain','cancelled'] as const;
export const jobSchema=z.object({id:uuid,contentId:uuid,revision:z.number(),version:z.string(),platform:platformSchema,state:z.enum(jobStates),at:z.string(),updatedAt:z.string(),providerId:z.string().nullable(),providerUrl:z.string().nullable(),publicationUrl:z.string().nullable(),error:z.string().nullable(),checkedAt:z.string().nullable(),submittedAt:z.string().nullable()});
export type Job=z.infer<typeof jobSchema>;
export const reviewSchema=z.object({id:uuid,revision:z.number(),version:z.string(),renderId:uuid.nullable(),hashes:z.array(z.string()),caption:z.string(),captions:z.array(z.object({platform:platformSchema,text:z.string()})).default([]),destinations:z.array(z.object({platform:platformSchema,accountId:z.string()})),localTime:z.string(),at:z.string(),timezone:z.literal('Europe/Nicosia'),issues:z.array(z.string()),approved:z.boolean(),approvedAt:z.string().nullable(),rightsNote:z.string(),jobs:z.array(jobSchema),paused:z.boolean(),deliveryReady:z.boolean(),writeReady:z.boolean(),connectionUrl:z.string(),lastReconciledAt:z.string().nullable(),reconciliationError:z.string().nullable()});
export type Review=z.infer<typeof reviewSchema>;
/** Reject nonexistent and ambiguous wall times; never silently move an owner's time at DST. */
export function nicosiaTime(local:string){
 if(!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(local))throw new Error('Choose a date and time in Europe/Nicosia.');
 const base=Date.parse(local+'Z');if(!Number.isFinite(base))throw new Error('Invalid date.');
 const format=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Nicosia',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
 const matches=[2,3].map(hours=>base-hours*3600000).filter(ms=>format.format(ms).replace(' ','T')===local);
 if(matches.length!==1)throw new Error('This Cyprus time is invalid or ambiguous at daylight saving. Choose another time.');
 return new Date(matches[0]).toISOString();
}
