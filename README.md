# FreeToolBay — free browser tools for sellers, freelancers & creators

Free calculators and utilities that run entirely in the browser. No signup, no account, and nothing you enter is uploaded to a server.

- Hub: https://ddaa2244-crypto.github.io/freetoolbay/
- Hosting: GitHub Pages (main branch root)

## Flagship tools (all 42 live)

| Tool | Path | Rate basis |
|---|---|---|
| Invoice Late Fee & Net Terms Calculator (EU/UK/US 2027) | `/invoice-late-fee-net-terms/` | EU Directive 2011/7/EU floor 10.90% + €40, Spain 10.90%, Germany 11.02%, UK 12.00% from 5 Nov 2026 (£40/£70/£100), US federal Prompt Payment 5.50% (H1 2027); half-year splits; rates after 30 June 2027 not verified (basis 2027-01-02) |
| Trump Account ($1,000 + Growth) Calculator | `/trump-account-calculator/` | IRC §6434 pilot $1,000 contribution, T.D. 10062 (91 FR 87868, Dec 30 2026, effective 2027-03-01), eligible child born 2025–2028, election deadline Dec 31 of the year the child turns 17; IRC 530A $5,000 limit and IRC 128 $2,500 employer limit (2026–2027, indexed after); 2028+ limits PENDING (basis 2026-12-31) |
| Education Freedom Tax Credit Calculator (2027) | `/education-freedom-tax-credit-calculator/` | IRC §25F (P.L. 119-21 §70411): $1,700 cap per taxpayer, $3,400 married filing jointly (each spouse separate), state scholarship tax credit subtracted first, nonrefundable with 5-year FIFO carryforward; IRS IR-2026-154 · Notice 2027-3 · REG-117199-25 |
| US Federal Tax Refund Calculator (2026 Tax Year) | `/us-federal-tax-refund-calculator/` | IRS Rev. Proc. 2025-32 2026 brackets, standard deduction $16,100 / $32,200 / $24,150; Notice 2025-67 retirement limits; 2026 Schedule 8812 CTC $2,200 / ACTC $1,700 |
| UK Tax Refund Calculator 2026/27 | `/uk-tax-refund-calculator/` | UK 2026/27 (6 Apr 2026 – 5 Apr 2027) England/Wales/NI: Personal Allowance £12,570 (taper over £100,000), 20/40/45% Income Tax, Class 1 employee NI (category A) 8% £12,570–£50,270 + 2% above |
| Canada Tax Refund Calculator 2026 | `/canada-tax-refund-calculator/` | Canada 2026 federal: 14% lowest rate, brackets to $58,523 / $117,045 / $181,440 / $258,482, Basic Personal Amount $16,452 (credit at 14%), RRSP deduction |
| Australia Tax Refund Calculator 2026–27 | `/australia-tax-refund-calculator/` | ATO 2026–27 resident rates (and 2025–26): nil to $18,200, 15% to $45,000, $4,020 + 30% to $135,000, $37k/45% bases; LITO up to $700; 2% Medicare levy with $28,011–$35,013 shade-in |
| SaaS Renewal Waste Calculator | `/b2b-leak-calculators/saas-renewal-waste-calculator/` | Unused-seat waste, duplicate-tool saving, auto-renewal uplift risk 0–20%, notice deadlines 30/60/90 days; NY GOB § 5-903, FTC Negative Option Rule (FR 2026-02866), EU Directive 2011/83/EU, Zylo 2025 benchmark (basis 2026-12-30) |
| Failed-Payment Recovery Calculator | `/b2b-leak-calculators/failed-payment-recovery-calculator/` | Involuntary churn: MRR × failure rate 0.5–15%, current and scenario recovery rates, LTV, processing fee and tool cost; Stripe Smart Retries / customer emails / card updater, Recurly benchmarks (basis 2026-12-30) |
| Etsy Fee Calculator 2026 | `/etsy-fee-calculator/` | US Etsy Payments fees: listing $0.20, 6.5% transaction (incl. shipping), 3% + $0.25 processing, Offsite Ads 15%/12% capped at $100 |
| Stripe Refund Fee Calculator | `/stripe-refund-fee-calculator/` | US Stripe cards 2.9% + $0.30 (+1.5% intl, +1% FX), fee kept on refunds |
| Stripe Fee Calculator 2026 | `/stripe-fee-calculator/` | US Stripe cards 2.9% + $0.30, +0.5% manual entry, +1.5% intl, +1% FX, forward and reverse |
| Marketplace Payout Comparison | `/marketplace-payout-comparison-calculator/` | Local CSV upload (never leaves the browser) or manual/sample comparison of Etsy vs TikTok Shop vs Shopify |
| YouTube Sponsorship Rate Calculator 2026 | `/youtube-sponsorship-rate-calculator/` | Views × niche CPM, placement, usage rights 30/60/90d, exclusivity, whitelisting, agency cut |

All 42 tools are live in the hub catalog. Rates checked on each tool page (2026-12-23; US Federal Tax Refund Calculator, UK, Canada and Australia tax refund calculators 2026-12-25; Education Freedom Tax Credit Calculator §25F 2026-12-26; SaaS Renewal Waste Calculator and Failed-Payment Recovery Calculator 2026-12-30; AI Citation Readiness Checker and LLMs.txt + Robots.txt AI Crawler Generator 2026-12-31; Trump Account ($1,000 + Growth) Calculator 2027-01-01; Invoice Late Fee & Net Terms Calculator 2027-01-03).

## Structure

- `index.html` — hub: 42-tool catalog with search and category filters, FAQ
- `assets/style.css` — shared styles (responsive 390 / 768 / 1280, 44px+ touch targets)
- `sitemap.xml`, `robots.txt`, `favicon.svg`, `.nojekyll`
- one folder per live tool with `index.html` (client-side JS only)

## Privacy

All calculations and CSV parsing happen in the browser. The only network request is the Google Analytics (GA4) page tag, which records page views only — never inputs.
