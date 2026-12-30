/**
 * CivicWatch GW-3 — Dynamic SLA Clock & 30-Day Fix Warranty (sla-warranty.js)
 *
 * SLA Tiers (by severity 1-10):
 *  - Critical (8-10): 24 hours
 *  - Medium   (5-7):  72 hours
 *  - Routine  (1-4):  7 days (168 hours)
 */

import { haversineDistanceMeters, CLUSTER_RADIUS_METERS } from "./triage.js";

export const GW3_SEVERITY_MAP = {
  "Open Manhole": 10,
  "Water Leakage": 7,
  "Pothole": 6,
  "Garbage Overflow": 4,
  "Broken Streetlight": 3
};

export const WARRANTY_DAYS = 30;
export const WARRANTY_MS = WARRANTY_DAYS * 86400000;
export const REOPEN_PRIORITY_BOOST = 25;
export const REOPEN_RELIABILITY_PENALTY = 15;

export function getSeverityScore(issueType) {
  return GW3_SEVERITY_MAP[issueType] || 3;
}

export function getSLAPolicy(issueType) {
  const severity = getSeverityScore(issueType);
  if (severity >= 8) {
    return { tier: "Critical", severity, slaHours: 24, label: "24h" };
  }
  if (severity >= 5) {
    return { tier: "Medium", severity, slaHours: 72, label: "72h" };
  }
  return { tier: "Routine", severity, slaHours: 168, label: "7d" };
}

function toMillis(ts) {
  if (!ts) return null;
  if (typeof ts === "number" && Number.isFinite(ts)) return ts;
  if (typeof ts.toMillis === "function") return ts.toMillis();
  if (ts instanceof Date) return ts.getTime();
  const parsed = Date.parse(ts);
  return Number.isNaN(parsed) ? null : parsed;
}

export const DEMO_CLOCK_STORAGE_KEY = "civicwatch_demo_offset_days";

export function getDemoOffsetDays() {
  if (typeof localStorage === "undefined") return 0;
  const val = Number(localStorage.getItem(DEMO_CLOCK_STORAGE_KEY) || "0");
  return Number.isFinite(val) && val > 0 ? val : 0;
}

export function setDemoOffsetDays(days) {
  const safe = Math.max(0, Number(days) || 0);
  if (typeof localStorage !== "undefined") {
    try {
      if (safe === 0) localStorage.removeItem(DEMO_CLOCK_STORAGE_KEY);
      else localStorage.setItem(DEMO_CLOCK_STORAGE_KEY, String(safe));
    } catch {
      // Ignore storage errors
    }
  }
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent("democlockchange", { detail: { offsetDays: safe } }));
  }
  return safe;
}

export function resetDemoClock() {
  return setDemoOffsetDays(0);
}

/**
 * Single shared clock function used across SLA, warranty, closure, and priority calculations.
 */
export function getNow() {
  return Date.now() + getDemoOffsetDays() * 86400000;
}

/**
 * Evaluates current SLA clock, breach state, and L1/L2/L3 automatic escalation tier.
 */
export function evaluateSLA(complaint, nowMs = getNow()) {
  const policy = getSLAPolicy(complaint && complaint.issueType);
  const createdMs = toMillis(complaint && complaint.createdAt) ?? nowMs;
  const isClosed =
    complaint && (complaint.status === "Resolved" || complaint.status === "VERIFIED_CLOSED");

  const endMs = isClosed
    ? toMillis(complaint.closedAt) ??
      toMillis(getLastResolvedTimestamp(complaint)) ??
      nowMs
    : nowMs;

  const elapsedMs = Math.max(0, endMs - createdMs);
  const elapsedHours = Number((elapsedMs / 3600000).toFixed(1));
  const remainingHours = Number((policy.slaHours - elapsedHours).toFixed(1));
  const isBreached = !isClosed && elapsedHours > policy.slaHours;
  const breachedOnClose = isClosed && elapsedHours > policy.slaHours;
  const overdueHours = Math.max(0, Number((elapsedHours - policy.slaHours).toFixed(1)));

  let escalationLevel = 0;
  let escalatedStatus = null;
  let escalatedTo = "Assigned Ward Officer";

  if (isBreached) {
    if (overdueHours >= policy.slaHours * 2) {
      escalationLevel = 3;
      escalatedStatus = "SLA_BREACHED_L3";
      escalatedTo = "Municipal Commissioner";
    } else if (overdueHours >= policy.slaHours) {
      escalationLevel = 2;
      escalatedStatus = "SLA_BREACHED_L2";
      escalatedTo = "Zonal Commissioner";
    } else {
      escalationLevel = 1;
      escalatedStatus = "SLA_BREACHED_L1";
      escalatedTo = "Department Head";
    }
  }

  const handoffHistory = buildHandoffHistory(complaint, policy, createdMs, escalatedStatus, escalatedTo);

  return {
    ...policy,
    createdMs,
    elapsedHours,
    remainingHours,
    overdueHours,
    isClosed,
    isBreached,
    breachedOnClose,
    escalationLevel,
    escalatedStatus,
    escalatedTo,
    handoffHistory
  };
}

function getLastResolvedTimestamp(complaint) {
  const hist = complaint && Array.isArray(complaint.history) ? complaint.history : [];
  for (let i = hist.length - 1; i >= 0; i--) {
    if (hist[i].status === "Resolved" || hist[i].status === "VERIFIED_CLOSED") {
      return hist[i].at;
    }
  }
  return null;
}

function buildHandoffHistory(complaint, policy, createdMs, escalatedStatus, escalatedTo) {
  const handoffs = [];
  const hist = complaint && Array.isArray(complaint.history) ? complaint.history : [];

  if (hist.length > 0) {
    for (const h of hist) {
      handoffs.push({
        status: h.status || "Updated",
        actor: h.by || "Staff",
        role: h.role || "officer",
        atMs: toMillis(h.at) ?? createdMs
      });
    }
  } else {
    handoffs.push({
      status: (complaint && complaint.status) || "Reported",
      actor: "Citizen Intake",
      role: "citizen",
      atMs: createdMs
    });
  }

  if (escalatedStatus) {
    handoffs.push({
      status: escalatedStatus,
      actor: `Auto-Escalation -> ${escalatedTo}`,
      role: "system-sla",
      atMs: createdMs + policy.slaHours * 3600000
    });
  }

  return handoffs;
}

/**
 * Evaluates the 30-day fix warranty window after a ticket is VERIFIED_CLOSED (or Resolved).
 */
export function evaluateWarranty(complaint, nowMs = getNow()) {
  const isClosed =
    complaint &&
    (complaint.status === "VERIFIED_CLOSED" || complaint.status === "Resolved");

  if (!isClosed) {
    return {
      active: false,
      daysElapsed: 0,
      daysRemaining: 0,
      closedMs: null,
      expiresMs: null,
      reopenedWarranty: Boolean(complaint && complaint.status === "REOPENED_WARRANTY")
    };
  }

  const closedMs =
    toMillis(complaint.closedAt) ??
    toMillis(getLastResolvedTimestamp(complaint)) ??
    toMillis(complaint.createdAt) ??
    nowMs;

  const expiresMs = closedMs + WARRANTY_MS;
  const daysElapsed = Math.max(0, Math.floor((nowMs - closedMs) / 86400000));
  const daysRemaining = Math.max(0, Math.ceil((expiresMs - nowMs) / 86400000));

  return {
    active: nowMs <= expiresMs,
    daysElapsed,
    daysRemaining,
    closedMs,
    expiresMs,
    reopenedWarranty: false
  };
}

/**
 * Detects whether a new report at the same location (~50m) triggers a 30-day
 * warranty reopen (`REOPENED_WARRANTY`) with priority boost and reliability penalty.
 */
export function checkWarrantyReopen(
  existingComplaints,
  newReport,
  nowMs = getNow(),
  radiusMeters = CLUSTER_RADIUS_METERS
) {
  if (!Array.isArray(existingComplaints) || !newReport) return null;
  const targetType = String(newReport.issueType || "").trim().toLowerCase();

  for (const c of existingComplaints) {
    if (!c) continue;
    if (String(c.issueType || "").trim().toLowerCase() !== targetType) continue;
    if (c.status !== "VERIFIED_CLOSED" && c.status !== "Resolved") continue;

    const warranty = evaluateWarranty(c, nowMs);
    if (!warranty.active) continue;

    const sameSpotByGps =
      c.location &&
      newReport.location &&
      haversineDistanceMeters(c.location, newReport.location) <= radiusMeters;
    const sameSpotFallback =
      !newReport.location &&
      c.ward &&
      newReport.ward &&
      c.ward === newReport.ward &&
      Boolean(newReport.confirmSameSpot);

    if (sameSpotByGps || sameSpotFallback) {
      return {
        triggered: true,
        newStatus: "REOPENED_WARRANTY",
        parentComplaintId: c.complaintId || c.id,
        warrantyDay: warranty.daysElapsed,
        daysRemaining: warranty.daysRemaining,
        distanceMeters: sameSpotByGps
          ? Math.round(haversineDistanceMeters(c.location, newReport.location))
          : 0,
        priorityBoost: REOPEN_PRIORITY_BOOST,
        reliabilityPenalty: REOPEN_RELIABILITY_PENALTY,
        reason: `Repeat failure within 30-day warranty (day ${warranty.daysElapsed}/${WARRANTY_DAYS}).`
      };
    }
  }

  return null;
}

export function buildEscalationNoticeText({ complaintId, department, ward, issueType, hoursOverdue, fromLevel, toLevel }) {
  return {
    en: [
      `ESCALATION NOTICE — ${toLevel}`,
      `Ticket ID: ${complaintId}`,
      `Department: ${department} | Ward: ${ward}`,
      `Issue: ${issueType}`,
      `Escalation: ${fromLevel} -> ${toLevel}`,
      `SLA Overdue: ${hoursOverdue} hours`,
      `Action Required: Immediate resolution and status update mandated under CivicWatch SLA policy.`
    ].join("\n"),
    mr: [
      `वरिष्ठ स्तरावर सूचना — ${toLevel}`,
      `तक्रार क्रमांक: ${complaintId}`,
      `विभाग: ${department} | प्रभाग: ${ward}`,
      `समस्या: ${issueType}`,
      `स्तरवाढ: ${fromLevel} -> ${toLevel}`,
      `SLA उशीर: ${hoursOverdue} तास`,
      `आवश्यक कार्यवाही: CivicWatch SLA नियमानुसार तातडीने दुरुस्ती व अपडेट नोंदवावा.`
    ].join("\n"),
    hi: [
      `उच्च स्तर सूचना — ${toLevel}`,
      `शिकायत क्रमांक: ${complaintId}`,
      `विभाग: ${department} | वार्ड: ${ward}`,
      `समस्या: ${issueType}`,
      `स्तर वृद्धि: ${fromLevel} -> ${toLevel}`,
      `SLA विलंब: ${hoursOverdue} घंटे`,
      `आवश्यक कार्रवाई: CivicWatch SLA नीति के तहत तुरंत समाधान और स्थिति अपडेट आवश्यक है।`
    ].join("\n")
  };
}

/**
 * Persisted escalation sweep (idempotent — never escalates the same level twice).
 * Updates complaint escalationLevel/ownerLevel, history, audit subcollection, and `notices` collection.
 */
export async function runEscalationSweep({ db, fs, appendAuditFn, inferDepartmentFn, nowMs = getNow() }) {
  const snap = await fs.getDocs(fs.collection(db, "Complaints"));
  let escalatedCount = 0;

  for (const d of snap.docs) {
    const c = d.data();
    if (c.status === "Resolved" || c.status === "VERIFIED_CLOSED") continue;

    const sla = evaluateSLA(c, nowMs);
    if (!sla.isBreached || sla.escalationLevel <= 0) continue;

    const recordedLevels = Array.isArray(c.escalatedLevels) ? c.escalatedLevels : [];
    const currentLevel = Number(c.escalationLevel) || 0;
    const targetLevel = sla.escalationLevel;

    // Never escalate the same level twice
    if (targetLevel <= currentLevel || recordedLevels.includes(targetLevel)) continue;

    const fromLevel = currentLevel > 0 ? `L${currentLevel}` : (c.ownerLevel || "L1");
    const toLevel = `L${targetLevel}`;
    const department = c.department || (inferDepartmentFn ? inferDepartmentFn(c) : "General");
    const ticketId = c.complaintId || d.id;
    const nowTs = fs.Timestamp.now();

    await fs.updateDoc(fs.doc(db, "Complaints", d.id), {
      escalationLevel: targetLevel,
      ownerLevel: toLevel,
      slaStatus: sla.escalatedStatus,
      escalatedLevels: fs.arrayUnion(targetLevel),
      history: fs.arrayUnion({
        action: "ESCALATION",
        status: sla.escalatedStatus,
        from: fromLevel,
        to: toLevel,
        by: "System",
        role: "system",
        reason: `SLA breached by ${sla.overdueHours}h`,
        at: nowTs
      })
    });

    if (appendAuditFn) {
      await appendAuditFn(db, d.id, {
        ticketId,
        eventType: "SLA_ESCALATION",
        status: sla.escalatedStatus,
        actor: "System",
        role: "system",
        details: `Escalated ${fromLevel} -> ${toLevel} (${sla.overdueHours}h overdue).`
      });
    }

    const noticeId = `${d.id}_L${targetLevel}`;
    const text = buildEscalationNoticeText({
      complaintId: ticketId,
      department,
      ward: c.ward || "Unknown",
      issueType: c.issueType || "Civic Issue",
      hoursOverdue: sla.overdueHours,
      fromLevel,
      toLevel
    });

    // Deterministic ID prevents duplicate notices across concurrent sweeps
    await fs.setDoc(fs.doc(db, "notices", noticeId), {
      complaintDocId: d.id,
      complaintId: ticketId,
      department,
      ward: c.ward || "Unknown",
      issueType: c.issueType || "Civic Issue",
      hoursOverdue: sla.overdueHours,
      fromLevel,
      toLevel,
      text,
      createdAt: nowTs
    });

    escalatedCount++;
  }

  return escalatedCount;
}

export function formatHours(hours) {
  const abs = Math.abs(Number(hours) || 0);
  if (abs >= 48) {
    return `${(abs / 24).toFixed(1)}d`;
  }
  return `${abs.toFixed(1)}h`;
}
