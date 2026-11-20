import {z} from 'zod';
import {uuid} from './content-schema.ts';
export const attributionSchema=z.object({contentId:uuid,destinationUrl:z.string().url(),taggedUrl:z.string().url(),source:z.literal('social'),medium:z.literal('organic_social'),campaign:z.literal('spitakimou_weekly'),limitation:z.string().max(500)}).strict();
export function taggedDestination(destination:string,contentId:string){
  uuid.parse(contentId);const u=new URL(destination);if(u.origin!=='https://www.spitakimou.com.cy'||u.username||u.password)throw new Error('Use a public Spitakimou destination');
  // Preserve destination query/filter parameters. Tags are explicit in the reviewable caption.
  for(const [key,value] of Object.entries({utm_source:'social',utm_medium:'organic_social',utm_campaign:'spitakimou_weekly',utm_content:contentId}))u.searchParams.set(key,value);
  return attributionSchema.parse({contentId,destinationUrl:destination,taggedUrl:u.href,source:'social',medium:'organic_social',campaign:'spitakimou_weekly',limitation:'Tagged-link sessions only. Shared Instagram/Facebook caption: network cannot be distinguished. Instagram feed links are not clickable; shared profile links cannot establish per-post attribution.'});
}
// Instagram captions cannot hold clickable links, so the tracking link only goes to Facebook.
// Derived deterministically from the approved caption; other links (e.g. a cited news source) stay on both.
export function platformCaption(input:{caption:string;attribution?:{taggedUrl:string}},platform:'instagram'|'facebook'){
  if(platform!=='instagram'||!input.attribution)return input.caption;
  return input.caption.split('\n').filter(l=>l.trim()!==input.attribution!.taggedUrl).join('\n').replace(/\n{3,}/g,'\n\n').trim();
}
