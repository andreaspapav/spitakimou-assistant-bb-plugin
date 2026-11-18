# Content drafts: operation and recovery

Open `/plugins/spitakimou-assistant/dashboard/content`. Gallery cards open stable `/content/<UUID>` detail paths. There are six template families, editable slides in array order, captions, objectives, languages, intended accounts, provenance, source status and finished PNG previews. Saved input is retained even when rendering fails. Save & regenerate saves changes before rendering; failures retain the previous preview and mark it outdated. Refresh/reload reads persisted drafts, not browser storage.

This deliverable creates drafts only. No approve/schedule/publish controls, Metricool writes, OAuth changes or generation schedules are implemented. Existing connection transports, reminders and report jobs remain separate. Intended accounts are draft metadata, not a publishing destination binding.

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

Sources have URL, optional ID, label, publication date where applicable, note and `checkedAt`. `verified` needs a checked source; verified news needs a publication date. Edits to verified input become `needs-review` until sources are explicitly checked again. The dashboard's record-check action timestamps the user's declared check; it does not fetch or fact-check a page. Never click it without doing the check. Source age is surfaced at 24 hours for listings, 72 hours for news and 30 days for other content. `needs-source`, `illustrative` and `needs-review` drafts remain editable/renderable but receive a visible review stamp. These are quality labels, not approval enforcement.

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
