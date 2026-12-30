/**
 * CivicWatch — Explainable Patterns, Pseudonyms & Suspicious Closure Rules (patterns.js)
 * Computes per-department and per-officer metrics without exposing personal identifiers.
 */

import { evaluateSLA, getNow } from "./sla-warranty.js";
import { compareBeforeAfterHash } from "./triage.js";
import { inferDepartment } from "./trust-score.js";

const GENERIC_REMARKS = new Set([
  "done",
  "fixed",
  "ok",
  "okay",
  "resolved",
  "completed",
  "closed",
  "matter closed",
  "matter closed.",
  "forwarded to concerned desk",
  "forwarded to concerned desk.",
  "issue resolved",
  "work done",
  "completed work",
  "fixed now"
]);

export function toOfficerPseudonym(rawIdentity) {
  const raw = String(rawIdentity || "").trim();
  const upper = raw.toUpperCase();
  if (!raw || raw.toLowerCase() === "unassigned") return "Unassigned";
  // Preserve already-assigned pseudonym IDs (e.g. OFF-101..OFF-202)
  if (/^OFF-(?!000$)\d{3}$/.test(upper)) return upper;
  let hash = 2166136261;
  const input = raw.toLowerCase();
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const num = (Math.abs(hash) % 899) + 100;
  return `OFF-${String(num).padStart(3, "0")}`;
}

function toMs(val) {
  if (val === null || val === undefined || val === "") return null;
  if (typeof val === "number" && Number.isFinite(val)) return val;
  if (typeof val.toMillis === "function") return val.toMillis();
  const parsed = Date.parse(val);
  return Number.isNaN(parsed) ? null : parsed;
}

function normalizeRemark(text) {
  return String(text || "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ");
}

export function buildRemarkCounts(complaints = []) {
  const counts = {};
  for (const c of complaints) {
    const r = normalizeRemark(c.closureRemark);
    if (!r) continue;
    counts[r] = (counts[r] || 0) + 1;
  }
  return counts;
}

/**
 * Explainable suspicious-closure rule engine.
 * Never accuses guilt; flags records "For human review" with the exact rules fired.
 */
export function evaluateSuspiciousClosure(complaint, remarkCounts = {}, nowMs = getNow()) {
  const rulesFired = [];
  const isClosed =
    complaint.status === "Resolved" ||
    complaint.status === "VERIFIED_CLOSED" ||
    complaint.status === "Resolution Submitted";

  if (!isClosed) {
    return { isSuspicious: false, rulesFired, label: "Normal" };
  }

  // Rule 1: Generic or too short closure remark
  const rawRemark = normalizeRemark(complaint.closureRemark);
  // Only check closure remark on genuinely closed complaints (never open ones)
  const hasClosedStatus =
    complaint.status === "Resolved" ||
    complaint.status === "VERIFIED_CLOSED";

  if (hasClosedStatus && (rawRemark.length < 15 || GENERIC_REMARKS.has(rawRemark))) {
    rulesFired.push("Generic or too-short remark (<15 chars)");
  }

  // Rule 2: Same remark reused on >= 3 complaints
  if (rawRemark && (remarkCounts[rawRemark] || 0) >= 3) {
    rulesFired.push(`Duplicate remark reused (${remarkCounts[rawRemark]} complaints)`);
  }

  // Rule 3: Closed in under 10% of SLA time
  const sla = evaluateSLA(complaint, nowMs);
  const createdMs = toMs(complaint.createdAt);
  const closedMs = toMs(complaint.closedAt);
  if (createdMs !== null && closedMs !== null && closedMs >= createdMs) {
    const elapsedHours = (closedMs - createdMs) / 3600000;
    if (elapsedHours < sla.slaHours * 0.1) {
      rulesFired.push(`Closed in <10% of SLA time (${elapsedHours.toFixed(1)}h of ${sla.slaHours}h)`);
    }
  }

  // Rule 4: Reused / duplicate before-after photo hash
  const beforeHash =
    complaint.beforeHash ||
    (complaint.closure && complaint.closure.evidence && complaint.closure.evidence.beforeHash) ||
    (complaint.lockState && complaint.lockState.evidence && complaint.lockState.evidence.beforeHash);
  const afterHash =
    complaint.afterHash ||
    (complaint.closure && complaint.closure.evidence && complaint.closure.evidence.afterHash) ||
    (complaint.lockState && complaint.lockState.evidence && complaint.lockState.evidence.afterHash);

  if (beforeHash && afterHash) {
    const hc = compareBeforeAfterHash(beforeHash, afterHash);
    if (hc.checked && hc.isDuplicate) {
      rulesFired.push(`Reused/duplicate photo hash (Hamming ${hc.hammingDistance}/64)`);
    }
  }

  // Rule 5: Admin override force-close
  const isOverride =
    Boolean(complaint.adminOverride) ||
    (complaint.closure && complaint.closure.derivedStatus === "ADMIN_OVERRIDE") ||
    (Array.isArray(complaint.history) && complaint.history.some((h) => h.status === "ADMIN_OVERRIDE"));

  if (isOverride) {
    rulesFired.push("Admin force-close override (ADMIN_OVERRIDE)");
  }

  return {
    isSuspicious: rulesFired.length > 0,
    rulesFired,
    label: rulesFired.length > 0 ? "For human review" : "Normal"
  };
}

function median(values) {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0
    ? Number(((sorted[mid - 1] + sorted[mid]) / 2).toFixed(1))
    : Number(sorted[mid].toFixed(1));
}

function average(values) {
  if (!values.length) return 0;
  return Number((values.reduce((a, b) => a + b, 0) / values.length).toFixed(1));
}

export function computePatterns(complaints = [], groupBy = "department", nowMs = getNow()) {
  const remarkCounts = buildRemarkCounts(complaints);
  const buckets = {};
  const flaggedCases = [];

  for (const c of complaints) {
    const rawOfficer = c.closedBy || c.ownerUid || c.ownerName || "Unassigned";
    const key =
      groupBy === "officer"
        ? toOfficerPseudonym(rawOfficer)
        : inferDepartment(c);

    // Skip Unassigned completely from officer pattern table
    if (groupBy === "officer" && key === "Unassigned") continue;

    if (!buckets[key]) buckets[key] = [];
    buckets[key].push(c);

    if (groupBy === "department") {
      const check = evaluateSuspiciousClosure(c, remarkCounts, nowMs);
      if (check.isSuspicious) {
        flaggedCases.push({
          complaintDocId: c.id || c.complaintId,
          complaintId: c.complaintId || c.id,
          department: inferDepartment(c),
          officerCode: toOfficerPseudonym(rawOfficer),
          ward: c.ward || "-",
          rulesFired: check.rulesFired
        });
      }
    }
  }

  const rows = Object.entries(buckets).map(([group, items]) => {
    const closeDays = [];
    let breached = 0;
    let escalations = 0;
    let lock2Total = 0;
    let lock2Rejected = 0;
    let closedCount = 0;
    let verifiedClosed = 0;
    let suspiciousCount = 0;

    for (const c of items) {
      const sla = evaluateSLA(c, nowMs);
      if (sla.isBreached || sla.breachedOnClose) breached++;
      if ((Number(c.escalationLevel) || 0) > 0 || sla.escalationLevel > 0) escalations++;

      const isClosed = c.status === "Resolved" || c.status === "VERIFIED_CLOSED";
      if (isClosed) {
        closedCount++;
        const createdMs = toMs(c.createdAt);
        const closedMs = toMs(c.closedAt);
        if (createdMs !== null && closedMs !== null && closedMs >= createdMs) {
          closeDays.push((closedMs - createdMs) / 86400000);
        }
        const isOverride =
          Boolean(c.adminOverride) || (c.closure && c.closure.derivedStatus === "ADMIN_OVERRIDE");
        if (!isOverride && (c.status === "VERIFIED_CLOSED" || (c.closure && c.closure.derivedStatus === "VERIFIED_CLOSED"))) {
          verifiedClosed++;
        }
        const sus = evaluateSuspiciousClosure(c, remarkCounts, nowMs);
        if (sus.isSuspicious) suspiciousCount++;
      } else {
        const sus = evaluateSuspiciousClosure(c, remarkCounts, nowMs);
        if (sus.isSuspicious) suspiciousCount++;
      }

      const cit = (c.closure && c.closure.citizen) || (c.lockState && c.lockState.citizen) || {};
      if (cit.decision === "FIXED" || cit.decision === "NOT_FIXED") {
        lock2Total++;
        if (cit.decision === "NOT_FIXED") lock2Rejected++;
      } else if (c.status === "Reopened") {
        lock2Total++;
        lock2Rejected++;
      }
    }

    const slaBreachRate = Math.round((breached / items.length) * 100);
    const citizenRejectionRate = lock2Total > 0 ? Math.round((lock2Rejected / lock2Total) * 100) : 0;
    const suspiciousRate = closedCount > 0 ? Math.round((suspiciousCount / closedCount) * 100) : 0;
    const verifiedClosureRate = items.length > 0 ? Math.round((verifiedClosed / items.length) * 100) : 0;

    return {
      group,
      total: items.length,
      closedCount,
      medianDaysToClose: median(closeDays),
      avgDaysToClose: average(closeDays),
      slaBreachRate,
      escalationCount: escalations,
      citizenRejectionRate,
      suspiciousClosureRate: suspiciousRate,
      verifiedClosureRate,
      forHumanReview: slaBreachRate >= 40 || suspiciousRate >= 25 || citizenRejectionRate >= 30
    };
  });

  return {
    rows: rows.sort((a, b) => b.suspiciousClosureRate - a.suspiciousClosureRate || b.slaBreachRate - a.slaBreachRate),
    flaggedCases
  };
}
