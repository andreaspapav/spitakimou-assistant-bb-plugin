# Monthly property price report

One bilingual Discover article a month of median **asking** prices and rents on Spitakimou, written for
journalists to cite and link to. Accuracy and a clear methodology come before volume. First edition:
December 2026 (data of 21 December 2026).

Everything here runs from two CSV exports the owner makes. Agents never connect to the website database,
never read the website's `.env` and never change website code. Nothing is published, sent or scheduled
without the owner's review: the owner runs the insert SQL, sends the emails and approves social posts.

## Files

| What | Where | In Git |
|---|---|---|
| Export queries (read-only) | `market-report/export-active-listings.sql`, `market-report/export-sold-rented.sql` | yes |
| Analysis, article tables and insert SQL builder | `business-ops/market_report.py`, tests `business-ops/test_market_report.py` | yes |
| Monthly data and outputs | `business-ops/market-data/<YYYY-MM>*` | no (ignored runtime data) |

Per month in `market-data/`: `<M>.csv` and `<M>-sold-rented.csv` (owner exports, kept: trends come from
comparing them), `<M>-results.json` and `<M>-tables.md` (analysis), `<M>-article.json`,
`<M>-article.en.html`, `<M>-article.el.html` (written by the agent), `<M>-preview.en/el.html` and
`<M>-insert.sql` (generated), `<M>-press.md` (press drafts and contact list).

## Steps

1. **Owner exports.** From the repository root, against the website database:

   ```sh
   export PGOPTIONS='-c default_transaction_read_only=on'
   psql "<connection>" -X -q --csv -f bb-plugin-spitakimou-assistant/market-report/export-active-listings.sql -o business-ops/market-data/<M>.csv
   psql "<connection>" -X -q --csv -f bb-plugin-spitakimou-assistant/market-report/export-sold-rented.sql -o business-ops/market-data/<M>-sold-rented.csv
   ```

   The first file is the whole live stock (`status = 'active' AND sold = false`, as the public site shows),
   not only that month's new listings. The second is every listing ever marked sold or let; the analysis
   filters it by date. No personal data or agency contact details; agencies appear only as an MD5 hash.

2. **Analyse.** `python3 -I business-ops/market_report.py <M>` writes `<M>-results.json` and
   `<M>-tables.md`. Read the tables and the exclusion counts before writing anything. Check for new data
   problems (a new bulk import, a new agency dominating a group, new property types, odd prices); profile
   the CSV if anything moved sharply from last month.

3. **Write the article.** Copy last month's `-article.json` and `.en/.el.html` and update them. Prose
   uses `{{table:NAME}}` markers (`sale-types`, `sale-flats`, `sale-houses`, `rent-flats`, `rent-houses`,
   `excluded`); tables are generated from the results so their figures are never retyped. Rules:
   - three headline findings in `points`/`pointsGR`, the same three in the body;
   - every figure in the prose carries its listing count; recheck each against `-results.json`;
   - always "asking price/rent" (ζητούμενη τιμή/ενοίκιο), never market, sale or transaction prices;
   - describe what the numbers show; never explain why (no "because of foreign demand");
   - prices in English format in both languages: `€1,250`, never `1.250 €` (the builder refuses);
   - a Methodology section: source and time, listing and agency counts, the exclusions table, how
     medians and €/m² are calculated, what is not included this month and why, limits, how to cite;
   - from the second edition, compare with last month only where both months publish the figure, and
     say when the set of agencies changed.

4. **Build.** `python3 -I business-ops/market_report.py <M> --article` writes `<M>-insert.sql` (one
   transaction, dollar-quoted, no app imports or database access needed) and the two preview files.
   The article ID is derived from the slug, so a rerun of the SQL fails without changing anything.
   Test it on a throwaway local PostgreSQL with an `Article` table matching `prisma/schema.prisma` (see
   the December 2026 run in PLAN.md) and view the previews at phone and desktop widths.

5. **Distribution drafts** (none sent or scheduled):
   - `<M>-press.md`: English and Greek email (subject, three numbers with counts, `[REPORT LINK]`),
     and the journalist list, each contact with the outlet page it came from. Only list names and emails
     the outlet itself prints; never guess an address. Recheck bylines each quarter.
   - Two `news` carousels (EN and EL) through the content studio, following the `spitakimou-content`
     skill: hook slide with three stats, flats for sale by district, €/m², rents, methodology. Source is
     the report URL, `sourceState: needs-review` until the article is live; then the owner checks the
     live page and records the check. Never approve or schedule.

6. **Owner review and publishing.** The owner reviews the previews, runs `<M>-insert.sql`, checks the live
   pages, sends the emails and approves social posts in the dashboard.

## Publication rules (in `market_report.py`)

| Rule | Value |
|---|---|
| Minimum listings behind any published figure | 10 (withheld figures show "—") |
| Scope | Cyprus districts only (Nicosia, Limassol, Larnaca, Paphos, Famagusta); other or missing locations removed |
| Data errors removed | no price or zero; sale below €5,000; monthly rent below €100 or above €100,000 |
| Duplicates | identical type, district, area, price, size and bedrooms from two agencies count once; identical rows from one agency stay (units in one development) |
| €/m² | median of each listing's price ÷ internal area; areas under 10 m² or over 10,000 m² left out of €/m² only |
| Types published | flats, houses, offices, shops; land only once plot size is exported; "other", storage, businesses and residential buildings not published |
| Area rent ranking | flats to rent by area, areas with 10+ listings from 2+ agencies and no agency over 75%; held below 10 such areas, one list below 20, top and bottom 10 from 20 |

## Owner decisions, December 2026

- Category slug `property-prices`; byline Spitakimou (the site's article schema names the organization).
- One agency supplied 59% of live listings and about 92% of rentals. Sale figures are published in full;
  rent only by district, with the agency count shown; commercial rents (one agency) and the area ranking
  are held until more agencies list rentals.
- Sold/let data stays out of the monthly report. Every record so far comes from the feed sync, which
  only sets `sold`/`soldDate`; whether that means "agency marked sold" or "dropped from the feed" is
  unconfirmed, records drop sharply in August–September 2026, and `created_at` is the import date (bulk
  imports on 26 Feb 2025 and 1 Oct 2026), so days listed start at import. Revisit for the yearly review.
- Land omitted until `plot_size_m2` is exported (added to the query for January 2027).

## Yearly review

Each January, a "year in listings" article from the sold/let export and the twelve monthly snapshots: new
listings per month, listings marked sold or let (once the sync's meaning is confirmed), and time on
Spitakimou before that. Year-on-year asking-price change needs twelve monthly snapshots, so it starts with
December 2027. Past asking prices cannot be rebuilt from the database because edits overwrite
`Listing.price`.

## Website follow-ups (website repository, not this one)

- `discover-category.ts`: add a `property-prices` intro and icon; `locales/el/discover.json`: add
  "Property prices" → "Τιμές ακινήτων". Without them the Greek category label shows in English with the
  generic intro.
- The category page is `noindex` and absent from the sitemap below `MIN_INDEXED_ARTICLES` (3), so
  `/discover/property-prices` is indexed only from the third report unless that rule gets an exception.
  The individual articles are in the sitemap.

## Becoming a scheduled job

Steps 2 and 4 are deterministic and can be scheduled once the exports arrive automatically. Getting the
exports there needs a read-only database role or an export endpoint that the owner sets up and supplies
explicitly. Agents must not discover credentials. Step 3 (writing) and step 5 need an agent run with
owner review. Like content generation, a scheduled run may only prepare drafts: it never runs the insert
SQL, sends email or approves posts.
