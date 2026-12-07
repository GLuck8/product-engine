-- Extra supplier fields filled by n8n workflow 01 (CJ enrich)
alter table product_engine.candidates
  add column if not exists supplier_variant_id text,
  add column if not exists image_url text,
  add column if not exists last_enriched_at timestamptz;

-- Recreate the leaderboard so it picks up the new columns
drop view if exists product_engine.candidate_leaderboard;
create view product_engine.candidate_leaderboard
with (security_invoker = true) as
select c.*, s.weighted_score, s.lead_ad_angle, s.risks, s.created_at as scored_at
from product_engine.candidates c
left join lateral (
  select * from product_engine.scores s
  where s.candidate_id = c.id
  order by s.created_at desc limit 1
) s on true;

grant all on product_engine.candidate_leaderboard to service_role;
