# Spitakimou Assistant

A private BB business dashboard with a report inbox, website observations, integration status and a content draft studio.

Open `/plugins/spitakimou-assistant/dashboard`. The **Content** tab adds six reusable social template families, ordered image previews, editable copy, checked sources, local asset references and regeneration. Drafts and finished PNGs persist in ignored runtime storage. See `CONTENT.md` for the project and BB commands and `content/BRAND.md` for the versioned brand kit and licensing.

Google access is read-only. Zoho exposes guarded read tools. Metricool has its existing direct OAuth/read-sync connection; history coverage is incomplete. Content tools save and render private drafts only. Sending mail, publishing/scheduling posts, content approval enforcement and recurring generation are separate future work. No subscriptions are required for the draft renderer.

Source and runtime are in the durable private `spitakimou-assistant` repository directory. Follow root `PLAN.md` and `RECOVERY.md`; never uninstall the plugin to reload a source update.
