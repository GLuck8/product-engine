# n8n workflows

| File | Workflow | What it does | Trigger |
|---|---|---|---|
| `01-cj-enrich.json` | 01 CJ enrich candidates | For up to 20 candidates with status `new`/`scoring` and no landed cost: finds the CJ product (or uses `supplier_product_id`), takes the cheapest variant, gets shipping to AU (prefers ≤ 20 days), converts USD→AUD at today's rate, and writes landed cost, ship days, supplier IDs and a suggested price (3× landed, min $29.95, only if none set) to `candidates`. Logs the full breakdown as a `supplier_price` signal. No match → status `paused` with a note. | Manual, or daily 7am when activated |

## Credentials (create inside n8n, exact names)

| Name | n8n type | Values (from `.env`) |
|---|---|---|
| `Supabase Product Engine` | Supabase API (`supabaseApi`) | Host: `SUPABASE_URL` · Service Role Secret: `SUPABASE_SERVICE_ROLE_KEY` |
| `CJ API Key` | Custom Auth (`httpCustomAuth`) | JSON: `{"body": {"apiKey": "<CJ_API_KEY>"}}` |

## Notes
- CJ allows 1 request per second, so the loop waits 1.2 s before each CJ call. 20 candidates take about 1.5 minutes.
- CJ access tokens last 180 days and repeat calls within 24 h return the same token, so fetching one per run is fine.
- Supabase calls go to the `product_engine` schema via the `Accept-Profile` / `Content-Profile` headers. The schema must be listed under **Exposed schemas** in the FVG Trader project's Data API settings.
- FX comes from frankfurter.app (free, no key). If it fails the workflow falls back to 1.55 AUD per USD and records the rate used in the signal.
