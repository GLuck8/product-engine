# Product Engine — working notes for Claude

Two Claude sessions work on this repo: **Claude (claude.ai chat)** for research, schema and workflow design, and **Claude Code on Glenn's laptop** for anything touching local n8n. They don't talk to each other directly; they hand off through this repo.

## Source of truth
- **GitHub (`main`)** — pull before starting, push when done. Small, descriptive commits.
- **Supabase** — FVG Trader project (`wppbnahsgcainhtdcjdf`), schema `product_engine` only. Never touch `public` or `racing` (other apps live there). Schema changes go in `supabase/migrations/` as new files; never edit an applied migration.
- **Secrets** — `.env` on the laptop only (gitignored). Never commit keys or paste them into chat.

## n8n handoff
- n8n runs locally on the laptop (localhost:5678); only Claude Code can reach it.
- Workflows live as exported JSON in `n8n/` — one file per workflow, named `NN-short-name.json`.
- chat → writes/updates the JSON and pushes. Claude Code → pulls, imports into local n8n (or updates the existing workflow with the same name), wires credentials from `.env`, tests, then exports the working version back to `n8n/` and pushes.
- Credentials are created inside n8n, never embedded in the JSON.
- Claude Code runs the whole handoff with the `/sync-n8n` command (`.claude/commands/sync-n8n.md`).

## Conventions
- Scoring follows `docs/scoring-rubric.md`; bump `rubric_version` in `scores` when the rubric changes.
- Record notable decisions and test results in `product_engine.evidence_log` — it becomes the case study for the service.
- AliExpress-sourced rows: set `source`/`supplier` to `aliexpress` so they can be purged if the API agreement ends.
