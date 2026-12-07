# Product Engine

Research, scoring and testing pipeline for ecommerce/dropshipping product opportunities.
Built to run on LUCK studio's own test store first, then offered as a service once there is evidence.

## Stack
- **Database:** Supabase, schema `product_engine` (hosted inside the FVG Trader project for now; service-role access only)
- **Data:** Apify actors (TikTok Creative Center, Google Trends, Meta Ad Library), CJ Dropshipping API, EchoTik
- **Orchestration:** n8n (local) — workflow JSON lives in `n8n/`. In Claude Code, run `/sync-n8n` to pull, import, test, export and push (uses `scripts/n8n-sync.mjs` and `N8N_API_KEY` from `.env`). By hand: Workflows → Import from file
- **Scoring:** Claude, using `docs/scoring-rubric.md`
- **Dashboard:** React + Vite on Vercel (to come)

## Tables
| Table | Purpose |
|---|---|
| `candidates` | One row per product idea; `breakeven_cpa_aud` is computed from price, landed cost, Shopify fees and refund rate |
| `signals` | Raw evidence per candidate (trends, ads, supplier price, reviews) |
| `scores` | Scoring runs, 0–5 per criterion |
| `tests` | Ad/organic test results; `cpa_aud` computed |
| `evidence_log` | Running case-study record for the service pitch |
| `candidate_leaderboard` (view) | Candidates with their latest score |

## Secrets
Copy `.env.example` to `.env` and fill in locally. Never commit `.env`.
