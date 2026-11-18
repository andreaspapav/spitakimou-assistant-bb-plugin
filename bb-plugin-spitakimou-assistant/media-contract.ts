import {z} from 'zod';
export const tigrisEndpoints=['https://t3.storage.dev','https://fly.storage.tigris.dev'] as const;
export const mediaPrefix='spitakimou-content-approved/';
export const mediaBucketSchema=z.string().trim().min(3).max(63).regex(/^[a-z0-9](?:[a-z0-9-]*[a-z0-9])$/,'Use a lowercase bucket name with letters, numbers and hyphens.').refine(v=>v!=='spitakimou-develop','Use a new dedicated publishing bucket, not the website development bucket.');
export const mediaStatusSchema=z.object({bucket:z.string(),endpoint:z.enum(tigrisEndpoints),enabled:z.boolean(),accessKeySet:z.boolean(),secretKeySet:z.boolean(),configured:z.boolean(),state:z.enum(['not-configured','needs-check','connected','error']),checkedAt:z.string().nullable(),message:z.string(),prefix:z.literal(mediaPrefix)}).strict();
export type MediaStatus=z.infer<typeof mediaStatusSchema>;
export const mediaSaveSchema=z.object({bucket:mediaBucketSchema,endpoint:z.enum(tigrisEndpoints),accessKeyId:z.string().trim().max(2048),secretAccessKey:z.string().trim().max(2048),dedicated:z.literal(true)}).strict();
