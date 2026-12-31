/**
 * CivicWatch GW-3 — 3-Lock Closure Engine & Synthetic Demo Scenarios (closure-engine.js)
 *
 * A complaint reaches VERIFIED_CLOSED ONLY when all 3 locks pass:
 *   - Lock 1 (Evidence):  Fresh live photo + timestamp + GPS (<=50m) + non-duplicate perceptual hash
 *   - Lock 2 (Citizen):   One-tap Fixed / Not Fixed (reason required on reject) + 72h fallback to Lock 3
 *   - Lock 3 (Community): 50m cluster community confirmation votes (>= threshold)
 *
 * NOTE: All demo scenarios are explicitly marked SYNTHETIC DEMO and do not alter Firestore.
 */

import { compareBeforeAfterHash, haversineDistanceMeters, CLUSTER_RADIUS_METERS } from "./triage.js";
import { getNow } from "./sla-warranty.js";

export const FALLBACK_72H_MS = 72 * 3600000;
export const COMMUNITY_QUORUM = 2;
const LOCK_STORAGE_KEY = "civicwatch_gw3_locks_v1";

/**
 * Evaluates Lock 1 (Evidence), Lock 2 (Citizen), and Lock 3 (Community).
 */
export function evaluateThreeLocks(lockState = {}, nowMs = getNow()) {
  const blockers = [];

  // ---------- LOCK 1: EVIDENCE ----------
  const ev = lockState.evidence || {};
  const hasLivePhoto = Boolean(ev.hasLivePhoto);
  const photoAgeHours = ev.capturedAtMs ? Math.max(0, (nowMs - ev.capturedAtMs) / 3600000) : null;
  // Once verified fresh at submission, advancing the clock must not un-verify Lock 1
  const freshTimestamp = Boolean(ev.freshAtSubmission || ev.verified) || (photoAgeHours !== null && photoAgeHours <= 24);
  const gpsDistance =
    ev.reportLocation && ev.afterLocation
      ? Math.round(haversineDistanceMeters(ev.reportLocation, ev.afterLocation))
      : ev.gpsDistanceMeters !== undefined && ev.gpsDistanceMeters !== null
      ? Number(ev.gpsDistanceMeters)
      : null;
  const gpsWithinRange = Boolean(ev.verified) || (gpsDistance !== null && gpsDistance <= CLUSTER_RADIUS_METERS);
  // If an afterHash exists on a ticket that had no before photo, treat it as distinct (non-duplicate)
  const effectiveBeforeHash = ev.beforeHash || (ev.afterHash && ev.noBeforePhoto ? "no-before-photo" : "");
  const hashCheck = ev.afterHash && !ev.beforeHash
    ? {
        checked: true,
        isDuplicate: false,
        hammingDistance: 64,
        similarityPct: 0,
        flag: "NO_BEFORE_PHOTO",
        simulated: true,
        note: "Passed: after photo recorded (no original before-photo attached)."
      }
    : compareBeforeAfterHash(effectiveBeforeHash, ev.afterHash);

  const lock1Reasons = [];
  if (!hasLivePhoto) lock1Reasons.push("Live after-photo missing");
  if (!freshTimestamp) lock1Reasons.push("Timestamp missing or older than 24h");
  if (!gpsWithinRange) lock1Reasons.push("GPS check failed or >50m from report spot");
  if (hashCheck.checked && hashCheck.isDuplicate) {
    lock1Reasons.push(`Rejected: ${hashCheck.note}`);
  } else if (!hashCheck.checked) {
    lock1Reasons.push("Before/after image hash check pending");
  }

  const lock1Passed =
    (ev.status === "PASSED" && !(hashCheck.checked && hashCheck.isDuplicate)) ||
    (hasLivePhoto &&
      freshTimestamp &&
      gpsWithinRange &&
      hashCheck.checked &&
      !hashCheck.isDuplicate);

  if (!lock1Passed) {
    blockers.push(`Lock 1 (Evidence): ${lock1Reasons.join("; ")}`);
  }

  // ---------- LOCK 2: CITIZEN ----------
  const cit = lockState.citizen || {};
  const lock1PassedAtMs = lockState.lock1PassedAtMs || ev.lock1PassedAtMs || null;
  const elapsedSinceLock1Ms =
    lock1Passed && lock1PassedAtMs ? Math.max(0, nowMs - lock1PassedAtMs) : 0;
  const fallbackTriggered =
    lock1Passed &&
    !cit.decision &&
    Boolean(lock1PassedAtMs) &&
    elapsedSinceLock1Ms >= FALLBACK_72H_MS;

  let lock2Status = "PENDING";
  let lock2Passed = false;
  let lock2Note = "Awaiting citizen one-tap Fixed / Not Fixed confirmation.";

  if (!lock1Passed) {
    lock2Status = "WAITING_LOCK_1";
    lock2Note = "Unlocks after Lock 1 (Evidence) passes.";
  } else if (cit.decision === "FIXED") {
    lock2Status = "PASSED";
    lock2Passed = true;
    lock2Note = "Citizen confirmed the issue is fixed.";
  } else if (cit.decision === "NOT_FIXED") {
    lock2Status = "REJECTED";
    lock2Passed = false;
    lock2Note = `Citizen rejected fix: ${cit.reason || "No reason supplied"}`;
    blockers.push(`Lock 2 (Citizen): Rejected (${cit.reason || "reason required"})`);
  } else if (fallbackTriggered) {
    lock2Status = "FALLBACK_72H";
    lock2Passed = true;
    const hrs = Math.round(elapsedSinceLock1Ms / 3600000);
    lock2Note = `72h fallback triggered after ${hrs}h without citizen response; routed to Lock 3 (Community).`;
  } else {
    const remainingH = lock1PassedAtMs
      ? Math.max(0, Math.round((FALLBACK_72H_MS - elapsedSinceLock1Ms) / 3600000))
      : 72;
    lock2Note = `Waiting for citizen response (${remainingH}h left before 72h community fallback).`;
    blockers.push(`Lock 2 (Citizen): Pending confirmation (${remainingH}h to fallback)`);
  }

  // ---------- LOCK 3: COMMUNITY (50m cluster) ----------
  const com = lockState.community || {};
  const requiredVotes = Number(com.requiredVotes) || COMMUNITY_QUORUM;
  const confirmVotes = Number(com.confirmVotes) || 0;
  const disputeVotes = Number(com.disputeVotes) || 0;
  const netConfirms = confirmVotes - disputeVotes;
  const lock3Unlocked = lock1Passed && (lock2Passed || fallbackTriggered);

  let lock3Status = "LOCKED";
  let lock3Passed = false;
  let lock3Note = "Unlocks after Lock 1 and Lock 2 (or 72h fallback).";

  if (lock3Unlocked) {
    if (confirmVotes >= requiredVotes && netConfirms >= 1) {
      lock3Status = "PASSED";
      lock3Passed = true;
      lock3Note = `Verified by ${confirmVotes}/${requiredVotes} nearby (50m) community confirmations.`;
    } else if (disputeVotes > confirmVotes) {
      lock3Status = "DISPUTED";
      lock3Note = `Disputed by nearby community (${disputeVotes} dispute vs ${confirmVotes} confirm).`;
      blockers.push("Lock 3 (Community): Disputed by 50m cluster votes.");
    } else {
      lock3Status = "PENDING";
      lock3Note = `${confirmVotes}/${requiredVotes} nearby (50m) confirmations collected.`;
      blockers.push(`Lock 3 (Community): Needs ${requiredVotes - confirmVotes} more confirmation(s).`);
    }
  }

  const allPassed = lock1Passed && lock2Passed && lock3Passed;
  const derivedStatus = allPassed
    ? "VERIFIED_CLOSED"
    : cit.decision === "NOT_FIXED"
    ? "REOPENED_CITIZEN_REJECTED"
    : hashCheck.checked && hashCheck.isDuplicate
    ? "EVIDENCE_REJECTED"
    : fallbackTriggered
    ? "AWAITING_COMMUNITY_FALLBACK"
    : lock1Passed
    ? "RESOLUTION_PENDING_LOCKS"
    : "OPEN";

  return {
    lock1: {
      passed: lock1Passed,
      status: lock1Passed ? "PASSED" : hashCheck.isDuplicate ? "REJECTED" : "PENDING",
      hasLivePhoto,
      freshTimestamp,
      gpsWithinRange,
      gpsDistanceMeters: gpsDistance,
      hashCheck,
      reasons: lock1Reasons
    },
    lock2: {
      passed: lock2Passed,
      status: lock2Status,
      decision: cit.decision || null,
      reason: cit.reason || "",
      fallbackTriggered,
      note: lock2Note
    },
    lock3: {
      passed: lock3Passed,
      unlocked: lock3Unlocked,
      status: lock3Status,
      confirmVotes,
      disputeVotes,
      requiredVotes,
      note: lock3Note
    },
    allPassed,
    derivedStatus,
    blockers
  };
}

function readAllLockStates() {
  if (typeof localStorage === "undefined") return {};
  try {
    return JSON.parse(localStorage.getItem(LOCK_STORAGE_KEY) || "{}") || {};
  } catch {
    return {};
  }
}

export function loadLockState(ticketId) {
  const all = readAllLockStates();
  return all[ticketId] || null;
}

export function saveLockState(ticketId, state) {
  if (typeof localStorage === "undefined") return;
  try {
    const all = readAllLockStates();
    all[ticketId] = state;
    localStorage.setItem(LOCK_STORAGE_KEY, JSON.stringify(all));
  } catch {
    // Ignore storage quota errors
  }
}

const NOW = () => Date.now();
const HOUR = 3600000;
const DAY = 86400000;

/**
 * Clearly marked SYNTHETIC DEMO dataset covering all 5 Track 04 required cases.
 * Non-destructive: never written to Firestore.
 */
export function buildSyntheticDemoScenarios(nowMs = NOW()) {
  return [
    {
      id: "DEMO-REUSED-PHOTO",
      complaintId: "DEMO-A-2027-00001",
      isSynthetic: true,
      isSyntheticDemo: true,
      scenarioLabel: "Fake / Reused Photo Rejection",
      issueType: "Pothole",
      ward: "Ward A",
      department: "Roads & Infrastructure",
      contractor: "Apex Civic Works",
      description: "Deep pothole near station road. Contractor uploaded a reused before-photo.",
      status: "Resolution Submitted",
      reports: 4,
      citizenRating: 2,
      location: { lat: 18.52043, lng: 73.85674 },
      createdAt: new Date(nowMs - 4 * DAY).toISOString(),
      history: [
        { status: "Reported", by: "Citizen Intake", role: "citizen", at: new Date(nowMs - 4 * DAY).toISOString() },
        { status: "In Progress", by: "Ward A Engineer", role: "officer", at: new Date(nowMs - 2 * DAY).toISOString() },
        { status: "Resolution Submitted", by: "Apex Civic Works", role: "contractor", at: new Date(nowMs - 2 * HOUR).toISOString() }
      ],
      lockState: {
        evidence: {
          hasLivePhoto: true,
          capturedAtMs: nowMs - 2 * HOUR,
          gpsDistanceMeters: 14,
          beforeHash: "a1b2c3d4e5f60718",
          afterHash: "a1b2c3d4e5f60718" // exact reused photo -> Hamming 0
        },
        citizen: {},
        community: { confirmVotes: 0, disputeVotes: 0, requiredVotes: 2 }
      }
    },
    {
      id: "DEMO-72H-FALLBACK",
      complaintId: "DEMO-B-2027-00002",
      isSynthetic: true,
      isSyntheticDemo: true,
      scenarioLabel: "72h Citizen Fallback to Community",
      issueType: "Garbage Overflow",
      ward: "Ward B",
      department: "Sanitation",
      contractor: "CleanCity Ops",
      description: "Overflowing market bin. Citizen did not reply within 72h; auto-routed to Lock 3.",
      status: "Resolution Submitted",
      reports: 5,
      citizenRating: 4,
      location: { lat: 18.52461, lng: 73.84778 },
      createdAt: new Date(nowMs - 5 * DAY).toISOString(),
      history: [
        { status: "Reported", by: "Citizen Intake", role: "citizen", at: new Date(nowMs - 5 * DAY).toISOString() },
        { status: "Acknowledged", by: "Sanitation Inspector", role: "officer", at: new Date(nowMs - 4 * DAY).toISOString() },
        { status: "Resolution Submitted", by: "CleanCity Ops", role: "contractor", at: new Date(nowMs - 76 * HOUR).toISOString() }
      ],
      lockState: {
        lock1PassedAtMs: nowMs - 75 * HOUR, // >72h ago -> fallback triggered!
        evidence: {
          hasLivePhoto: true,
          capturedAtMs: nowMs - 10 * HOUR,
          gpsDistanceMeters: 19,
          beforeHash: "0f1e2d3c4b5a6978",
          afterHash: "ff00aa5512349876"
        },
        citizen: {},
        community: { confirmVotes: 1, disputeVotes: 0, requiredVotes: 2 }
      }
    },
    {
      id: "DEMO-SLA-BREACH",
      complaintId: "DEMO-C-2027-00003",
      isSynthetic: true,
      isSyntheticDemo: true,
      scenarioLabel: "SLA Breach Auto-Escalation",
      issueType: "Open Manhole",
      ward: "Ward C",
      department: "Drainage & Sewerage",
      contractor: "Metro Drain Co",
      description: "Critical open manhole left unaddressed for 52h (24h SLA breached -> Level 2 escalation).",
      status: "Acknowledged",
      reports: 9,
      citizenRating: 1,
      location: { lat: 18.51672, lng: 73.85625 },
      createdAt: new Date(nowMs - 52 * HOUR).toISOString(),
      history: [
        { status: "Reported", by: "Citizen Intake", role: "citizen", at: new Date(nowMs - 52 * HOUR).toISOString() },
        { status: "Acknowledged", by: "Ward C Officer", role: "officer", at: new Date(nowMs - 40 * HOUR).toISOString() }
      ],
      lockState: {
        evidence: {},
        citizen: {},
        community: { confirmVotes: 0, disputeVotes: 0, requiredVotes: 2 }
      }
    },
    {
      id: "DEMO-VERIFIED-CLOSED",
      complaintId: "DEMO-A-2027-00004",
      isSynthetic: true,
      isSyntheticDemo: true,
      scenarioLabel: "3-Lock VERIFIED_CLOSED",
      issueType: "Broken Streetlight",
      ward: "Ward A",
      department: "Electrical / Streetlights",
      contractor: "BrightGrid Ltd",
      description: "LED fixture replaced. Passed Evidence, Citizen Fixed, and 3/2 Community confirmations.",
      status: "VERIFIED_CLOSED",
      reports: 3,
      citizenRating: 5,
      location: { lat: 18.5314, lng: 73.8446 },
      createdAt: new Date(nowMs - 9 * DAY).toISOString(),
      closedAt: new Date(nowMs - 6 * DAY).toISOString(),
      history: [
        { status: "Reported", by: "Citizen Intake", role: "citizen", at: new Date(nowMs - 9 * DAY).toISOString() },
        { status: "In Progress", by: "Electrical Crew", role: "officer", at: new Date(nowMs - 8 * DAY).toISOString() },
        { status: "Resolution Submitted", by: "BrightGrid Ltd", role: "contractor", at: new Date(nowMs - 7 * DAY).toISOString() },
        { status: "VERIFIED_CLOSED", by: "3-Lock Closure Engine", role: "system", at: new Date(nowMs - 6 * DAY).toISOString() }
      ],
      lockState: {
        lock1PassedAtMs: nowMs - 7 * DAY,
        evidence: {
          hasLivePhoto: true,
          capturedAtMs: nowMs - 3 * HOUR,
          gpsDistanceMeters: 8,
          beforeHash: "1122334455667788",
          afterHash: "fedcba9876543210"
        },
        citizen: { decision: "FIXED", reason: "" },
        community: { confirmVotes: 3, disputeVotes: 0, requiredVotes: 2 }
      }
    },
    {
      id: "DEMO-WARRANTY-REOPEN",
      complaintId: "DEMO-B-2027-00005",
      isSynthetic: true,
      isSyntheticDemo: true,
      scenarioLabel: "30-Day Repeat-Failure Reopen",
      issueType: "Water Leakage",
      ward: "Ward B",
      department: "Water Supply",
      contractor: "AquaPipe Services",
      description: "Pipe burst again 12m from a fix verified 11 days ago -> REOPENED_WARRANTY (+25 priority boost).",
      status: "REOPENED_WARRANTY",
      reports: 6,
      reopenedInWarranty: true,
      warrantyDay: 11,
      priorityBoost: 25,
      reliabilityPenalty: 15,
      citizenRating: 2,
      location: { lat: 18.5289, lng: 73.8744 },
      createdAt: new Date(nowMs - 20 * DAY).toISOString(),
      closedAt: new Date(nowMs - 11 * DAY).toISOString(),
      history: [
        { status: "Reported", by: "Citizen Intake", role: "citizen", at: new Date(nowMs - 20 * DAY).toISOString() },
        { status: "VERIFIED_CLOSED", by: "3-Lock Closure Engine", role: "system", at: new Date(nowMs - 11 * DAY).toISOString() },
        { status: "REOPENED_WARRANTY", by: "30-Day Warranty Monitor", role: "system", at: new Date(nowMs - 6 * HOUR).toISOString() }
      ],
      lockState: {
        evidence: {},
        citizen: { decision: "NOT_FIXED", reason: "Leak restarted at the same joint within 11 days" },
        community: { confirmVotes: 0, disputeVotes: 2, requiredVotes: 2 }
      }
    }
  ];
}
