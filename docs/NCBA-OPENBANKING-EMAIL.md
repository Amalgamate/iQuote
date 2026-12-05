Subject: Open Banking V2 UAT — static IP, callback URL and Paybill disbursement model

Hi [Name],

Following your note and the UAT pack (guide v3.1, Postman collection, credentials) — all received.

**Static IP for whitelisting:** `185.127.16.124`
**Callback URL to register:** `https://iquote.trendscore.co.ke/api/webhooks/ncba/openbanking` (JSON POST, acknowledges with 200 immediately, processes async per §9.8)

We plan a **single Paybill** for collection — the account number carries the workspace and invoice reference — and **bank-to-wallet / PesaLink disbursement** from the NCBA account behind it. That raises five things we need confirmed before we start:

1. **Base URL** — the guide says `openbankingtest.api.ncbagroup.com`, your Postman collection uses `openbanking-test.mau.ncbagroup.com`. Which is live for our UAT user?
2. **Disbursement on behalf of third parties** — are we approved to pay out to our merchant customers (or their suppliers on their instruction) from our NCBA account? If an agreement or licence is needed, tell us what and we'll follow it.
3. **Settlement** — can the Paybill settle into the same NCBA account we disburse from? And is a sub-merchant or aggregator arrangement available, so the M-Pesa prompt shows the merchant's trading name rather than ours?
4. **Bank-to-wallet limits** — the guide gives the minimum as "KES 50 per guide; Hakikisha returns 5.0 – TBC" and the maximum as KES 250,000. Please confirm the minimum, and whether the 250,000 is **per transaction or per day**. If a higher-limit route exists for wallet payouts, we'd like to know.
5. **PesaLink duplicates** — we'll send the same value in `TransactionID` and `channelReference` per R2. Which field is checked? And confirming R4: on a timeout with no response, query status first and resend only with the **same** reference.

Also, when available: PesaLink participant codes, RTGS purpose codes, and current UAT test data (the guide notes meters and e-slips expire). Plus the subscription-key rotation policy.

We won't be testing the IMT routes — no inbound remittance customers — so please confirm that's acceptable for UAT completion.

One housekeeping item: the UAT password and subscription key came over email. We haven't put them in source control and won't, but please rotate both once our cycle ends and send replacements through your secure channel.

We'll run token and Transaction Checker first, then validation, then bank-to-wallet and PesaLink end to end, and share the §10.2 execution record as we go.

Thanks,

Rico
iQuote — TrendSCORE
