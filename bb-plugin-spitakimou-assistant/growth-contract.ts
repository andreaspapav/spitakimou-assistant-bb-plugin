import {z} from 'zod';
import {draftInputSchema,familySchema,uuid} from './content-schema.ts';

export const generationConfigSchema=z.object({
  paused:z.boolean().default(true),batchSize:z.number().int().min(1).max(8).default(8),listingsPerWeek:z.number().int().min(0).max(7).default(7),
  cron:z.string().min(5).max(100).default('0 10 * * 1'),timezone:z.literal('Europe/Nicosia').default('Europe/Nicosia'),
  maxSources:z.number().int().min(3).max(20).default(12),maxSlides:z.number().int().min(1).max(4).default(3),
  maxMinutes:z.number().int().min(5).max(45).default(45),repeatDays:z.number().int().min(7).max(90).default(28),
  language:z.enum(['mixed','en','el']).default('mixed'),
  // Explicit public sources only. Never discover credentials or assume a database exists.
  newsSources:z.array(z.string().url().refine(v=>{const u=new URL(v);return u.protocol==='https:'&&!u.port&&!u.username&&!u.password&&['www.cbn.com.cy','www.centralbank.cy'].includes(u.hostname);})).max(4).default([]),
  extraSources:z.array(z.string().url().refine(v=>new URL(v).hostname==='www.spitakimou.com.cy'&&new URL(v).protocol==='https:')).max(8).default([]),
}).strict().refine(c=>c.listingsPerWeek<=c.batchSize,{message:'listingsPerWeek cannot exceed items per week',path:['listingsPerWeek']});
export type GenerationConfig=z.infer<typeof generationConfigSchema>;
export const documentSchema=z.object({id:z.string(),url:z.string().url(),title:z.string(),text:z.string(),checkedAt:z.iso.datetime(),sha256:z.string(),publishedAt:z.string().optional(),links:z.array(z.string()),images:z.array(z.string())});
export type SourceDocument=z.infer<typeof documentSchema>;
export const candidateSchema=z.object({key:z.string().min(1).max(120),family:familySchema,topic:z.string().min(3).max(200),sourceId:z.string(),excerpt:z.string().max(4000),score:z.number().default(0),rationale:z.string().max(1000).default('')}).strict();
export type Candidate=z.infer<typeof candidateSchema>;
export const proposalSchema=z.object({batchId:z.string().regex(/^\d{4}-\d{2}-\d{2}$/),key:z.string(),input:draftInputSchema.refine(x=>!!x.tags,{message:'Generated posts must include tags (hook, cta, theme, slide1PreviewsContent) for performance analysis',path:['tags']}),experiment:z.object({hypothesis:z.string().max(500),variable:z.enum(['hook','layout']),change:z.string().max(500),baselineIds:z.array(uuid).max(12)}).strict().optional()}).strict();
export const listingMetaSchema=z.object({key:z.string(),url:z.string().url(),title:z.string(),type:z.enum(['plot','flat','house','other','excluded']),area:z.string(),district:z.string(),deal:z.enum(['sale','rent']),price:z.number(),priceBand:z.string(),agency:z.string().nullable(),bedrooms:z.number().nullable(),datePosted:z.string().nullable(),imageUrl:z.string().url(),score:z.number(),reasons:z.array(z.string())});
export type ListingMeta=z.infer<typeof listingMetaSchema>;
export const batchItemSchema=z.object({key:z.string(),contentId:uuid,topic:z.string(),family:familySchema,objective:z.string(),rationale:z.string(),platforms:z.array(z.string()),proposedAt:z.string(),state:z.enum(['planned','saved','rendered','failed']),error:z.string().nullable(),experiment:proposalSchema.shape.experiment,listing:listingMetaSchema.optional()});
export const batchSchema=z.object({id:z.string(),createdAt:z.string(),updatedAt:z.string(),deadline:z.string(),state:z.enum(['collecting','ready','generating','completed','partial','failed']),config:generationConfigSchema,documents:z.array(documentSchema),candidates:z.array(candidateSchema),items:z.array(batchItemSchema),gaps:z.array(z.string()),listingsConsidered:z.number().optional(),error:z.string().nullable(),ownerThread:z.string().nullable()});
export type Batch=z.infer<typeof batchSchema>;
export const metricDefinitionSchema=z.object({fieldId:z.string(),metricName:z.string(),metricLabel:z.string(),description:z.string(),dataAggregation:z.string(),network:z.string(),connector:z.string()}).passthrough();
export type MetricDefinition=z.infer<typeof metricDefinitionSchema>;
export const metricValueSchema=z.object({fieldId:z.string(),name:z.string(),definition:z.string(),aggregation:z.string(),value:z.number().nullable(),unavailable:z.string().nullable(),measurement:z.enum(['cumulative','cumulative-ratio','interval','unknown']),scope:z.enum(['organic','paid','combined','unknown'])});
export const performancePostSchema=z.object({id:z.string(),platform:z.enum(['instagram','facebook']),postId:z.string(),text:z.string().max(5000).default(''),url:z.string().nullable(),publishedAt:z.string(),contentId:uuid.nullable(),jobId:z.string().nullable(),family:z.string(),topic:z.string(),template:z.string(),language:z.string(),format:z.string(),objective:z.string(),paid:z.enum(['known','absent','unknown']),paidEvidence:z.string(),discoveredAt:z.string(),lastSeenAt:z.string()});
export type PerformancePost=z.infer<typeof performancePostSchema>;
export const snapshotSchema=z.object({id:z.string(),postKey:z.string(),observedAt:z.string(),ageHours:z.number(),targetHours:z.number().nullable(),timely:z.boolean(),status:z.enum(['available','unavailable','partial']),reason:z.string().nullable(),rangeStart:z.string(),rangeEnd:z.string(),metrics:z.array(metricValueSchema)});
export type PerformanceSnapshot=z.infer<typeof snapshotSchema>;
export const findingSchema=z.object({group:z.string(),cohort:z.string(),family:z.string(),paid:z.enum(['known','absent','unknown']),metric:z.string(),objective:z.string(),n:z.number(),ageHours:z.number(),mean:z.number(),contentIds:z.array(z.string()),start:z.string(),end:z.string(),note:z.string()});
export const weeklyReviewSchema=z.object({id:z.string(),createdAt:z.string(),periodStart:z.string(),periodEnd:z.string(),sampleSize:z.number(),findings:z.array(findingSchema),well:z.array(z.string()),under:z.array(z.string()),experiments:z.array(z.object({family:z.string(),variable:z.enum(['hook','layout']),hypothesis:z.string(),change:z.string(),baselineIds:z.array(z.string())})),limitations:z.array(z.string())});
export type WeeklyReview=z.infer<typeof weeklyReviewSchema>;
