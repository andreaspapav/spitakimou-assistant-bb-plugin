# Ranking tracker: build plan

The assistant should show, for every property search people make for a Cyprus area, whether Spitakimou ranks first on Google, which competitor does if we don't, and what would change that. This plan describes the tracker that answers those three questions. It replaces the third-party SEO subscription, whose data for Greek Cyprus property searches was too sparse to act on, and it runs without a paid data service.

## Goal and measure

The goal is to rank first on Google for every property search for a Cyprus area. The tracker measures it as **share of demand won**: the Search Console impressions of the searches where Spitakimou's average position is 1, divided by the impressions of every tracked search. The same figure is reported for top 3 and top 10, and broken down by city, property type, sale or rent, and language.

Weighting by impressions matters because most of the 538 areas get almost no searches. Winning "διαμερίσματα για ενοικίαση Λάρνακα" counts for more than winning a village with ten searches a year. Impressions only count searches where a Spitakimou page appeared, so a search where we are absent from every results page carries no weight; the manual check below and the "not ranking" list cover those.

## Competitors

| Name | Domain to match |
| --- | --- |
| Bazaraki | bazaraki.com |
| Spitogatos | spitogatos.com.cy |
| Index.cy | index.cy |
| BuySell | buysellcyprus.com |
| Home.cy | home.cy |

The domains need confirming against the first manual check. Every other domain in a captured results page is stored as well and labelled "other", so a new competitor or a strong agency site appears in the data without a code change.

## Data sources

**Search Console** supplies our position, impressions and clicks for every search that showed a Spitakimou page, through the read-only login the weekly report already uses. It covers the whole search list each week at no cost, and its positions come from real searches.

**URL Inspection** tells, for a target page that does not rank, whether Google has indexed it. It uses the same login.

**The owner's monthly manual check** supplies the competitor view: the top 10 results for about 40 searches, captured from the owner's own Google searches in Cyprus. Search Console reports only Spitakimou's results, so this check is the only source for who ranks first when we don't. Automated Google searches were ruled out because Google answers them with CAPTCHAs within a few dozen queries and can flag the machine's IP, and a paid results API was ruled out as unnecessary at this scale. If the manual view proves too narrow, a paid API such as DataForSEO ($0.0006 per results page in its standard queue) can fill a specific gap later without changing the storage.

## Search list

Each tracked search records its text, language, sale or rent, property type, city, area, and the Spitakimou page that should rank for it. That page is the search page `/{lang}/{saleType}/{propType}/{city}/{area}`, and recording it lets the tracker tell "we rank with the wrong page" apart from "we don't rank".

Searches come from two sources:

- **Searches observed in Search Console.** Queries that name an area or city and a property type are matched to their search page. Matching handles Greek with and without accents and the common wordings ("προς ενοικίαση", "για ενοικίαση", "ενοικιάζονται", "apartments", "flats").
- **Templates over the site's areas.** The area list (slug, English and Greek names, city) is exported once from `app/utils/providers/autocomplete-data.ts` in the website repository (`/home/andreas/workspace/spitakimu-epic`) into a JSON file in this repository and refreshed when areas change. Templates such as "διαμερίσματα για ενοικίαση {area}" and "houses for sale {area}" list the searches we should rank for, so a search that never appears in Search Console shows up as "not ranking" rather than staying invisible.

## Monthly manual check

The dashboard lists about 40 searches for the month, chosen from Search Console data: the highest-impression searches where Spitakimou is not first, the searches whose position dropped most since the last check, and a few that Spitakimou wins, as a control. Each row has an "Open in Google" link with the search and language set.

The owner opens each link in a private window, so the results are not shaped by their Google account or history, and clicks a bookmarklet. The bookmarklet reads the organic results on the page (position, URL, title) and sends them to the plugin. Google's page sets a content security policy that may block a direct request to the plugin, so phase 1 tests two delivery routes: opening the plugin's capture page with the results in the URL fragment, and copying the results to the clipboard for pasting into the dashboard. A search takes about 15–20 seconds, so a monthly check takes 10–15 minutes.

The capture records the search, the date and the language, and marks results that were ads, a map pack or an AI Overview so they are not counted as organic positions. When Google changes its results page, the bookmarklet fails to find results and says so; the capture is never saved half-read.

## Storage

A SQLite database under `business-ops/` holds the data, following the publishing journal's pattern. It stores:

- the searches, with their source, area, property type and target page;
- weekly Search Console figures per search;
- each manual capture: search, date, and the ranked results with domain, URL, title and result type;
- the actions described below, with their target searches, baseline positions and review dates.

## Diagnosing a lost search

For each captured search where a competitor ranks first, the tracker fetches the winning page and our target page and compares their title, H1, number of listings, amount of text, structured data and hreflang links. It then sorts the loss into one of four causes:

- **Wrong page.** Search Console or the capture shows Google ranking a different Spitakimou page than the target, such as the Greek page for an English search or an area guide in place of the search page.
- **Not ranking.** The target page is absent from the results; URL Inspection shows whether Google has indexed it.
- **Supply gap.** The winner lists several times as many properties as our page. A title or text change will not close this gap; recruiting agencies in that area will.
- **Page quality.** Supply is comparable and we rank 2–5, so the title, snippet or content is the lever.

Competitor sites may block the fetch. When they do, the comparison falls back to the title captured from the results page.

Searches that were not captured that month get the causes Search Console alone can show: wrong page, not ranking, and a position drop.

## Actions and measurement

A monthly agent run, after the manual check, reads the scoreboard and the diagnoses and proposes a short list of actions in the plugin dashboard. Each action names the searches it targets, their positions on the day it was proposed, and a review date four weeks later. Website changes become tasks for the website repository after the owner approves them; supply gaps go to the agency pipeline as areas and property types to recruit for. On the review date the tracker reports how the target searches moved, which builds a record of the changes that work in this market.

## Alerts

The weekly Search Console run raises an alert when a high-impression search loses position 1, when its target page drops out of the top 20, or when Google starts ranking a different Spitakimou page for it. Alerts reach the phone only after the notification command that failed on 14 December 2026 is fixed.

## Build phases

1. **Search list and Search Console scoreboard.** Export the area list, match Search Console queries to search pages, generate the template searches, and show share of demand won with the lists of searches won, lost and not ranking. Done when the Limassol figures match a hand check of Search Console.
2. **Manual check.** Build the monthly list, the bookmarklet and the capture page, and test both delivery routes. Done when the owner captures ten Limassol searches and the stored results match what their browser showed.
3. **Diagnosis and actions.** Add the page comparison, the four causes and the monthly actions queue with its review dates.
4. **Alerts and schedule.** Run the Search Console update weekly and add the alerts.

Phase 1 uses Search Console data that the Googlebot block distorted until 18 December 2026, so its first figures reflect the recovery; the January re-measurement in the [SEO review](../business-ops/reports/2026-12-18-seo-review.md) gives the first clean month. A manual check in phase 2 records competitors' positions, which the block did not affect.

## Implementation (19 December 2026)

All four phases are built. Two acceptance steps need the owner: phase 2's ten captured Limassol searches, and the first monthly agent run that proposes actions. For phase 1, the stored figures for the eight Limassol searches with most impressions matched Search Console's own answers for those searches exactly; a hand check in the Search Console screen is still worth doing once.

**Files.** `business-ops/seo_tracker.py` handles the search list, the scoreboard and alerts; `business-ops/seo_check.py` handles the monthly list, captures, diagnosis and actions. Both write the private `business-ops/seo_tracker.sqlite` and the dashboard file `reports/seo-ranking-latest.json`. Full lists go to `reports/seo-ranking-latest.csv` and `reports/seo-ranking-not-ranking.csv`. The plugin side is `rankings.ts` (capture page, bookmarklet, Python runner) and `rankings-app.tsx` (the Rankings tab).

**Commands.** Run from `business-ops` with `.venv/bin/python`, or through the plugin CLI:

- `seo_tracker.py weekly --root .` syncs Search Console, raises alerts, creates the month's check list and records due action reviews. The automation "Spitakimou weekly ranking tracker" runs it through `seo_weekly.sh` on Mondays at 10:45 Cyprus time.
- `seo_tracker.py report --root .` rebuilds everything from stored data. `seo_tracker.py areas --root . --website-file …/autocomplete-data.ts` refreshes `seo-areas.json`.
- `bb spitakimou-assistant rankings status|context|report|checklist|diagnose|propose --input-json JSON`. `propose` takes `{title, detail, kind: website|supply, searches: [ids or exact texts]}`. Only the owner approves, rejects or completes actions, and only in the dashboard.

**Where the build differs from the text above:**

- Search Console's raw query and query-page rows are stored for each period, and the search list is rebuilt from them on every run. A matching improvement therefore applies to stored data without another fetch.
- Matching handles Greek case forms (Λεμεσό, Λεμεσού), Latin spelling variants (Egkomi/Engomi, Dekeleia/Dekelia), parent districts (Acropolis Strovolos) and words such as "cheap" or "furnished". A search that names a place and a property type without sale or rent (for example "σπίτια λεμεσός") is tracked with sale or rent "not stated", and either search page counts as its target. Exact spellings are tried before stemmed ones, so similar names such as Latsia (Nicosia) and Latsi (Paphos) stay apart.
- Each period stores the position of the target page itself. The "drops out of the top 20" alert uses that position, not the search's average.
- The capture page and the save route skip BB sign-in, because the owner works in a private window where they are not signed in to BB. Saving needs a secret built into the bookmarklet and stored in plugin KV; the dashboard can reset it. Through the public address (`papas.getbb.app`), BB Connect still asks for its own sign-in once in each new private window, and the capture page sends that window's cookies when saving. When no tab opens, the bookmarklet copies the capture and the owner pastes it into the dashboard. Both routes are implemented; the owner's test decides which one stays.
- Signed out, Google's Cyprus results page links each result through an opaque `google.com.cy/goto` redirect. The bookmarklet then rebuilds the address from the shortened address line under the title and marks it approximate. Positions and domains stay exact. An approximate path counts as the target page when it is consistent with it. An approximate winner is not fetched for comparison. The bookmarklet does not follow the redirects, because Google would count them as clicks. The first capture also showed Spitogatos ranking with `spitogatos.gr`, which is now in the competitor list.
- Automated page reading is mostly blocked. On 19 December our own site, Bazaraki and Spitogatos answered with challenges or 403s, and only Index.cy answered normally. The comparison falls back to the captured title, and "supply gap" is only assigned when both listing counts were read. Our site is fetched as `SpitakimouOwnerMonitor/1.0`, so one Cloudflare skip rule (also needed for the website checks) would let it be read.
- A captured loss where we rank 6–10 with comparable supply is labelled "unclear" rather than forced into one of the four causes.
- Alerts appear on the dashboard only; phone delivery waits for the notification fix. The monthly agent run is not scheduled. Run it after the owner's monthly check with `rankings context`, then `rankings propose`.

## Not covered

- Competitor positions on searches outside the monthly manual check.
- Results personalised by a searcher's history or exact location; the private window reduces this but does not remove it.
- Bing and other search engines.
- Searches that do not name a place or a property type, such as agency names and articles; the weekly Google report covers these.
