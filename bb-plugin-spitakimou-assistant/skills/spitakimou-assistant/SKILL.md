---
name: spitakimou-assistant
description: Read Spitakimou's business dashboard, report history, website checks and connection status. Use when the owner asks about their assistant or its reports.
---

The private dashboard is at `/plugins/spitakimou-assistant/dashboard` in BB.
The assistant's durable data directory is `/home/andreas/workspace/spitakimou-assistant/business-ops`.
Do not use the old setup chat's disposable personal workspace.

- `bb spitakimou-assistant status --json` reads metrics, report dates, website observations, pending connections and current schedules.
- `bb spitakimou-assistant report YYYY-MM-DD` reads a saved weekly report by its period end date.
- Reports automatically appear in the dashboard Reports inbox. Read receipts are stored in plugin KV.
- Mobile pushes open BB itself; the home shortcut and Spitakimou sidebar entry lead to the dashboard. The current push API cannot target a plugin route.

Google access is read-only. Never print `.env.google` or private authorization files; only the Google transport should consume those. The dashboard reads only allowlisted report/config files and never serves arbitrary filesystem paths.

SEO investigation is deferred while the owner completes setup. Zoho Mail now has a dashboard OAuth flow and a read-only native tool, and was verified connected on 2026-11-17 with one EU mailbox; recheck `zoho-status.json` or the live CLI for current status. Facebook/Instagram still await Metricool authorization in BB. Do not report unknown post history as an overdue post, infer paying agencies from the owner's 15 recruited agencies, or send customer emails/publish social content without agreed instructions. The dashboard is a coordinator surface, not evidence that those pending workflows are connected.

The four BB automation IDs and live state are visible through the status command. Schedules are scripts with no model cost. BB and the machine must stay running. Website checks are samples of HTTP/HTML, not full browser journeys. Editing monitor.py requires refreshing the three stored copies with `bb automation update`; Google uses a stored shell launcher that loads the live Python source.

Zoho Mail: use `bb spitakimou-assistant zoho check --json` for the live verification status and `zoho tools --json` for the selected tool schemas. The native `spitakimou_mail_read` tool supports status, schemas and selected read calls, with mutations blocked. The dashboard’s Connect Zoho Mail link starts an MCP OAuth/PKCE flow; callback requires matching state and browser cookie. OAuth credentials stay in the private `zoho-oauth.json` file. A saved URL is not proof of mailbox access: green requires an actual accounts read. After changing the URL, the credential watcher updates the state. Do not use the older Python discovery helper for OAuth-backed calls; the plugin’s MCP SDK transport maintains tokens.

Zoho callback diagnostics: reports/zoho-callback-status.json contains only stage/reason and presence booleans. Never print callback query values, browser nonce or private state. The Connect link must use publicOrigin (HTTPS), matching the callback origin; relative links can lose the browser cookie when starting on another BB address.

Migration and recovery: source repository `/home/andreas/workspace/spitakimou-assistant`, private GitHub remote `papas-coder/spitakimou-assistant`. Root RECOVERY.md documents `business-ops/backup.py create|verify|restore`, GPG encryption and manual retention. Backup archives, reports, config and credentials are excluded from Git. Keep the recovery passphrase independently; never print it. Off-machine encrypted runtime backup is unfinished. Preserve plugin ID/settings/KV by installing the new local path without uninstalling.

Content drafts (first deliverable, 18 November 2026): open `/plugins/spitakimou-assistant/dashboard/content`. Six families (`listing`, `tutorial`, `feature`, `article`, `news`, `faq`) share the versioned brand kit in `content/BRAND.md` and rendering code in `content-render.ts`. Read `CONTENT.md` before generating. `bb spitakimou-assistant content list|get UUID` reads drafts; `content save --input-json '{"input":...,"id":...,"revision":...}'` saves exact structured input; `content render UUID --revision N` regenerates with an edit-conflict check. Alternatively use the documented file-based `content-cli.ts` project command with `SPITAKIMOU_ROOT` set to the durable business-ops directory. Import original local PNG/JPEG/WebP files with provenance through its `asset` command; never fabricate or enhance property photos. Actual drafts/media live in ignored `business-ops/content`, never Git. Keep source checks and publication dates: render time does not refresh them. Edits to checked content need source review; missing/illustrative/stale states must stay visible. These are private drafts only: no publishing, scheduling, approval enforcement, recurring generation or performance analysis is wired to these commands. Do not call Metricool writes or enable automations for this deliverable.
