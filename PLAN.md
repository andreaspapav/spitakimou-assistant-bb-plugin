# Spitakimou assistant: working plan

Updated 17 November 2026. This plan distinguishes verified connections, running jobs and work still to build. Complete the assistant setup before investigating the SEO findings.

## Intended result

One private dashboard showing the few business actions that need the owner: agencies waiting for a reply, follow-ups due, social posts awaiting approval or running low, SEO changes worth investigating, and website incidents. Push notifications should point the owner toward useful actions without requiring this setup chat.

## Verified today

| Area | Working now | Still missing |
| --- | --- | --- |
| Dashboard | Installed BB plugin; saved report inbox; website observations; connection and schedule status; home shortcut | Agency pipeline, social queue, action inbox and setup plan UI |
| Google | Read-only Search Console and Analytics connection; weekly report, top queries/pages, country/device data and recorded events | Investigated recommendations, keyword watchlist, conversion validation and action tracking |
| Website | HTTP/HTML checks at 09:00, 15:00 and 21:00 Cyprus time; weekly SEO spot checks | Browser checks of search, property detail and enquiry journeys; incident recovery handling |
| Notifications | Phone delivery tested; reports live in the dashboard | Plugin-specific deep links are unsupported by the current push API; pushes open BB |
| Zoho Mail | OAuth consent saved; live account-list read verified one EU mailbox; selected read tools available | Inbox sync, agency matching, follow-up rules, reviewable drafts and pipeline UI |
| Instagram/Facebook | Owner has linked both accounts in Metricool | Metricool is discoverable but not installed/connected in BB; post history and scheduling unverified |
| Social reminders | Reminder script exists | Paused until last-post history is verified; unknown history must not be treated as overdue |

The existing SEO summaries are generated from fixed rules. Scheduled model-led business analysis and agency monitoring are not yet running. Current scheduled scripts do not invoke a model; later generation and reasoning use the selected agent/model and any service plan requirements.

## Delivery order and completion checks

### 1. Protect and document the installation

- Migrated source and runtime to `/home/andreas/workspace/spitakimou-assistant`; the original source checkpoint is preserved. The old installation is retained only for rollback.
- Private source remote: `https://github.com/papas-coder/spitakimou-assistant`. Credentials, runtime config, reports, dependencies and backups are excluded.
- Local portable Git bundle plus GPG-encrypted runtime/BB snapshots: `backups/`. `business-ops/backup.py` verifies source restoration, decryption, file hashes and database integrity.
- Source is backed up to private GitHub. Encrypted runtime backup remains local: an off-machine encrypted copy is UNFINISHED. The owner chose a passphrase entered through BB’s secure form; it must be saved separately in their password manager. See RECOVERY.md for status and commands.
- Completion: source can be restored from the bundle; data and credentials have a verified off-machine recovery route. A local checkpoint alone does not complete disaster recovery.

### 2. Finish the remaining account connection

- Authorize the existing Metricool account in BB using the earlier connection card.
- Verify the actual Spitakimou brand, Instagram and Facebook Page, recent published posts, scheduled posts and available scheduling permissions.
- Surface the last published date and queue in the dashboard; enable the three-day reminder only after a successful history read.
- Completion: a real post-history read succeeds and a controlled overdue/queue-low test produces one useful alert. Do not assume the account subscription permits every connector operation before testing it.

### 3. Build agency conversation tracking

- Read a bounded, agreed set of agency conversations from Zoho; do not infer that all contacts are agencies.
- Create a pipeline with agency name, contact, last inbound/outbound contact, stage, who owes the next reply, due date and short factual summary.
- Show suggested follow-ups and prepare drafts for review. Never invent discounts, pricing or previous promises.
- Confirm the listing offer, pricing, follow-up interval, stop conditions and which agencies to include before running outreach.
- Completion: several real conversations are correctly grouped and the owner can review/correct next actions in the dashboard; a scheduled read updates them without duplicating alerts.
- Sending/replying is currently blocked by the tool guard. Unattended sending requires agreed rules, implementation changes and suitable Zoho write permission/consent. Calls and messages outside connected services are not implemented.

### 4. Establish regular social publishing

- Agree audience, Greek/English mix, brand voice, post types and a one-to-two-day cadence.
- Prepare a small initial batch (for example 10-14 posts) for review, using supplied or verified property details and suitable images.
- Schedule approved content through verified Metricool tools and display the queue and last published times in the dashboard.
- Completion: the owner approves a pilot post, it is scheduled for the intended account/time, and its published result is later verified. Scaling to 100 posts is possible after the workflow is proven; listings and prices need refreshing as they change.

### 5. Turn SEO reporting into an action workflow

- After setup, investigate the saved search/analytics discrepancy and validate what completed enquiry events measure.
- Add a useful Cyprus query/page watchlist, trend history and a small prioritized list of changes with evidence, expected effect and review date.
- Expand checks for titles, descriptions, canonical URLs, hreflang, broken links, structured data and rendering as needed.
- If an internal technical-health score is useful, define the checks, coverage and weighting and label it clearly. It is not a Google ranking score or an Ahrefs-equivalent metric.
- Completion: one evidence-backed improvement is reviewed, implemented in the website repository with the owner’s authorization, and measured against a baseline.
- Search Console supplies observed average positions for searches in its data. It is not an exact-location daily rank tracker for any arbitrary keyword. A comprehensive competitor/backlink database and independent rank checks require additional data services.

### 6. Run a short operational pilot

- Show a concise action inbox/digest: reply due, follow-up due, posts needing approval, queue running low, SEO review due, website incident.
- Start with a daily summary and urgent incident alerts; adjust timing and thresholds with the owner.
- Add failure visibility for expired connections, failed syncs, delayed jobs and notification delivery; test recovery/deduplication.
- Completion: several days of scheduled operation work without this setup chat being open and the owner can tell what is current, failed, or awaiting approval.

## Initial measures to track

- Agency pipeline: conversations awaiting our reply, follow-ups due, demos/interest and confirmed paid conversions when evidence is available. The 15 agencies are owner-reported recruited agencies, not verified paying customers.
- Social: last actual post per account, approved posts queued, next scheduled post and basic engagement trends.
- SEO: organic clicks, impressions, CTR, query/page average position, organic sessions and validated enquiry conversions.
- Website: sampled availability, failures and recovery; add browser journeys later.

## Capability boundaries

Google and current mail access are read-only. No customer email has been sent and no social post has been published by this setup. The dashboard and tool connections do not by themselves run the business: scheduled data syncs, review workflows and operating rules still have to be implemented. Payment collection and accurate agency revenue tracking require billing records or an additional connection. The Rex machine and BB must remain running for the local jobs to execute; hosting migration or an external uptime service is a separate decision.

## Sources for the SEO boundaries

- Google Search Console metrics: https://support.google.com/webmasters/answer/7042828?hl=en
- Ahrefs Site Explorer scope: https://ahrefs.com/site-explorer
