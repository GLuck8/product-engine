-- Product Engine: initial schema
-- Lives in its own schema so it never collides with other apps sharing this Supabase project.
-- Not exposed through the Data API by default; access via service role (server-side / n8n / edge functions).

create schema if not exists product_engine;

-- Candidates: one row per product idea
create table product_engine.candidates (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  category text,
  source text,                         -- tiktok_ads, amazon_movers, reddit, manual ...
  source_url text,
  supplier text,                       -- cj, aliexpress, other
  supplier_product_id text,
  supplier_url text,
  landed_cost_aud numeric(10,2),       -- product + shipping to AU
  target_price_aud numeric(10,2),
  ship_days_min int,
  ship_days_max int,
  ships_from text,                     -- AU warehouse, CN ...
  refund_rate numeric(4,3) not null default 0.05,
  -- break-even cost per purchase = price - landed - Shopify Payments (1.75% + 30c) - refunds
  breakeven_cpa_aud numeric(10,2) generated always as (
    target_price_aud - landed_cost_aud - (target_price_aud * 0.0175 + 0.30) - (target_price_aud * refund_rate)
  ) stored,
  status text not null default 'new'
    check (status in ('new','scoring','shortlisted','testing','rejected','winner','paused')),
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Signals: raw evidence pulled from data sources
create table product_engine.signals (
  id uuid primary key default gen_random_uuid(),
  candidate_id uuid not null references product_engine.candidates(id) on delete cascade,
  signal_type text not null,           -- google_trends, tiktok_top_ads, tiktok_hashtag, meta_ads, amazon_rank, reviews, supplier_price, competitor_store
  value numeric,                       -- headline number for the signal, if any
  payload jsonb,                       -- raw data
  source text,                         -- apify actor id, api name, manual
  captured_at timestamptz not null default now()
);
create index on product_engine.signals (candidate_id, signal_type, captured_at desc);

-- Scores: Claude's scoring runs (0-5 per criterion; risk: 5 = lowest risk)
create table product_engine.scores (
  id uuid primary key default gen_random_uuid(),
  candidate_id uuid not null references product_engine.candidates(id) on delete cascade,
  scorer text not null default 'claude', -- model or person
  rubric_version text not null default 'v0',
  mass_appeal smallint check (mass_appeal between 0 and 5),
  problem_solving smallint check (problem_solving between 0 and 5),
  margin_potential smallint check (margin_potential between 0 and 5),
  tiktok_validation smallint check (tiktok_validation between 0 and 5),
  competition_viability smallint check (competition_viability between 0 and 5),
  ad_angle_strength smallint check (ad_angle_strength between 0 and 5),
  risk_score smallint check (risk_score between 0 and 5),
  weighted_score numeric(5,2),
  lead_ad_angle text,
  risks text,
  rationale text,
  created_at timestamptz not null default now()
);
create index on product_engine.scores (candidate_id, created_at desc);

-- Tests: paid/organic test results per candidate
create table product_engine.tests (
  id uuid primary key default gen_random_uuid(),
  candidate_id uuid not null references product_engine.candidates(id) on delete cascade,
  channel text not null,               -- meta, tiktok, organic_tiktok, email ...
  started_on date,
  ended_on date,
  spend_aud numeric(10,2) default 0,
  impressions int default 0,
  clicks int default 0,
  add_to_carts int default 0,
  purchases int default 0,
  revenue_aud numeric(10,2) default 0,
  refunds_aud numeric(10,2) default 0,
  cpa_aud numeric(10,2) generated always as (case when purchases > 0 then spend_aud / purchases end) stored,
  notes text,
  created_at timestamptz not null default now()
);

-- Evidence log: running case-study record for the service pitch
create table product_engine.evidence_log (
  id uuid primary key default gen_random_uuid(),
  candidate_id uuid references product_engine.candidates(id) on delete set null,
  entry_type text not null,            -- decision, result, learning, metric
  title text not null,
  body text,
  created_at timestamptz not null default now()
);

-- Latest score per candidate
create view product_engine.candidate_leaderboard
with (security_invoker = true) as
select c.*, s.weighted_score, s.lead_ad_angle, s.risks, s.created_at as scored_at
from product_engine.candidates c
left join lateral (
  select * from product_engine.scores s
  where s.candidate_id = c.id
  order by s.created_at desc limit 1
) s on true;

-- updated_at trigger
create or replace function product_engine.touch_updated_at()
returns trigger language plpgsql set search_path = '' as $$
begin new.updated_at = now(); return new; end; $$;

create trigger candidates_touch before update on product_engine.candidates
for each row execute function product_engine.touch_updated_at();

-- Lock down: RLS on, no anon/authenticated access; service role only
alter table product_engine.candidates enable row level security;
alter table product_engine.signals enable row level security;
alter table product_engine.scores enable row level security;
alter table product_engine.tests enable row level security;
alter table product_engine.evidence_log enable row level security;

revoke all on schema product_engine from anon, authenticated;
grant usage on schema product_engine to service_role;
grant all on all tables in schema product_engine to service_role;
alter default privileges in schema product_engine grant all on tables to service_role;
