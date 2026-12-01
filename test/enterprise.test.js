import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { InputError } from "../src/checks.js";
import {
  buildEnterpriseChecks,
  buildEnterpriseNote,
  decideEnterprise,
  enterpriseHash,
  readEnterpriseFinding,
  renderEnterpriseMarkdown,
  runEnterpriseDemo,
  uncoveredClaims,
  validateEnterpriseInput,
} from "../src/enterprise.js";

const TOKEN = "0x833589fCD6eDb6E08f4c7C32D4f71B54bda02913";

const baseInput = {
  decisionType: "counterparty",
  subject: "Example token issuer",
  question: "Should we onboard this counterparty?",
  initialLean: "approve",
  claims: ["The contract is audited and safe."],
  token: TOKEN,
  chain: "base",
  social: "@circle",
};

describe("enterprise input validation", () => {
  it("accepts a full decision context", () => {
    const input = validateEnterpriseInput(baseInput);
    assert.equal(input.decisionType, "counterparty");
    assert.equal(input.initialLean, "approve");
    assert.equal(input.token, TOKEN);
  });

  it("requires subject and question", () => {
    assert.throws(() => validateEnterpriseInput({ question: "q" }), InputError);
    assert.throws(() => validateEnterpriseInput({ subject: "s" }), InputError);
  });

  it("rejects unknown decision types and leans", () => {
    assert.throws(
      () => validateEnterpriseInput({ ...baseInput, decisionType: "merger" }),
      InputError,
    );
    assert.throws(
      () => validateEnterpriseInput({ ...baseInput, initialLean: "maybe" }),
      InputError,
    );
  });

  it("rejects a bad counterparty address but allows omitting it", () => {
    assert.throws(
      () => validateEnterpriseInput({ ...baseInput, token: "0x123" }),
      InputError,
    );
    assert.equal(
      validateEnterpriseInput({ ...baseInput, token: undefined }).token,
      null,
    );
  });
});

describe("buildEnterpriseChecks", () => {
  it("reuses the listing core and adds the entity screen", () => {
    const checks = buildEnterpriseChecks(baseInput);
    assert.deepEqual(
      checks.map((c) => c.key),
      ["audit", "onchain", "sanctions", "wash", "social", "entity"],
    );
    const entity = checks.find((c) => c.key === "entity");
    assert.match(entity.query, /entity named Example token issuer/);
    assert.equal(entity.intent, "SANCTIONS_SCREENING_MATCH_GENERAL");
  });

  it("screens the named entity without a token address", () => {
    const checks = buildEnterpriseChecks({ ...baseInput, token: undefined });
    assert.deepEqual(
      checks.map((c) => c.key),
      ["entity", "social"],
    );
  });
});

describe("decideEnterprise", () => {
  const finding = (key, outcome, summary = "") => ({
    key,
    outcome,
    label: key,
    summary,
  });
  const input = validateEnterpriseInput(baseInput);

  it("approves when every check is clear", () => {
    const d = decideEnterprise(
      [finding("audit", "clear"), finding("entity", "clear")],
      input,
    );
    assert.equal(d.finalDecision, "APPROVE");
    assert.match(d.decisionChange, /leaves the decision at APPROVE/);
  });

  it("moves approve to conditional approve on caution and inconclusive evidence", () => {
    const d = decideEnterprise(
      [
        finding("audit", "inconclusive"),
        finding("wash", "caution", "32% of volume is artificial."),
        finding("entity", "clear"),
      ],
      input,
    );
    assert.equal(d.finalDecision, "CONDITIONAL APPROVE");
    assert.match(d.decisionChange, /Initial lean was APPROVE/);
    assert.match(d.decisionChange, /decision is CONDITIONAL APPROVE/);
    assert.ok(d.materialRisks.length >= 1);
    assert.ok(d.missingInfo.length >= 1);
    assert.ok(d.conditions.length >= 2);
  });

  it("rejects on a blocking flag", () => {
    const d = decideEnterprise(
      [finding("entity", "flag", "The answer reports a sanctions list match.")],
      input,
    );
    assert.equal(d.finalDecision, "REJECT");
    assert.ok(d.blockers.length >= 1);
  });

  it("reports claims no check covers as missing information", () => {
    const findings = [finding("audit", "clear")];
    const uncovered = uncoveredClaims(
      ["The contract is audited.", "The supplier holds ISO 9001 certification."],
      findings,
    );
    assert.deepEqual(uncovered, ["The supplier holds ISO 9001 certification."]);
  });
});

describe("enterprise note", () => {
  it("hashes the note and renders the decision change", () => {
    const input = validateEnterpriseInput(baseInput);
    const checks = buildEnterpriseChecks(input);
    const findings = checks.map((check) =>
      readEnterpriseFinding(check, {
        answer:
          check.key === "wash"
            ? "Circular transfers account for 32% of volume."
            : check.key === "audit"
              ? "I cannot perform the requested audit."
              : check.key === "onchain"
                ? `The balance of ${TOKEN} is 124000000 Gwei.`
                : check.key === "social"
                  ? '{"account":"@circle","verdict":"likely_human"}'
                  : '{"matched":false,"matches":null}',
        amountUsdc: 0.01,
      }),
    );
    const note = buildEnterpriseNote({
      input,
      findings,
      startedAt: "2026-11-29T00:00:00.000Z",
      finishedAt: "2026-11-29T00:01:00.000Z",
      wallet: "0xabc",
    });
    assert.equal(note.finalDecision, "CONDITIONAL APPROVE");
    assert.match(note.verificationHash, /^[0-9a-f]{64}$/);
    assert.equal(note.verificationHash, enterpriseHash(note));
    const md = renderEnterpriseMarkdown(note);
    assert.match(md, /Decision after evidence: CONDITIONAL APPROVE/);
    assert.match(md, /Material risks/);
    assert.match(md, /Missing information/);
    assert.match(md, /no live Hunyuan call/);
    assert.match(md, /Total spent: \$0\.06 USDC/);
  });
});

describe("enterprise demo", () => {
  it("shows the evidence changing an approve lean to conditional approve", () => {
    const { note, markdown } = runEnterpriseDemo();
    assert.equal(note.demo, true);
    assert.equal(note.initialLean, "approve");
    assert.equal(note.finalDecision, "CONDITIONAL APPROVE");
    assert.equal(note.findings.length, 6);
    assert.equal(note.totalCostUsdc, 0.06);
    assert.match(markdown, /Enterprise decision note/);
    assert.match(markdown, /32% of volume/);
  });
});
