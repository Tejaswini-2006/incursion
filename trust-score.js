/**
 * CivicWatch GW-3 — Trust Score & Pattern Anomaly Monitor (trust-score.js)
 *
 * Weights (exact specification):
 *   - 40% Verified Closure rate
 *   - 30% SLA Compliance rate
 *   - 20% Fix Durability (not reopened within 30-day warranty)
 *   - 10% Citizen Rating (1-5 scaled to 0-100)
 */

import { evaluateSLA, getNow } from "./sla-warranty.js";
import { evaluateThreeLocks } from "./closure-engine.js";

const DEFAULT_NEUTRAL_RATING = 3.5;

const DEPT_BY_ISSUE = {
  "Pothole": "Roads & Infrastructure",
  "Open Manhole": "Drainage & Sewerage",
  "Garbage Overflow": "Sanitation",
  "Broken Streetlight": "Electrical / Streetlights",
  "Water Leakage": "Water Supply"
};

export function inferDepartment(complaint) {
  return complaint.department || DEPT_BY_ISSUE[complaint.issueType] || "General";
}

export function computeTrustScore(complaints = [], nowMs = getNow()) {
  const list = Array.isArray(complaints) ? complaints : [];
  if (list.length === 0) {
    return {
      total: 0,
      trustScore: 0,
      verifiedClosurePct: 0,
      slaCompliancePct: 0,
      durabilityPct: 0,
      ratingPct: 0,
      flags: []
    };
  }

  let closedCount = 0;
  let verifiedClosedCount = 0;
  let slaCompliantCount = 0;
  let breachedCount = 0;
  let reopenedCount = 0;
  let duplicatePhotoRejections = 0;
  let adminOverrideCount = 0;
  let ratingSum = 0;
  let ratingCount = 0;
  let totalOverdueHours = 0;

  for (const c of list) {
    const sla = evaluateSLA(c, nowMs);
    if (!sla.isBreached && !sla.breachedOnClose) {
      slaCompliantCount++;
    } else {
      breachedCount++;
      totalOverdueHours += sla.overdueHours;
    }

    const isAdminOverride =
      Boolean(c.adminOverride) ||
      (c.closure && c.closure.derivedStatus === "ADMIN_OVERRIDE") ||
      (Array.isArray(c.history) && c.history.some((h) => h.status === "ADMIN_OVERRIDE"));

    if (isAdminOverride) {
      adminOverrideCount++;
    }

    const isClosed = c.status === "VERIFIED_CLOSED" || c.status === "Resolved";
    if (isClosed) {
      closedCount++;
      if (!isAdminOverride) {
        if (c.status === "VERIFIED_CLOSED" || (c.closure && c.closure.derivedStatus === "VERIFIED_CLOSED")) {
          verifiedClosedCount++;
        } else if (c.lockState || c.closure) {
          const locks = evaluateThreeLocks(c.closure || c.lockState, nowMs);
          if (locks.allPassed) verifiedClosedCount++;
        }
      }
    }

    if (c.status === "REOPENED_WARRANTY" || c.reopenedInWarranty) {
      reopenedCount++;
    }

    if (c.lockState) {
      const locks = evaluateThreeLocks(c.lockState, nowMs);
      if (locks.lock1.hashCheck && locks.lock1.hashCheck.isDuplicate) {
        duplicatePhotoRejections++;
      }
    }

    const r = Number(c.citizenRating);
    if (Number.isFinite(r) && r >= 1 && r <= 5) {
      ratingSum += r;
      ratingCount++;
    }
  }

  const verifiedClosurePct = Math.round((verifiedClosedCount / list.length) * 100);
  const slaCompliancePct = Math.round((slaCompliantCount / list.length) * 100);
  const durabilityBase = Math.max(1, closedCount + reopenedCount);
  const durabilityPct = Math.round(
    Math.max(0, (1 - reopenedCount / durabilityBase) * 100)
  );
  const avgRating = ratingCount > 0 ? ratingSum / ratingCount : DEFAULT_NEUTRAL_RATING;
  const ratingPct = Math.round((avgRating / 5) * 100);

  const trustScore = Math.round(
    verifiedClosurePct * 0.4 +
      slaCompliancePct * 0.3 +
      durabilityPct * 0.2 +
      ratingPct * 0.1
  );

  const flags = [];
  if (duplicatePhotoRejections > 0) {
    flags.push({
      code: "SUSPICIOUS_CLOSURE_EVIDENCE",
      severity: "high",
      label: `${duplicatePhotoRejections} reused/duplicate photo flag(s)`
    });
  }
  if (closedCount > 0 && verifiedClosedCount === 0 && list.length >= 2) {
    flags.push({
      code: "UNVERIFIED_CLOSURE_PATTERN",
      severity: "medium",
      label: "Closures recorded without 3-lock verification"
    });
  }
  const avgOverdue = breachedCount > 0 ? totalOverdueHours / breachedCount : 0;
  if (breachedCount / list.length >= 0.4 || avgOverdue > 24) {
    flags.push({
      code: "CHRONIC_DELAY",
      severity: "high",
      label: `Chronic delay (${breachedCount}/${list.length} SLA breached)`
    });
  }
  if (reopenedCount > 0) {
    flags.push({
      code: "REPEAT_FAILURE_HOTSPOT",
      severity: "high",
      label: `${reopenedCount} repeat failure(s) within 30-day warranty`
    });
  }
  if (adminOverrideCount > 0) {
    flags.push({
      code: "ADMIN_OVERRIDE_CLOSURE",
      severity: "high",
      label: `${adminOverrideCount} admin override force-close(s)`
    });
  }

  return {
    total: list.length,
    closedCount,
    verifiedClosedCount,
    breachedCount,
    reopenedCount,
    trustScore,
    verifiedClosurePct,
    slaCompliancePct,
    durabilityPct,
    ratingPct,
    avgRating: Number(avgRating.toFixed(1)),
    flags
  };
}

export function computeGroupedTrustScores(complaints = [], groupBy = "ward", nowMs = getNow()) {
  const buckets = {};
  for (const c of complaints || []) {
    let key = "Unknown";
    if (groupBy === "ward") key = c.ward || "Unknown";
    else if (groupBy === "department") key = inferDepartment(c);
    else if (groupBy === "contractor") key = c.contractor || "Unassigned";
    if (!buckets[key]) buckets[key] = [];
    buckets[key].push(c);
  }

  return Object.entries(buckets)
    .map(([name, items]) => ({ name, ...computeTrustScore(items, nowMs) }))
    .sort((a, b) => a.trustScore - b.trustScore);
}
