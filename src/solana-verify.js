// Solana institutional pre-payment verification. Before an institution
// releases a Solana payment, this module buys two pieces of intelligence
// through Telegraph (a sanctions screen on the counterparty and a
// mint-risk read on the token being paid in) and turns them into an
// APPROVE / HOLD / REJECT assurance report with a cost line.
//
// The module never sends a transaction. It verifies a planned payment;
// releasing funds stays with the institution's own payment system and a
// human signer. Demo mode runs on fixtures with no network.

import { INTENTS } from "./config.js";
import { InputError, readFinding } from "./checks.js";

const BASE58 = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";

// A Solana address is a base58 string that decodes to exactly 32 bytes.
export function isSolanaAddress(value) {
  if (typeof value !== "string" || value.length < 32 || value.length > 44) {
    return false;
  }
  let bytes = [0];
  for (const ch of value) {
    const idx = BASE58.indexOf(ch);
    if (idx === -1) return false;
    let carry = idx;
    for (let i = 0; i < bytes.length; i += 1) {
      carry += bytes[i] * 58;
      bytes[i] = carry & 0xff;
      carry >>= 8;
    }
    while (carry > 0) {
      bytes.push(carry & 0xff);
      carry >>= 8;
    }
  }
  let leadingZeros = 0;
  while (leadingZeros < value.length && value[leadingZeros] === "1") {
    leadingZeros += 1;
  }
  // Strip most-significant zero bytes; an all-"1" string is the zero
  // value and contributes no numeric bytes beyond its leading zeros.
  while (bytes.length > 0 && bytes[bytes.length - 1] === 0) bytes.pop();
  return bytes.length + leadingZeros === 32;
}

// Payments above this size always need a human approver, even when every
// check is clear. It is a policy constant, not a market figure.
export const HUMAN_APPROVAL_THRESHOLD_USDC = 10_000;

export function validatePaymentInput(input = {}) {
  const { counterparty, mint, amountUsdc, purpose } = input;
  if (!isSolanaAddress(counterparty)) {
    throw new InputError(
      `not a Solana address: ${String(counterparty).slice(0, 80)}. Give the counterparty wallet address in base58.`,
    );
  }
  if (mint !== undefined && mint !== null && !isSolanaAddress(mint)) {
    throw new InputError(
      `not a Solana mint address: ${String(mint).slice(0, 80)}. Give the token mint address in base58, or omit it for a SOL payment.`,
    );
  }
  const amount = Number(amountUsdc);
  if (!Number.isFinite(amount) || amount <= 0) {
    throw new InputError("amountUsdc must be a positive number.");
  }
  if (purpose !== undefined && purpose !== null && String(purpose).length > 200) {
    throw new InputError("the purpose is too long; keep it under 200 characters.");
  }
  return {
    counterparty,
    mint: mint ?? null,
    amountUsdc: amount,
    purpose: purpose ?? null,
  };
}

// Two purchased checks. The sanctions intent screens the counterparty
// address as the named entity, exactly as the listing desk does. The
// mint-risk check buys the audit intent with a Solana-specific question
// about mint and freeze authority; without a mint (a SOL payment) it
// does not run.
export function buildSolanaChecks(rawInput) {
  const input = validatePaymentInput(rawInput);
  const checks = [
    {
      key: "sanctions",
      token: input.counterparty,
      social: null,
      intent: INTENTS.sanctions.id,
      label: "Counterparty sanctions screen",
      query: `Screen the entity named ${input.counterparty} against the OFAC SDN, OFAC non-SDN consolidated, UN Security Council, and EU consolidated financial sanctions lists. Report whether it matches any list, and name the list for each match.`,
    },
  ];
  if (input.mint) {
    checks.push({
      key: "mint-risk",
      token: input.mint,
      social: null,
      intent: INTENTS.audit.id,
      label: "Token mint risk",
      query: `Inspect the Solana token mint ${input.mint}. Does it still have an active mint authority or freeze authority, and can supply be increased or accounts frozen by a single key? Report each authority with its current state, or state clearly that both authorities are revoked.`,
    });
  }
  return checks;
}

// Reads the mint-risk answer. An active mint or freeze authority is a
// flag: one key can inflate supply or freeze the payment after release.
// Unreadable answers stay inconclusive, never a pass.
export function readMintRiskFinding(check, purchase) {
  const base = readFinding({ ...check, key: "audit" }, purchase);
  const answer = (purchase?.answer ?? "").toLowerCase();
  if (!purchase || purchase.status === "failed") {
    return { ...base, key: "mint-risk", label: check.label };
  }
  if (/revoked|no (mint|freeze) authority|authority (is|are) (none|null|revoked)/.test(answer)) {
    return {
      ...base,
      key: "mint-risk",
      label: check.label,
      outcome: "clear",
      summary: "The answer reports mint and freeze authority revoked.",
    };
  }
  if (/(mint|freeze) authority (is )?(active|retained|held|present)|can (mint|freeze)/.test(answer)) {
    return {
      ...base,
      key: "mint-risk",
      label: check.label,
      outcome: "flag",
      summary: "The answer reports an active mint or freeze authority on the token.",
    };
  }
  return {
    ...base,
    key: "mint-risk",
    label: check.label,
    outcome: "inconclusive",
    summary: "The answer could not be read as a clear authority state.",
  };
}

export function readSolanaFinding(check, purchase) {
  if (check.key === "mint-risk") return readMintRiskFinding(check, purchase);
  return readFinding(check, purchase);
}

// Decision rules, in order. A sanctions flag or an active mint/freeze
// authority rejects the payment. Anything unreadable, failed, or above
// the human-approval threshold holds it. Only an all-clear report under
// the threshold approves, and even then a human signer releases funds.
export function decideSolana(findings, input) {
  const byKey = Object.fromEntries(findings.map((f) => [f.key, f]));
  const reasons = [];
  if (byKey.sanctions?.outcome === "flag") {
    reasons.push("Counterparty sanctions screen reported a list match.");
  }
  if (byKey["mint-risk"]?.outcome === "flag") {
    reasons.push("Token mint risk check reported an active mint or freeze authority.");
  }
  if (reasons.length > 0) return { verdict: "REJECT", reasons };

  for (const f of findings) {
    if (f.outcome === "failed") {
      reasons.push(`${f.label} check failed to run, so the verification is incomplete.`);
    } else if (f.outcome === "inconclusive") {
      reasons.push(`${f.label} check returned an answer that could not be read as a clear result.`);
    } else if (f.outcome === "caution") {
      reasons.push(`${f.label} check returned a cautionary result: ${f.summary}`);
    }
  }
  if (input.amountUsdc > HUMAN_APPROVAL_THRESHOLD_USDC) {
    reasons.push(
      `Payment size ${input.amountUsdc} USDC is above the ${HUMAN_APPROVAL_THRESHOLD_USDC} USDC human-approval threshold.`,
    );
  }
  if (reasons.length > 0) return { verdict: "HOLD", reasons };
  return {
    verdict: "APPROVE",
    reasons: ["Every check came back clear. A human signer still releases the payment."],
  };
}

export function buildSolanaReport({ input, findings, startedAt, finishedAt }) {
  const { verdict, reasons } = decideSolana(findings, input);
  return {
    kind: "solana-prepayment-verification",
    counterparty: input.counterparty,
    mint: input.mint,
    amountUsdc: input.amountUsdc,
    purpose: input.purpose,
    verdict,
    reasons,
    findings,
    totalCostUsdc: findings.reduce((sum, f) => sum + (f.amountUsdc ?? 0), 0),
    startedAt,
    finishedAt,
  };
}

export function renderSolanaMarkdown(report) {
  const lines = [
    "# Solana pre-payment verification",
    "",
    `- Counterparty: ${report.counterparty}`,
    `- Token mint: ${report.mint ?? "SOL (native)"}`,
    `- Amount: ${report.amountUsdc} USDC equivalent`,
    `- Purpose: ${report.purpose ?? "not stated"}`,
    `- Verdict: **${report.verdict}**`,
    "",
    "## Reasons",
    ...report.reasons.map((r) => `- ${r}`),
    "",
    "## Evidence",
  ];
  for (const f of report.findings) {
    lines.push(
      `- ${f.label} (${f.intent}): ${f.outcome}. ${f.summary} Cost ${f.amountUsdc} USDC.`,
    );
  }
  lines.push("", `Total intelligence cost: ${report.totalCostUsdc} USDC.`);
  lines.push(
    "This report verifies a planned payment. It does not send one; a human signer releases funds.",
  );
  return lines.join("\n");
}

export const SOLANA_DEMO_INPUT = {
  counterparty: "7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU",
  mint: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v",
  amountUsdc: 2500,
  purpose: "Supplier settlement, invoice INV-1042",
};

const demoPurchase = (answer, minerName) => ({
  route: "demo",
  minerId: `demo-${minerName}`,
  minerName: `Demo ${minerName} miner`,
  minerRank: null,
  amountUsdc: 0.01,
  txHash: "",
  txUrl: "",
  receiptHash: "",
  signalHash: "",
  latencyMs: 900,
  answer,
});

export const SOLANA_DEMO_FIXTURES = {
  sanctions: demoPurchase(
    '{"name":"7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU","matched":false,"matches":null}',
    "sanctions",
  ),
  "mint-risk": demoPurchase(
    "The Solana token mint EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v has its mint authority revoked and freeze authority revoked; supply cannot be increased by a single key.",
    "mint-risk",
  ),
};

export function runSolanaDemo(rawInput = {}) {
  const input = validatePaymentInput({ ...SOLANA_DEMO_INPUT, ...rawInput });
  const checks = buildSolanaChecks(input);
  const findings = checks.map((check) =>
    readSolanaFinding(check, SOLANA_DEMO_FIXTURES[check.key]),
  );
  const report = buildSolanaReport({
    input,
    findings,
    startedAt: new Date().toISOString(),
    finishedAt: new Date().toISOString(),
  });
  report.demo = true;
  return { report, markdown: renderSolanaMarkdown(report) };
}
