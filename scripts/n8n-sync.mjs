#!/usr/bin/env node
// Sync workflow JSON in n8n/ with the local n8n instance through its public API.
// Used by the /sync-n8n command (.claude/commands/sync-n8n.md). No dependencies.
//
//   node scripts/n8n-sync.mjs check              API reachable and key valid?
//   node scripts/n8n-sync.mjs status             repo files vs n8n: new / same / changed / n8n-only
//   node scripts/n8n-sync.mjs import [file...]   create or update workflows from n8n/*.json (default: new + changed)
//   node scripts/n8n-sync.mjs export [name...]   write n8n workflows back to n8n/ (default: every workflow that has a file)
//   node scripts/n8n-sync.mjs executions <name>  last 5 executions of a workflow
//   node scripts/n8n-sync.mjs credentials        credential names and types in n8n (never values)
//
// Workflows are matched by name. Credentials are stored in the JSON by name and type
// only; on import they are relinked to the n8n credential with the same name and type.

import { readFileSync, writeFileSync, readdirSync, existsSync } from 'node:fs';
import { join, dirname, basename } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const WF_DIR = join(ROOT, 'n8n');

// ---------- env ----------
function loadEnv() {
  const env = {};
  const file = join(ROOT, '.env');
  if (existsSync(file)) {
    for (const line of readFileSync(file, 'utf8').split(/\r?\n/)) {
      const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
      if (!m) continue;
      let v = m[2];
      if (/^(['"]).*\1$/.test(v)) v = v.slice(1, -1);
      env[m[1]] = v;
    }
  }
  return { ...env, ...Object.fromEntries(Object.entries(process.env).filter(([k]) => k.startsWith('N8N_'))) };
}
const ENV = loadEnv();
const BASE = (ENV.N8N_URL || ENV.N8N_BASE_URL || 'http://localhost:5678').replace(/\/+$/, '').replace(/\/api\/v1$/, '');
const KEY = ENV.N8N_API_KEY || '';

function fail(msg, code = 1) {
  console.error(`ERROR: ${msg}`);
  process.exit(code);
}

// ---------- api ----------
async function api(method, path, body) {
  if (!KEY) fail('N8N_API_KEY is empty in .env. Create one in n8n: Settings -> n8n API -> Create an API key.', 2);
  let res;
  try {
    res = await fetch(`${BASE}/api/v1${path}`, {
      method,
      headers: { 'X-N8N-API-KEY': KEY, 'Content-Type': 'application/json', Accept: 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch (e) {
    fail(`cannot reach n8n at ${BASE} (${e.cause?.code || e.message}). Is n8n running? Start it with: n8n start`, 3);
  }
  const text = await res.text();
  let data;
  try { data = text ? JSON.parse(text) : null; } catch { data = text; }
  if (res.status === 401 || res.status === 403) fail(`n8n rejected the API key (HTTP ${res.status}). Check N8N_API_KEY in .env.`, 2);
  if (!res.ok) {
    const msg = typeof data === 'object' && data ? data.message || JSON.stringify(data) : String(data).slice(0, 300);
    throw new Error(`${method} ${path} -> HTTP ${res.status}: ${msg}`);
  }
  return data;
}

async function listAll(path) {
  const out = [];
  let cursor;
  do {
    const sep = path.includes('?') ? '&' : '?';
    const page = await api('GET', `${path}${sep}limit=100${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`);
    out.push(...(page.data || []));
    cursor = page.nextCursor;
  } while (cursor);
  return out;
}

const listWorkflows = () => listAll('/workflows?excludePinnedData=true');
const getWorkflow = (id) => api('GET', `/workflows/${id}?excludePinnedData=true`);

// ---------- normalise ----------
const SETTINGS_KEYS = [
  'saveExecutionProgress', 'saveManualExecutions', 'saveDataErrorExecution', 'saveDataSuccessExecution',
  'executionTimeout', 'errorWorkflow', 'timezone', 'executionOrder', 'binaryMode', 'callerPolicy', 'callerIds',
  'timeSavedMode', 'timeSavedPerExecution', 'availableInMCP',
];
const NODE_KEYS = [
  'id', 'name', 'type', 'typeVersion', 'position', 'webhookId', 'disabled', 'notesInFlow', 'notes',
  'executeOnce', 'alwaysOutputData', 'retryOnFail', 'maxTries', 'waitBetweenTries', 'continueOnFail', 'onError',
  'parameters', 'credentials',
];

function pick(obj, keys) {
  const out = {};
  for (const k of keys) if (obj && obj[k] !== undefined) out[k] = obj[k];
  return out;
}

function sortKeys(v) {
  if (Array.isArray(v)) return v.map(sortKeys);
  if (v && typeof v === 'object') return Object.fromEntries(Object.keys(v).sort().map((k) => [k, sortKeys(v[k])]));
  return v;
}

// Credential references keep only the name; the type is the key of the map.
function stripCredentialIds(creds) {
  if (!creds) return undefined;
  return Object.fromEntries(Object.entries(creds).map(([type, ref]) => [type, { name: ref?.name ?? '' }]));
}

// The form written to n8n/*.json: stable, no instance ids, no credential ids, no pinned data.
function toRepo(wf) {
  return {
    name: wf.name,
    nodes: (wf.nodes || []).map((n) => {
      const node = pick(n, NODE_KEYS);
      if (node.credentials) node.credentials = stripCredentialIds(node.credentials);
      return sortKeys(node);
    }),
    connections: sortKeys(wf.connections || {}),
    settings: sortKeys(pick(wf.settings || {}, SETTINGS_KEYS)),
  };
}

const same = (a, b) => JSON.stringify(toRepo(a)) === JSON.stringify(toRepo(b));

// ---------- repo files ----------
function repoFiles() {
  if (!existsSync(WF_DIR)) return [];
  return readdirSync(WF_DIR)
    .filter((f) => f.toLowerCase().endsWith('.json'))
    .sort()
    .map((f) => {
      const path = join(WF_DIR, f);
      let wf;
      try { wf = JSON.parse(readFileSync(path, 'utf8')); } catch (e) { fail(`${f} is not valid JSON: ${e.message}`); }
      if (!wf.name || !Array.isArray(wf.nodes)) fail(`${f} does not look like an n8n workflow (needs name and nodes).`);
      return { file: f, path, wf };
    });
}

function byName(list) {
  const map = new Map();
  for (const w of list) {
    if (w.isArchived) continue;
    if (!map.has(w.name)) map.set(w.name, []);
    map.get(w.name).push(w);
  }
  return map;
}

function slug(s) {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 50) || 'workflow';
}

function nextFileName(name) {
  const nums = readdirSync(WF_DIR).map((f) => parseInt(f, 10)).filter((n) => !Number.isNaN(n));
  const n = String((nums.length ? Math.max(...nums) : 0) + 1).padStart(2, '0');
  return `${n}-${slug(name)}.json`;
}

// Refuse to write anything that contains a secret from .env.
function assertNoSecrets(text, file) {
  for (const [k, v] of Object.entries(ENV)) {
    if (!v || v.length < 8 || /^https?:\/\//.test(v)) continue;
    if (/(KEY|SECRET|TOKEN|PASSWORD)/i.test(k) && text.includes(v)) {
      fail(`${file} would contain the value of ${k} from .env. Not written. Move it into an n8n credential.`);
    }
  }
}

// ---------- commands ----------
async function cmdCheck() {
  const page = await api('GET', '/workflows?limit=1');
  console.log(`OK: n8n API at ${BASE} accepted the key (${page.data?.length ? 'has workflows' : 'no workflows yet'}).`);
}

async function computeStatus() {
  const files = repoFiles();
  const remote = byName(await listWorkflows());
  const rows = [];
  const seen = new Set();
  for (const f of files) {
    seen.add(f.wf.name);
    const matches = remote.get(f.wf.name) || [];
    if (matches.length > 1) { rows.push({ state: 'duplicate', name: f.wf.name, file: f.file, ids: matches.map((m) => m.id) }); continue; }
    if (!matches.length) { rows.push({ state: 'new', name: f.wf.name, file: f.file }); continue; }
    const full = await getWorkflow(matches[0].id);
    rows.push({ state: same(f.wf, full) ? 'same' : 'changed', name: f.wf.name, file: f.file, id: full.id, active: !!full.activeVersionId || !!full.active });
  }
  for (const [name, list] of remote) if (!seen.has(name)) for (const w of list) rows.push({ state: 'n8n-only', name, id: w.id });
  return { files, rows };
}

async function cmdStatus() {
  const { rows } = await computeStatus();
  if (!rows.length) { console.log('No workflows in n8n/ and none in n8n.'); return; }
  for (const r of rows) {
    const extra = r.state === 'duplicate' ? ` (several n8n workflows share this name: ${r.ids.join(', ')})` : r.id ? ` [n8n id ${r.id}${r.active ? ', active' : ''}]` : '';
    console.log(`${r.state.padEnd(9)} ${r.name}${r.file ? `  <- n8n/${r.file}` : ''}${extra}`);
  }
}

async function cmdImport(args) {
  const { files, rows } = await computeStatus();
  let targets;
  if (args.length) {
    targets = args.map((a) => {
      const f = files.find((x) => x.file === basename(a) || x.wf.name === a);
      if (!f) fail(`no file in n8n/ matches "${a}"`);
      return f;
    });
  } else {
    const todo = new Set(rows.filter((r) => r.state === 'new' || r.state === 'changed').map((r) => r.file));
    targets = files.filter((f) => todo.has(f.file));
  }
  const dup = rows.filter((r) => r.state === 'duplicate' && targets.some((t) => t.wf.name === r.name));
  if (dup.length) fail(`several n8n workflows are named "${dup[0].name}" (${dup[0].ids.join(', ')}). Rename or archive the extras in n8n first.`);
  if (!targets.length) { console.log('Nothing to import: n8n already matches n8n/.'); return; }

  const creds = await listAll('/credentials');
  const credKey = (type, name) => `${type}\u0000${name}`;
  const credIndex = new Map(creds.map((c) => [credKey(c.type, c.name), c]));

  for (const f of targets) {
    const body = toRepo(f.wf);
    const missing = [];
    for (const node of body.nodes) {
      if (!node.credentials) continue;
      for (const [type, ref] of Object.entries(node.credentials)) {
        const c = credIndex.get(credKey(type, ref.name));
        // Unmatched references keep their name (no id), so n8n flags them and a later export keeps them.
        if (c) node.credentials[type] = { id: c.id, name: c.name };
        else missing.push(`${node.name}: ${type} "${ref.name}"`);
      }
    }
    const row = rows.find((r) => r.file === f.file);
    try {
      if (row?.id) {
        await api('PUT', `/workflows/${row.id}`, body);
        console.log(`updated  ${f.wf.name}  [n8n id ${row.id}]`);
      } else {
        const created = await api('POST', '/workflows', body);
        console.log(`created  ${f.wf.name}  [n8n id ${created.id}]`);
      }
    } catch (e) {
      console.error(`FAILED   ${f.wf.name}: ${e.message}`);
      process.exitCode = 1;
      continue;
    }
    for (const m of missing) console.log(`  missing credential -> ${m}  (create it in n8n with exactly this name, then import again)`);
  }
}

async function cmdExport(args) {
  const files = repoFiles();
  const remote = byName(await listWorkflows());
  const names = args.length ? args : files.map((f) => f.wf.name);
  if (!names.length) { console.log('Nothing to export: n8n/ has no workflow files. Name a workflow to export it.'); return; }
  for (const name of names) {
    const matches = remote.get(name) || [];
    if (!matches.length) { console.error(`SKIPPED  ${name}: not found in n8n`); process.exitCode = 1; continue; }
    if (matches.length > 1) { console.error(`SKIPPED  ${name}: several n8n workflows have this name (${matches.map((m) => m.id).join(', ')})`); process.exitCode = 1; continue; }
    const full = await getWorkflow(matches[0].id);
    const existing = files.find((f) => f.wf.name === name);
    const file = existing ? existing.file : nextFileName(name);
    const text = JSON.stringify(toRepo(full), null, 2) + '\n';
    assertNoSecrets(text, file);
    const path = join(WF_DIR, file);
    const before = existsSync(path) ? readFileSync(path, 'utf8') : null;
    if (before === text) { console.log(`same     ${name}  -> n8n/${file}`); continue; }
    writeFileSync(path, text);
    console.log(`${before === null ? 'new     ' : 'wrote   '} ${name}  -> n8n/${file}`);
  }
}

async function cmdExecutions(args) {
  const name = args.join(' ');
  if (!name) fail('usage: executions <workflow name>');
  const matches = (await listWorkflows()).filter((w) => w.name === name && !w.isArchived);
  if (!matches.length) fail(`no n8n workflow named "${name}"`);
  const page = await api('GET', `/executions?workflowId=${matches[0].id}&limit=5`);
  if (!page.data?.length) { console.log(`No executions yet for "${name}".`); return; }
  for (const e of page.data) console.log(`${e.id}  ${(e.status || (e.finished ? 'success' : '?')).padEnd(9)} ${e.mode || ''}  ${e.startedAt || ''}`);
}

async function cmdCredentials() {
  const creds = await listAll('/credentials');
  if (!creds.length) { console.log('No credentials in n8n yet.'); return; }
  for (const c of creds) console.log(`${c.type.padEnd(32)} ${c.name}  [id ${c.id}]`);
}

const [cmd, ...args] = process.argv.slice(2);
const commands = { check: cmdCheck, status: cmdStatus, import: cmdImport, export: cmdExport, executions: cmdExecutions, credentials: cmdCredentials };
if (!commands[cmd]) {
  console.log('usage: node scripts/n8n-sync.mjs <check|status|import [file...]|export [name...]|executions <name>|credentials>');
  process.exit(cmd ? 1 : 0);
}
commands[cmd](args).catch((e) => fail(e.message));
