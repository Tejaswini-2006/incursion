/**
 * CivicWatch — Realistic 30-Complaint Synthetic Seeder & Cleaner (seed-data.js)
 * - Uses ONLY local images in assets/samples/ matching each issue type.
 * - Falls back to an inline SVG placeholder ("Sample photo") when a file is missing.
 * - Never uses remote random images.
 * - Tags every seeded document with `isSynthetic: true`.
 * - Includes all 5 Track 04 scenarios as real Firestore documents with valid audit chains.
 */

import { buildChainFromHistory } from "./audit-log.js";
import { inferDepartment } from "./trust-score.js";

const SAMPLE_IMAGE_MAP = {
  "Open Manhole": { before: "assets/samples/manhole-before.jpg", after: "assets/samples/manhole-after.jpg" },
  "Garbage Overflow": { before: "assets/samples/garbage-before.jpg", after: "assets/samples/garbage-after.jpg" },
  "Pothole": { before: "assets/samples/pothole-before.jpg", after: "assets/samples/pothole-after.jpg" },
  "Water Leakage": { before: "assets/samples/leak-before.jpg", after: "assets/samples/leak-after.jpg" },
  "Broken Streetlight": { before: "assets/samples/streetlight-before.jpg", after: "assets/samples/streetlight-after.jpg" }
};

export function makeSamplePlaceholderSvg(label = "Sample photo") {
  const safe = String(label).replace(/[<>&"']/g, "");
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="360" viewBox="0 0 640 360">` +
    `<rect width="640" height="360" fill="#e2e8f0"/>` +
    `<rect x="20" y="20" width="600" height="320" rx="12" fill="#f1f5f9" stroke="#94a3b8" stroke-dasharray="8 6"/>` +
    `<text x="320" y="188" text-anchor="middle" font-family="sans-serif" font-size="28" font-weight="600" fill="#475569">${safe}</text>` +
    `</svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

async function resolveLocalImage(path, fallbackLabel = "Sample photo") {
  if (typeof fetch !== "function") {
    return makeSamplePlaceholderSvg(fallbackLabel);
  }
  try {
    const res = await fetch(path, { method: "HEAD" });
    if (res.ok) return path;
  } catch {
    // Missing local asset -> use inline SVG placeholder
  }
  return makeSamplePlaceholderSvg(fallbackLabel);
}

const COPIED_REMARK = "Area cleaned and work completed as requested.";

/**
 * Exactly 30 realistic complaints (6 per issue type across Ward A, B, C, D, E).
 * Includes: 5 Track 04 scenarios, 5 bounced hand-offs, L1/L2/L3 escalations,
 * >=2 repeat failures inside 30-day warranty, >=3 fake closures, and Marathi entries.
 */
export function buildThirtySampleSpecs() {
  return [
    // ---------- OPEN MANHOLE (6) ----------
    { complaintId: "CW-C-2026-90003", issueType: "Open Manhole", ward: "Ward C", status: "Acknowledged", reports: 8, daysAgo: 3, owner: "OFF-101", escalationLevel: 2, scenarioLabel: "SLA Breach Auto-Escalation", description: "Uncovered manhole beside bus lane posing serious hazard after dark." },
    { complaintId: "CW-A-2026-90006", issueType: "Open Manhole", ward: "Ward A", status: "In Progress", reports: 7, daysAgo: 5, owner: "OFF-102", escalationLevel: 3, description: "मुख्य रस्त्यावरील उघडे मॅनहोल धोकादायक झाले आहे." },
    { complaintId: "CW-B-2026-90007", issueType: "Open Manhole", ward: "Ward B", status: "Resolved", reports: 5, daysAgo: 28, closedDaysAgo: 25, owner: "OFF-101", verifiedClosed: true, closureRemark: "Precast RCC manhole slab installed and bolted flush with road surface.", description: "Missing drain cover outside primary school gate." },
    { complaintId: "CW-D-2026-90008", issueType: "Open Manhole", ward: "Ward D", status: "Reported", reports: 4, daysAgo: 2, owner: "OFF-103", escalationLevel: 1, description: "Cracked manhole ring sinking near auto rickshaw stand." },
    { complaintId: "CW-E-2026-90009", issueType: "Open Manhole", ward: "Ward E", status: "Reopened", reports: 6, daysAgo: 14, owner: "OFF-102", bounced: true, citizenRejected: true, rejectReason: "Slab shifted again after heavy vehicle passed.", description: "Loose manhole lid rattling and tilting near crossroad." },
    { complaintId: "CW-A-2026-90010", issueType: "Open Manhole", ward: "Ward A", status: "Resolution Submitted", reports: 3, daysAgo: 10, owner: "OFF-104", fakeType: "fast_generic", closureRemark: "Matter closed.", closedMinutesAfterCreate: 12, description: "Open chamber beside footpath collecting rainwater." },

    // ---------- GARBAGE OVERFLOW (6) ----------
    { complaintId: "CW-B-2026-90002", issueType: "Garbage Overflow", ward: "Ward B", status: "Resolution Submitted", reports: 5, daysAgo: 6, owner: "OFF-105", fallback72h: true, scenarioLabel: "72h Citizen Fallback to Community", closureRemark: "Compactor cleared both bins and sanitized surrounding curb.", description: "Community bins overflowing near vegetable market entrance." },
    { complaintId: "CW-A-2026-90011", issueType: "Garbage Overflow", ward: "Ward A", status: "Resolved", reports: 3, daysAgo: 32, closedDaysAgo: 29, owner: "OFF-105", verifiedClosed: true, closureRemark: "Waste lifted by morning tipper and lime powder sprinkled.", description: "कचराकुंडी दोन दिवसांपासून भरून वाहत आहे." },
    { complaintId: "CW-C-2026-90012", issueType: "Garbage Overflow", ward: "Ward C", status: "Resolved", reports: 2, daysAgo: 19, closedDaysAgo: 17, owner: "OFF-106", fakeType: "copied_remark", closureRemark: COPIED_REMARK, description: "Uncollected garden trimmings blocking corner sidewalk." },
    { complaintId: "CW-D-2026-90013", issueType: "Garbage Overflow", ward: "Ward D", status: "Resolved", reports: 4, daysAgo: 21, closedDaysAgo: 20, owner: "OFF-106", fakeType: "copied_remark", closureRemark: COPIED_REMARK, description: "Household waste pile spilling onto service lane." },
    { complaintId: "CW-E-2026-90014", issueType: "Garbage Overflow", ward: "Ward E", status: "Resolved", reports: 3, daysAgo: 16, closedDaysAgo: 15, owner: "OFF-106", fakeType: "copied_remark", closureRemark: COPIED_REMARK, description: "Broken bin lid attracting stray dogs near plaza." },
    { complaintId: "CW-B-2026-90015", issueType: "Garbage Overflow", ward: "Ward B", status: "Reported", reports: 1, daysAgo: 1, owner: "OFF-105", description: "Dry waste bags left uncollected outside park gate." },

    // ---------- POTHOLE (6) ----------
    { complaintId: "CW-A-2026-90001", issueType: "Pothole", ward: "Ward A", status: "Resolution Submitted", reports: 4, daysAgo: 4, owner: "OFF-107", fakeType: "reused_photo", scenarioLabel: "Fake / Reused Photo Rejection", closureRemark: "Cold-mix asphalt laid and compacted at junction.", description: "Deep pothole near station road slowing evening traffic." },
    { complaintId: "CW-B-2026-90016", issueType: "Pothole", ward: "Ward B", status: "REOPENED_WARRANTY", reports: 7, daysAgo: 22, closedDaysAgo: 12, owner: "OFF-107", warrantyReopen: true, bounced: true, description: "Patched crater opened again after light rain within two weeks." },
    { complaintId: "CW-C-2026-90017", issueType: "Pothole", ward: "Ward C", status: "In Progress", reports: 5, daysAgo: 15, owner: "OFF-108", escalationLevel: 2, bounced: true, description: "पावसानंतर शाळेजवळ मोठा खड्डा तयार झाला आहे." },
    { complaintId: "CW-D-2026-90018", issueType: "Pothole", ward: "Ward D", status: "Resolved", reports: 2, daysAgo: 38, closedDaysAgo: 34, owner: "OFF-107", verifiedClosed: true, closureRemark: "Hot-mix patch rolled and levelled along 4-meter stretch.", description: "Cluster of shallow potholes near grocery lane." },
    { complaintId: "CW-E-2026-90019", issueType: "Pothole", ward: "Ward E", status: "Acknowledged", reports: 3, daysAgo: 8, owner: "OFF-108", escalationLevel: 1, description: "Broken edge along speed breaker damaging two-wheelers." },
    { complaintId: "CW-C-2026-90020", issueType: "Pothole", ward: "Ward C", status: "Reported", reports: 2, daysAgo: 2, owner: "OFF-108", description: "Sunken road strip beside culvert railing." },

    // ---------- WATER LEAKAGE (6) ----------
    { complaintId: "CW-B-2026-90005", issueType: "Water Leakage", ward: "Ward B", status: "REOPENED_WARRANTY", reports: 6, daysAgo: 20, closedDaysAgo: 11, owner: "OFF-103", warrantyReopen: true, scenarioLabel: "30-Day Repeat-Failure Reopen", bounced: true, description: "Main supply joint leaking again 11 days after previous repair." },
    { complaintId: "CW-A-2026-90021", issueType: "Water Leakage", ward: "Ward A", status: "Resolved", reports: 4, daysAgo: 36, closedDaysAgo: 33, owner: "OFF-104", verifiedClosed: true, closureRemark: "Corroded 75mm GI collar replaced and pressure-tested dry.", description: "पाणीपुरवठा पाइपलाइनमधून सतत पाणी वाया जात आहे." },
    { complaintId: "CW-C-2026-90022", issueType: "Water Leakage", ward: "Ward C", status: "In Progress", reports: 5, daysAgo: 11, owner: "OFF-103", escalationLevel: 2, description: "Slow seepage from underground valve flooding roadside gutter." },
    { complaintId: "CW-D-2026-90023", issueType: "Water Leakage", ward: "Ward D", status: "Acknowledged", reports: 2, daysAgo: 4, owner: "OFF-104", escalationLevel: 1, description: "Dripping public standpost creating slippery pavement." },
    { complaintId: "CW-E-2026-90024", issueType: "Water Leakage", ward: "Ward E", status: "Reopened", reports: 3, daysAgo: 17, owner: "OFF-103", bounced: true, citizenRejected: true, rejectReason: "Water still pooling each morning at 7 AM.", description: "Intermittent leak near overhead tank boundary wall." },
    { complaintId: "CW-A-2026-90025", issueType: "Water Leakage", ward: "Ward A", status: "Reported", reports: 1, daysAgo: 1, owner: "OFF-104", description: "Cracked ferrule spraying fine mist on cycle track." },

    // ---------- BROKEN STREETLIGHT (6) ----------
    { complaintId: "CW-A-2026-90004", issueType: "Broken Streetlight", ward: "Ward A", status: "VERIFIED_CLOSED", reports: 3, daysAgo: 9, closedDaysAgo: 6, owner: "OFF-102", verifiedClosed: true, scenarioLabel: "3-Lock VERIFIED_CLOSED", closureRemark: "Replaced faulty 45W LED driver and tested dusk-to-dawn relay.", description: "Dark stretch near park entrance with two non-working lamps." },
    { complaintId: "CW-B-2026-90026", issueType: "Broken Streetlight", ward: "Ward B", status: "Resolved", reports: 2, daysAgo: 40, closedDaysAgo: 37, owner: "OFF-101", verifiedClosed: true, closureRemark: "Installed new LED luminaire and tightened junction box.", description: "कॉलनीतील स्ट्रीटलाइट गेल्या आठवड्यापासून बंद आहे." },
    { complaintId: "CW-C-2026-90027", issueType: "Broken Streetlight", ward: "Ward C", status: "In Progress", reports: 4, daysAgo: 13, owner: "OFF-102", escalationLevel: 1, description: "Flickering lamp pole outside community clinic." },
    { complaintId: "CW-D-2026-90028", issueType: "Broken Streetlight", ward: "Ward D", status: "Acknowledged", reports: 2, daysAgo: 7, owner: "OFF-101", description: "Three consecutive poles dark along pedestrian overpass." },
    { complaintId: "CW-E-2026-90029", issueType: "Broken Streetlight", ward: "Ward E", status: "Resolved", reports: 1, daysAgo: 25, closedDaysAgo: 25, owner: "OFF-102", fakeType: "fast_generic", closureRemark: "Matter closed.", closedMinutesAfterCreate: 18, description: "Timer switch stuck leaving streetlamp off at night." },
    { complaintId: "CW-B-2026-90030", issueType: "Broken Streetlight", ward: "Ward B", status: "Reported", reports: 2, daysAgo: 3, owner: "OFF-101", description: "Damaged streetlight shade hanging slightly loose." }
  ];
}

export async function seedSyntheticComplaints({ db, fs, staffName = "Admin" }) {
  const specs = buildThirtySampleSpecs();
  const resolvedImages = {};
  for (const [issueType, paths] of Object.entries(SAMPLE_IMAGE_MAP)) {
    resolvedImages[issueType] = {
      before: await resolveLocalImage(paths.before, "Sample photo"),
      after: await resolveLocalImage(paths.after, "Sample photo")
    };
  }

  const nowMs = Date.now();
  const DAY = 86400000;
  const HOUR = 3600000;
  const MIN = 60000;
  let added = 0;

  for (let idx = 0; idx < specs.length; idx++) {
    const s = specs[idx];
    const department = inferDepartment({ issueType: s.issueType });
    const createdMs = nowMs - s.daysAgo * DAY;
    const closedMs = s.closedMinutesAfterCreate
      ? createdMs + s.closedMinutesAfterCreate * MIN
      : s.closedDaysAgo
      ? nowMs - s.closedDaysAgo * DAY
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
        : s.verifiedClosed || s.fallback72h || s.fakeType || s.warrantyReopen
        ? imgSet.after
        : "";

    const history = [
      { action: "CREATED", status: "Reported", from: "-", to: s.owner, by: "Citizen Intake", role: "citizen", at: fs.Timestamp.fromMillis(createdMs) }
    ];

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
        by: "Supervisor",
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

    if (s.status === "Resolution Submitted" || s.verifiedClosed || s.fakeType) {
      history.push({
        action: "STATUS_CHANGE",
        status: "Resolution Submitted",
        by: s.owner,
        role: "officer",
        remark: s.closureRemark || "",
        at: fs.Timestamp.fromMillis(closedMs || createdMs + 48 * HOUR)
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

    const closure = {
      evidence: {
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
      closureRemark: s.closureRemark || "",
      closedBy: afterImage ? s.owner : "",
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
 * Deletes ONLY documents where `isSynthetic === true` (plus their audit/vote subcollections).
 */
export async function clearSyntheticComplaints({ db, fs }) {
  const q = fs.query(
    fs.collection(db, "Complaints"),
    fs.where("isSynthetic", "==", true)
  );
  const snap = await fs.getDocs(q);
  let deleted = 0;

  for (const d of snap.docs) {
    for (const sub of ["audit", "votes"]) {
      try {
        const subSnap = await fs.getDocs(fs.collection(db, "Complaints", d.id, sub));
        for (const sd of subSnap.docs) {
          await fs.deleteDoc(fs.doc(db, "Complaints", d.id, sub, sd.id));
        }
      } catch {
        // Note: audit delete is intentionally blocked by immutable Firestore rules
      }
    }
    await fs.deleteDoc(fs.doc(db, "Complaints", d.id));
    deleted++;
  }

  return deleted;
}
