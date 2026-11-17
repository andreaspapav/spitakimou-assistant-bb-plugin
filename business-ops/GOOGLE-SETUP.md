# Direct Google connection

Verified on 17 November 2026. The owner completed consent and granted the two requested read-only scopes. Search Console and Analytics API reads and an explicit Google access-token refresh succeeded.

## Selected properties

- Search Console: `sc-domain:spitakimou.com.cy`, owner access, covers both languages and www/non-www.
- Analytics: `properties/360994249`, display name Spitakimu Remix Production, timezone Asia/Nicosia.
- Selection evidence: a 90-day hostname report returned current-site traffic only for this GA property; the two other accessible properties returned no rows. The stream's configured URL still names the older spitakimu.com domain; this was not used as evidence of current tracking. No account settings were changed.
- Reporting hostnames: www.spitakimou.com.cy and spitakimou.com.cy.
- Discovery evidence: `reports/google-properties.json` and `reports/google-hostname-verification.json`.
- Initial report: `reports/seo-initial-baseline.md`. Latest report: `reports/seo-weekly-latest.md`.

## Private credentials

Client configuration is in `.env.google`; tokens are in `private/google-token.json`, mode 0600 inside a mode-0700 directory. These files are excluded from version control. Never print their values or read them into an agent transcript. Only the Google transport and authorization helper should consume them. Reports contain account metrics but no OAuth credentials. Dependencies are isolated in `.venv/` and pinned in `requirements-google.lock.txt`.

Scopes:

- https://www.googleapis.com/auth/webmasters.readonly
- https://www.googleapis.com/auth/analytics.readonly

## Reporting and schedule

`auto_--ltqcb56i0`: Mondays at 10:15 Europe/Nicosia. Runs the stored `google_weekly.sh` launcher, which invokes the live workspace implementation with the virtual environment. It reads fixed Google API endpoints, compares two 28-day periods with a three-day reporting buffer, saves JSON/Markdown snapshots, and sends a mobile summary opening BB; the Spitakimou dashboard holds the full report. It includes Search Console totals, daily observations, top queries/pages, country/device segments and GA acquisition/events. It checks the configured key events, without changing them.

Failures remain failures, with a separate `google-status.json`; they never overwrite a successful report with zero values. Scheduled Google failures trigger an owner alert. Mobile acceptance is reported separately from user receipt. This is a deterministic metrics report with rule-based page candidates, not an unattended reasoning agent. The BB server and this workspace must remain available.

Manual commands:

```sh
business-ops/.venv/bin/python business-ops/google_reports.py discover --root business-ops
business-ops/.venv/bin/python business-ops/google_reports.py baseline --root business-ops
bb automation run auto_--ltqcb56i0 --project proj_personal --json
bb automation runs auto_--ltqcb56i0 --project proj_personal --limit 3 --json
```

The baseline command saves reports without sending a push. Weekly sends a deduplicated owner notification. Up to 90 reporting dates are retained. Editing the launcher requires updating BB's stored copy; the Python implementation is loaded from the live workspace.

## OAuth lifetime and reauthorization

The owner confirmed Audience publishing status is In production. A new authorization was saved after publishing; an explicit access-token refresh and real report reads from both selected properties succeeded. See `reports/google-production-verification.json` for timestamps and non-secret evidence. This removes the known Testing-only seven-day authorization limitation. Normal Google revocation, inactivity and account-policy limits can still apply; scheduled access failures alert the owner.

The temporary authorization terminal `term_s94eu9uc5u` is stopped and port 8765 was unexposed after real property access was verified. The helper does not need to run for data reads. Retain this exact redirect URI in the Web OAuth client:

`https://papas--8765.getbb.app/oauth/google/callback`

For reauthorization, start the helper in a persistent BB terminal, then expose port 8765 through BB Connect:

```sh
business-ops/.venv/bin/python business-ops/google_oauth.py --root business-ops --origin https://papas--8765.getbb.app --port 8765
bb connect expose 8765
```

The secure client configuration already exists; do not request it again unless Google requires replacement. Use the returned share URL for the owner to sign in. Close that terminal and unexpose only port 8765 after access is reverified. Do not disable the owner's normal BB remote access.

## Validation

28 unit tests passed across OAuth security, discovery, date ranges, hostname filtering, missing/zero data semantics and existing monitors. The owner completed a real Google OAuth round trip after the BB Connect Origin handling and accounts.google.com form-action CSP issues were corrected. Real Search Console and GA reports were fetched, all 28 daily Search Console observations were present in both comparison periods, and an explicit access-token refresh succeeded. See automation run history for live scheduled-launcher verification.

References:

- https://developers.google.com/identity/protocols/oauth2/web-server
- https://developers.google.com/identity/protocols/oauth2#expiration
- https://developers.google.com/webmaster-tools/v1/searchanalytics/query
- https://developers.google.com/analytics/devguides/reporting/data/v1/rest/v1beta/properties/runReport

## Production reauthorization completed

The owner published the OAuth app and signed in again. Fresh consent was saved at 2026-11-17T20:51:56.479405+00:00. A subsequent explicit token refresh and real Search Console/Analytics report reads succeeded. Terminal `term_f9n4nygrhj` is closed and port 8765 was unexposed. The weekly Google report remains enabled for Mondays at 10:15 Europe/Nicosia. The client configuration and redirect URI remain available for future reauthorization; no new credentials are required.

The runtime was migrated to `/home/andreas/.bb/thread-storage/spitakimou-assistant/business-ops` for archive safety. Run manual commands from its parent or use absolute paths. All four BB scripts use that root. Dashboard: `/plugins/spitakimou-assistant/dashboard`.
