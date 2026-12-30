/**
 * CivicWatch — Fixed-Seed Evaluation Suite (evaluation.js)
 * Generates 300 labelled synthetic test cases and runs the REAL SLA escalation
 * and closure-validation code (no hardcoded metrics).
 */

import { evaluateSLA, getSLAPolicy } from "./sla-warranty.js";
import { evaluateThreeLocks } from "./closure-engine.js";
import { evaluateSuspiciousClosure, buildRemarkCounts } from "./patterns.js";

const EVALUATION_SEED = 20270401;
const ISSUE_TYPES = [
  "Open Manhole",
  "Water Leakage",
  "Pothole",
  "Garbage Overflow",
  "Broken Streetlight"
];
const WARDS = ["Ward A", "Ward B", "Ward C"];

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function randomHex16(rand) {
  let out = "";
  for (let i = 0; i < 16; i++) {
    out += Math.floor(rand() * 16).toString(16);
  }
  return out;
}

export function generateSeededTestSet(count = 300, seed = EVALUATION_SEED) {
  const rand = mulberry32(seed);
  const nowMs = Date.UTC(2027, 0, 15, 12, 0, 0);
  const cases = [];

  for (let i = 0; i < count; i++) {
    const issueType = ISSUE_TYPES[Math.floor(rand() * ISSUE_TYPES.length)];
    const ward = WARDS[Math.floor(rand() * WARDS.length)];
    const policy = getSLAPolicy(issueType);

    // Ground-truth escalation label
    const shouldEscalate = rand() < 0.45;
    const elapsedHours = shouldEscalate
      ? policy.slaHours * (1.05 + rand() * 2.1)
      : policy.slaHours * (0.08 + rand() * 0.85);
    const createdMs = nowMs - elapsedHours * 3600000;

    // Ground-truth fake closure label
    const isFakeClosure = rand() < 0.35;
    const beforeHash = randomHex16(rand);
    let afterHash = randomHex16(rand);
    let closureRemark = `Ticket EVAL-${String(i + 1).padStart(3, "0")}: replaced damaged ${issueType.toLowerCase()} section in ${ward} and verified on-site.`;
    let gpsDistanceMeters = Math.round(rand() * 35);
    let closedMs = createdMs + elapsedHours * 3600000;
    let adminOverride = false;

    if (isFakeClosure) {
      const mode = Math.floor(rand() * 4);
      if (mode === 0) {
        // Reused identical photo
        afterHash = beforeHash;
      } else if (mode === 1) {
        // Generic / too-short remark
        closureRemark = rand() < 0.5 ? "done" : "fixed";
      } else if (mode === 2) {
        // Closed in <10% of SLA window
        closedMs = createdMs + policy.slaHours * 0.04 * 3600000;
      } else {
        // Admin force-close override
        adminOverride = true;
      }
    }

    cases.push({
      id: `EVAL-${String(i + 1).padStart(3, "0")}`,
      complaintId: `EVAL-${String(i + 1).padStart(3, "0")}`,
      issueType,
      ward,
      status: shouldEscalate ? "In Progress" : "Resolved",
      createdAt: createdMs,
      closedAt: closedMs,
      closureRemark,
      beforeHash,
      afterHash,
      adminOverride,
      reports: 1 + Math.floor(rand() * 8),
      lockState: {
        evidence: {
          hasLivePhoto: true,
          capturedAtMs: nowMs - 2 * 3600000,
          gpsDistanceMeters,
          beforeHash,
          afterHash
        },
        citizen: { decision: isFakeClosure ? "NOT_FIXED" : "FIXED", reason: isFakeClosure ? "Still present" : "" },
        community: { confirmVotes: isFakeClosure ? 0 : 2, disputeVotes: isFakeClosure ? 1 : 0, requiredVotes: 2 }
      },
      labels: { shouldEscalate, isFakeClosure }
    });
  }

  return { cases, nowMs, seed };
}

function binaryMetrics(pairs) {
  let tp = 0;
  let fp = 0;
  let fn = 0;
  let tn = 0;
  for (const { expected, predicted } of pairs) {
    if (expected && predicted) tp++;
    else if (!expected && predicted) fp++;
    else if (expected && !predicted) fn++;
    else tn++;
  }
  const total = Math.max(1, pairs.length);
  const accuracy = Number((((tp + tn) / total) * 100).toFixed(1));
  const precision = tp + fp > 0 ? Number(((tp / (tp + fp)) * 100).toFixed(1)) : 0;
  const recall = tp + fn > 0 ? Number(((tp / (tp + fn)) * 100).toFixed(1)) : 0;
  const f1 =
    precision + recall > 0
      ? Number(((2 * precision * recall) / (precision + recall)).toFixed(1))
      : 0;
  return { tp, fp, fn, tn, total: pairs.length, accuracy, precision, recall, f1 };
}

export function runEvaluationSuite(count = 300, seed = EVALUATION_SEED) {
  const { cases, nowMs } = generateSeededTestSet(count, seed);
  const remarkCounts = buildRemarkCounts(cases);

  const escalationPairs = [];
  const civicWatchFakePairs = [];
  const baselineTrustAllPairs = [];
  const baselineUnder1DayPairs = [];

  for (const c of cases) {
    // 1. Run REAL SLA escalation code
    const sla = evaluateSLA({ ...c, status: "In Progress" }, nowMs);
    escalationPairs.push({
      expected: c.labels.shouldEscalate,
      predicted: sla.isBreached
    });

    // 2. Run REAL 3-Lock + Suspicious Closure rules
    const locks = evaluateThreeLocks(c.lockState, nowMs);
    const sus = evaluateSuspiciousClosure({ ...c, status: "Resolved" }, remarkCounts, nowMs);
    const predictedFake =
      Boolean(locks.lock1.hashCheck && locks.lock1.hashCheck.isDuplicate) ||
      sus.isSuspicious;

    civicWatchFakePairs.push({
      expected: c.labels.isFakeClosure,
      predicted: predictedFake
    });

    // Baseline (a): trust every Resolved (never flag fake)
    baselineTrustAllPairs.push({
      expected: c.labels.isFakeClosure,
      predicted: false
    });

    // Baseline (b): flag only closures under 1 day (24h)
    const closeHours = (c.closedAt - c.createdAt) / 3600000;
    baselineUnder1DayPairs.push({
      expected: c.labels.isFakeClosure,
      predicted: closeHours < 24
    });
  }

  return {
    generatedAt: new Date().toISOString(),
    seed,
    totalCases: cases.length,
    escalation: binaryMetrics(escalationPairs),
    closureDetection: {
      civicWatch: binaryMetrics(civicWatchFakePairs),
      baselineTrustEveryResolved: binaryMetrics(baselineTrustAllPairs),
      baselineUnderOneDay: binaryMetrics(baselineUnder1DayPairs)
    },
    limitations: [
      "Ground-truth labels (shouldEscalate, isFakeClosure) are generated synthetically using a fixed seed (20270401).",
      "SLA breach rules reflect deterministic policy thresholds rather than field-audited municipal logs.",
      "Real-world accuracy requires benchmarking against independently inspected human-audited municipal complaints."
    ]
  };
}
