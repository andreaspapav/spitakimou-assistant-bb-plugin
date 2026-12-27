-- Spitakimou monthly market report: snapshot of live listings.
-- Run read-only by the owner (see MARKET-REPORT.md for the psql command);
-- saved to business-ops/market-data/<YYYY-MM>.csv and kept for trends.
--
-- "Live" matches the public site: status = 'active' AND sold = false, with no
-- date filter, so this is the whole stock on the export date.
-- No personal data and no agency contact details. agency_key is a one-way
-- hash of the agency ID, used only to spot duplicate listings and areas
-- dominated by a single agency; it is never published.
-- Listing."sqft" holds square metres (the site renders it as m²); land keeps its
-- size in "plotSize" instead (added for the January 2027 export).

SELECT
    l.id                                        AS listing_id,
    md5(l."realtorId")                          AS agency_key,
    l."saleType"                                AS sale_type,
    l.type                                      AS property_type,
    l.city                                      AS city,
    l.area                                      AS area,
    l.price                                     AS price_eur,
    l.sqft                                      AS size_m2,
    l."plotSize"                                AS plot_size_m2,
    l.beds                                      AS bedrooms,
    to_char(l."createdAt" AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') AS created_at,
    to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')         AS exported_at
FROM "Listing" l
WHERE l.status = 'active'
  AND l.sold = false
ORDER BY l."saleType", l.city, l.area, l.type, l.price;
