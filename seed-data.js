/**
 * CivicWatch — Realistic 30-Complaint Synthetic Seeder & Cleaner (seed-data.js)
 * - 8 pseudonymous officers (OFF-101 to OFF-108) across 5 departments + 2 dept heads (OFF-201, OFF-202)
 * - Never produces "OFF-000"
 * - 6 new complaints remain "Unassigned"
 * - All closed complaints have closedAt between 1 and 20 days after createdAt (never equal)
 * - 2 chronically slow officers (OFF-103, OFF-108), 1 officer with ~40% suspicious closures (OFF-106),
 *   all others normal (<10% suspicious)
 * - 25 distinct realistic closure remarks (15–40 words); generic/copied remarks only on ~12% of closures;
 *   only closed complaints carry a closureRemark
 * - Local images in assets/samples/ with inline SVG picture-icon fallback (no "No image" text)
 */

import { buildChainFromHistory } from "./audit-log.js";
import { inferDepartment } from "./trust-score.js";

export const SAMPLE_OFFICERS = [
  { id: "OFF-101", dept: "Drainage & Sewerage", profile: "normal" },
  { id: "OFF-102", dept: "Electrical / Streetlights", profile: "normal" },
  { id: "OFF-103", dept: "Water Supply", profile: "slow" },
  { id: "OFF-104", dept: "Drainage & Sewerage", profile: "normal" },
  { id: "OFF-105", dept: "Sanitation", profile: "normal" },
  { id: "OFF-106", dept: "Sanitation", profile: "suspicious" },
  { id: "OFF-107", dept: "Roads & Infrastructure", profile: "normal" },
  { id: "OFF-108", dept: "Roads & Infrastructure", profile: "slow" },
  { id: "OFF-201", dept: "Roads & Infrastructure", role: "department_head", profile: "normal" },
  { id: "OFF-202", dept: "Water Supply", role: "department_head", profile: "normal" }
];

const SAMPLE_IMAGE_MAP = {
  "Open Manhole": { before: "./assets/samples/manhole-before.jpg", after: "./assets/samples/manhole-after.jpg" },
  "Garbage Overflow": { before: "./assets/samples/garbage-before.jpg", after: "./assets/samples/garbage-after.jpg" },
  "Pothole": { before: "./assets/samples/pothole-before.jpg", after: "./assets/samples/pothole-after.jpg" },
  "Water Leakage": { before: "./assets/samples/leak-before.jpg", after: "./assets/samples/leak-after.jpg" },
  "Broken Streetlight": { before: "./assets/samples/streetlight-before.jpg", after: "./assets/samples/streetlight-after.jpg" }
};

// 25 distinct realistic field-verified closure remarks (15–40 words each)
export const REALISTIC_REMARKS = [
  "Installed a reinforced precast RCC manhole cover, sealed the collar with cement mortar, and confirmed flush alignment with the surrounding carriageway.",
  "Replaced the cracked cast-iron drain ring with a heavy-duty frame, cleared trapped silt inside the chamber, and barricaded until curing completed.",
  "Cleared blocked storm-water grate, lifted accumulated debris into the municipal tipper, and checked smooth drainage flow using a hose test.",
  "Secured the loose manhole lid using tamper-resistant bolts, levelled the asphalt shoulder around the rim, and verified zero wobble under traffic.",
  "Reconstructed the damaged brick neck of the inspection chamber, applied waterproof plaster, and placed a new circular concrete slab over the opening.",
  "Emptied both overflowing community bins with the hydraulic compactor truck, swept scattered waste from the kerb, and sprinkled bleaching powder.",
  "Removed uncollected garden trimmings and bulk dry waste from the service lane, washed the collection spot, and scheduled an extra morning pickup.",
  "Cleared the mixed garbage dump outside the market entrance, disinfected the pavement with lime, and repositioned the wheeled bins inside the bay.",
  "Repaired the broken bin hinge, emptied the full container completely, and briefed the local sanitation crew on maintaining twice-daily clearance.",
  "Cleared the plastic and wet waste pile blocking the footpath, loaded all material into the closed tipper, and inspected the corner clean.",
  "Excavated the loose pothole edges to firm base, applied tack coat, filled with hot-mix bitumen, and compacted thoroughly with a vibratory roller.",
  "Patched the three interconnected road craters along the junction using dense bituminous macadam and verified smooth riding level for two-wheelers.",
  "Filled the deep rainwater pothole outside the school gate with crushed aggregate and cold-mix asphalt, then rolled the surface flat.",
  "Rebuilt the crumbled edge beside the speed breaker with fresh concrete kerb support and laid a feathered asphalt patch for safe braking.",
  "Cut a neat rectangular pocket around the sunken road strip, restored the sub-base gravel, laid hot asphalt, and marked the area until set.",
  "Replaced the corroded 75mm GI supply coupling with a new brass-threaded collar, tightened flange gaskets, and ran a dry pressure test.",
  "Isolated the main valve, repaired the cracked underground PVC elbow with solvent weld sleeve, backfilled cleanly, and confirmed no seepage.",
  "Replaced the leaking brass spindle and rubber washer inside the public standpost tap, checked shut-off seal, and cleared standing water nearby.",
  "Sealed the dripping air-release valve near the overhead tank corner, fitted a fresh neoprene ring, and verified steady line pressure overnight.",
  "Repaired the cracked ferrule connection along the cycle track, replaced the damaged clamp, and restored the paving blocks flush to grade.",
  "Replaced the burnt-out 45W LED driver inside the pole luminaire, re-insulated the feeder cable joint, and tested automatic dusk-to-dawn switching.",
  "Swapped the defective sodium bulb for a new energy-efficient LED fixture, cleaned the polycarbonate diffuser, and confirmed bright road illumination.",
  "Repaired the loose MCB inside the feeder pillar box, replaced the corroded timer relay, and verified all three consecutive poles lit properly.",
  "Tightened the tilted streetlight arm bracket, replaced the damaged weatherproof junction connector, and tested stable output during evening inspection.",
  "Installed a new photocell sensor on the corner pole, checked earthing continuity with a multimeter, and confirmed full illumination across the lane."
];

const GENERIC_FAKE_REMARKS = [
  "Matter closed.",
  "Forwarded to concerned desk."
];

export function makeSamplePlaceholderSvg() {
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="360" viewBox="0 0 640 360">` +
    `<rect width="640" height="360" fill="#f1f5f9"/>` +
    `<g transform="translate(268,128)" fill="none" stroke="#94a3b8" stroke-width="5" stroke-linecap="round" stroke-linejoin="round">` +
    `<rect x="0" y="0" width="104" height="84" rx="10"/>` +
    `<circle cx="32" cy="30" r="10"/>` +
    `<path d="M98 62 L72 36 L22 84"/>` +
    `</g>` +
    `<text x="320" y="250" text-anchor="middle" font-family="sans-serif" font-size="22" font-weight="600" fill="#64748b">Sample photo</text>` +
    `</svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

async function resolveLocalImage(path) {
  if (typeof fetch !== "function") {
    return makeSamplePlaceholderSvg();
  }
  try {
    const res = await fetch(path, { method: "HEAD" });
    if (res.ok) return path;
  } catch {
    // Missing local asset -> SVG picture icon
  }
  return makeSamplePlaceholderSvg();
}

/**
 * 30 realistic complaints (6 per issue type across Ward A–E):
 * - 6 new unassigned complaints ("Unassigned")
 * - 24 assigned across OFF-101..OFF-108 + dept heads OFF-201, OFF-202
 * - Closed complaints have closeDays strictly in [1, 20] after createdAt
 * - OFF-103 and OFF-108 are chronically slow (SLA breaches)
 * - OFF-106 has ~40% suspicious closures (2 of 5 assigned = 40%); others < 10%
 * - All 5 Track 04 scenarios included as real Firestore documents
 */
export function buildThirtySampleSpecs() {
  let rIdx = 0;
  const nextRemark = () => REALISTIC_REMARKS[rIdx++ % REALISTIC_REMARKS.length];

  return [
    // ---------- OPEN MANHOLE (6) ----------
    { complaintId: "CW-C-2026-90003", issueType: "Open Manhole", ward: "Ward C", status: "Acknowledged", reports: 8, daysAgo: 3, owner: "OFF-103", escalationLevel: 2, scenarioLabel: "SLA Breach Auto-Escalation", description: "Uncovered manhole beside bus lane posing serious hazard after dark." },
    { complaintId: "CW-A-2026-90006", issueType: "Open Manhole", ward: "Ward A", status: "In Progress", reports: 7, daysAgo: 5, owner: "OFF-108", escalationLevel: 3, description: "मुख्य रस्त्यावरील उघडे मॅनहोल धोकादायक झाले आहे." },
    { complaintId: "CW-B-2026-90007", issueType: "Open Manhole", ward: "Ward B", status: "Resolved", reports: 5, daysAgo: 28, closeDays: 4, owner: "OFF-101", verifiedClosed: true, closureRemark: nextRemark(), description: "Missing drain cover outside primary school gate." },
    { complaintId: "CW-D-2026-90008", issueType: "Open Manhole", ward: "Ward D", status: "Reported", reports: 4, daysAgo: 2, owner: "Unassigned", description: "Cracked manhole ring sinking near auto rickshaw stand." },
    { complaintId: "CW-E-2026-90009", issueType: "Open Manhole", ward: "Ward E", status: "Reopened", reports: 6, daysAgo: 14, owner: "OFF-104", bounced: true, citizenRejected: true, rejectReason: "Slab shifted again after heavy vehicle passed.", description: "Loose manhole lid rattling and tilting near crossroad." },
    { complaintId: "CW-A-2026-90010", issueType: "Open Manhole", ward: "Ward A", status: "Resolved", reports: 3, daysAgo: 19, closeDays: 6, owner: "OFF-104", verifiedClosed: true, closureRemark: nextRemark(), description: "Open chamber beside footpath collecting rainwater." },

    // ---------- GARBAGE OVERFLOW (6) ----------
    { complaintId: "CW-B-2026-90002", issueType: "Garbage Overflow", ward: "Ward B", status: "Resolution Submitted", reports: 5, daysAgo: 6, owner: "OFF-105", fallback72h: true, scenarioLabel: "72h Citizen Fallback to Community", description: "Community bins overflowing near vegetable market entrance." },
    { complaintId: "CW-A-2026-90011", issueType: "Garbage Overflow", ward: "Ward A", status: "Resolved", reports: 3, daysAgo: 32, closeDays: 3, owner: "OFF-105", verifiedClosed: true, closureRemark: nextRemark(), description: "कचराकुंडी दोन दिवसांपासून भरून वाहत आहे." },
    { complaintId: "CW-C-2026-90012", issueType: "Garbage Overflow", ward: "Ward C", status: "Resolved", reports: 2, daysAgo: 25, closeDays: 1, owner: "OFF-106", fakeType: "generic_remark", closureRemark: GENERIC_FAKE_REMARKS[0], description: "Uncollected garden trimmings blocking corner sidewalk." },
    { complaintId: "CW-D-2026-90013", issueType: "Garbage Overflow", ward: "Ward D", status: "Resolved", reports: 4, daysAgo: 21, closeDays: 2, owner: "OFF-106", fakeType: "generic_remark", closureRemark: GENERIC_FAKE_REMARKS[1], description: "Household waste pile spilling onto service lane." },
    { complaintId: "CW-E-2026-90014", issueType: "Garbage Overflow", ward: "Ward E", status: "Resolved", reports: 3, daysAgo: 23, closeDays: 5, owner: "OFF-106", verifiedClosed: true, closureRemark: nextRemark(), description: "Broken bin lid attracting stray dogs near plaza." },
    { complaintId: "CW-B-2026-90015", issueType: "Garbage Overflow", ward: "Ward B", status: "Reported", reports: 1, daysAgo: 1, owner: "Unassigned", description: "Dry waste bags left uncollected outside park gate." },

    // ---------- POTHOLE (6) ----------
    { complaintId: "CW-A-2026-90001", issueType: "Pothole", ward: "Ward A", status: "Resolution Submitted", reports: 4, daysAgo: 4, owner: "OFF-107", fakeType: "reused_photo", scenarioLabel: "Fake / Reused Photo Rejection", description: "Deep pothole near station road slowing evening traffic." },
    { complaintId: "CW-B-2026-90016", issueType: "Pothole", ward: "Ward B", status: "REOPENED_WARRANTY", reports: 7, daysAgo: 26, closeDays: 10, owner: "OFF-107", warrantyReopen: true, bounced: true, description: "Patched crater opened again after light rain within two weeks." },
    { complaintId: "CW-C-2026-90017", issueType: "Pothole", ward: "Ward C", status: "In Progress", reports: 5, daysAgo: 15, owner: "OFF-108", escalationLevel: 2, bounced: true, description: "पावसानंतर शाळेजवळ मोठा खड्डा तयार झाला आहे." },
    { complaintId: "CW-D-2026-90018", issueType: "Pothole", ward: "Ward D", status: "Resolved", reports: 2, daysAgo: 38, closeDays: 7, owner: "OFF-201", verifiedClosed: true, closureRemark: nextRemark(), description: "Cluster of shallow potholes near grocery lane." },
    { complaintId: "CW-E-2026-90019", issueType: "Pothole", ward: "Ward E", status: "Acknowledged", reports: 3, daysAgo: 12, owner: "OFF-108", escalationLevel: 1, description: "Broken edge along speed breaker damaging two-wheelers." },
    { complaintId: "CW-C-2026-90020", issueType: "Pothole", ward: "Ward C", status: "Reported", reports: 2, daysAgo: 2, owner: "Unassigned", description: "Sunken road strip beside culvert railing." },

    // ---------- WATER LEAKAGE (6) ----------
    { complaintId: "CW-B-2026-90005", issueType: "Water Leakage", ward: "Ward B", status: "REOPENED_WARRANTY", reports: 6, daysAgo: 24, closeDays: 9, owner: "OFF-103", warrantyReopen: true, scenarioLabel: "30-Day Repeat-Failure Reopen", bounced: true, description: "Main supply joint leaking again 11 days after previous repair." },
    { complaintId: "CW-A-2026-90021", issueType: "Water Leakage", ward: "Ward A", status: "Resolved", reports: 4, daysAgo: 36, closeDays: 14, owner: "OFF-202", verifiedClosed: true, closureRemark: nextRemark(), description: "पाणीपुरवठा पाइपलाइनमधून सतत पाणी वाया जात आहे." },
    { complaintId: "CW-C-2026-90022", issueType: "Water Leakage", ward: "Ward C", status: "In Progress", reports: 5, daysAgo: 11, owner: "OFF-103", escalationLevel: 2, description: "Slow seepage from underground valve flooding roadside gutter." },
    { complaintId: "CW-D-2026-90023", issueType: "Water Leakage", ward: "Ward D", status: "Reported", reports: 2, daysAgo: 1, owner: "Unassigned", description: "Dripping public standpost creating slippery pavement." },
    { complaintId: "CW-E-2026-90024", issueType: "Water Leakage", ward: "Ward E", status: "Reopened", reports: 3, daysAgo: 17, owner: "OFF-103", bounced: true, citizenRejected: true, rejectReason: "Water still pooling each morning at 7 AM.", description: "Intermittent leak near overhead tank boundary wall." },
    { complaintId: "CW-A-2026-90025", issueType: "Water Leakage", ward: "Ward A", status: "Reported", reports: 1, daysAgo: 1, owner: "Unassigned", description: "Cracked ferrule spraying fine mist on cycle track." },

    // ---------- BROKEN STREETLIGHT (6) ----------
    { complaintId: "CW-A-2026-90004", issueType: "Broken Streetlight", ward: "Ward A", status: "VERIFIED_CLOSED", reports: 3, daysAgo: 18, closeDays: 5, owner: "OFF-102", verifiedClosed: true, scenarioLabel: "3-Lock VERIFIED_CLOSED", closureRemark: nextRemark(), description: "Dark stretch near park entrance with two non-working lamps." },
    { complaintId: "CW-B-2026-90026", issueType: "Broken Streetlight", ward: "Ward B", status: "Resolved", reports: 2, daysAgo: 40, closeDays: 12, owner: "OFF-101", verifiedClosed: true, closureRemark: nextRemark(), description: "कॉलनीतील स्ट्रीटलाइट गेल्या आठवड्यापासून बंद आहे." },
    { complaintId: "CW-C-2026-90027", issueType: "Broken Streetlight", ward: "Ward C", status: "Resolved", reports: 4, daysAgo: 29, closeDays: 18, owner: "OFF-102", verifiedClosed: true, closureRemark: nextRemark(), description: "Flickering lamp pole outside community clinic." },
    { complaintId: "CW-D-2026-90028", issueType: "Broken Streetlight", ward: "Ward D", status: "Resolved", reports: 2, daysAgo: 31, closeDays: 8, owner: "OFF-102", verifiedClosed: true, closureRemark: nextRemark(), description: "Three consecutive poles dark along pedestrian overpass." },
    { complaintId: "CW-E-2026-90029", issueType: "Broken Streetlight", ward: "Ward E", status: "Resolved", reports: 1, daysAgo: 27, closeDays: 11, owner: "OFF-106", verifiedClosed: true, closureRemark: nextRemark(), description: "Timer switch stuck leaving streetlamp off at night." },
    { complaintId: "CW-B-2026-90030", issueType: "Broken Streetlight", ward: "Ward B", status: "Reported", reports: 2, daysAgo: 2, owner: "Unassigned", description: "Damaged streetlight shade hanging slightly loose." }
  ];
}

export async function seedSyntheticComplaints({ db, fs }) {
  const specs = buildThirtySampleSpecs();
  const resolvedImages = {};
  for (const [issueType, paths] of Object.entries(SAMPLE_IMAGE_MAP)) {
    resolvedImages[issueType] = {
      before: await resolveLocalImage(paths.before),
      after: await resolveLocalImage(paths.after)
    };
  }

  const nowMs = Date.now();
  const DAY = 86400000;
  const HOUR = 3600000;
  let added = 0;

  for (let idx = 0; idx < specs.length; idx++) {
    const s = specs[idx];
    const department = inferDepartment({ issueType: s.issueType });
    const createdMs = nowMs - s.daysAgo * DAY;
    const isClosed = s.status === "Resolved" || s.status === "VERIFIED_CLOSED";
    // Guarantee closedAt is strictly 1 to 20 days after createdAt (never equal)
    const closedMs = s.closeDays
      ? Math.min(nowMs - HOUR, createdMs + Math.max(1, Math.min(20, s.closeDays)) * DAY)
      : null;

    const imgSet = resolvedImages[s.issueType] || { before: makeSamplePlaceholderSvg(), after: makeSamplePlaceholderSvg() };
    const beforeHash = `b${String(idx + 10).padStart(2, "0")}a1c2d3e4f50${String(idx % 9)}`;
    const afterHash =
      s.fakeType === "reused_photo"
        ? beforeHash
        : `f${String(90 - idx).padStart(2, "0")}9876543210${String((idx + 3) % 9)}`;
    const afterImage =
      s.fakeType === "reused_photo"
        ? imgSet.before
        : isClosed || s.fallback72h || s.warrantyReopen
        ? imgSet.after
        : "";

    // Only closed complaints carry a closureRemark
    const closureRemark = isClosed ? (s.closureRemark || "") : "";
    const closedBy = isClosed ? s.owner : "";

    const history = [
      { action: "CREATED", status: "Reported", from: "-", to: s.owner, by: "Citizen Intake", role: "citizen", at: fs.Timestamp.fromMillis(createdMs) }
    ];

    if (s.owner !== "Unassigned") {
      history.push({
        action: "ASSIGNED",
        status: "Acknowledged",
        from: "Unassigned",
        to: s.owner,
        by: s.owner,
        role: "officer",
        reason: "Assigned to ward roster",
        at: fs.Timestamp.fromMillis(createdMs + 6 * HOUR)
      });
    }

    if (s.bounced) {
      history.push({
        action: "TRANSFER",
        status: "Acknowledged",
        from: department,
        to: "General",
        by: s.owner,
        role: "officer",
        reason: "Jurisdiction check requested",
        at: fs.Timestamp.fromMillis(createdMs + 12 * HOUR)
      });
      history.push({
        action: "TRANSFER",
        status: "In Progress",
        from: "General",
        to: department,
        by: "OFF-201",
        role: "admin",
        reason: "Confirmed under primary department ownership",
        at: fs.Timestamp.fromMillis(createdMs + 28 * HOUR)
      });
    }

    if (s.escalationLevel) {
      history.push({
        action: "ESCALATION",
        status: `SLA_BREACHED_L${s.escalationLevel}`,
        from: "L1",
        to: `L${s.escalationLevel}`,
        by: "System",
        role: "system",
        reason: `SLA breached (escalated to L${s.escalationLevel})`,
        at: fs.Timestamp.fromMillis(createdMs + 30 * HOUR)
      });
    }

    if (s.status === "Resolution Submitted" || isClosed) {
      history.push({
        action: "STATUS_CHANGE",
        status: "Resolution Submitted",
        by: s.owner,
        role: "officer",
        remark: closureRemark,
        at: fs.Timestamp.fromMillis(closedMs ? closedMs - 6 * HOUR : createdMs + 48 * HOUR)
      });
    }

    if (s.citizenRejected) {
      history.push({
        action: "STATUS_CHANGE",
        status: "Reopened",
        by: "Reporter",
        role: "citizen",
        reason: s.rejectReason || "Issue persists on site.",
        at: fs.Timestamp.fromMillis(createdMs + 4 * DAY)
      });
    }

    if (s.verifiedClosed) {
      history.push({
        action: "STATUS_CHANGE",
        status: "VERIFIED_CLOSED",
        by: "3-Lock Closure Engine",
        role: "system",
        at: fs.Timestamp.fromMillis(closedMs || nowMs - DAY)
      });
    }

    if (s.warrantyReopen) {
      history.push({
        action: "STATUS_CHANGE",
        status: "VERIFIED_CLOSED",
        by: "3-Lock Closure Engine",
        role: "system",
        at: fs.Timestamp.fromMillis(closedMs || nowMs - 11 * DAY)
      });
      history.push({
        action: "STATUS_CHANGE",
        status: "REOPENED_WARRANTY",
        by: "30-Day Warranty Monitor",
        role: "system",
        reason: "Repeat failure inside 30-day warranty window.",
        at: fs.Timestamp.fromMillis(nowMs - 8 * HOUR)
      });
    }

    const hasValidEvidence = Boolean(afterImage) && s.fakeType !== "reused_photo";
    const closure = {
      evidence: {
        status: s.fakeType === "reused_photo" ? "REJECTED" : hasValidEvidence ? "PASSED" : "PENDING",
        verified: hasValidEvidence,
        freshAtSubmission: hasValidEvidence,
        hasLivePhoto: Boolean(afterImage),
        capturedAtMs: s.fallback72h ? nowMs - 8 * HOUR : closedMs || nowMs - 2 * HOUR,
        gpsDistanceMeters: 14,
        beforeHash,
        afterHash: afterImage ? afterHash : ""
      },
      citizen: s.verifiedClosed
        ? { decision: "FIXED", reason: "" }
        : s.citizenRejected
        ? { decision: "NOT_FIXED", reason: s.rejectReason || "Issue persists." }
        : {},
      community: s.verifiedClosed
        ? { confirmVotes: 3, disputeVotes: 0, requiredVotes: 2 }
        : s.fallback72h
        ? { confirmVotes: 1, disputeVotes: 0, requiredVotes: 2 }
        : { confirmVotes: 0, disputeVotes: 0, requiredVotes: 2 },
      lock1PassedAtMs: s.fallback72h ? nowMs - 75 * HOUR : closedMs || null,
      derivedStatus: s.verifiedClosed
        ? "VERIFIED_CLOSED"
        : s.fakeType === "reused_photo"
        ? "EVIDENCE_REJECTED"
        : s.fallback72h
        ? "AWAITING_COMMUNITY_FALLBACK"
        : s.warrantyReopen
        ? "REOPENED_WARRANTY"
        : s.citizenRejected
        ? "REOPENED_CITIZEN_REJECTED"
        : "OPEN"
    };

    const docPayload = {
      complaintId: s.complaintId,
      isSynthetic: true,
      scenarioLabel: s.scenarioLabel || "",
      issueType: s.issueType,
      ward: s.ward,
      department,
      ownerLevel: s.escalationLevel ? `L${s.escalationLevel}` : "L1",
      ownerName: s.owner,
      description: s.description,
      imageUrl: imgSet.before,
      beforeHash,
      afterImage,
      afterHash: afterImage ? afterHash : "",
      closureRemark,
      closedBy,
      status: s.status,
      reports: s.reports,
      escalationLevel: s.escalationLevel || 0,
      escalatedLevels: s.escalationLevel ? [s.escalationLevel] : [],
      reopenedInWarranty: Boolean(s.warrantyReopen),
      priorityBoost: s.warrantyReopen || s.citizenRejected ? 25 : 0,
      reliabilityPenalty: s.warrantyReopen ? 15 : 0,
      citizenRating: s.verifiedClosed ? 5 : s.fakeType || s.warrantyReopen ? 2 : 3,
      location: { lat: 18.52 + idx * 0.0008, lng: 73.85 + idx * 0.0007 },
      createdAt: fs.Timestamp.fromMillis(createdMs),
      closedAt: closedMs ? fs.Timestamp.fromMillis(closedMs) : null,
      closure,
      history
    };

    const docRef = await fs.addDoc(fs.collection(db, "Complaints"), docPayload);
    const chain = await buildChainFromHistory(s.complaintId, history);
    for (const entry of chain) {
      await fs.addDoc(fs.collection(db, "Complaints", docRef.id, "audit"), {
        index: entry.index,
        ticketId: entry.ticketId,
        prevHash: entry.prevHash,
        hash: entry.hash,
        eventType: entry.eventType,
        status: entry.status,
        actor: entry.actor,
        role: entry.role,
        details: entry.details || "",
        at: entry.at
      });
    }
    added++;
  }

  return added;
}

/**
 * Deletes ONLY documents where `isSynthetic === true`, plus their `audit`, `votes`,
 * and matching `notices` documents (note: immutable Firestore rules may block delete on audit/notices).
 */
export async function clearSyntheticComplaints({ db, fs }) {
  const q = fs.query(
    fs.collection(db, "Complaints"),
    fs.where("isSynthetic", "==", true)
  );
  const snap = await fs.getDocs(q);
  let deleted = 0;

  for (const d of snap.docs) {
    // Attempt deleting subcollections (audit, votes)
    for (const sub of ["audit", "votes"]) {
      try {
        const subSnap = await fs.getDocs(fs.collection(db, "Complaints", d.id, sub));
        for (const sd of subSnap.docs) {
          await fs.deleteDoc(fs.doc(db, "Complaints", d.id, sub, sd.id));
        }
      } catch {
        // Immutable rules may forbid client deletes on audit
      }
    }

    // Attempt deleting matching escalation notices
    try {
      const nSnap = await fs.getDocs(
        fs.query(fs.collection(db, "notices"), fs.where("complaintDocId", "==", d.id))
      );
      for (const nd of nSnap.docs) {
        await fs.deleteDoc(fs.doc(db, "notices", nd.id));
      }
    } catch {
      // Immutable rules may forbid client deletes on notices
    }

    await fs.deleteDoc(fs.doc(db, "Complaints", d.id));
    deleted++;
  }

  return deleted;
}
