# Telegraph Season II expansion — working report (1 Dec 2026)

Deadline: 4 Dec 2026 02:59 TRT (extended). Nothing was submitted,
posted, or sent to anyone in this work. All builds are fixture-safe:
no network purchases, no real funds, no wallet keys in code, no
on-chain transactions.

## 1. Cachet infrastructure found

- No Cachet miner code exists in the workspace or memory files. A
  workspace-wide grep for "cachet" returned only unrelated
  node_modules noise, and ~/memory/ has no Cachet record. The 83 paid
  requests from external wallets therefore belong to miner
  infrastructure outside this workspace (presumably Mehmet's Telegraph
  miner registration); it cannot be reused as code here.
- The reusable intelligence core in this workspace is ListingCheck's:
  - `src/telegraph.js` — paid-ask client (escrow rail first, x402
    fallback), live 402 price guard, per-call and run budget caps,
    engine/direct routing, receipt/signal hashes.
  - `src/checks.js` — five Intent checks (contract audit, on-chain
    metric, sanctions screen, wash trading, social bot) with
    conservative answer reading (unreadable = inconclusive, never a
    pass).
  - `src/enterprise.js` — Tencent 01 decision-note mode.
  - `src/memo.js`, `src/ledger.js` — deterministic verdicts, cost
    lines, run ledger.
  - Canonical Intent ids in `src/config.js` (SANCTIONS_SCREENING_MATCH_GENERAL
    is the workhorse for the expansion products).

## 2. Mission requirements

Exact texts for use cases #52 and #31 could not be retrieved: they
live in the organizers' Discord showcase thread, which is not
readable from here, and local records do not contain them. What local
records do establish (memory/2026-11-29.md, memory/2026-12-01.md):

- Use-case families: Tencent 01-03, Virtuals 07-09 (ACP Intelligence
  Marketplace / Independent Agent Commerce Evaluation / Autonomous
  Intelligence Businesses), Visa 10 (Visa CLI x Telegraph), Monad
  13-15, NVIDIA 16-18 (later renumbered 22-28), OpenClaw & Hermes
  19-20 (Native Integration / Independent Agent Task Verification),
  ByteDance 34-38, Statseeker 39-44, P2P.org 45-49, plus Solana,
  Alibaba, Ethereum, Animoca ranges. #52 most plausibly sits in the
  Solana range and #31 in the Alibaba/Ethereum/Virtuals/Animoca
  range, but this is inference, not verified text.
- The organizer message itself names the encouraged products, and
  those definitions were used as the build spec: Solana institutional
  transaction assurance and pre-payment verification, Tencent
  enterprise decision assurance (already built), Visa verified
  autonomous procurement, Virtuals autonomous intelligence businesses
  offering sanctions intelligence through ACP, and continuous
  counterparty monitoring through OpenClaw and Hermes.
- Season II entry requirements (rules, re-checked 1 Dec): at least
  one genuine autonomous machine-to-machine Telegraph purchase with
  receipts, run instructions, a 2-5 minute demo, a short commercial
  summary, testnet/production separation stated. ListingCheck's
  existing entry already carries the live purchase evidence; the
  expansion products reuse the same purchase path.

## 3. Built and tested

Four new products, each a complete working module with CLI demo and
tests, reusing the core above:

1. **Solana pre-payment verification** (`src/solana-verify.js`,
   `npm run solana-demo`). Validates base58 Solana addresses, buys a
   counterparty sanctions screen and a token mint/freeze-authority
   read, and returns APPROVE / HOLD / REJECT with evidence and cost.
   Payments above 10,000 USDC always hold for a human approver. It
   never sends a transaction.
2. **ACP sanctions screening service** (`src/acp-service.js`,
   `npm run acp-demo`). Priced offering manifest
   (`cachet-sanctions-screen`, 0.05 USDC/screen), structured
   matched/not-matched responses, ledger entries, and
   revenue-versus-cost accounting.
3. **Continuous counterparty monitoring** (`src/monitor.js`,
   `npm run monitor-demo`). Watchlist re-screening per heartbeat
   pass with JSON state; alerts only on verdict changes. Demo shows
   one counterparty flipping clear -> flag with a single
   high-severity alert.
4. **Verified autonomous procurement** (`src/procurement.js`,
   `npm run procurement-demo`). Supplier-invoice verification under a
   written policy: flagged suppliers blocked, unreadable screens
   held, amounts above 500 USDC need a human approver. Output is a
   simulated payment instruction; no money moves, no card
   credentials held.

Tests: `npm test` — 92 pass, 0 fail (77 original + 15 new in
`test/expansion.test.js`). All four demos run offline and print
their reports. One base58 zero-byte edge case was found by the new
tests and fixed in `isSolanaAddress`.

## 4. Submission pack updates

- `submission-answers.md` section 9 added: each product mapped to
  its mission/use case with run commands and honest scope notes.
- `demo/expansion-narration.txt`: 2-3 minute narration script for an
  expansion demo video. No video was recorded or uploaded.
- `README.md`: the four new demo commands documented.

## 5. What remains

- Record and upload an expansion demo video (script ready), then add
  its public link to submission-answers.md section 2/9.
- Push the new code to the public repo (cezo484/listingcheck) so the
  reviewer link carries the expansion; local folder is ahead of the
  repo until pushed.
- Optional live testnet runs of the four products through the real
  Telegraph client (needs the testnet wallet/escrow path already
  used by ListingCheck; no real funds).
- #52/#31 exact texts: if Mehmet can paste them from Discord, map
  the products to those numbers explicitly in the pack.
- Submit before 4 Dec 2026 02:59 TRT through the H2 site path;
  submission itself still needs Mehmet's explicit approval.

## 6. Realistic submission state

ListingCheck (Mission 01 + Tencent 01) plus four tested expansion
products is a materially stronger entry than the single-mission
package: it now covers the Solana, Virtuals ACP, OpenClaw/Hermes
monitoring, and Visa procurement use cases the organizers asked for,
each with a working demo and receipts-based evidence story. The
main risks are unchanged: the final submission still has not been
sent, the expansion demo video does not exist yet, and the public
repo does not yet contain the new code. All three are closable
before the deadline.
