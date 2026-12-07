# n8n workflows

The pipeline runs in order each day: **02** finds ideas (weekly), **01** adds supplier cost and shipping, **03** researches, checks compliance and scores.

| File | Workflow | What it does | Trigger |
|---|---|---|---|
| `01-cj-enrich.json` | 01 CJ enrich candidates | For up to 20 candidates with status `new`/`scoring` and no landed cost: finds the CJ product (or uses `supplier_product_id`), takes the cheapest variant, gets shipping to AU (prefers ≤ 20 days), converts USD→AUD at today's rate, and writes landed cost, ship days, supplier IDs and a suggested price (3× landed, min $29.95, only if none set) to `candidates`. Logs the full breakdown as a `supplier_price` signal. No match → status `paused` with a note. | Manual, or daily 7am |
| `02-discover.json` | 02 Discover candidates | Pulls Amazon.com.au Movers & Shakers / Best Sellers and TikTok top conversion ads (AU 30 days, US 7 days). Claude Haiku turns them into up to 25 generic product ideas, skipping blocked categories (see `regulated_rules`) and anything already in `candidates`. Inserts them as `new`. | Manual, or Mondays 6am |
| `03-score.json` | 03 Research and score candidates | For up to 10 candidates with status `scoring`: Google Trends AU (12 months), active Meta ads in AU (exact phrase), TikTok top ads (US, 180 days). Logs each as a signal, then Claude Sonnet scores the rubric, recommends a test price and checks compliance. Margin, weighted score and gates are calculated in code. Result: `shortlisted` or `rejected` with reasons, plus a `scores` row. | Manual, or daily 8am |

## Credentials (create inside n8n, exact names)

| Name | n8n type | Values (from `.env`) |
|---|---|---|
| `Supabase Product Engine` | Supabase API (`supabaseApi`) | Host: `SUPABASE_URL` · Service Role Secret: `SUPABASE_SERVICE_ROLE_KEY` |
| `CJ API Key` | Custom Auth (`httpCustomAuth`) | JSON: `{"body": {"apiKey": "<CJ_API_KEY>"}}` |
| `Apify Token` | Header Auth (`httpHeaderAuth`) | Name `Authorization` · Value `Bearer <APIFY_TOKEN>` |
| `Anthropic API Key` | Header Auth (`httpHeaderAuth`) | Name `x-api-key` · Value `<ANTHROPIC_API_KEY>` |

## Apify actors used
| Purpose | Actor | Approx. cost |
|---|---|---|
| Google Trends AU | `data_xplorer/google-trends-fast-scraper` | ~$0.03 per keyword |
| Meta Ad Library AU | `automation-lab/facebook-ads-library` | ~$0.02 per keyword (30 ads) |
| TikTok top ads | `azzouzana/tiktok-creative-center-top-ads-scraper` | $0.001 per ad (+$0.002 with details) |
| Amazon AU lists | `amazon-scraper/amazon-bestsellers-scraper` | $0.002 per product |

Tested 7 Dec 2026. `apify/google-trends-scraper`, `datapeak/tiktok-creative-center` and `santamaria-automations/amazon-bestsellers-scraper` returned nothing for these inputs, so they're not used. On Apify's free plan the TikTok actor returns at most 10 ads per run.
Every Apify call has a `maxTotalChargeUsd` cap in its URL.

## Notes
- CJ allows 1 request per second, so workflow 01 waits 1.2 s before each CJ call.
- Supabase calls use the `product_engine` schema via `Accept-Profile` / `Content-Profile` headers (schema is exposed in the FVG Trader project's Data API settings).
- FX comes from frankfurter.app; on failure 01 falls back to 1.55 AUD per USD and records the rate used.
- Rough running cost: ~$0.10 per candidate scored (Apify + Claude) and ~$0.80 per weekly discovery run.
