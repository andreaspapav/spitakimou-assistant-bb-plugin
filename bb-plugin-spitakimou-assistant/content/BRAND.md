# Spitakimou social brand kit · v1.0.0

Reviewed 18 November 2026 against the live website, available first-party asset source and the public Instagram grid. Existing Metricool read history supplied useful examples of bilingual captions and search tutorials; its incomplete Meta coverage is not proof of the most recent post. Facebook's public URL was inspected, but automated public fetching did not expose a reliable complete feed. No account permissions were changed.

## Direction

A warm, editorial property-discovery system: existing multicolour wordmark, dark ink, warm paper, confident red actions and restrained purple/gold accents from the logo. Real photographs carry property facts. Clear headings and room between blocks make the designs readable in a phone feed. Distinct families share typography, a quiet masthead, consistent safe edges and slide numbering.

`brand/tokens.json` is the design contract; `templates/feed.css` implements it. Commissioner headings and Manrope body text reuse font assets available in the website repository; the currently deployed site falls back to system sans in inspected areas. This kit makes the established font assets explicit, without claiming they are currently applied everywhere on the live site.

Feature graphics (19 Nov 2026): decorative icons only, chosen per draft via `graphic`; never imitate website screens.

Visual system (CSS-only refresh, 18 Nov 2026): logo-palette stripe, soft gold/purple glows, pill label and CTA button, shadowed cards, numbered badges. Listing heroes now fill edge to edge (cropped to fit, centred; the registered photo is never edited, and watermarks stay visible in the centre); other families still contain photographs unchanged; a blurred copy of the same photo only fills the letterbox margin behind it.

## Rules

- Use `brand/logo.svg` unchanged in full colour on paper/white, with at least 24 px of clear space. Never distort, recolour, rebuild, crop or overlay the wordmark on a busy photograph. Dark layouts put it on a paper panel, except the listing details slide, where the owner chose the full-colour wordmark directly on ink (20 Nov 2026) with a gold link line beneath; never place it directly on a photograph.
- Ink `#161b2b` and paper `#faf7f2` anchor the layout. Red `#c92d35` is a darker, readable social text adaptation of the website's red actions. Purple `#71306e` identifies editorial/FAQ blocks; gold `#f9b728` appears against dark ink. All assigned text/background pairs are tested at 4.5:1 or above. Logo colours are a brand asset, not body-text colours.
- Default format: 1080×1350. Keep a 64 px safe inset, 12–80 px spacing rhythm, and 24–28 px photo/panel radii. Dimensions are configurable; a different aspect ratio fits the portrait composition without stretching and leaves margins. Dedicated landscape/square compositions are future template versions.
- Headings start at 60–91 px depending on family; body at 34–42 px. Fitting has explicit minimums. If text cannot fit, shorten it or add slides: do not truncate or silently clip. Footer/attribution text is secondary and smaller. Screenshots are contextual evidence; numbered instructions repeat the action in large type.
- Preserve the entire real property photo with `object-fit: contain`. Letterbox where necessary. Keep watermarks. Do not erase objects, replace skies, stage furniture, change finishes or generate property imagery. Choose another genuine photograph to change composition.
- Listing (carousel, owner-approved 20 Nov 2026): a full-bleed cover with only a small paper label (location, wordmark, asking price and VAT note) at bottom left; photo-only slides; a dark ink details slide with gold accents, the facts grid, extras, agency, reference and asking-price caveat. Uses Commissioner/Manrope. No checked date or source line on the artwork: those stay in the studio. Photos are cropped to fill, never edited; watermarks stay visible. The older single listing card remains for existing drafts. Tutorial: one numbered action per current screenshot. Feature: dark benefit-first panel with a real interface. Article: editorial cover plus numbered takeaways. Area guide (22 Nov 2026): full-bleed photo, thick logo-gradient curve, white area name with gold label on an ink fade, full-colour wordmark bottom right without a box (CONTENT.md, Area guide post). News: dated brief with source directly on the image. FAQ: a large question and contrasting answer panel.
- Greek uses the same hierarchy as English, with embedded Greek font subsets. Retain accents; avoid excessive all-caps Greek headlines. Use `el`/`en` and natural sentence case. Proper names and listing facts are translated carefully. Captions may explain when a screenshot shows another language.

## Caption voice

Friendly, practical, specific. Help someone make their next property-discovery step. Use short sentences, concrete details and one action: “Explore this home”, “Read the guide”, “Start your search”. Greek examples: “Δείτε την αγγελία”, “Δοκιμάστε τα φίλτρα”, “Διαβάστε τον οδηγό”. Avoid manufactured urgency, unsupported superlatives, guaranteed returns and claims that a listing is independently confirmed available. Price is an asking price; preserve VAT terms and source caveats. Hashtags: 3–5, never more (Instagram's limit), on one closing line, in the caption's language: place (area, district) and what it is (e.g. `#ApartmentForSale`, `#ΑκίνηταΚύπρος`). No brand-only, generic or trending tags; reach comes from the caption keywords, which Instagram search reads, and from the first line.

Listing captions (owner request, 20 Nov 2026) stay under 400 characters of text, because the slides carry the facts:

```
2-bed apartment for sale in Egkomi, Nicosia · €250,000 + VAT
Bright and fully furnished, with a 13 m² covered veranda, near UNIC and the Mall of Egkomi.
Swipe for photos and details. Listed by FOX Smart Estate Agency (ref. SP-54793).
[tracking link, added automatically; Facebook only]

#Egkomi #Nicosia #ApartmentForSale #CyprusProperty
```

Line 1 is the search line: type, deal, area, district, price with its VAT/rent term, as people would type it. Line 2 is one or two genuine reasons to look, taken from the listing. Then the swipe prompt and agency/reference. Greek: «Διαμέρισμα 2 υπνοδωματίων προς πώληση στην Έγκωμη, Λευκωσία · €250.000 + ΦΠΑ», tags such as `#Έγκωμη #Λευκωσία #ΑκίνηταΚύπρος #ΔιαμέρισμαΠροςΠώληση`.

A real FAQ may be translated and labelled as the website FAQ. Suggested topics must be labelled illustrative; never invent customer questions, testimonials, quotations or statistics. News always carries publication date and source. Fresh rendering is not a fresh fact check.

## Origins and rights

- Wordmark: downloaded unchanged from https://www.spitakimou.com.cy/assets/logo-CbPyVAfU.svg on 18 Nov 2026. First-party Spitakimou brand identity, used here under the owner's project instruction; no third-party/open-source logo licence is asserted. It is the current header wordmark, separate from the coloured underline graphic.
- Commissioner and Manrope WOFF2 subsets: copied unchanged from the existing website repository `public/email-assets/fonts/`, originally Google Fonts subsets. Both use SIL Open Font License 1.1. Complete copyright notices and licences are distributed beside the files: `brand/fonts/Commissioner-OFL.txt`, `Manrope-OFL.txt`. Upstream: https://github.com/google/fonts/tree/main/ofl/commissioner and https://github.com/google/fonts/tree/main/ofl/manrope.
- Token values and template code: created for this private project. No stock library or paid asset service was added.
- Example agency photographs and screenshots are runtime-only. Each registered asset retains its original source URL, credit, rights note, checksum and capture/import date. FOX agency media is used unchanged for private draft review; a public listing does not establish a social reuse licence. Review syndication/reuse rights before the later publishing deliverable.
- News and article facts are paraphrased and linked, not copied articles or third-party news photography. No AI-generated illustration was necessary for this batch: genuine interface captures better support the educational/feature claims, and listings require real photos.
