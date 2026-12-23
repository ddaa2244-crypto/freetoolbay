# FreeToolBay — free browser tools for sellers, freelancers & creators

Free calculators and utilities that run entirely in the browser. No signup, no account, and nothing you enter is uploaded to a server.

- Hub: https://ddaa2244-crypto.github.io/freetoolbay/
- Hosting: GitHub Pages (main branch root)

## Live now (5 of 30)

| Tool | Path | Rate basis |
|---|---|---|
| Etsy Fee Calculator 2026 | `/etsy-fee-calculator/` | US Etsy Payments fees: listing $0.20, 6.5% transaction (incl. shipping), 3% + $0.25 processing, Offsite Ads 15%/12% capped at $100 |
| Stripe Refund Fee Calculator | `/stripe-refund-fee-calculator/` | US Stripe cards 2.9% + $0.30 (+1.5% intl, +1% FX), fee kept on refunds |
| Stripe Fee Calculator 2026 | `/stripe-fee-calculator/` | US Stripe cards 2.9% + $0.30, +0.5% manual entry, +1.5% intl, +1% FX, forward and reverse |
| Marketplace Payout Comparison | `/marketplace-payout-comparison-calculator/` | Local CSV upload (never leaves the browser) or manual/sample comparison of Etsy vs TikTok Shop vs Shopify |
| YouTube Sponsorship Rate Calculator 2026 | `/youtube-sponsorship-rate-calculator/` | Views × niche CPM, placement, usage rights 30/60/90d, exclusivity, whitelisting, agency cut |

The other 25 tools are listed in the hub catalog as "Coming soon". Rates checked 2026-12-23.

## Structure

- `index.html` — hub: 5 live tools, 30-tool catalog with search and category filters, FAQ
- `assets/style.css` — shared styles (responsive 390 / 768 / 1280, 44px+ touch targets)
- `sitemap.xml`, `robots.txt`, `favicon.svg`, `.nojekyll`
- one folder per live tool with `index.html` (client-side JS only)

## Privacy

All calculations and CSV parsing happen in the browser. The only network request is the Google Analytics (GA4) page tag, which records page views only — never inputs.
