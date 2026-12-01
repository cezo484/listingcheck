// Virtuals ACP sanctions intelligence offering. Cachet's sanctions
// screening capability is packaged as a priced agent service: another
// agent discovers the offering from the manifest, sends an entity to
// screen, and gets back a structured verdict with the evidence and the
// cost of the underlying Telegraph purchase.
//
// The handler takes an injected purchase function so the same code path
// serves the live Telegraph client and the offline demo fixtures. The
// service sells one thing only, a sanctions screen, and says so in the
// manifest; it never invents a verdict when the purchased answer
// cannot be read.

import { INTENTS } from "./config.js";
import { InputError, readFinding } from "./checks.js";
import { ledgerEntry } from "./ledger.js";

export const SERVICE_MANIFEST = {
  name: "cachet-sanctions-screen",
  title: "Sanctions screening",
  description:
    "Screens a person, entity, or wallet address against the OFAC SDN, OFAC non-SDN consolidated, UN Security Council, and EU consolidated financial sanctions lists, using intelligence bought through Telegraph. Returns a structured matched / not matched verdict with the evidence summary and purchase receipt.",
  priceUsdc: 0.05,
  inputSchema: {
    type: "object",
    required: ["entity"],
    properties: {
      entity: {
        type: "string",
        description: "Person or entity name, or a wallet address to screen.",
      },
    },
  },
  outputSchema: {
    type: "object",
    properties: {
      entity: { type: "string" },
      matched: { type: ["boolean", "null"] },
      verdict: { type: "string", enum: ["clear", "flag", "inconclusive", "failed"] },
      summary: { type: "string" },
      costUsdc: { type: "number" },
      receiptHash: { type: "string" },
    },
  },
  sla: "Single purchased Telegraph request per screen; unreadable answers return inconclusive, never a pass.",
};

export function validateScreenRequest(request = {}) {
  const entity = typeof request.entity === "string" ? request.entity.trim() : "";
  if (!entity) {
    throw new InputError("entity is required: give a person or entity name, or a wallet address.");
  }
  if (entity.length > 200) {
    throw new InputError("the entity is too long; keep it under 200 characters.");
  }
  return { entity };
}

export function buildScreenCheck(entity) {
  return {
    key: "sanctions",
    token: entity,
    social: null,
    intent: INTENTS.sanctions.id,
    label: INTENTS.sanctions.label,
    query: `Screen the entity named ${entity} against the OFAC SDN, OFAC non-SDN consolidated, UN Security Council, and EU consolidated financial sanctions lists. Report whether it matches any list, and name the list for each match.`,
  };
}

// Runs one paid screen. purchaseFn(check) must return a Telegraph
// purchase object; in production that is the TelegraphClient ask, in
// the demo it is a fixture. The response carries the verdict, the
// evidence summary, what the intelligence cost, and the ledger entry
// so the operator can reconcile revenue against cost.
export async function handleScreenRequest(request, purchaseFn) {
  const { entity } = validateScreenRequest(request);
  const check = buildScreenCheck(entity);
  const purchase = await purchaseFn(check);
  const finding = readFinding(check, purchase);
  const matched =
    finding.outcome === "flag" ? true : finding.outcome === "clear" ? false : null;
  return {
    entity,
    matched,
    verdict: finding.outcome,
    summary: finding.summary,
    costUsdc: finding.amountUsdc ?? 0,
    priceUsdc: SERVICE_MANIFEST.priceUsdc,
    receiptHash: finding.receiptHash ?? "",
    minerName: finding.minerName ?? "",
    ledger: ledgerEntry(purchase, check),
  };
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

export const ACP_DEMO_FIXTURES = {
  "Example Trading Ltd": demoPurchase(
    '{"name":"Example Trading Ltd","matched":false,"matches":null}',
  ),
  "Flagged Example Person": demoPurchase(
    '{"name":"Flagged Example Person","matched":true,"matches":["OFAC SDN"]}',
  ),
};

// Demo: two agent requests, one clear and one flagged, then the
// operator accounting line (revenue at list price against the
// intelligence cost actually paid).
export async function runAcpDemo() {
  const purchaseFn = async (check) => ACP_DEMO_FIXTURES[check.token];
  const responses = [];
  for (const entity of Object.keys(ACP_DEMO_FIXTURES)) {
    responses.push(await handleScreenRequest({ entity }, purchaseFn));
  }
  const revenueUsdc = responses.length * SERVICE_MANIFEST.priceUsdc;
  const costUsdc = responses.reduce((sum, r) => sum + r.costUsdc, 0);
  const lines = [
    "# ACP sanctions screening service (demo)",
    "",
    `Offering: ${SERVICE_MANIFEST.name} at ${SERVICE_MANIFEST.priceUsdc} USDC per screen.`,
    "",
  ];
  for (const r of responses) {
    lines.push(
      `- ${r.entity}: matched=${r.matched}, verdict=${r.verdict}. ${r.summary}`,
    );
  }
  lines.push(
    "",
    `Revenue at list price: ${revenueUsdc.toFixed(2)} USDC. Intelligence cost: ${costUsdc.toFixed(2)} USDC.`,
    "Demo fixtures only; no network purchase was made.",
  );
  return { responses, revenueUsdc, costUsdc, markdown: lines.join("\n") };
}
