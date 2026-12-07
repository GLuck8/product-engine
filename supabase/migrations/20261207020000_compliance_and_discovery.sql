-- Compliance screen + discovery dedupe

-- 1. Regulated product rules (Australia). Claude checks every candidate against these.
create table if not exists product_engine.regulated_rules (
  id text primary key,
  label text not null,
  keywords text[] not null,            -- hints, not exhaustive; Claude judges the product, not just keywords
  regulator text not null,
  requirement text not null,
  action text not null check (action in ('block','flag')),  -- block = needs licence/registration or banned; flag = mandatory standard / extra checks
  source_url text
);
alter table product_engine.regulated_rules enable row level security;
grant all on product_engine.regulated_rules to service_role;

insert into product_engine.regulated_rules (id, label, keywords, regulator, requirement, action, source_url) values
('cosmetics', 'Cosmetics & personal care', array['skincare','serum','cream','makeup','lipstick','perfume','fragrance','shampoo','hair dye','nail polish','soap','sunscreen','essential oil','teeth whitening'], 'AICIS',
 'Importers of ready-made cosmetics must register their business with AICIS before importing. Sunscreens and therapeutic claims add TGA rules.', 'block', 'https://www.industrialchemicals.gov.au/cosmetics-and-soap'),
('therapeutic', 'Therapeutic goods & health claims', array['supplement','vitamin','pain relief','posture corrector','tens','massager for pain','hearing aid','blood pressure','thermometer','medical','weight loss','sleep aid','anti-snoring','brace','orthotic','light therapy'], 'TGA',
 'Products with therapeutic claims or medical-device function must be in the ARTG before supply or advertising. Wellness products are only safe if sold with no health claims.', 'block', 'https://www.tga.gov.au/resources/can-i-advertise-therapeutic-good-public'),
('electrical', 'Mains-powered electrical equipment', array['plug-in','mains','240v','charger','power adapter','heater','hair dryer','straightener','curling iron','kettle','extension lead','power board','led strip with adapter'], 'EESS (state electrical regulators)',
 'In-scope (household low-voltage) equipment needs an Australian Responsible Supplier registered with EESS; Level 2 and 3 equipment must be registered and RCM-marked. Battery/USB-only items are usually out of scope.', 'block', 'https://www.eess.gov.au/equipment'),
('prohibited_weapons', 'Prohibited imports: weapons & lasers', array['laser pointer','butterfly knife','karambit','throwing knife','knuckle duster','nunchaku','slingshot','baton','pepper spray','stun gun','body armour','flick knife'], 'Australian Border Force',
 'Prohibited imports without permission/police certification; laser pointers over 1mW restricted.', 'block', 'https://www.abf.gov.au/importing-exporting-and-manufacturing/prohibited-goods/categories'),
('vapes_tobacco', 'Vapes & tobacco', array['vape','e-cigarette','e-liquid','nicotine','tobacco','hookah'], 'TGA / ABF',
 'Vapes are tightly controlled and cannot be freely imported or advertised.', 'block', 'https://www.tga.gov.au/products/regulations-all-products/advertising/advertising-basics/what-can-and-cannot-be-advertised-general-public'),
('banned_products', 'ACCC banned products', array['high powered magnets','magnet balls','baby bottle self-feeding','water beads','expanding beads'], 'ACCC',
 'Banned products must not be supplied in Australia. Check the current ban list.', 'block', 'https://www.productsafety.gov.au/business/find-banned-products'),
('button_batteries', 'Products with button/coin batteries', array['button battery','coin battery','cr2032','led toy','remote','tracker tag','fairy lights battery'], 'ACCC',
 'Mandatory safety and information standards for button/coin battery products (secure compartments, warnings, testing).', 'flag', 'https://www.productsafety.gov.au/business/search-mandatory-standards'),
('children_infant', 'Children''s, infant & nursery products', array['toy','baby','infant','toddler','kids','children','cot','sleep','bassinet','pram','walker','dummy','teether','nightwear','bunk bed','swim aid'], 'ACCC',
 'Many children''s, infant and nursery products have mandatory standards (e.g. toys for under-3s, infant sleep products, nightwear, aquatic toys). Needs test evidence from the supplier.', 'flag', 'https://www.productsafety.gov.au/business/search-mandatory-standards'),
('safety_gear', 'Safety gear & vehicle accessories', array['helmet','fire extinguisher','car jack','vehicle ramp','child car seat','sunglasses','life jacket'], 'ACCC',
 'Mandatory safety standards apply (e.g. bike helmets, fire extinguishers, vehicle jacks/ramps, child restraints).', 'flag', 'https://www.accc.gov.au/consumers/stay-protected/product-safety'),
('biosecurity', 'Food, plants, seeds, animal & raw timber products', array['food','snack','tea','seeds','plant','bulbs','soil','pet food','pet treats','dried','feather','untreated wood','bamboo','straw','rattan'], 'Dept of Agriculture (BICON)',
 'Biosecurity import conditions or permits may apply; food also needs FSANZ labelling.', 'flag', 'https://www.abf.gov.au/importing-exporting-and-manufacturing/prohibited-goods/overview'),
('ip_brands', 'Branded / licensed / lookalike goods', array['disney','marvel','pokemon','nike','apple','dyson','stanley','lego','sanrio','replica','dupe'], 'Trade marks / ABF',
 'Counterfeit or unlicensed branded goods can be seized and expose the seller to infringement claims.', 'block', null)
on conflict (id) do update set label = excluded.label, keywords = excluded.keywords, regulator = excluded.regulator,
  requirement = excluded.requirement, action = excluded.action, source_url = excluded.source_url;

-- 2. Candidate compliance + dedupe
alter table product_engine.candidates
  add column if not exists compliance_status text not null default 'unchecked'
    check (compliance_status in ('unchecked','clear','flag','block')),
  add column if not exists compliance_notes text,
  add column if not exists name_key text generated always as (lower(btrim(name))) stored;

create unique index if not exists candidates_name_key_idx on product_engine.candidates (name_key);

-- 3. Leaderboard picks up new columns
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
