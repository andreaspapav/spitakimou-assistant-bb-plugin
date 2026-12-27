-- Spitakimou market report: every listing marked sold or rented, full history.
-- Run read-only by the owner (see MARKET-REPORT.md for the psql command);
-- saved to business-ops/market-data/<YYYY-MM>-sold-rented.csv. The analysis
-- filters by event date, so the same export serves monthly and yearly reports.
--
-- Two sources, labelled in the "source" column:
--   status_event: a sold/rented ListingStatusEvent that was not undone. Its
--                 askingPrice and liveDays are recorded at the time of sale.
--   feed:         a feed-synced sale, which only sets Listing.sold/soldDate and
--                 leaves no event. Asking price is the listing's last price and
--                 days_listed is computed from publish/create date to soldDate.
-- These are asking prices, never sale prices. soldPrice is deliberately not
-- exported: it is optional, self-reported and unverified.
-- Listing attributes (type, area, m², bedrooms) are their current values.
-- No personal data and no agency contact details; agency_key is a hash.

SELECT
    e.id                                        AS record_id,
    'status_event'                              AS source,
    l.id                                        AS listing_id,
    md5(l."realtorId")                          AS agency_key,
    e."toStatus"::text                          AS outcome,
    l."saleType"                                AS sale_type,
    l.type                                      AS property_type,
    l.city                                      AS city,
    l.area                                      AS area,
    COALESCE(e."askingPrice", l.price)          AS asking_price_eur,
    (e."askingPrice" IS NULL)                   AS asking_price_is_current,
    l.sqft                                      AS size_m2,
    l.beds                                      AS bedrooms,
    e."liveDays"                                AS days_listed,
    false                                       AS days_listed_is_computed,
    to_char(l."createdAt" AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') AS created_at,
    to_char(e."createdAt" AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') AS outcome_at,
    to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')         AS exported_at
FROM "ListingStatusEvent" e
JOIN "Listing" l ON l.id = e."listingId"
WHERE e."toStatus" IN ('sold', 'rented')
  AND e."undoneAt" IS NULL

UNION ALL

SELECT
    l.id                                        AS record_id,
    'feed'                                      AS source,
    l.id                                        AS listing_id,
    md5(l."realtorId")                          AS agency_key,
    CASE WHEN l."saleType" = 'rent' THEN 'rented' ELSE 'sold' END AS outcome,
    l."saleType"                                AS sale_type,
    l.type                                      AS property_type,
    l.city                                      AS city,
    l.area                                      AS area,
    l.price                                     AS asking_price_eur,
    true                                        AS asking_price_is_current,
    l.sqft                                      AS size_m2,
    l.beds                                      AS bedrooms,
    GREATEST(0, (l."soldDate"::date - COALESCE(l."publishedAt", l."createdAt")::date)) AS days_listed,
    true                                        AS days_listed_is_computed,
    to_char(l."createdAt" AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') AS created_at,
    to_char(l."soldDate" AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')  AS outcome_at,
    to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')         AS exported_at
FROM "Listing" l
WHERE l.sold = true
  AND l."soldDate" IS NOT NULL
  AND NOT EXISTS (
      SELECT 1 FROM "ListingStatusEvent" e
      WHERE e."listingId" = l.id
        AND e."toStatus" IN ('sold', 'rented')
        AND e."undoneAt" IS NULL
  )

ORDER BY outcome_at, listing_id;
