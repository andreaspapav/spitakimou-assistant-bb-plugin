# Content drafts: operation and recovery

Open `/plugins/spitakimou-assistant/dashboard/content`. Gallery cards open stable `/content/<UUID>` detail paths. There are six template families, editable slides in array order, captions, objectives, languages, intended accounts, provenance, source status and finished PNG previews. Saved input is retained even when rendering fails. Save & regenerate saves changes before rendering; failures retain the previous preview and mark it outdated. Refresh/reload reads persisted drafts, not browser storage.

Content studio now supports owner approval and guarded Metricool scheduling. Draft generation/rendering never approves or submits content. Recurring agent generation, post-performance snapshots and provisional evidence reviews are documented in [GENERATION.md](GENERATION.md). Video remains future work. Existing reminders, report jobs and read connections are retained. See the publishing operating guide below.

## Agent commands

Run from this plugin directory. Use Node 22+ with type stripping and an existing Chrome installation. Dependencies are pinned in package-lock. This host uses `/usr/bin/google-chrome`; override `SPITAKIMOU_CHROME` for another Chrome path. No browser download or paid service is required.

```sh
export SPITAKIMOU_ROOT=/home/andreas/workspace/spitakimou-assistant/business-ops
node --experimental-strip-types content-cli.ts starter faq > /tmp/draft-input.json
# Edit /tmp/draft-input.json: add actual content, checked HTTPS sources and asset IDs.
node --experimental-strip-types content-cli.ts save /tmp/draft-input.json
node --experimental-strip-types content-cli.ts render UUID
node --experimental-strip-types content-cli.ts get UUID > /tmp/draft-edit.json
# Edit draft-edit.json.input. Keep id and revision for optimistic concurrency.
node --experimental-strip-types content-cli.ts save /tmp/draft-edit.json
node --experimental-strip-types content-cli.ts render UUID
```

Each saved draft records an explicit `<family>-feed` template ID and the input retains its version.

Every CLI command also accepts `--root /path/to/business-ops` for isolated testing. `starter` needs this option/environment too, so accidental use never selects an implicit runtime directory. Family IDs: `listing`, `tutorial`, `feature`, `article`, `news`, `faq`; current template version `1.0.0`. `content-schema.ts` is the executable structured-input/draft schema; `content/fixtures/faq.json` is a clearly synthetic example. Assets are optional except real photos for every listing slide and actual screenshots for every tutorial step. A maximum of eight slides and four highlights per slide keeps generation bounded. Captions are limited to 2,200 characters.

For a local image, create a metadata JSON file with `kind` (`photo`, `screenshot`, `illustration`), HTTPS `sourceUrl`, `credit`, and a nonempty `rights` note, then import:

```sh
node --experimental-strip-types content-cli.ts asset /tmp/photo.jpg /tmp/photo-metadata.json
```

Use the returned UUID as a slide's `imageId`. The command copies original bytes into runtime storage, checks the raster file signature and size, and records a SHA-256 checksum. No path or remote URL from draft content is fetched by the renderer. Browser editing can select registered assets; browser upload is not implemented. The import command is the asset-ingestion interface.

The running BB plugin also exposes bounded CLI commands (same configured durable root as the dashboard):

```sh
bb spitakimou-assistant content list --json
bb spitakimou-assistant content get UUID --json
bb spitakimou-assistant content save --input-json '{"input": {"family":"faq", "...":"complete DraftInput here"}}' --json
bb spitakimou-assistant content render UUID --revision 1 --json
```

The abbreviated JSON above is descriptive, not a runnable payload: use the complete `starter` output. For edits pass `{id, revision, input}`. Prefer the file-based project command for large structured content. The plugin CLI limits input to 30 KB. The typed dashboard RPCs are `content_list`, `content_get`, `content_assets`, `content_save`, `content_render`. They validate at the boundary. The preview HTTP route serves only PNGs belonging to the current successful render; it inherits BB authentication. No arbitrary HTML or filesystem path is served.

## Checks and failure states

Sources have URL, optional ID, label, publication date where applicable, note and `checkedAt`. `verified` needs a checked source; verified news needs a publication date. Edits to verified input become `needs-review` until sources are explicitly checked again. The dashboard's record-check action timestamps the user's declared check; it does not fetch or fact-check a page. Never click it without doing the check. Source age is surfaced at 72 hours for news and 30 days for other non-listing content (listing checks are switched off). `needs-source`, `illustrative` and `needs-review` drafts remain editable/renderable but receive a visible review stamp. The publishing server blocks these states, stale sources, illustrative media, missing/damaged assets and outdated/failed renders. Checks must also remain fresh at the proposed publishing time.

**Listings (owner decision, 20 Nov 2026):** content on the Spitakimou website is trusted for listing posts. Listing sources do not expire and edits do not return a listing to `needs-review`; the source entry remains as the listing link and `checkedAt` records when it was read. The checks are switched off, not removed: `LISTING_SOURCE_REVIEW` in `content-schema.ts`. Articles, news and FAQs keep their checks.

The renderer embeds logo, fonts and raster assets into HTML, blocks network requests and scripts through CSP, measures text and shrinks only to minimum sizes. Overlong copy produces a slide-specific error. Current typography is tested for intended contrast pairs. All property features remain in the original photograph; media is never enhanced or generated. Different aspect ratios fit without stretching; purpose-built future formats will need new layouts.

Revisions prevent silent overwrites by another editor. Rendering takes an expected revision; an edit arriving mid-render cannot receive stale images. One render per plugin process runs at a time; overlapping renders receive a retry message. A project CLI process is independent, so avoid concurrent CLI/dashboard edits to the same draft. Atomic JSON writes and an exclusive per-draft write lock protect saves across processes. If a machine crash leaves a `write.lock`, verify no save is running before manually removing only that draft's stale lock. Corrupt draft records are retained and listed as errors; restore the JSON from a backup rather than deleting the directory.

## Runtime and backups

All real inputs, assets and rendered media are in `business-ops/content/`, ignored by the repository's existing default-deny rules:

- `assets/<UUID>.json` and `.bin`: provenance and unchanged bytes.
- `drafts/<UUID>/draft.json`: latest editable input and metadata.
- `drafts/<UUID>/<render-UUID>/input.json`, `slide-N.html`, `slide-N.png`: exact render inputs, self-contained template output and ordered images. Earlier renders and failed-input snapshots are retained for recovery; there is no automatic media deletion.

The existing encrypted runtime backup includes business-ops/content. Source Git excludes this business data and generated media. Off-machine encrypted runtime backup remains unfinished as documented in RECOVERY.md.

## Validate and deploy

```sh
node --experimental-strip-types --test *.test.ts
node_modules/.bin/tsc --noEmit
bb plugin build .
# From the durable repository, preserve plugin identity and existing settings/KV:
bb plugin install /home/andreas/workspace/spitakimou-assistant/bb-plugin-spitakimou-assistant --yes
```

Do not uninstall first. The packaged server resolves the brand/template source alongside the plugin directory; include `content/` when restoring/copying source. Verify `bb spitakimou-assistant content list`, then gallery, edit, regenerate and reload on desktop and mobile. Existing Python monitor/Google tests belong to the sibling business-ops source; content work does not update stored automation scripts.

## Template redesign and agent handoff

Only agents in BB project `proj_5x2rusdkjs` receive the bundled `spitakimou-content` and `spitakimou-assistant` skills. `agent-scope.ts`, registered through `bb.agents.configure` in `server.ts`, selects both skills and the Mail tool by stable project ID, across providers and worktrees. Other projects receive none of these contributions. Repository `AGENTS.md` stays local to this checkout and points to this guide; never copy it or these skills into global/user instruction directories. The general assistant skill covers the dashboard, reports and account connections. Selection updates when BB assembles agent configuration; already-loaded conversation text cannot be removed retroactively.

Templates, drafts and renders are separate objects. A template is shared HTML/CSS/brand source. A draft is structured content and provenance. A render is an output snapshot. Editing draft fields does not redesign its template; redesigning a template does not replace previously generated images. Regenerate chosen drafts to review a new design. An agent may research/prepare input, but the current render command itself makes no AI-model call.

For a design change, inspect these files:

- `content/templates/feed.css`: the six feed-image layout styles. This is separate from `content.css`, which styles the dashboard interface.
- `content-render.ts`: HTML structure, draft-field bindings, local asset/font embedding, fitting checks and final PNG output.
- `content/brand/tokens.json`: brand values. Colours are mapped into CSS variables; the file also documents typography/spacing values. Other values are not all wired dynamically: inspect the CSS and renderer before assuming a token edit changes output.
- `content/brand/`: original wordmark and local font subsets with licences. Preserve provenance and identity unless a redesign explicitly includes them.
- `content-schema.ts`: supported fields, family/template IDs and the currently accepted literal template version. A genuine version change needs coordinated schema compatibility/migration and tests. Archived input/HTML/PNG snapshots preserve prior renders; version metadata is not an automatic registry of executable old template implementations.

Keep field bindings, asset-kind validation, `data-fit` / `data-min` hooks, visible source/review states and slide numbering when changing markup. Do not bypass errors by clipping/hiding text or reducing fonts below their readability thresholds. HTML/CSS templates can be more expressive while still accepting the same structured draft inputs. The current image treatment contains whole photographs; preserve actual property features and watermarks.

Feed CSS, colours and embedded brand assets are read from disk during rendering, so subsequent renders pick up those source changes. Rendering-code or dashboard-code changes require rebuilding/reloading the installed plugin. Even a CSS-only redesign should pass relevant rendering checks and visual review before the owner uses it. Store new asset origins/licences alongside the brand kit.

Use isolated runtime storage for synthetic layout trials (`--root /tmp/...`), or deliberately regenerate selected saved review drafts within the user's task. Review all affected families in Greek and English with long/short headlines, different prices, optional fields, photo aspect ratios and multi-slide order. Run the relevant render/persistence tests, TypeScript and plugin build; verify changed dashboard flows in a browser at desktop/mobile sizes. A 9:16 canvas currently letterboxes the portrait composition: create a dedicated layout with appropriate safe areas before describing it as Story-ready. Video/Reels output is not implemented.


## Rich content and graphics (19 November 2026)

Every post should carry real content, not just a headline. `contentWarnings(input)` in `content-schema.ts` lists thin drafts (shown in the studio beside source warnings; rendering still succeeds): a feature needs a real screenshot or at least two benefit `points`; news needs sourced `stats` (up to three value/label pairs), an image or two takeaways; an article needs two takeaways or an image; a listing needs `listing.facts` (up to four label/value pairs) or points; an FAQ answer should be a full sentence or two. Prefer, in order: a real screenshot/photo, sourced figures/facts, benefit points, then the icon graphic.

Feature slides without a screenshot render a decorative icon graphic chosen by `slide.graphic`: `{icons: [1-3 of heart, search, bell, check, home, key, pin, euro, calendar, shield, document, chart, users, compass], layout?: orbit | diagonal | trio}`. Pick icons that match the benefit (a draft about agents uses `users`, `pin`, `shield`). If omitted, icons are inferred from the slide wording and the arrangement varies by headline, so posts differ, but an explicit choice is better. Icons are decorative: never draw fake website screens or imply facts. **The first slide of any carousel is the hook**: it must promise something specific, tease what the next slides contain and make people swipe. Every multi-slide post automatically shows a "Swipe →" pill on slide 1. A tutorial cover (`tutorialRole: cover`) should have a benefit-led headline, a short line, 2–3 `points` that preview the steps (shown as numbered chips) and, ideally, a real screenshot `imageId` (cropped from the top as a teaser); without a screenshot it falls back to the icon graphic. Never leave slide 1 as a title plus one line. Tutorial covers and recaps use the same graphic (`tutorialRole: cover | recap`). Feature `points` render as check marks.

## Listing carousel (20 November 2026)

Listings are carousels, modelled on the owner's reference (a quiet photo cover; details at the end). Each slide sets `listingRole`:

- `cover`: the photo fills the frame; a small paper label at bottom left shows `location`, the wordmark, `price` and `listing.pricePeriod` (keep "+ VAT"/"+ ΦΠΑ" when the site excludes VAT; "/ month" for rent). Nothing else.
- `photo`: the photo only. `headline` is still required and used as alternative text.
- `details` (last): photo fading into dark ink, eyebrow (`eyebrow` or the deal), `headline`, `location`, `price`, `pricePeriod`, `listing.pricePerArea`, up to six `listing.facts` (icons inferred from the label or set with `icon`: bed, bath, area, veranda, energy, built, floor, parking, plot, garden, pool), up to four `points` as extras, then "Listed by" agency, `reference` with `footnote`, the wordmark and `cta`.

Every slide needs a registered photo. Photos are cropped to fill (`object-fit: cover`) and never edited; a render fails when a photo would be enlarged more than twice. `contentWarnings` checks cover-first/details-last order. Weekly generation requires 3–6 slides in that order. Slides without `listingRole` render the older single card (four facts maximum) so existing drafts stay unchanged until regenerated.

### Batch listing carousels (21 November 2026)

`listing-batch.ts` turns a website listings export into listing carousels, one draft per listing, each rendered and given a publishing plan. It never approves, never submits and never pauses or changes automations. Run it from this plugin directory:

```sh
export SPITAKIMOU_ROOT=/home/andreas/workspace/spitakimou-assistant/business-ops
node --experimental-strip-types listing-batch.ts --dry-run \
  --listings EXPORT.json --copy COPY.json --out "$SPITAKIMOU_ROOT/content/listing-batch/BATCH"
node --experimental-strip-types listing-batch.ts \
  --listings EXPORT.json --copy COPY.json --out "$SPITAKIMOU_ROOT/content/listing-batch/BATCH"
```

- `EXPORT.json` is the database export, one object per listing. `COPY.json` is the reviewed Greek copy keyed by listing ref (`areaEl`, `locative`, `highlight` ≤ 110 characters, 1–4 `extras`, 3–5 `hashtags`). Write it from the description and flags only; the script rejects anything that breaks the rules above and never invents features.
- The schedule is deterministic: one post per day at 18:00 Europe/Nicosia from 22 Nov to 9 Dec; Saturday 10:00 extras only when needed; any remainder goes to the next day at 18:00 and is reported. The strongest listing (most `photo_count`, then longest description) starts. Consecutive posts differ in city, agency and deal type where possible. The schedule is written to `BATCH/schedule.json`.
- Photos are imported unchanged in agency order (the cover is the first usable photo; a photo that is too small for a full frame, or fails to download, is dropped and reported). Assets are reused by URL. Listings with fewer than four usable photos are skipped and reported.
- `BATCH/results.json` records each listing's status. The run resumes: planned listings are skipped, and a render failure keeps its draft so that a corrected copy file re-saves and re-renders it. Shorten the copy for any slide that does not fit; do not clip or reduce fonts.
- Review every cover and details slide before anyone approves. Approval stays in the owner's dashboard.

## Area guide post (22 November 2026)

A single-image cover for a website area guide (`/el/guides/areas/<slug>`), owner-approved 22 Nov 2026. It is the `article` family with one slide whose `articleRole` is `guide`; without that field, or without an image, the slide uses the normal article layout. Renderer: `guideCover` in `content-layout.ts`; styles: the `.gc` block at the end of `content/templates/feed.css`.

Design: the guide photo fills the 1080×1350 frame (cropped to fill, never edited); a thick logo-gradient curve (red, purple, gold) crosses the lower part over a deep ink fade; gold label, large white area name, light district line; the full-colour wordmark sits directly on the fade at bottom right, with no box behind it (owner decision: a boxed logo looked like UI). This is a small, owner-chosen exception to "never overlay the wordmark on a photograph": the fade is nearly solid ink. No CTA, footer or page number on the artwork.

Input recipe (Greek example; use the area name only in `headline`, the district in `body`):

```
family: article, language: el, platforms: [instagram, facebook]
objective: "Introduce the <area> area guide and drive visits to it"
headline: "<Area>, <District>"            (studio/caption title; not drawn)
cta: "Διαβάστε τον οδηγό περιοχής"        (not drawn)
slides: [{ articleRole: "guide", eyebrow: "Οδηγός περιοχής" | "Area guide", headline: "<Area>", body: "<District>", imageId }]
tags: { hook: statement, cta: visit-site, theme: location, slide1PreviewsContent: false, priceInHook: false }
sources: [{ url: <guide page>, label, checkedAt, note }]  sourceState: verified
```

Steps: (1) import the guide's original full-size image (the Cloudinary URL without the `w`/`h`/`fit` crop parameters; the site image proxy only returns a 1920×822 crop) as `kind: photo`, HTTPS origin, credit "Spitakimou website area-guide image", rights note recording that the owner supplied it for this post. (2) Save the draft once without `attribution` to get its UUID, then save revision 1 again with `taggedDestination(url, id)` from `growth-attribution.ts` as `attribution` and its `taggedUrl` on its own line of the caption (Instagram drops that line automatically). The UUID cannot be chosen in advance. (3) Render. Saving the second time marks the draft `needs-review`; the owner clears that in the studio. Do not refresh `checkedAt` to bypass the review.

Caption (about 300 characters, owner-supplied Greek text): line 1 area, district and what makes it distinctive; line 2 one or two reasons from the guide; "Διαβάστε τον οδηγό περιοχής."; the tracking link on Facebook; closing line of 3–5 tags such as `#Ακρόπολη #Λευκωσία #ΑκίνηταΚύπρος #ΟδηγόςΠεριοχής`. Facts come only from the guide text; the pages sit behind Cloudflare, so ask the owner for the text instead of automating a browser.

## Approval, scheduling and publishing · 18 November 2026

The owner opens a saved draft, saves a publishing plan in **Europe/Nicosia**, then opens **Review final version**. The review shows every final PNG in slide order, byte SHA-256 hashes, exact caption, verified account IDs, source checks and rights evidence. The owner records the rights basis for all original images, the logo and fonts and confirms the exact version. Approval alone makes no provider request. Resume new submissions if paused, then submit the approved version. Status is separate for each destination.

Instagram receives the approved caption without the tracking link (`platformCaption`: only the line equal to `attribution.taggedUrl` is removed; cited source links stay), because Instagram caption links are not clickable; Facebook receives it unchanged. The review shows the exact text per destination, and scheduled/published matching compares against that text. An approval digest includes the entire draft input/revision, render ID, ordered PNG byte hashes, unchanged original asset metadata/checksums, destination bindings and schedule. Caption, slide order, original media/provenance, sources, time, accounts, revision or render changes invalidate it. Missing/stale sources and a time less than five minutes away block approval and submission. News sources expire after 72 hours, other non-listing sources after 30 days (website listings do not expire; see above); the source check must also be fresh at publication. Illustrative content/media never publishes. Rights evidence is an owner declaration, not an automatic copyright determination.

Approval exists only in the authenticated owner dashboard HTTP flow, with same-origin browser checks, an HttpOnly cookie and a single-use ten-minute nonce bound to the content ID and digest. There is no approval CLI, RPC or agent tool. The BB instance is a single-owner, full-trust environment: these controls prevent accidental generation/rendering approval and cross-site requests; they do not sandbox trusted plugins or an agent with filesystem access. **Agents must never create approval records, use browser automation to approve live content, or treat a build request/sample draft as permission to publish.** Ask the owner to approve the concrete review in the dashboard. A new time/version requires fresh owner approval.

### Agent operations

```sh
bb spitakimou-assistant publishing review UUID --json
bb spitakimou-assistant publishing plan --input-json '{"id":"UUID","revision":1,"localTime":"2026-11-19T18:00","destinations":[{"platform":"instagram","accountId":"spitakimou.cy"},{"platform":"facebook","accountId":"100968922499497"}]}' --json
# Only after explicit owner approval of this digest in the dashboard:
bb spitakimou-assistant publishing submit UUID EXACT_64_CHARACTER_VERSION --json
bb spitakimou-assistant publishing reconcile --json
```

UUID and version above are placeholders; get current values from `content get` and `publishing review`. Narrow RPCs mirror review/plan/submit/reconcile and expose pause/local cancellation for the owner controls. They never accept arbitrary provider payloads, file paths or destination IDs. The server rechecks the digest, freshness, pause and live brand bindings before the write. Existing generation/render commands cannot grant approval. Never call the underlying non-idempotent Metricool MCP write directly.

### Authorization and account bindings

Live discovery on 18 November exposed `createScheduledPost`, `getScheduledPosts`, brand/analytics reads and review/update tools. No delete/cancel tool is exposed. The application only enables the narrow creation operation through approved jobs; no generic write tool is registered. Verified brand: `8183987`, label `spitakimou.cy`; Instagram `spitakimou.cy`, Facebook Page `100968922499497`. Both original read and publishing authorizations are checked against these bindings before scheduling.

**Connect publishing** starts separate PKCE/browser-bound OAuth requesting `mcp:read mcp:write`. The existing `metricool-oauth.json` read connection is retained. Publishing tokens/client/refresh state live only in ignored `private/metricool-publishing-oauth.json`; inventory/status files are private runtime reports. OAuth consent must be completed by the owner. Do not print authorization files, callback queries or tokens. Advertised tools do not prove write consent; a scheduling attempt remains blocked until write scope is recorded.

### Approved media delivery

Local runtime files remain the originals. Metricool's MCP requires publicly fetchable direct image URLs, so private BB previews are unsuitable. `publishing-media.ts` uses only the dedicated bucket the owner explicitly connects in **Setup & connections → Approved artwork storage**. Create a private bucket in Tigris first, then enter its name, endpoint and newly scoped key pair in the setup form, confirm that the bucket/key are dedicated, save and click **Check bucket access**. The page configures an existing bucket; it does not create buckets or modify policies. Native Installed plugin settings expose the same fields. Endpoint choices are `https://t3.storage.dev` and `https://fly.storage.tigris.dev`, region `auto`; object prefix is fixed to `spitakimou-content-approved/`.

Both key ID and secret are BB `secret: true` settings: BB stores them in protected plugin secret storage outside the project runtime, excludes them from ordinary settings responses, and this plugin never returns their saved values to the frontend, CLI, status RPCs or chat. Password fields are cleared after saving; blank fields preserve the current pair only for the same bucket/endpoint. A new bucket or endpoint requires explicit entry of both credentials. These are full-trust local BB/plugin credentials, not a sandbox against processes with access to BB’s secret files.

No `.env` or legacy `private/publishing-media.json` discovery/import exists. The previously copied website development credentials were removed at the owner’s request and must never be read, reused or reimported. The website development bucket is rejected. Agents must not search other checkouts for credentials. New secrets must be entered by the owner through the protected UI, never chat.

The access check is a read-only `HeadBucket`: grant bucket metadata access for it, and restrict object read/write permissions to the dedicated bucket/prefix. A passing check does not prove upload rights or private signed delivery; those are verified for approved artwork at submission. Changing any bucket/endpoint/key setting invalidates the stored connection check and blocks new delivery until a fresh check succeeds. Provider errors are replaced with static credential-free messages. **Disconnect storage** removes both saved credentials and disables delivery; it does not delete artwork or cancel existing Metricool schedules. Saved metadata, presence booleans and checked status survive reload without returning secrets.

Only owner-approved rendered PNGs are copied to `spitakimou-content-approved/<content UUID>/<approval digest>/<slide>-<sha256>.png`. Uploads explicitly use private ACLs, never change the bucket policy and never expose drafts, originals or arbitrary paths. Before sending anything to Metricool, the server checks that unsigned access is denied and fetches each seven-day, object-scoped, read-only presigned URL without credentials, comparing every byte hash with the approval. A public bucket policy that overrides privacy blocks submission; configure a private prefix/bucket policy before retrying. No live upload has been used to test the implementation.

Scheduling is limited to **21 days ahead** (`SCHEDULE_HORIZON_DAYS` in `publishing-schema.ts`; raised from six days on 21 Nov 2026 by owner authorisation). The basis is evidence that Metricool copies the media when it creates the post: the provider receipts for the 20 Nov reference post (draft cb8bcaeb) list `static.metricool.com/planner/…` URLs for all five images, returned at creation about nine hours before publication. Signed links therefore only need to be valid at submission; the seven-day link is still the submission-time check. If a future receipt does not show copied media, return to six days. URL regeneration is safe only before a provider request; after any request may have been accepted, never replace the payload or resubmit to repair a URL. Uploaded artwork is retained; there is no automatic bucket cleanup. Expiry stops the signed link, not object storage. Retain assets and journal through reconciliation/recovery; any later cleanup must target only this prefix and confirmed terminal jobs.

Supported formats are the existing one-to-eight image feed slides: Instagram POST (carousel for several images) and Facebook POST (ordered multi-photo post). PNGs must be at most 8 MB; Instagram uses the conservative 4:5 to 1.91:1 range, width at most 1440, caption at most 2,200 characters and five hashtags. Facebook requires a caption. Stories, Reels/video, boosts, tags/collaborators, first comments and paid services are not added.

### Durable jobs, reconciliation and recovery

`content/publishing/jobs.sqlite` uses SQLite WAL, FULL synchronous commits and short immediate transactions. It stores plans, exact approvals, immutable payload snapshots, per-platform jobs, attempt IDs, signed delivery references, raw provider receipts/IDs, pause state and reconciler health. Treat the journal as sensitive runtime data. Unique draft/revision/platform jobs plus cross-revision guards prevent duplicates. Persisted attempt claims fence expired workers before writing. Multiple clicks/processes may share a job; they cannot create a second request for it.

States shown in the dashboard:

- **Approved locally**: the owner approved the digest; no confirmed provider schedule.
- **Submission in progress**: a durable claim exists. The attempt timestamp is committed before the provider call.
- **Scheduled · confirmed by Metricool**: a subsequent queue read matches the saved media order/URLs, caption, single destination, auto-publish setting and Cyprus time and returns a provider ID.
- **Published · verified**: a previously confirmed schedule has positive per-platform history evidence with exact full caption, expected time and a unique public platform URL. A scheduling response is never publication proof.
- **Failed**: preparation failed before any provider submission; fix the issue and retry safely.
- **Outcome uncertain**: the request may have been accepted, response/schema/payload cannot be confirmed, or eventual publication evidence is unavailable. Reconciliation never resends it.
- **Cancelled locally**: confirmed only before any provider attempt. Metricool scheduled cancellation is unsupported by the discovered MCP; use its provider link to cancel there. Queue disappearance alone is not a confirmed cancellation.

Reconciliation is on demand: press **Reconcile provider status** in the publishing panel. There is no periodic schedule, so an idle BB does no polling; startup recovery checks stored jobs once when the plugin loads. A submission interrupted during preparation becomes safely retryable after three minutes; a persisted provider attempt becomes uncertain and is reconciled without resending. A fenced old preparation worker cannot submit later. The publishing pause blocks new submissions; in-flight requests and posts already scheduled in Metricool are unaffected. Reconciliation continues while paused. Existing business automation scripts/schedules are not changed.

After a crash/reload, run `publishing review` and `publishing reconcile`; check plugin schedule lastStatus/lastError and dashboard last reconciliation. Never delete the journal, reset provider IDs, remove uncertain attempts or recreate a draft to bypass duplicate protection. Restore the complete content directory and SQLite online backup together. `business-ops/backup.py` now snapshots the publishing WAL consistently and verifies its integrity. Never copy just a live database without its WAL, or replace a journal under running BB. Stop submissions before recovery and reconcile provider state before resuming.

**Provider limits:** `getScheduledPosts` only lists not-yet-published posts; Meta analytics coverage remains incomplete. Absence never proves publication, failure or cancellation. Unrecognized queue shapes or Metricool-rehosted media URLs currently remain uncertain rather than guessing a match. Confirm/adapt a returned schema from a real approved pilot without resending. Cancellation via MCP is unavailable. The actual Metricool saved payload and eventual publication remain unverified until an explicitly approved pilot runs. The new dedicated bucket is not yet connected. Actual upload/private ACL behavior is first exercised only for approved artwork.

Primary references: [Metricool MCP scheduling](https://help.metricool.com/schedule-and-edit-posts-through-an-llm-with-metricools-mcp-p8y4b), [public media requirements](https://help.metricool.com/how-to-add-images-and-videos-to-your-posts-in-metricool-b26gi), [Instagram requirements](https://help.metricool.com/schedule-and-post-on-instagram-6b6q5), [supported OAuth scopes](https://ai.metricool.com/.well-known/oauth-authorization-server), [Tigris presigned URLs](https://www.tigrisdata.com/features/).


## Weekly generation and results

Content → Weekly plan shows batch progress, rationale, proposed timing, source gaps and the review/publishing queue. Content → Results shows live per-post observations, missed snapshot ages, metric definitions, freshness, read failures, campaign sessions and a sample-aware weekly review. Pause/configuration controls affect only the new generation automation. The exact-version approval and publishing boundaries above still apply. Read [GENERATION.md](GENERATION.md) before operating or recovering this workflow.
