// Verified autonomous procurement. A procurement agent prepares a
// supplier payment only after buying a sanctions screen on the
// supplier through Telegraph and applying a written policy: a flagged
// supplier is blocked, an unreadable screen holds the payment, and
// anything above the auto-approval limit needs a human approver.
//
// The output is a payment instruction marked simulated. This module
// never moves money and holds no card or bank credentials; in a real
// deployment the instruction would go to the operator's existing
// payment rail (for example a Visa-based agent payment flow) only
// after the verdict here allows it.

import { InputError, readFinding } from "./checks.js";
import { buildScreenCheck } from "./acp-service.js";

export const PROCUREMENT_POLICY = {
  autoApproveLimitUsdc: 500,
  blockOnSanctionsFlag: true,
  holdOnUnreadableScreen: true,
};

export function validateInvoice(invoice = {}) {
  const supplier = typeof invoice.supplier === "string" ? invoice.supplier.trim() : "";
  if (!supplier) throw new InputError("supplier is required.");
  const amount = Number(invoice.amountUsdc);
  if (!Number.isFinite(amount) || amount <= 0) {
    throw new InputError("amountUsdc must be a positive number.");
  }
  const invoiceId = typeof invoice.invoiceId === "string" ? invoice.invoiceId.trim() : "";
  if (!invoiceId) throw new InputError("invoiceId is required.");
  return {
    supplier,
    amountUsdc: amount,
    invoiceId,
    category: invoice.category ?? null,
  };
}

export function decideProcurement(invoice, finding, policy = PROCUREMENT_POLICY) {
  const reasons = [];
  if (policy.blockOnSanctionsFlag && finding.outcome === "flag") {
    reasons.push("Supplier sanctions screen reported a list match.");
    return { verdict: "BLOCK", reasons };
  }
  if (finding.outcome === "failed") {
    reasons.push("Supplier sanctions screen failed to run, so the payment cannot be verified.");
  } else if (finding.outcome === "inconclusive" && policy.holdOnUnreadableScreen) {
    reasons.push("Supplier sanctions screen could not be read as a clear result.");
  } else if (finding.outcome === "caution") {
    reasons.push(`Supplier sanctions screen returned a cautionary result: ${finding.summary}`);
  }
  if (invoice.amountUsdc > policy.autoApproveLimitUsdc) {
    reasons.push(
      `Invoice amount ${invoice.amountUsdc} USDC is above the ${policy.autoApproveLimitUsdc} USDC auto-approval limit.`,
    );
  }
  if (reasons.length > 0) return { verdict: "HOLD_FOR_APPROVAL", reasons };
  return {
    verdict: "PAY",
    reasons: ["Supplier screen is clear and the amount is within the auto-approval limit."],
  };
}

// Runs one invoice through verification. purchaseFn(check) buys the
// sanctions screen; the returned instruction is simulated and carries
// the evidence and cost so finance can audit the decision.
export async function runProcurement(invoice, purchaseFn, policy = PROCUREMENT_POLICY) {
  const valid = validateInvoice(invoice);
  const check = buildScreenCheck(valid.supplier);
  const purchase = await purchaseFn(check);
  const finding = readFinding(check, purchase);
  const { verdict, reasons } = decideProcurement(valid, finding, policy);
  return {
    invoice: valid,
    verdict,
    reasons,
    evidence: {
      outcome: finding.outcome,
      summary: finding.summary,
      costUsdc: finding.amountUsdc ?? 0,
      receiptHash: finding.receiptHash ?? "",
    },
    instruction: {
      simulated: true,
      payee: valid.supplier,
      amountUsdc: valid.amountUsdc,
      reference: valid.invoiceId,
      releasable: verdict === "PAY",
    },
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

export const PROCUREMENT_DEMO_INVOICES = [
  { supplier: "Example Trading Ltd", amountUsdc: 120, invoiceId: "INV-2001", category: "office supplies" },
  { supplier: "Example Trading Ltd", amountUsdc: 4000, invoiceId: "INV-2002", category: "equipment" },
  { supplier: "Flagged Example Person", amountUsdc: 80, invoiceId: "INV-2003", category: "services" },
];

export async function runProcurementDemo() {
  const purchaseFn = async (check) =>
    check.token === "Flagged Example Person"
      ? demoPurchase('{"name":"Flagged Example Person","matched":true,"matches":["OFAC SDN"]}')
      : demoPurchase(`{"name":"${check.token}","matched":false,"matches":null}`);
  const results = [];
  for (const invoice of PROCUREMENT_DEMO_INVOICES) {
    results.push(await runProcurement(invoice, purchaseFn));
  }
  const lines = [
    "# Verified autonomous procurement (demo)",
    "",
    `Policy: auto-approve up to ${PROCUREMENT_POLICY.autoApproveLimitUsdc} USDC; block flagged suppliers; hold unreadable screens.`,
    "",
  ];
  for (const r of results) {
    lines.push(
      `- ${r.invoice.invoiceId} (${r.invoice.supplier}, ${r.invoice.amountUsdc} USDC): **${r.verdict}**. ${r.reasons.join(" ")}`,
    );
  }
  lines.push("", "Instructions are simulated; no payment was made. Demo fixtures only.");
  return { results, markdown: lines.join("\n") };
}
