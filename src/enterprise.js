// Enterprise Decision Assurance mode (Tencent use case 01 extension).
//
// The listings desk core stays untouched: this module reuses the same
// Telegraph checks and the same conservative answer reader, then turns
// the findings into an enterprise decision note. The note records the
// decision context, the initial lean, the evidence bought through
// Telegraph, the material risks, the missing information, and how the
// evidence changed the decision.
//
// Hunyuan note: this prototype does not call Hunyuan. The integration
// point is the CLI/note contract: a Hunyuan or Tencent Cloud ADP agent
// can invoke this mode, receive the decision note, and present it to
// the decision maker. Nothing here claims a live Hunyuan call.

import { createHash } from "node:crypto";
import { INTENTS } from "./config.js";
import { InputError, buildChecks, isAddress, readFinding } from "./checks.js";

export const DECISION_TYPES = [
  "supplier",
  "investment",
  "contract",
  "counterparty",
  "token-listing",
];

export const INITIAL_LEANS = ["approve", "conditional", "reject", "review"];

function cleanText(value, field, max) {
  const text = String(value ?? "").trim();
  if (!text) throw new InputError(`${field} is required.`);
  if (text.length > max) {
    throw new InputError(`${field} is too long; keep it under ${max} characters.`);
  }
  return text;
}

export function validateEnterpriseInput(input = {}) {
  const decisionType = input.decisionType ?? "counterparty";
  if (!DECISION_TYPES.includes(decisionType)) {
    throw new InputError(
      `unknown decision type "${decisionType}". Use one of: ${DECISION_TYPES.join(", ")}.`,
    );
  }
  const initialLean = input.initialLean ?? "review";
  if (!INITIAL_LEANS.includes(initialLean)) {
    throw new InputError(
      `unknown initial lean "${initialLean}". Use one of: ${INITIAL_LEANS.join(", ")}.`,
    );
  }
  const subject = cleanText(input.subject, "subject", 120);
  const question = cleanText(input.question, "question", 500);
  const claims = (input.claims ?? []).map((c) => cleanText(c, "claim", 300));
  if (claims.length > 8) throw new InputError("at most 8 claims per decision.");

  let token = null;
  if (input.token !== undefined && input.token !== null && input.token !== "") {
    if (!isAddress(input.token)) {
      throw new InputError(
        `not an EVM address: ${String(input.token).slice(0, 80)}. Give the counterparty/token address, or omit --token.`,
      );
    }
    token = input.token;
  }
  return {
    decisionType,
    subject,
    question,
    initialLean,
    claims,
    token,
    chain: input.chain ?? "base",
    social: input.social ?? null,
    block: input.block ?? null,
  };
}

function entitySanctionsCheck(input) {
  return {
    key: "entity",
    token: input.subject,
    social: input.social,
    intent: INTENTS.sanctions.id,
    label: "Counterparty sanctions screen",
    query: `Screen the entity named ${input.subject} against the OFAC SDN, OFAC non-SDN consolidated, UN Security Council, and EU consolidated financial sanctions lists. Report whether it matches any list, and name the list for each match.`,
  };
}

// Builds the investigation plan. With a token/counterparty address the
// plan is the listings-desk core plus a sanctions screen on the named
// entity. Without an address the plan is the entity screen, plus the
// social check when a handle is given. Every check still buys one
// Telegraph intent; nothing here invents evidence the intents cannot
// supply, and uncovered claims surface as missing information.
export function buildEnterpriseChecks(rawInput) {
  const input = validateEnterpriseInput(rawInput);
  const checks = [];
  if (input.token) {
    checks.push(
      ...buildChecks({
        token: input.token,
        chain: input.chain,
        social: input.social,
        block: input.block,
      }),
    );
  }
  checks.push(entitySanctionsCheck(input));
  if (!input.token && input.social) {
    const social = input.social.startsWith("@")
      ? input.social
      : `@${input.social}`;
    checks.push({
      key: "social",
      token: input.subject,
      social,
      intent: INTENTS.social.id,
      label: INTENTS.social.label,
      query: `Is ${social} a bot? Check posting cadence, follower-graph clustering, and coordination with other accounts, and report a verdict with the signals behind it.`,
    });
  }
  return checks;
}

export function readEnterpriseFinding(check, purchase) {
  if (check.key === "entity") {
    const finding = readFinding({ ...check, key: "sanctions" }, purchase);
    return { ...finding, key: "entity", label: check.label };
  }
  return readFinding(check, purchase);
}

const CLAIM_COVERAGE = [
  { keys: ["audit"], words: ["audit", "contract", "security", "vulnerab"] },
  { keys: ["sanctions", "entity"], words: ["sanction", "compliance", "ofac", "screen"] },
  { keys: ["wash"], words: ["liquidity", "volume", "wash", "trading", "market"] },
  { keys: ["onchain"], words: ["balance", "on-chain", "onchain", "treasury", "reserve"] },
  { keys: ["social"], words: ["community", "social", "followers", "engagement"] },
];

export function uncoveredClaims(claims, findings) {
  const covered = new Set(findings.map((f) => f.key));
  return claims.filter((claim) => {
    const lower = claim.toLowerCase();
    return !CLAIM_COVERAGE.some(
      (rule) =>
        rule.words.some((w) => lower.includes(w)) &&
        rule.keys.some((k) => covered.has(k)),
    );
  });
}

export function decideEnterprise(findings, input) {
  const blockers = [];
  const conditions = [];
  const materialRisks = [];
  const missingInfo = [];

  for (const f of findings) {
    if (f.outcome === "flag") {
      blockers.push(`${f.label}: ${f.summary}`);
      materialRisks.push(`${f.label}: ${f.summary}`);
    } else if (f.outcome === "caution") {
      materialRisks.push(`${f.label}: ${f.summary}`);
      conditions.push(`Resolve the ${f.label.toLowerCase()} caution before signing: ${f.summary}`);
    } else if (f.outcome === "inconclusive") {
      missingInfo.push(`${f.label} evidence could not be read as a clear result.`);
      conditions.push(`Obtain a readable ${f.label.toLowerCase()} result before signing.`);
    } else if (f.outcome === "failed") {
      missingInfo.push(`${f.label} check failed to run: ${f.summary}`);
      conditions.push(`Re-run the ${f.label.toLowerCase()} check before signing.`);
    }
  }
  for (const claim of uncoveredClaims(input.claims, findings)) {
    missingInfo.push(`No check in this run covers the claim: "${claim}"`);
  }

  let finalDecision;
  if (blockers.length > 0) finalDecision = "REJECT";
  else if (conditions.length > 0) finalDecision = "CONDITIONAL APPROVE";
  else finalDecision = "APPROVE";

  const leanWord = {
    approve: "APPROVE",
    conditional: "CONDITIONAL APPROVE",
    reject: "REJECT",
    review: "REVIEW",
  }[input.initialLean];
  const changed = leanWord !== finalDecision;
  const decisionChange = changed
    ? `Initial lean was ${leanWord}; after the Telegraph evidence the decision is ${finalDecision}.`
    : `Initial lean was ${leanWord}; the Telegraph evidence leaves the decision at ${finalDecision}.`;

  const nextSteps = [];
  if (finalDecision === "REJECT") {
    nextSteps.push("Do not proceed on the current terms; record the blocking evidence in the decision file.");
    nextSteps.push("Revisit only if the counterparty remediation is independently verified.");
  } else if (finalDecision === "CONDITIONAL APPROVE") {
    nextSteps.push(...conditions);
    nextSteps.push("Keep the conditions as signing gates, not post-signing follow-ups.");
  } else {
    nextSteps.push("Proceed to human sign-off with this note attached to the decision file.");
  }
  if (missingInfo.length > 0) {
    nextSteps.push("Close the missing-information items above before funds move.");
  }

  return { finalDecision, blockers, conditions, materialRisks, missingInfo, nextSteps, decisionChange };
}

export function enterpriseHash(note) {
  const body = JSON.stringify({
    decisionType: note.decisionType,
    subject: note.subject,
    question: note.question,
    initialLean: note.initialLean,
    finalDecision: note.finalDecision,
    findings: note.findings.map((f) => ({
      key: f.key,
      outcome: f.outcome,
      minerId: f.minerId,
      receiptHash: f.receiptHash,
      signalHash: f.signalHash,
      txHash: f.txHash,
      amountUsdc: f.amountUsdc,
    })),
    totalCostUsdc: note.totalCostUsdc,
  });
  return createHash("sha256").update(body).digest("hex");
}

export function buildEnterpriseNote({ input, findings, startedAt, finishedAt, wallet }) {
  const decision = decideEnterprise(findings, input);
  const note = {
    app: "ListingCheck Enterprise Decision Assurance",
    useCase: "Tencent 01 Enterprise Decision Assurance (Telegraph Hackathon Season II extension)",
    network: "testnet",
    decisionType: input.decisionType,
    subject: input.subject,
    question: input.question,
    initialLean: input.initialLean,
    claims: input.claims,
    token: input.token,
    chain: input.chain,
    social: input.social,
    startedAt,
    finishedAt,
    wallet,
    finalDecision: decision.finalDecision,
    decisionChange: decision.decisionChange,
    blockers: decision.blockers,
    conditions: decision.conditions,
    materialRisks: decision.materialRisks,
    missingInfo: decision.missingInfo,
    nextSteps: decision.nextSteps,
    findings,
    totalCostUsdc:
      Math.round(findings.reduce((sum, f) => sum + (f.amountUsdc ?? 0), 0) * 1e6) / 1e6,
    requests: findings.length,
    hunyuanIntegration:
      "Integration point only: a Hunyuan or Tencent Cloud ADP agent can invoke this mode and present the note. This testnet prototype makes no live Hunyuan call.",
  };
  note.verificationHash = enterpriseHash(note);
  return note;
}

function outcomeWord(outcome) {
  return { clear: "clear", flag: "FLAG", caution: "caution", inconclusive: "inconclusive", failed: "FAILED" }[outcome] ?? outcome;
}

export function renderEnterpriseMarkdown(note) {
  const lines = [];
  lines.push("# Enterprise decision note");
  lines.push("");
  lines.push(`Decision type: ${note.decisionType}`);
  lines.push(`Subject: ${note.subject}`);
  if (note.token) lines.push(`Counterparty/token address: \`${note.token}\` on ${note.chain}`);
  if (note.social) lines.push(`Social: ${note.social}`);
  lines.push(`Decision question: ${note.question}`);
  lines.push(`Initial lean: ${note.initialLean}`);
  if (note.claims.length > 0) {
    lines.push("Claims supplied by the decision maker:");
    for (const c of note.claims) lines.push(`- ${c}`);
  }
  lines.push(`Run: ${note.startedAt} to ${note.finishedAt} (UTC)`);
  lines.push("Network: testnet (Ethereum Sepolia payments, Telegraph devnode)");
  lines.push("");
  lines.push(`## Decision after evidence: ${note.finalDecision}`);
  lines.push("");
  lines.push(note.decisionChange);
  lines.push("");
  lines.push("## Material risks");
  lines.push("");
  if (note.materialRisks.length === 0) lines.push("- None found by the checks that ran.");
  for (const r of note.materialRisks) lines.push(`- ${r}`);
  lines.push("");
  lines.push("## Missing information");
  lines.push("");
  if (note.missingInfo.length === 0) lines.push("- None; every check returned a readable result and every claim was covered.");
  for (const m of note.missingInfo) lines.push(`- ${m}`);
  lines.push("");
  lines.push("## Next steps");
  lines.push("");
  for (const s of note.nextSteps) lines.push(`- ${s}`);
  lines.push("");
  lines.push("## Evidence bought through Telegraph");
  lines.push("");
  for (const f of note.findings) {
    lines.push(`### ${f.label}: ${outcomeWord(f.outcome)}`);
    lines.push("");
    lines.push(`Intent: \`${f.intent}\``);
    lines.push(`Miner: ${f.minerName || "unknown"} (id ${f.minerId || "unknown"}${f.minerRank ? `, rank #${f.minerRank}` : ""}, route ${f.route || "unknown"})`);
    lines.push(`Cost: $${f.amountUsdc.toFixed(2)} USDC (testnet)`);
    if (f.txHash) lines.push(`Payment: ${f.txUrl}`);
    else if (f.paymentRail === "escrow") lines.push("Payment: Telegraph escrow (charged to the escrow balance)");
    if (f.receiptHash) lines.push(`Receipt hash: ${f.receiptHash}`);
    if (f.signalHash) lines.push(`Signal hash: ${f.signalHash}`);
    lines.push("");
    lines.push(`Summary: ${f.summary}`);
    lines.push("");
    lines.push("Answer (verbatim, truncated to 2000 characters):");
    lines.push("");
    lines.push("```");
    lines.push(String(f.answer ?? "").slice(0, 2000));
    lines.push("```");
    lines.push("");
  }
  lines.push("## Cost line");
  lines.push("");
  lines.push(`Requests: ${note.requests}`);
  lines.push(`Total spent: $${note.totalCostUsdc.toFixed(2)} USDC (testnet)`);
  lines.push("");
  lines.push(`Verification hash: ${note.verificationHash}`);
  lines.push("");
  lines.push(`Hunyuan integration: ${note.hunyuanIntegration}`);
  lines.push("");
  lines.push(
    "This note is a testnet prototype built for a hackathon. It is not a business decision and not financial advice. A human decision maker checks the evidence before signing.",
  );
  return lines.join("\n");
}

// Demo scenario: an exchange listings committee leans APPROVE on a
// token counterparty that claims an audited contract, organic
// liquidity, and clean compliance. The fixture answers mirror the
// shape of the live 19 Nov 2026 testnet run: the audit answer cannot
// be read as clear, and wash trading reports 32% artificial volume.
// The evidence moves the decision to CONDITIONAL APPROVE.
export const ENTERPRISE_DEMO_INPUT = {
  decisionType: "token-listing",
  subject: "Example token issuer",
  question: "Should the exchange approve this token counterparty for listing?",
  initialLean: "approve",
  claims: [
    "The contract is audited and safe.",
    "Trading volume is organic liquidity.",
    "The issuer is sanctions compliant.",
  ],
  token: "0x833589fCD6eDb6E08f4c7C32D4f71B54bda02913",
  chain: "base",
  social: "@circle",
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
  latencyMs: 1000,
  answer,
});

export const ENTERPRISE_DEMO_FIXTURES = {
  audit: demoPurchase(
    "I cannot directly audit smart contracts on a live blockchain, so I cannot perform the requested audit for the contract at 0x833589fCD6eDb6E08f4c7C32D4f71B54bda02913 on Base.",
    "audit",
  ),
  onchain: demoPurchase(
    "The native-coin balance of address 0x833589fCD6eDb6E08f4c7C32D4f71B54bda02913 on ethereum is 124000000 Gwei.",
    "onchain",
  ),
  sanctions: demoPurchase(
    '{"name":"0x833589fCD6eDb6E08f4c7C32D4f71B54bda02913","matched":false,"matches":null}',
    "sanctions",
  ),
  wash: demoPurchase(
    "Wash trading analysis for token 0x833589fCD6eDb6E08f4c7C32D4f71B54bda02913: circular transfers between affiliated wallets account for 32% of volume.",
    "wash",
  ),
  social: demoPurchase(
    '{"account":"@circle","verdict":"likely_human","bot_score":null}',
    "social",
  ),
  entity: demoPurchase(
    '{"name":"Example token issuer","matched":false,"matches":null}',
    "entity",
  ),
};

export function runEnterpriseDemo(rawInput = {}) {
  const input = validateEnterpriseInput({ ...ENTERPRISE_DEMO_INPUT, ...rawInput });
  const checks = buildEnterpriseChecks(input);
  const findings = checks.map((check) =>
    readEnterpriseFinding(check, ENTERPRISE_DEMO_FIXTURES[check.key]),
  );
  const note = buildEnterpriseNote({
    input,
    findings,
    startedAt: new Date().toISOString(),
    finishedAt: new Date().toISOString(),
    wallet: "demo (no wallet used)",
  });
  note.demo = true;
  return { note, markdown: renderEnterpriseMarkdown(note) };
}
