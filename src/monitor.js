// Continuous counterparty monitoring. A watchlist of counterparties is
// re-screened on each heartbeat pass; the monitor keeps the last
// verdict per counterparty and raises an alert only when a verdict
// changes, so an always-on agent (OpenClaw, Hermes, or any heartbeat
// loop) can run it every cycle without spamming its operator.
//
// State is plain JSON the caller persists between passes. Each pass
// buys one sanctions screen per watchlist entry through the injected
// purchase function; the demo runs two fixture passes to show a
// counterparty flipping from clear to flagged.

import { InputError } from "./checks.js";
import { buildScreenCheck } from "./acp-service.js";
import { readFinding } from "./checks.js";

export function validateWatchlist(entries) {
  if (!Array.isArray(entries) || entries.length === 0) {
    throw new InputError("watchlist must be a non-empty array of counterparties.");
  }
  return entries.map((entry, i) => {
    const entity = typeof entry?.entity === "string" ? entry.entity.trim() : "";
    if (!entity) {
      throw new InputError(`watchlist entry ${i} has no entity name or address.`);
    }
    return { entity, note: entry.note ?? null };
  });
}

// One monitoring pass. previousState maps entity -> last outcome
// ("clear" | "flag" | "inconclusive" | "failed"). Alerts fire on a new
// flag, a cleared flag, or any other outcome change; an unchanged
// verdict stays silent.
export async function runMonitorPass(watchlist, previousState = {}, purchaseFn) {
  const entries = validateWatchlist(watchlist);
  const state = {};
  const alerts = [];
  const findings = [];
  for (const entry of entries) {
    const check = buildScreenCheck(entry.entity);
    const purchase = await purchaseFn(check);
    const finding = readFinding(check, purchase);
    findings.push(finding);
    state[entry.entity] = finding.outcome;
    const before = previousState[entry.entity] ?? null;
    if (before !== null && before !== finding.outcome) {
      alerts.push({
        entity: entry.entity,
        from: before,
        to: finding.outcome,
        summary: finding.summary,
        severity: finding.outcome === "flag" ? "high" : "info",
      });
    } else if (before === null && finding.outcome === "flag") {
      alerts.push({
        entity: entry.entity,
        from: null,
        to: finding.outcome,
        summary: finding.summary,
        severity: "high",
      });
    }
  }
  return { state, alerts, findings };
}

const demoPurchase = (answer) => ({
  route: "demo",
  minerId: "demo-sanctions",
  minerName: "Demo sanctions miner",
  minerRank: null,
  amountUsdc: 0.01,
  txHash: "",
  txUrl: "",
  receiptHash: "",
  signalHash: "",
  latencyMs: 800,
  answer,
});

export const MONITOR_DEMO_WATCHLIST = [
  { entity: "Example Trading Ltd", note: "supplier" },
  { entity: "Example Logistics BV", note: "carrier" },
];

// Pass 1: both clear. Pass 2: the carrier is newly listed, so exactly
// one high-severity alert fires and the supplier stays silent.
export async function runMonitorDemo() {
  const pass1 = async (check) =>
    demoPurchase(`{"name":"${check.token}","matched":false,"matches":null}`);
  const pass2 = async (check) =>
    check.token === "Example Logistics BV"
      ? demoPurchase('{"name":"Example Logistics BV","matched":true,"matches":["EU consolidated"]}')
      : demoPurchase(`{"name":"${check.token}","matched":false,"matches":null}`);

  const first = await runMonitorPass(MONITOR_DEMO_WATCHLIST, {}, pass1);
  const second = await runMonitorPass(MONITOR_DEMO_WATCHLIST, first.state, pass2);

  const lines = [
    "# Continuous counterparty monitoring (demo)",
    "",
    `Watchlist: ${MONITOR_DEMO_WATCHLIST.map((e) => e.entity).join(", ")}.`,
    "",
    "Pass 1: all counterparties clear, no alerts.",
    "Pass 2 alerts:",
  ];
  for (const a of second.alerts) {
    lines.push(`- [${a.severity}] ${a.entity}: ${a.from} -> ${a.to}. ${a.summary}`);
  }
  if (second.alerts.length === 0) lines.push("- none");
  lines.push("", "Demo fixtures only; no network purchase was made.");
  return { first, second, markdown: lines.join("\n") };
}
