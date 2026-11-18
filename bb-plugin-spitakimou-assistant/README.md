# Spitakimou Assistant

A private BB dashboard for SEO reports, website checks, alerts and integration setup.

Open `/plugins/spitakimou-assistant/dashboard`. Reports and read receipts survive archiving the setup chat. A BB home-screen shortcut gives access after a mobile notification opens BB. The current notification API cannot deep-link to a plugin route.

The default data directory is the durable sibling `business-ops` directory. The backend projects metrics and status from fixed report paths. The Google dashboard projection does not read Google OAuth credentials. The Zoho server transport consumes its private credentials internally and never serves them to the dashboard. Report IDs are dates, with traversal and symlinks rejected.

Google reports appear automatically each Monday. The dashboard polls while open; Refresh view reloads saved data without spending Google quota. Schedule state is read from BB on each refresh. `Setup & connections` shows verified Google/Zoho access and the pending Metricool connection. The persistent assistant root contains PLAN.md and RECOVERY.md for remaining work and recovery.

Validation: `node --experimental-strip-types --test data.test.ts zoho.test.ts`, `node_modules/.bin/tsc --noEmit`, `bb plugin build` and live plugin CLI/RPC/browser checks. No external services were purchased and no customer messages or social posts were sent.

## Operating location and recovery

Source: `/home/andreas/workspace/spitakimou-assistant`; runtime: its sibling `business-ops/`. Private source remote: https://github.com/papas-coder/spitakimou-assistant. See the root RECOVERY.md for GPG backup/restore commands, dependency rebuilds, stored-script refresh and retention. Local backups are excluded from Git; off-machine runtime backup remains unfinished.

## Content studio

The **Content** tab at `/plugins/spitakimou-assistant/dashboard/content` holds private social drafts. Six versioned template families render reproducible 1080×1350 images with embedded Greek/English fonts, unchanged photographs, actual screenshots and source references. Gallery → edit → Save & regenerate → reload preserves both exact inputs and finished previews. Source-review and render failures remain visible; stale previews survive failed rendering.

Read [CONTENT.md](CONTENT.md) for the agent command, structured schema, asset import, persistence, source checks and deployment. Read [content/BRAND.md](content/BRAND.md) for the visual system, caption voice and asset licences. Runtime drafts/media are ignored under `business-ops/content/`. Approval, scheduling, publishing and recurring generation are later deliverables.

Current verification command: `node --experimental-strip-types --test *.test.ts`; then `node_modules/.bin/tsc --noEmit` and `bb plugin build .`. Chrome must exist locally for render tests. The renderer uses pinned `puppeteer-core` and downloads no browser.
