---
description: Pull the latest n8n workflows from GitHub, load them into local n8n, test, and push back
---

Sync the n8n workflows in this repo with the local n8n instance. Follow CLAUDE.md.

1. `git pull origin main`. If it fails because of stale `.lock` files in `.git`, remove only those lock files and retry.
2. Read `.env` for `N8N_URL` (default http://localhost:5678) and `N8N_API_KEY`. If the key is missing, stop and tell me how to create one (n8n → Settings → n8n API → Create an API key) and add it to `.env`.
3. Use the n8n MCP tools if they're configured in this Claude Code session; otherwise use the n8n REST API (`$N8N_URL/api/v1`, header `X-N8N-API-KEY`).
4. For each `n8n/*.json` file changed since the last sync (or all of them on the first run):
   - Find the local workflow with the same `name`. Update it if it exists, otherwise create it.
   - Never put secrets in the JSON. Attach credentials inside n8n, creating them from `.env` if needed: Supabase (FVG Trader project URL + service role key), CJ Dropshipping (`CJ_API_KEY`), Apify (`APIFY_TOKEN`).
   - Leave new workflows **inactive**. Run one manual test execution and show me the result.
5. Export each workflow you changed back to `n8n/<same filename>.json` with credential IDs stripped, then commit (`n8n: sync <names>`) and push to `main`.
6. Finish with a short summary: workflows created/updated, test results, anything I need to do (missing keys, activation).
