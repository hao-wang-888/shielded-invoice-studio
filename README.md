# Shielded Invoice Studio

**BNB Chain Privacy Hackathon · AnomaPay track (“Onchain Privacy Made Easy”, $10,000 pool)**
Deadline: **2027-01-15 23:59 UTC = 2027-01-16 07:59 Asia/Shanghai** · Judging ends 2027-01-22 23:59 UTC
Official: https://www.bnbchain.org/en/blog/introducing-the-bnb-chain-privacy-hackathon-with-65-000-in-base-prizes
Register/submit: HackQuest (linked from the official post)

## Problem
Freelancers and small merchants who get paid in stablecoins on BNB Chain publish their whole
business: every client, rate, invoice and month of income is visible to anyone with a block
explorer. That is a safety and competitiveness problem, and it stops people using on-chain payments.

## What this does
A zero-install web app that makes private invoicing understandable and usable:

1. **Create a private invoice** — seller, client, description, amount, due date.
   Each field is committed with its own salted SHA-256 hash; the invoice root binds them together.
2. **Selective disclosure** — the payer sees only the fields the seller chooses
   (e.g. amount + description, not the client list). Everyone else sees nothing.
3. **Public vs shielded comparison** — side-by-side of what a normal transfer leaks vs a
   shielded (AnomaPay-style) transfer.
4. **Accounting receipt** — the owner exports a JSON receipt revealing fields + salts;
   anyone (accountant, auditor) can verify it against the commitment. Privacy without
   breaking bookkeeping or tax filing.
5. **Privacy leak checker** — paste a payment memo, get a leak score and warnings about
   amounts, invoice numbers, client names, wallet addresses, purpose and dates.
6. **Payer payment link** — a shareable `#pay=` link whose payload contains *only* the
   disclosed fields (hidden fields and salts are never in the link — unit-tested).
   Opening it shows the payer view and a simulated shielded payment.
7. **Invoice book** — invoices persist in `localStorage` only; mark paid/unpaid,
   outstanding totals per token, load/delete. Nothing is uploaded anywhere.
8. **Receipt verification for third parties** — paste any receipt JSON to verify it;
   a built-in "tamper the amount" button shows verification failing.
9. **60-second guided demo + scenario presets** (freelancer / payroll / merchant)
   so judges see the whole flow without instructions.

## Run it
No build step, no dependencies:

```bash
cd bnb-hackathon
python3 -m http.server 8000   # then open http://localhost:8000
# or simply open index.html in a browser
node test.mjs                 # 12 unit tests: commitments, links, receipts, leak checker
```

## Honest scope
This is a **working UX/intent-layer prototype**, not a settlement system:
- No wallet connection, no network calls, no real funds. Data never leaves the browser.
- Commitments demonstrate selective disclosure; they are **not** zero-knowledge proofs.
- Real private settlement is designed to plug into **AnomaPay** shielded transfers on BNB Chain:
  invoice = payment intent → payer mints into the shielded pool → shielded transfer →
  seller burns back to an EVM wallet when needed (docs: https://docs.anoma.net/anoma-pay-introduction ,
  transfers: https://docs.anoma.net/transfers). Gas can be paid in the payment token (gas abstraction).

## Roadmap to production
1. AnomaPay SDK integration: payment-link generation + shielded transfer status polling.
2. Recurring invoices / payroll batches for small teams.
3. Receipt templates per jurisdiction (VAT/GST fields), CSV export for accounting tools.
4. Optional view-key sharing for auditors with expiry.
5. Signed payment links (seller keypair) so payers can authenticate the request.

## Why AnomaPay track
The track explicitly welcomes technical builds, LLM-assisted projects and non-code entries that
make on-chain privacy easier to use or understand. This entry is LLM-assisted and says so.
