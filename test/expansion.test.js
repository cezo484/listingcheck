import assert from "node:assert/strict";
import test from "node:test";

import {
  buildSolanaChecks,
  decideSolana,
  isSolanaAddress,
  runSolanaDemo,
  validatePaymentInput,
} from "../src/solana-verify.js";
import {
  SERVICE_MANIFEST,
  handleScreenRequest,
  runAcpDemo,
  validateScreenRequest,
} from "../src/acp-service.js";
import { runMonitorDemo, runMonitorPass } from "../src/monitor.js";
import {
  decideProcurement,
  runProcurement,
  runProcurementDemo,
  validateInvoice,
} from "../src/procurement.js";
import { InputError } from "../src/checks.js";

const purchase = (answer) => ({
  route: "demo",
  minerId: "demo",
  minerName: "Demo miner",
  minerRank: null,
  amountUsdc: 0.01,
  txHash: "",
  txUrl: "",
  receiptHash: "",
  signalHash: "",
  latencyMs: 10,
  answer,
});

// --- Solana pre-payment verification ---

test("isSolanaAddress accepts base58 32-byte addresses and rejects others", () => {
  assert.equal(isSolanaAddress("7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU"), true);
  assert.equal(isSolanaAddress("EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v"), true);
  assert.equal(isSolanaAddress("0x833589fCD6eDb6E08f4c7C32D4f71B54bda02913"), false);
  assert.equal(isSolanaAddress("not-an-address"), false);
  assert.equal(isSolanaAddress("11111111111111111111111111111111"), true);
});

test("validatePaymentInput rejects bad counterparty and amount", () => {
  assert.throws(() => validatePaymentInput({ counterparty: "x", amountUsdc: 5 }), InputError);
  assert.throws(
    () =>
      validatePaymentInput({
        counterparty: "7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU",
        amountUsdc: 0,
      }),
    InputError,
  );
});

test("buildSolanaChecks buys sanctions always and mint risk only with a mint", () => {
  const withMint = buildSolanaChecks({
    counterparty: "7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU",
    mint: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v",
    amountUsdc: 10,
  });
  assert.deepEqual(withMint.map((c) => c.key), ["sanctions", "mint-risk"]);
  const solOnly = buildSolanaChecks({
    counterparty: "7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU",
    amountUsdc: 10,
  });
  assert.deepEqual(solOnly.map((c) => c.key), ["sanctions"]);
});

test("solana demo approves an all-clear payment under the threshold", () => {
  const { report } = runSolanaDemo();
  assert.equal(report.verdict, "APPROVE");
  assert.equal(report.totalCostUsdc, 0.02);
});

test("decideSolana rejects on a sanctions flag and holds large payments", () => {
  const flagged = [{ key: "sanctions", label: "s", outcome: "flag", summary: "" }];
  assert.equal(decideSolana(flagged, { amountUsdc: 5 }).verdict, "REJECT");
  const clear = [{ key: "sanctions", label: "s", outcome: "clear", summary: "" }];
  assert.equal(decideSolana(clear, { amountUsdc: 50_000 }).verdict, "HOLD");
  assert.equal(decideSolana(clear, { amountUsdc: 5 }).verdict, "APPROVE");
});

// --- ACP sanctions service ---

test("manifest prices the offering and names its schemas", () => {
  assert.equal(SERVICE_MANIFEST.name, "cachet-sanctions-screen");
  assert.ok(SERVICE_MANIFEST.priceUsdc > 0);
  assert.deepEqual(SERVICE_MANIFEST.inputSchema.required, ["entity"]);
});

test("validateScreenRequest requires an entity", () => {
  assert.throws(() => validateScreenRequest({}), InputError);
  assert.deepEqual(validateScreenRequest({ entity: " Acme " }), { entity: "Acme" });
});

test("handleScreenRequest returns a structured verdict with cost", async () => {
  const res = await handleScreenRequest({ entity: "Acme" }, async () =>
    purchase('{"name":"Acme","matched":false,"matches":null}'),
  );
  assert.equal(res.matched, false);
  assert.equal(res.verdict, "clear");
  assert.equal(res.costUsdc, 0.01);
  assert.equal(res.priceUsdc, SERVICE_MANIFEST.priceUsdc);
});

test("acp demo screens one clear and one flagged entity", async () => {
  const { responses, revenueUsdc, costUsdc } = await runAcpDemo();
  assert.equal(responses.length, 2);
  assert.equal(responses[0].matched, false);
  assert.equal(responses[1].matched, true);
  assert.ok(revenueUsdc > costUsdc);
});

// --- Continuous monitoring ---

test("monitor alerts only on a verdict change", async () => {
  const watchlist = [{ entity: "Acme" }, { entity: "Beta" }];
  const clearFn = async () => purchase('{"matched":false,"matches":null}');
  const first = await runMonitorPass(watchlist, {}, clearFn);
  assert.equal(first.alerts.length, 0);
  const flipFn = async (check) =>
    check.token === "Beta"
      ? purchase('{"matched":true,"matches":["OFAC SDN"]}')
      : purchase('{"matched":false,"matches":null}');
  const second = await runMonitorPass(watchlist, first.state, flipFn);
  assert.equal(second.alerts.length, 1);
  assert.equal(second.alerts[0].entity, "Beta");
  assert.equal(second.alerts[0].severity, "high");
});

test("monitor demo produces exactly one high alert on pass 2", async () => {
  const { second } = await runMonitorDemo();
  assert.equal(second.alerts.length, 1);
  assert.equal(second.alerts[0].to, "flag");
});

// --- Verified procurement ---

test("validateInvoice requires supplier, amount, and invoice id", () => {
  assert.throws(() => validateInvoice({ amountUsdc: 5, invoiceId: "INV-1" }), InputError);
  assert.throws(() => validateInvoice({ supplier: "Acme", amountUsdc: -1, invoiceId: "INV-1" }), InputError);
});

test("decideProcurement blocks flags, holds large invoices, pays small clear ones", () => {
  const clear = { outcome: "clear", summary: "" };
  const flag = { outcome: "flag", summary: "" };
  assert.equal(decideProcurement({ amountUsdc: 10 }, flag).verdict, "BLOCK");
  assert.equal(decideProcurement({ amountUsdc: 5000 }, clear).verdict, "HOLD_FOR_APPROVAL");
  assert.equal(decideProcurement({ amountUsdc: 10 }, clear).verdict, "PAY");
});

test("runProcurement returns a simulated, releasable instruction only on PAY", async () => {
  const res = await runProcurement(
    { supplier: "Acme", amountUsdc: 10, invoiceId: "INV-9" },
    async () => purchase('{"name":"Acme","matched":false,"matches":null}'),
  );
  assert.equal(res.verdict, "PAY");
  assert.equal(res.instruction.simulated, true);
  assert.equal(res.instruction.releasable, true);
});

test("procurement demo covers PAY, HOLD_FOR_APPROVAL, and BLOCK", async () => {
  const { results } = await runProcurementDemo();
  assert.deepEqual(
    results.map((r) => r.verdict),
    ["PAY", "HOLD_FOR_APPROVAL", "BLOCK"],
  );
});
