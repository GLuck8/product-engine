# Scoring rubric v1

Each criterion is scored 0–5. Risk is scored so that 5 = lowest risk.
Claude scores everything except margin, which is calculated in code (workflow 03).

| Criterion | Weight | Signals |
|---|---|---|
| Mass-market appeal | 15% | Google Trends AU (12 months: level, momentum, rising queries) |
| Problem-solving power | 15% | What the product does; ad copy; customer wording |
| Margin potential | 25% | Break-even ad cost per sale at the test price: ≥ $45 = 5, ≥ $35 = 4, ≥ $25 = 3, ≥ $20 = 2, ≥ $15 = 1, else 0 |
| TikTok validation | 15% | TikTok Creative Center top ads for the keyword (US, 180 days): count, CTR, likes |
| Competition viability | 10% | Active Meta ads in AU (exact phrase), advertisers, how long they've run; CJ listing count |
| Lead ad angle | 10% | Strongest hook + video format |
| Risk (inverted) | 10% | Ship time, fragility, sizing/returns, quality, seasonality, ad-policy problems |

Break-even ad cost = price − landed cost − Shopify Payments (1.75% + 30c) − 5% refunds.
Claude also recommends a test price (ending .95, 2.5–5× landed cost); the margin score uses that price.

weighted_score = Σ(score ÷ 5 × weight) → 0–100. Shortlist threshold: **60**.

## Hard gates (rejected regardless of score)
- Compliance **block**: needs a licence/registration in Australia or is banned (see `product_engine.regulated_rules`: cosmetics/AICIS, therapeutic goods/TGA, mains electrical/EESS, prohibited weapons & lasers, vapes, ACCC bans, branded/IP goods).
- Break-even ad cost under $15.
- Shipping over 20 days.

Compliance **flag** (mandatory standards, biosecurity, button batteries, children's products) doesn't reject. It means "get test reports or check conditions before selling".

## Changes
- v1 (7 Dec 2026): compliance gate added; margin calculated from break-even ad cost; Claude recommends test price.
- v0: initial draft.
