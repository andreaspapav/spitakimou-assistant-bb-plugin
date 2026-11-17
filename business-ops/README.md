# Spitakimou business coordinator: initial setup

Last set up: 17 November 2026. Website: https://www.spitakimou.com.cy

## Purpose and agreed direction

Use BB messages, dictation, mobile push and automations to help the founder run the business while coding. The owner subsequently requested a dedicated dashboard plugin. It is installed as `spitakimou-assistant`; open `/plugins/spitakimou-assistant/dashboard` in BB.

The founder explicitly prioritised Search Console/Analytics setup above social media. Proceed with direct read-only Google access first. Metricool and Windsor.ai are optional third-party routes, not prerequisites. Direct Meta access is possible; revisit social authentication, publishing and scheduling after SEO access works. Do not make Metricool account creation a prerequisite for the coordinator.

Preserve three business responsibilities:

1. Agency acquisition: research relevant Cyprus estate agencies, remember conversations, prepare outreach and follow-ups, and help convert agencies into paying listing customers. The founder has recruited 15 agencies; their commercial status is not yet known.
2. Social media: keep Instagram and Facebook active every one or two days, create content in batches, and remind the founder after a three-day gap.
3. SEO and website health: monitor real search performance, identify technical/content improvements and prioritise useful changes. Assess how much of the paid Ahrefs subscription can be replaced using actual needs and data.

## Current status

| Capability | Status |
| --- | --- |
| Public website availability checks | Enabled at 09:00, 15:00 and 21:00 Europe/Nicosia |
| Basic SEO sample checks | Enabled Mondays at 10:00 Europe/Nicosia |
| Three-day social reminder | Prepared, paused; needs a source of fresh publication history |
| Mobile push | One iPhone registered; test received and confirmed by the owner |
| Search Console / Analytics | Connected with read-only Google scopes; correct properties verified; first 28-day comparison saved; weekly report Mondays 10:15 Cyprus time |
| Social publishing / analytics | Metricool and Windsor.ai discovered and suggested; neither connection confirmed |
| Email / agency follow-ups | Zoho Mail confirmed; official Zoho MCP connection identified, configuration/authorization pending |
| Dashboard plugin | Installed: Spitakimou sidebar entry, report inbox/history, saved metrics, website checks, alerts and setup status |

The owner confirmed https://www.instagram.com/spitakimou.cy and https://www.facebook.com/spitakimou as the accounts to manage. Their iPhone app is now paired with BB.

## Phone and mail connection steps

BB's official mobile setup is Settings → Mobile. Choose Join iOS TestFlight or Download Android APK as appropriate, then Add mobile device. In the phone app choose Connect with bb connect, scan the pairing code, and allow notifications. Confirm a device appears in `bb push-notifications list` before sending a test. Browser clients can still access BB, but the current web notification implementation needs an open client. Guide: https://getbb.app/guides/work-from-anywhere

Zoho supplies an official MCP server for Zoho Mail. Set up a custom connection with the required user-level mail tools. Start with mailbox reads and reply drafts; agree outbound follow-up rules before enabling unattended sending. An MCP URL may contain a credential: use a secure input/configuration path and never paste it into the chat transcript. No Zoho CRM subscription or mailbox migration is required merely to use the mail connection. Documentation: https://www.zoho.com/mail/help/mcp/getting-started.html and https://www.zoho.com/mail/help/mcp/configure-mcp.html

## Scheduled checks

The BB server must remain running. These are HTTP and source-HTML checks from one machine, not browser interaction tests, an independent external uptime service, or a full-site crawl. They cannot detect every broken search/filter/contact journey. If this machine or BB itself stops, these checks cannot report its own outage.

* Website: `auto_has-45hptgu` — checks the English homepage, sale and rental entry pages; retries a failed request once before reporting failure.
* SEO: `auto_qqdf6jh17je` — checks seven representative URLs for metadata/indexability problems. It saves snapshots and notifies about detected failures. It does not yet produce a reasoned weekly strategy report or measure Google rankings.
* Social: `auto_ictyrcqepoc` — paused daily check at 10:00 Cyprus time. Tests each platform separately for a gap of at least 72 hours. Requires a dated, sourced account observation from within the last 36 hours. Unknown, invalid or stale observations never become claims that no post was published. A fresh account sync must run before enabling this monitor; connecting a plugin alone does not populate its records.

Notifications now open BB itself, with a Spitakimou home-screen shortcut and sidebar entry for reports. The current push API accepts a thread ID but not a plugin route; the old setup-thread link has been removed. The script records mobile delivery only when the push command reports that the mobile channel accepted it. This is not proof the operating system displayed the banner. The same issue is suppressed for the rest of the Cyprus calendar day after accepted mobile delivery. A test notification titled "Spitakimou: phone notifications test" was sent after pairing; BB reported acceptance on web, desktop and mobile. The owner confirmed that the test arrived on the phone.

Configuration lives in `config.json`; reports are in `reports/`. Up to 90 timestamped snapshots per monitor are retained. `automations.json` records the creation results; use the CLI for authoritative current status.

BB stores a copy of each script. After editing `monitor.py`, update each automation's script explicitly; changing the source file alone does not change its scheduled copy. Config edits are read on the next run. For example, from the workspace:

```sh
bb automation update auto_has-45hptgu --project proj_personal --script-file business-ops/monitor.py
bb automation runs auto_has-45hptgu --project proj_personal --limit 5
python3 business-ops/monitor.py audit --root business-ops
python3 -m unittest discover -s business-ops -p test_monitor.py -v
```

## Google reporting now enabled

`auto_--ltqcb56i0` fetches completed-period Google reports and sends a mobile summary Mondays at 10:15 Europe/Nicosia. It uses the local virtual environment, the saved owner authorization and the live `google_reports.py` / `seo_summary.py` files via a stored shell launcher. The initial comparison has all 28 Search Console daily observations in each period. Snapshots and Markdown reports are retained for up to 90 reporting dates. A Google read/authorization failure leaves the previous report intact, writes a separate failed status and alerts the owner; missing API data is never replaced with zero. Failed mobile acceptance marks the run failed and can retry; accepted reports are deduplicated by report end date.

The weekly report contains measured trends and rule-based page candidates. It does not invoke an agent to diagnose causes or implement recommendations. Opening `reports/seo-weekly-latest.md` shows the latest saved report. The owner can ask BB to investigate specific findings.

Initial findings: Google web-search clicks 1,731 → 1,196 (-30.9%); impressions 54,427 → 55,690 (+2.3%); average position 15.54 → 19.86. GA organic sessions rose 981 → 1,224 (+24.8%), including Google organic 940 → 1,167. These are different measurements and the opposing trends require investigation. Recorded `viewing_request` events fell 28 → 11; only `purchase` is configured as a key event, so enquiry conversion reporting needs validation. No GA configuration was changed.

## Initial public baseline

The homepage, robots.txt and sitemap returned HTTP 200. The root and non-www URL led to the English www homepage in these requests. The sitemap contained 7,104 URL entries, evenly split between English and Greek. This count does not establish that the URLs are indexed, unique, or all valid.

All seven sampled pages returned HTTP 200 and passed the implemented title, description, canonical, H1, HTML-language and noindex checks. Canonical/hreflang correctness across the complete site, structured-data validity, performance, rendered interactions and listing-detail templates have not been fully audited. A raw homepage JSON-LD sample used `sameas` for the Organization social links; review it against the schema's `sameAs` property during a structured-data audit before proposing a code change.

## SEO measurement plan

Use Search Console as the source for clicks, impressions, click-through rate and average search position. Separate branded/non-branded searches, English/Greek queries, country and device where there is enough data. Compare completed periods and account for data freshness; never interpret missing or partial data as zero. Search Console position is an average over observed impressions, not a fixed-location daily rank for every keyword.

Use GA4, if present, to connect acquisition with meaningful actions such as property enquiries, agent registration and paid customer conversion where instrumented. Keep enquiry totals distinct from revenue and paid agency totals.

A weekly coordinator report should explain changes, identify specific pages/queries and propose three prioritised actions grounded in data. Live search performance is now available in `reports/google-baseline.json` and `reports/seo-weekly-latest.md`. The initial completed comparison covers 18 October–14 November versus 20 September–17 October 2026. Do not fabricate historical performance or call a small metadata sample the site's SEO score. If a technical score is introduced later, publish the checks, denominator, scope and formula separately from search performance.

BB does not supply an Ahrefs-scale backlink database, search-volume database or competitor index. Consider Ahrefs Free for owned-site audit/backlink data within its limits, or a separately priced data source if broader keyword/competitor/rank tracking is needed. Do not assume account-UI availability includes API automation rights.

Useful sources:

* https://developers.google.com/webmaster-tools/v1/searchanalytics/query
* https://developers.google.com/search/docs/monitor-debug/google-analytics-search-console
* https://ahrefs.com/free (owned-site free audit/backlink tools; stated limits at review: 5,000 crawl credits/month/project and 1,000 backlinks/keywords visible)

## Connections and cost

The owner enabled Google Search Console API (`searchconsole.googleapis.com`), Google Analytics Data API (`analyticsdata.googleapis.com`) and Google Analytics Admin API (`analyticsadmin.googleapis.com`) in their existing Google Places project. Direct OAuth authentication is prepared with `webmasters.readonly` and `analytics.readonly`. User authorization and real API reads succeeded. Search Console uses `sc-domain:spitakimou.com.cy`. GA uses `properties/360994249` (Spitakimu Remix Production), verified by traffic to `www.spitakimou.com.cy`; two other older GA properties returned no recent data. Reports filter GA to the current website hostnames. Token refresh succeeded on 17 November. The OAuth helper was stopped and its temporary share removed. The owner confirmed Audience publishing status is In production. Fresh consent, explicit token refresh and real reads from both properties succeeded after publishing; the Testing-only seven-day limitation no longer applies. See [GOOGLE-SETUP.md](GOOGLE-SETUP.md).

Metricool is a candidate for publication history and a scheduled content queue. Its documented MCP connection is available on Free, with 20 scheduled posts/month and 30 days of analytics. Verify how cross-posts count and whether the plan covers the desired pace before committing. https://help.metricool.com/mcp-limits-and-plan-requirements-h72jg

Windsor.ai is a candidate for Search Console access. Its documented free plan includes MCP and settles to one source/account after its trial, with 30-day history access. Start with Search Console if using this route; broader sources/history may need a paid plan. Direct Google API access is an alternative if the connector's limits are unsuitable. https://windsor.ai/pricing/ and https://windsor.ai/introducing-windsor-mcp/

No subscriptions were purchased or cancelled. Google Search Console and Analytics are connected read-only; email and social accounts are not connected. No social posts, emails or customer messages were sent. These connections introduce their own data processors and should use the narrowest useful access.

## Social workflow after connection

Begin with a two-week content batch using actual approved assets: property discovery tips, location guides, product walkthroughs, agency benefits and verified listings. Keep a clear audience and purpose for each post: attracting property seekers or acquiring paying agencies. Agree language and brand style with the founder. Keep evergreen ideas separately from posts that need current availability/prices.

Use actual published timestamps and the upcoming queue to explain reminders. A prepared draft is not a published post. Failed publications should remain outstanding. Before unattended publication, agree what content is approved, which accounts are in scope and how errors are reported. Agency outreach remains part of this coordinator's scope after email access is provided.

## Durable runtime and archive safety

All active scripts, reports, config, virtual environment and private credentials live at `/home/andreas/.bb/thread-storage/spitakimou-assistant/business-ops`, independently of the setup chat’s managed personal workspace. All four script automations use this root and its durable working directory. Their stored monitor copies have been refreshed. The dashboard source is the durable sibling `bb-plugin-spitakimou-assistant`; read receipts use plugin KV. Archiving the setup chat must not remove this runtime. The dashboard loads fixed report paths and never serves credential files.

## Latest account details

Zoho Mail region is EU (`mail.zoho.eu`), confirmed by the owner. Instagram is professional and linked to the Facebook Page. Both social accounts are already configured in the owner’s Metricool account; reuse it instead of asking for a new direct Meta app. Metricool still needs authorization in BB before post history, analytics or publishing can be verified. The available app connector has already been suggested; do not repeatedly suggest it or claim it is connected.

## Pending connection handoff

A secure request for `ZOHO_MAIL_MCP_URL` is waiting in exec session 78263 and targets `.env.integrations` in this durable root. The owner needs to create/select a Zoho Mail MCP server and obtain its Connect URL. Do not read/print the env file after submission. `zoho_mail.py tools --root <this-directory>` validates the EU endpoint, initializes a read-only MCP discovery session and saves a tool inventory; no mailbox reads, email drafts or outbound mail have yet been performed. Its request errors suppress credential-bearing URLs. The transport is prepared and unit-tested but live Zoho access remains unverified. Metricool needs authorization in BB using the already suggested connector; the owner has already configured its social accounts at app.metricool.com.

## Zoho OAuth connection repair

The submitted URL uses Zoho’s per-server `.zohomcp.eu` host, not the old fixed `mcp.zoho.eu` endpoint. That domain is now supported. Live MCP initialization returned a Bearer/OAuth challenge, so the plugin now provides Connect Zoho Mail and Check connection controls. The official MCP SDK performs dynamic registration, PKCE, authorization-code exchange and refresh. The callback is bound to state plus a browser cookie. Mail mutation calls are blocked. Green status requires a successful Mail accounts read; URL saved, OAuth needed, and verification failures remain distinct. Account connection is still awaiting owner consent at preparation time. The Python helper is retained for diagnostics; use the plugin transport for OAuth-backed operation.

Zoho callback correction (2026-11-17): sign-in links now use the configured public HTTPS BB origin, matching the registered callback rather than the current UI origin. Callback failures save only boolean presence flags and fixed stage/reason categories to reports/zoho-callback-status.json. Twelve plugin tests passed, including a mocked OAuth/PKCE exchange and actual MCP client mailbox-read verification. Real Zoho consent still awaits successful owner retry; no mailbox access claimed.

Zoho Mail verified (2026-11-17): saved OAuth consent is valid, discovery found 8 tools, and a real list_accounts call verified 1 EU mailbox. Fixed Zoho MCP response parsing for structuredContent.data.data.primaryAccount and allowed the actual list_mails/get_mail read-tool names. Send/reply and other mutation tools remain blocked. Thirteen plugin tests and TypeScript checks passed; installed plugin check and dashboard both report connected. Agency pipeline and monitoring rules remain to configure.
