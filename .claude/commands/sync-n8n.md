---
description: Pull the latest n8n workflows from GitHub, load them into local n8n, test, and push back
argument-hint: "[workflow name or file, optional]"
---

Sync the workflows in `n8n/` with the local n8n instance, following the handoff in `CLAUDE.md`.
Use `node scripts/n8n-sync.mjs` for n8n API calls (or the n8n MCP tools if they're configured in this session). The script reads `N8N_URL` (default http://localhost:5678) and `N8N_API_KEY` from `.env` itself.
Never print, echo or read out `.env` values, and never put a secret into a workflow file.

If `$ARGUMENTS` names a workflow or file, limit the import and export steps to it. Otherwise sync everything that is new or changed (all of it on the first run).

## 1. Get the latest from GitHub
- Run `git status --short`. If files other than `n8n/*.json` have uncommitted changes, list them and ask before going on.
- Run `git pull origin main`. If it fails because of stale `.lock` files in `.git`, remove only those lock files and retry. If it fails for any other reason, stop and explain what blocked it in plain words.

## 2. Check n8n is reachable
- Run `node scripts/n8n-sync.mjs check`.
- Exit code 3 means n8n is not running. Start it with `n8n start` in a Terminal tab the user can see (not Bash), wait until `http://localhost:5678/healthz` returns 200, then run the check again.
- Exit code 2 means the API key is missing or rejected. Stop and walk the user through it step by step, as for a beginner:
  open http://localhost:5678, then Settings, then **n8n API**, then **Create an API key**, copy it, open `.env` with `notepad .env`, paste it after `N8N_API_KEY=` and save.
  Tell them never to paste the key into chat. Wait for them to say it's done, then check again.

## 3. Compare
- Run `node scripts/n8n-sync.mjs status` and show the result as a short table:
  - **new**: in the repo, not yet in n8n
  - **changed**: differs from n8n
  - **same**: already matches
  - **n8n-only**: exists only in n8n
  - **duplicate**: several n8n workflows have the same name
- If a workflow is **changed** and the n8n copy looks like it was edited by hand in n8n since the last export, ask which version wins before overwriting it.

## 4. Import
- Run `node scripts/n8n-sync.mjs import` (or `import <file>` when an argument was given). Workflows are matched by `name`: updated if they exist, otherwise created.
- New workflows stay **inactive**. Don't activate anything; tell the user which ones they may want to activate.
- Credentials live inside n8n, never in the JSON. For each `missing credential` line, create that credential in n8n from `.env`, with exactly the type and name the workflow expects:
  - Supabase: `SUPABASE_URL` + `SUPABASE_SERVICE_ROLE_KEY` (FVG Trader project)
  - CJ Dropshipping: `CJ_API_KEY`
  - Apify: `Apify Token`, type Header Auth (`httpHeaderAuth`): name `Authorization`, value `Bearer ` + `APIFY_TOKEN`
  - Anthropic: `Anthropic API Key`, type Header Auth (`httpHeaderAuth`): name `x-api-key`, value `ANTHROPIC_API_KEY`

  Check the variable is filled by name only (e.g. `grep -c '^APIFY_TOKEN=.' .env`). Look up the fields with `GET /api/v1/credentials/schema/<type>`, then create it with `POST /api/v1/credentials` from a short Node script that reads `.env` itself and prints nothing secret. If a value is empty in `.env`, tell the user which one to fill in. Then run the import again so the workflow links to the credential.

## 5. Test
- For each imported workflow, run one manual test execution: ask the user to open it in n8n and click **Execute workflow** (or trigger its webhook if it has one). Then run `node scripts/n8n-sync.mjs executions "<name>"`.
- Report each result plainly: passed, failed (open the execution in n8n for the error and suggest a fix), or not run.
- If a fix is needed, make it in n8n (or in the JSON and import again) and repeat this step.

## 6. Export back
- Run `node scripts/n8n-sync.mjs export` (or `export "<name>"`). This rewrites each workflow to `n8n/<same filename>.json` in a stable form, without instance ids, credential ids or pinned data.
- Show `git diff --stat n8n/`. If nothing changed, say so and skip the commit.

## 7. Record, commit and push
- If a test produced a notable result or decision, offer to add a row to `product_engine.evidence_log`.
- Commit only the `n8n/` files as `n8n: sync <names>`, then push to `main`.
- Finish with a short summary: workflows created/updated, test results, and anything the user needs to do (missing keys, activation).
