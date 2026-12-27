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
| Instagram/Facebook | Direct Metricool MCP OAuth authorized; brand `spitakimou.cy`, Instagram handle and Facebook Page name/ID returned; feed/reel analytics and a one-year scheduled-post read succeeded | Returned history may omit Meta content and is not proof of latest actual post; non-empty queue status classification remains unverified |
| Social reminders | Per-platform deduplication implemented and fixture-tested; paused automation runtime successfully invoked live Metricool sync without a model | Paused until complete and timely last-post history is verified; stored reminder script is still the original; unknown history must not be treated as overdue |

The existing SEO summaries are generated from fixed rules. Scheduled model-led business analysis and agency monitoring are not yet running. Current scheduled scripts do not invoke a model; later generation and reasoning use the selected agent/model and any service plan requirements.

## Delivery order and completion checks

### 1. Protect and document the installation

- Migrated source and runtime to `/home/andreas/workspace/spitakimou-assistant`; the original source checkpoint is preserved. The old installation is retained only for rollback.
- Private source remote: `https://github.com/papas-coder/spitakimou-assistant`. Credentials, runtime config, reports, dependencies and backups are excluded.
- Local portable Git bundle plus GPG-encrypted runtime/BB snapshots: `backups/`. `business-ops/backup.py` verifies source restoration, decryption, file hashes and database integrity.
- Source is backed up to private GitHub. Encrypted runtime backup remains local: an off-machine encrypted copy is UNFINISHED. The owner chose a passphrase entered through BB’s secure form; it must be saved separately in their password manager. See RECOVERY.md for status and commands.
- Completion: source can be restored from the bundle; data and credentials have a verified off-machine recovery route. A local checkpoint alone does not complete disaster recovery.

### 2. Finish the remaining account connection

- Existing Metricool account authorized using the dashboard OAuth flow. Live brand, analytics and schedule reads succeeded; dashboard refresh is currently manual and shows the last successful sync and any stale/failure state.
- Verify the actual Spitakimou brand, Instagram and Facebook Page, recent published posts, scheduled posts and available scheduling permissions.
- Surface the last published date and queue in the dashboard; enable the three-day reminder only after a successful history read.
- Completion: a real post-history read succeeds and a controlled overdue/queue-low test produces one useful alert. Do not assume the account subscription permits every connector operation before testing it.
- Metricool's live discovery advertises read/write scopes and dynamic registration; this client requests `mcp:read` and exposes only four explicitly allowed read calls internally. Feed/reel analytics returned older posts but not guaranteed complete latest history. The scheduler's script runtime successfully called the same live sync on 18 November, then its original script was restored. The reminder stays paused. Investigate Metricool's history availability and whether its analytics misses recent content; compare the account directly and consider Metricool support's historical sync if applicable before using it as a 72-hour source.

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

- The ranking tracker that serves this goal is in `bb-plugin-spitakimou-assistant/SEO-RANKING-PLAN.md`. All four build phases were implemented on 19 December 2026; the owner's first ten captured searches (phase 2's acceptance test) and the first monthly agent run of actions are pending.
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

## Social content deliverable 1 · 18 November 2026

Implemented the draft-creation foundation, separately from publishing:

- Versioned visual kit, unchanged live wordmark, self-hosted Greek/English Commissioner/Manrope fonts with OFL notices, tokens, asset provenance and caption guidance in `bb-plugin-spitakimou-assistant/content/BRAND.md`.
- Six HTML/CSS template families: listing, tutorial, feature, article, dated news and FAQ. Portrait PNG rendering, configurable canvas dimensions, ordered carousels, source-review stamps, minimum font sizes, contrast checks and explicit overflow/missing-image errors. Original listing photos are contained without feature alteration; tutorials use fresh website captures.
- Typed structured drafts with stable UUIDs/revisions, source checks, intended accounts, editable text, unchanged asset/checksum references and exact per-render snapshots. Runtime under ignored `business-ops/content/`; source/templates/synthetic fixtures only in Git.
- Mobile-friendly Content gallery and stable draft detail routes, caption/source/asset review, editing, slide order controls, save/regenerate, persistence across reload and previous-preview retention on errors. Project and BB CLI commands documented in `CONTENT.md` and the operating skill.
- Six sourced bilingual examples (eight slides): a currently advertised property listing, two-step website tutorial, Greek filters feature, actual home-wishlist article, CBN's dated Q2 2026 property-price brief, and Greek translation of a genuine website FAQ. Listing availability means visibly advertised on the checked date; confirm with agency before future publication. Agency photograph reuse rights remain to be confirmed for future public social use.

Verification includes focused persistence, concurrency, path/symlink, source-data, text-fit, Unicode, multi-slide, failure-recovery and contrast tests, existing connection/monitor tests, TypeScript, plugin build and actual desktop/mobile browser checks. Deployment preserves the installed plugin ID/settings/KV and all existing account connections. No OAuth scope, automation state or stored reminder script is changed by this deliverable.

Remaining: owner reviews the visual direction/examples; future deliverables define approval enforcement, refresh checks before publishing, verified destination bindings, Metricool write permissions and publishing/scheduling, recurring generation, video/reels and performance analysis. Existing reminder history-coverage and off-machine runtime-backup limitations remain open.


## Social content deliverable 2 · 18 November 2026

Implemented exact-version owner review and guarded publishing in Content studio. Final ordered artwork/hashes, caption, verified destinations, Cyprus time and source/rights review bind to an approval digest. Draft/render commands cannot approve. Same-origin, cookie/nonce owner confirmation is separate from agent CLI/RPC. Changed content and stale sources invalidate approval; illustrative content/media, failed/outdated renders, unresolved rights and incorrect destinations block submission.

SQLite FULL-sync jobs persist claims, immutable payloads and provider receipts per platform before network writes. Unique jobs, cross-version guards and fenced workers prevent double-click, concurrent-process and restart duplicates. Lost responses become uncertain; reconciliation never resends them. The plugin's durable five-minute reconciler and startup recovery operate with chat closed. Local cancellation is supported before provider submission; live MCP exposes no cancellation operation. Pause stops new submissions, not already scheduled posts.

Separate publishing OAuth requests read/write scope while preserving the existing read connection. Development Tigris access was checked read-only; only approved PNGs can be copied into the isolated approved-content prefix with private ACLs and seven-day signed links. Unsigned denial and anonymous signed-byte verification precede any provider write. Scheduling is limited to six days. Runtime credentials, artwork and the job journal stay out of Git; encrypted backup now snapshots this additional SQLite WAL consistently.

Fixture coverage includes approval invalidation, stale/unapproved rejection, wrong destinations, concurrent/repeated requests, provider acceptance followed by timeout, partial failures, restart/expired-worker recovery, schedule/publication distinction, cancellation/pause and media permissions. Desktop/mobile browser checks exercise the owner review and scheduling UI with a mock provider. No live provider write or artwork upload was used for testing. The complete checkout passed 63 Node tests and 36 Python tests, TypeScript and the plugin build; the isolated task-only tree passed 59 Node tests, TypeScript and build. The durable reconciler has run successfully after plugin reload.

Pilot prepared separately as draft `935d4ec2-8c3d-460a-8c6b-032b39aa8a6c`, Greek genuine website FAQ, one slide, Instagram @spitakimou.cy and Facebook Spitakimou, proposed **19 November 2026 18:00 Europe/Nicosia**. State: **awaiting owner artwork/rights approval and separate Metricool publishing consent; publishing paused; no provider jobs**. Existing sample drafts are not approval. After approval, verify the actual saved Metricool payload and eventual publication, keeping future publication pending until positive evidence exists.

Open limitations: actual live scheduling/write consent, upload/private-ACL behavior and provider readback schema are first verified with the approved pilot. Unknown/rehosted queue media formats remain uncertain. Metricool's scheduled-only endpoint and incomplete Meta analytics cannot prove cancellation or publication by absence. No recurring generation or performance analysis was added. Existing reminder and off-machine backup limitations remain open. See CONTENT.md for commands, recovery and limitations.


## Dedicated artwork storage setup · 18 November 2026

Added an owner setup form at Setup & connections → Approved artwork storage and matching native plugin settings. The owner connects an existing dedicated private Tigris bucket, enters its own scoped key pair through protected password fields, saves, checks read-only bucket access and can disconnect. No bucket is provisioned and no artwork is uploaded by the check. Changed settings invalidate verification. Both keys use native BB protected secret storage outside the project/runtime; status responses return only metadata and credential-presence booleans.

Removed all legacy runtime credential-file discovery and development-bucket binding. The copied development credential file was deleted following the owner’s objection; no credentials were printed, committed or pushed. New bucket configuration remains empty pending the owner’s explicit setup. Agents must never inspect/reuse website `.env` credentials. Existing pending source work, Google/Zoho/Metricool connections and stored business automation schedules are preserved. Publishing remains paused; the pilot has no owner approval or provider jobs.

Verification: 73 Node tests passed in the full checkout and 69 in the task-only tree, with TypeScript and plugin builds passing for both. Browser checks covered saving synthetic credentials, clearing saved password inputs, checking access, reload persistence, disconnect and the live empty setup form at mobile width. No live credential entry or upload was performed.

## Social content deliverable 3 · 18 November 2026

Implemented bounded weekly agent generation and an evidence workflow on the existing Content studio. Operating guide: `bb-plugin-spitakimou-assistant/GENERATION.md`. Weekly plan and Results have stable `/dashboard/content/plan` and `/dashboard/content/results` routes, mobile review, configuration/pause controls, actual automation status, source gaps, queue states, metric definitions/freshness and notification receipts. Approval, publishing pause and per-platform reconciliation remain separate and intact.

The planner reads public first-party homepage FAQs, product evidence, guides and listing-result structured URLs; explicit first-party sources and dated CBN/Central Bank news can be configured. Six template families are supported according to available evidence. It considers existing drafts, provider jobs, recorded topics, available history, variety and provisional experiments. Each planned item reserves a UUID and stores its objective, rationale, source/hash/check time, intended platforms and proposed timing. Retries adopt saved drafts instead of duplicating or overwriting them. Missing, stale, repeated or unsupported material produces fewer drafts and a gap. No database credentials or unrelated website credentials are used.

New supported BB agent automation: `auto_0ncwbx5ss7c`, project `proj_5x2rusdkjs`, existing environment `env_2mfps8r6vq`, Codex `gpt-6.1-sol`, high reasoning, Mondays **10:00 Europe/Nicosia** (`0 10 * * 1`). Default four items, 12 source pages, three slides each, 25-minute acceptance window, 28-day repeat interval, mixed Greek/English. This invokes the configured model for research/writing; rendering and hourly analytics reads are deterministic. The deadline bounds accepted work and the prompt, not model token spending or forcibly killing an agent. BB and Rex must remain running.

The disabled automation's initial manual run `arun_43c3blpshpe` succeeded in its actual environment; a real due-time run `arun_xbbjnoxypnw` also succeeded and reused the same partial batch without extra drafts or alerts. Initial week `2026-11-16`: three rendered drafts, two Greek and one English — listing `7996c5b2-f44a-44e5-a19d-e31383363622`, guide `b7ca92d0-1678-4dae-8013-51141b73682b`, feature `1edb8e40-10c7-4b71-945c-c0792375f793`. All PNGs, saved captions/source evidence and persistence were inspected. The tutorial was skipped because it duplicated today's example; no current news source was configured. The FOX photo remains unchanged with watermark and requires social-reuse rights confirmation. Conflicting land-use descriptions were omitted and flagged for agency confirmation. Current availability/price must be rechecked before publishing. The article uses evergreen budgeting topics without repeating dated loan/tax/grant claims. Authenticated favourites saving was not tested; copy is limited to the published FAQ.

Live Metricool discovery and all four Instagram/Facebook feed/Reels reads succeeded. Twenty identifiable historical posts were retained with real platform IDs, actual publication times and available numeric observations; unavailable fields remain null and promotion remains unknown without evidence. All returned history is old, so missed 24h/7d/28d snapshots are explicitly unavailable and there are zero comparable managed-content samples. Later syncs query 90 days; retained older history is not deleted. The provider's incomplete Meta coverage still cannot prove the last actual post or that older posts did not exist. No social reminder was enabled.

Performance collection, the interrupted-generation/failure check and publication reconciliation are on-demand dashboard buttons (no periodic plugin schedules since 23 Nov 2026), so an idle BB does no polling. Evidence records use `growth-*` namespaces in the existing ignored publishing SQLite journal, already covered by its online backup. Backup export now includes this project's new automation alongside the unchanged Personal jobs. Google campaign reads use the existing read-only transport and returned no tagged-content rows in the live query; missing results are not zero. First-party links retain destination parameters and content-ID UTM tags inside the exact approval-bound caption/payload. Shared captions/profile links cannot provide a platform split or precise per-post profile attribution. No enquiry conversion has been validated, and no Google settings or instrumentation changed.

Seven-day comparisons preserve metric definitions, platform, format, objective, promotion and sample sizes. Five comparable posts per group with known promotion are required for directional findings; sparse data produces explicitly provisional controlled experiments, recorded with exact changes/baseline IDs and applied only to future private drafts. No brand rules or approved/scheduled posts are rewritten. One delivered batch alert is durably deduplicated; unchanged failures and uncertain notification delivery are not blindly resent. Pushes open BB rather than plugin routes.

Verification covers restart/claim races, reserved UUIDs, stale/insufficient sources, genuine FAQ/structured listing discovery, unchanged asset requirements, generation/approval boundaries, dynamic metric mapping, missing vs zero, timing, promotion/age cohorts, tagged-link gaps, notification deduplication and initial-run enablement. Desktop/mobile checks include plan/results, review navigation, configuration/pause, reload persistence and existing pilot review. Full and isolated task-only source checks, TypeScript and plugin builds are recorded in the delivery receipt. Installed plugin identity/settings/KV and the pre-existing staged Metricool/reminder work are preserved. Pending pilot `935d4ec2-8c3d-460a-8c6b-032b39aa8a6c` remains unapproved, publishing paused, no provider jobs; it was never republished. Off-machine encrypted runtime backup remains unfinished.

### Daily listings cadence and performance tags (19 November 2026)

Default weekly plan is now **seven daily listing posts (18:00 Europe/Nicosia) plus one post from another family (mid-week, 12:00)**: batch size 8, `listingsPerWeek` 7, workload limit 45 minutes. Listings are selected by deterministic code (`growth-listings.ts`), not by the agent: public results pages for five districts, sale and rent, a weekly-rotating deeper page, a shortlist of 14 detail pages, quality/freshness scoring and variety rules (district, type, agency, price band, sale/rent), with a 60-day no-repeat per listing. Every generated draft must carry performance tags (hook, CTA, theme, slide-1 preview, price in hook); derived features come from `postFeatures()`. `growth context` is compact and `growth source ITEM_KEY` returns one item's full page. The owner confirmed on 19 Nov 2026 that every listing on the site is shared with the agency's permission to advertise it (standing rights basis for site listings only). The saved automation prompt was updated to match.

Pending: a read-only database credential supplied by the owner would allow true listing dates, status, photo counts, views and per-agency queries without scraping. Not implemented; no credential has been supplied. Performance analysis steps (normalised scores, learnings, experiment quota) wait for about 30 managed posts.


## Monthly property price report · 21 December 2026

First edition prepared, not published. Procedure, rules and owner decisions: `bb-plugin-spitakimou-assistant/MARKET-REPORT.md`. The owner exported 20,053 live listings and 27,190 sold/let records (December 2026); `business-ops/market_report.py` analysed 18,396 after removing 1,657. Bilingual article `property-prices/cyprus-property-asking-prices-rents-december-2026`, insert SQL, previews and press drafts are in ignored `business-ops/market-data/`. The insert SQL and both export queries were run against a throwaway local PostgreSQL with synthetic rows; a rerun of the insert fails cleanly. Two `news` carousel drafts (EN `d2028d53-a6e2-4806-a509-d3eb578c755b`, EL `9677fa45-c813-4da5-aa8a-49767c180c91`) are rendered, `needs-review`, unapproved and unscheduled. Pending: owner review, running the insert, website category label/intro and indexing follow-ups, journalist contacts at Phileleftheros, in-cyprus, Kathimerini and Stockwatch, and confirming what the feed sync's `sold` flag means.
