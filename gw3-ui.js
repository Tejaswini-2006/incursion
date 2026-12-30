/**
 * CivicWatch GW-3 — Real Firestore Closure, Votes & Audit UI (gw3-ui.js)
 * - Uses Firestore `Complaints/{id}.closure`, `Complaints/{id}/audit`, and `Complaints/{id}/votes/{uid}`.
 * - NO localStorage is used for locks or audit logs.
 * - Live complaints contain NO "Simulate ..." or "(Demo)" buttons or labels.
 * - Synthetic inspection controls (isSynthetic: true) live ONLY inside governance.html.
 */

import { db, auth } from "./firebase.js";
import { t, tValue, getLang } from "./i18n.js";
import { signInAnonymously } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-auth.js";
import {
  addDoc,
  arrayUnion,
  collection,
  doc,
  getDoc,
  getDocs,
  orderBy,
  query,
  setDoc,
  Timestamp,
  updateDoc,
  where
} from "https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js";
import {
  CLUSTER_RADIUS_METERS,
  computePerceptualHash,
  findNearbyCluster,
  getBrowserLocation,
  haversineDistanceMeters,
  maskPII
} from "./triage.js";
import {
  evaluateSLA,
  evaluateWarranty,
  checkWarrantyReopen,
  formatHours
} from "./sla-warranty.js";
import {
  appendAuditEntry,
  appendFirestoreAuditEntry,
  buildChainFromHistory,
  fetchFirestoreAuditChain,
  shortHash,
  verifyAuditChain
} from "./audit-log.js";
import {
  buildSyntheticDemoScenarios,
  evaluateThreeLocks
} from "./closure-engine.js";
import {
  computeGroupedTrustScores,
  computeTrustScore
} from "./trust-score.js";
import {
  copyRTIDraft,
  downloadRTIDraft,
  generateRTIDraft
} from "./rti-export.js";
import { computePatterns } from "./patterns.js";
import { runEvaluationSuite } from "./evaluation.js";

const FS_AUDIT_FNS = { collection, addDoc, getDocs, query, orderBy };

async function ensureAnonymousAuth() {
  if (auth.currentUser) return auth.currentUser;
  const cred = await signInAnonymously(auth);
  return cred.user;
}

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function injectStyles() {
  if (document.getElementById("gw3-styles")) return;
  const style = document.createElement("style");
  style.id = "gw3-styles";
  style.textContent = `
    .gw3-panel {
      margin-top: 1.75rem;
      background: var(--white);
      border: 1px solid #e2e8f0;
      border-radius: 12px;
      padding: 1.25rem;
      box-shadow: var(--shadow);
    }
    .gw3-head {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 0.5rem;
      margin-bottom: 0.9rem;
    }
    .gw3-demo-pill {
      display: inline-block;
      padding: 2px 8px;
      border-radius: 999px;
      background: #e0f2fe;
      color: #075985;
      border: 1px solid #bae6fd;
      font-size: 0.72rem;
      font-weight: 700;
      letter-spacing: 0.02em;
      text-transform: uppercase;
    }
    .gw3-pill {
      display: inline-block;
      padding: 3px 9px;
      border-radius: 999px;
      font-size: 0.74rem;
      font-weight: 700;
    }
    .gw3-pass { background: #dcfce7; color: #166534; }
    .gw3-warn { background: #ffedd5; color: #9a3412; }
    .gw3-fail { background: #fee2e2; color: #991b1b; }
    .gw3-info { background: #e0f2fe; color: #075985; }
    .gw3-muted { background: #f1f5f9; color: #475569; }
    .gw3-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(230px, 1fr));
      gap: 0.9rem;
    }
    .gw3-card {
      border: 1px solid #e2e8f0;
      border-radius: 10px;
      padding: 0.9rem;
      background: var(--bg-light);
    }
    .gw3-card h4 { margin-bottom: 0.35rem; font-size: 0.95rem; color: var(--navy); }
    .gw3-card p { margin: 0.25rem 0; font-size: 0.84rem; color: #475569; }
    .gw3-actions { display: flex; flex-wrap: wrap; gap: 0.45rem; margin-top: 0.65rem; }
    .gw3-btn {
      padding: 6px 12px;
      border-radius: 8px;
      border: 1px solid #cbd5e1;
      background: var(--white);
      color: var(--navy);
      font-family: inherit;
      font-size: 0.82rem;
      font-weight: 600;
      cursor: pointer;
    }
    .gw3-btn:disabled { opacity: 0.55; cursor: not-allowed; }
    .gw3-btn-primary { background: var(--primary); border-color: var(--primary); color: #ffffff; }
    .gw3-btn-danger { background: #dc2626; border-color: #dc2626; color: #ffffff; }
    .gw3-btn-success { background: #16a34a; border-color: #16a34a; color: #ffffff; }
    .gw3-hash {
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      font-size: 0.76rem;
      background: #f1f5f9;
      padding: 2px 6px;
      border-radius: 4px;
      word-break: break-all;
    }
    .gw3-rti-box {
      width: 100%;
      min-height: 220px;
      margin-top: 0.65rem;
      padding: 0.75rem;
      border: 1px solid #cbd5e1;
      border-radius: 8px;
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      font-size: 0.78rem;
      line-height: 1.5;
      background: var(--bg-light);
      color: var(--navy);
    }
    .gw3-audit-list {
      margin-top: 0.65rem;
      display: flex;
      flex-direction: column;
      gap: 0.5rem;
    }
    .gw3-audit-item {
      border: 1px solid #e2e8f0;
      border-left: 4px solid var(--primary);
      border-radius: 6px;
      padding: 0.5rem 0.7rem;
      background: var(--white);
      font-size: 0.8rem;
    }
    .gw3-audit-item.broken { border-left-color: #dc2626; background: #fef2f2; }
    .gw3-flag {
      display: inline-block;
      margin: 2px 4px 0 0;
      padding: 2px 7px;
      border-radius: 6px;
      font-size: 0.72rem;
      font-weight: 600;
      background: #fee2e2;
      color: #991b1b;
    }
    .gw3-inline-box {
      margin: 0.75rem 0 1rem;
      padding: 0.75rem;
      border: 1px dashed #93c5fd;
      border-radius: 8px;
      background: #eff6ff;
      font-size: 0.84rem;
      color: #1e3a8a;
    }
    .gw3-note {
      font-size: 0.76rem;
      color: #64748b;
      margin-top: 0.5rem;
      font-style: italic;
    }
    .gw3-photo-pair {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 0.5rem;
      margin-top: 0.5rem;
    }
    .gw3-photo-pair img {
      width: 100%;
      height: 110px;
      object-fit: cover;
      border-radius: 6px;
      border: 1px solid #e2e8f0;
    }
  `;
  document.head.appendChild(style);
}

/* =====================================================================
 * 1. REPORT.HTML — GPS Pin (stored on Firestore complaint) + Photo dHash
 * ===================================================================== */
function initReportPage() {
  const form = document.getElementById("reportForm");
  if (!form) return;

  const submitBtn = form.querySelector('button[type="submit"]');
  if (!submitBtn) return;

  const box = document.createElement("div");
  box.className = "gw3-inline-box";
  form.insertBefore(box, submitBtn);

  let pinnedLocation = null;
  let lastPhotoHash = null;
  let gpsError = false;
  let hashError = false;
  let liveComplaints = [];

  getDocs(collection(db, "Complaints"))
    .then((snap) => { liveComplaints = snap.docs.map((d) => ({ id: d.id, ...d.data() })); })
    .catch(() => {});

  function renderBox() {
    box.innerHTML = `
      <div style="display:flex; align-items:center; justify-content:space-between; gap:0.5rem; flex-wrap:wrap;">
        <strong>${escapeHtml(t("gw3.checksTitle"))}</strong>
        <span class="gw3-demo-pill">${escapeHtml(t("gw3.liveBadge"))}</span>
      </div>
      <p style="margin:0.35rem 0 0.5rem;">${escapeHtml(t("gw3.reportHint"))}</p>
      <div class="gw3-actions" style="margin-top:0.25rem;">
        <button type="button" id="gw3PinGpsBtn" class="gw3-btn">${escapeHtml(pinnedLocation ? t("gw3.locationPinned") : t("gw3.pinGpsBtn"))}</button>
      </div>
      <div id="gw3ReportMeta" style="margin-top:0.5rem; color:#334155;"></div>
    `;

    const gpsBtn = document.getElementById("gw3PinGpsBtn");
    gpsBtn?.addEventListener("click", async () => {
      gpsBtn.disabled = true;
      gpsBtn.textContent = t("gw3.locating");
      gpsError = false;
      try {
        pinnedLocation = await getBrowserLocation();
        window.gw3PinnedLocation = pinnedLocation;
      } catch {
        gpsError = true;
      } finally {
        gpsBtn.disabled = false;
        renderBox();
      }
    });

    renderPrecheck();
  }

  function renderPrecheck() {
    const metaEl = document.getElementById("gw3ReportMeta");
    if (!metaEl) return;
    const lines = [];
    if (gpsError) {
      lines.push(escapeHtml(t("gw3.gpsUnavailable")));
    } else if (pinnedLocation) {
      lines.push(escapeHtml(t("gw3.gpsPinnedNote", { accuracy: pinnedLocation.accuracyMeters })));
      const issueType = document.getElementById("issueType")?.value || "";
      const ward = document.getElementById("ward")?.value || "";
      if (issueType && liveComplaints.length > 0) {
        const cluster = findNearbyCluster(liveComplaints, { issueType, location: pinnedLocation });
        if (cluster) {
          lines.push(escapeHtml(t("gw3.clusterMatch", {
            clusterId: cluster.clusterId,
            distance: cluster.minDistanceMeters,
            boost: cluster.priorityBoost
          })));
        }
        const reopen = checkWarrantyReopen(liveComplaints, { issueType, ward, location: pinnedLocation });
        if (reopen) {
          lines.push(escapeHtml(t("gw3.warrantyAlert", {
            id: reopen.parentComplaintId,
            day: reopen.warrantyDay,
            boost: reopen.priorityBoost
          })));
        }
      }
    }
    if (hashError) {
      lines.push(escapeHtml(t("gw3.photoHashFail")));
    } else if (lastPhotoHash) {
      lines.push(`${escapeHtml(t("gw3.photoHashLabel"))} <span class="gw3-hash">${escapeHtml(lastPhotoHash)}</span>`);
    }
    metaEl.innerHTML = lines.map((l) => `<div>${l}</div>`).join("");
  }

  const fileInput = document.getElementById("imageFile");
  if (fileInput) {
    fileInput.addEventListener("change", async () => {
      const file = fileInput.files && fileInput.files[0];
      hashError = false;
      if (!file) {
        lastPhotoHash = null;
        renderPrecheck();
        return;
      }
      try {
        const res = await computePerceptualHash(file);
        lastPhotoHash = res.hash;
      } catch {
        lastPhotoHash = null;
        hashError = true;
      }
      renderPrecheck();
    });
  }

  document.getElementById("issueType")?.addEventListener("change", renderPrecheck);
  window.addEventListener("languagechange", renderBox);
  renderBox();
}

/* =====================================================================
 * 2. ISSUES.HTML — Live Trust Score & Anomaly Overview (no synthetic mix)
 * ===================================================================== */
function initIssuesPage() {
  const grid = document.getElementById("issuesGrid");
  if (!grid) return;

  const feedSection = grid.closest(".issues-feed") || grid.parentElement;
  if (!feedSection) return;

  const panel = document.createElement("section");
  panel.className = "gw3-panel";
  panel.id = "gw3IssuesPanel";
  feedSection.appendChild(panel);

  let cachedLive = [];

  function renderPanel() {
    const grouped = computeGroupedTrustScores(cachedLive, "ward");

    panel.innerHTML = `
      <div class="gw3-head">
        <div>
          <h3 style="margin:0; font-size:1.1rem;">${escapeHtml(t("gw3.issuesTitle"))}</h3>
          <p style="font-size:0.84rem; color:#64748b; margin:0.2rem 0 0;">${escapeHtml(t("gw3.issuesSubtitle"))}</p>
        </div>
      </div>
      <div id="gw3TrustSummary"></div>
    `;

    const trustSummary = document.getElementById("gw3TrustSummary");
    if (grouped.length === 0) {
      trustSummary.innerHTML = `<p style="font-size:0.84rem; color:#64748b;">${escapeHtml(t("gw3.noLiveComplaints"))}</p>`;
      return;
    }

    trustSummary.innerHTML = `
      <div class="gw3-grid">
        ${grouped
          .map((g) => {
            const scoreCls = g.trustScore >= 75 ? "gw3-pass" : g.trustScore >= 50 ? "gw3-warn" : "gw3-fail";
            const flagsHtml = g.flags
              .map((f) => `<span class="gw3-flag">${escapeHtml(f.label)}</span>`)
              .join("");
            return `
              <div class="gw3-card">
                <div style="display:flex; justify-content:space-between; align-items:center; gap:0.4rem;">
                  <h4>${escapeHtml(tValue("ward", g.name))}</h4>
                  <span class="gw3-pill ${scoreCls}">${escapeHtml(t("gw3.trustLabel", { score: g.trustScore }))}</span>
                </div>
                <p>${escapeHtml(t("gw3.verifiedClosure", { pct: g.verifiedClosurePct }))} &bull; ${escapeHtml(t("gw3.slaShort", { pct: g.slaCompliancePct }))}</p>
                <p>${escapeHtml(t("gw3.durability", { pct: g.durabilityPct }))} &bull; ${escapeHtml(t("gw3.rating", { rating: g.avgRating }))}</p>
                ${flagsHtml ? `<div style="margin-top:0.35rem;">${flagsHtml}</div>` : `<p style="color:#15803d;">${escapeHtml(t("gw3.noAnomalies"))}</p>`}
              </div>
            `;
          })
          .join("")}
      </div>
    `;
  }

  async function loadAndRender() {
    try {
      const snap = await getDocs(collection(db, "Complaints"));
      cachedLive = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    } catch {
      cachedLive = [];
    }
    renderPanel();
  }

  window.addEventListener("languagechange", renderPanel);
  loadAndRender();
}

/* =====================================================================
 * 3. TRACK.HTML — Real Firestore 3-Lock Closure, Anon Auth, Votes, Audit
 * ===================================================================== */
function initTrackPage() {
  const trackCard = document.querySelector(".track-card");
  const trackForm = document.getElementById("trackForm");
  if (!trackCard || !trackForm) return;

  const panel = document.createElement("div");
  panel.id = "gw3TrackPanel";
  panel.className = "gw3-panel";
  panel.hidden = true;
  trackCard.parentElement.appendChild(panel);

  let currentUser = null;
  let currentComplaint = null;
  let currentChain = [];
  let currentRtiLang = "en";
  let lastVerifyResult = null;
  let tamperNotice = "";
  let actionMsg = "";
  let actionError = "";
  let userVote = null;

  ensureAnonymousAuth()
    .then((u) => {
      currentUser = u;
      if (currentComplaint) renderTrackPanel();
    })
    .catch((err) => console.error("Anonymous auth error on track page:", err));

  async function reloadLiveComplaint(docId) {
    const snap = await getDoc(doc(db, "Complaints", docId));
    if (snap.exists()) {
      await loadComplaintForTrack({ id: snap.id, ...snap.data() });
    }
  }

  async function loadComplaintForTrack(complaint) {
    currentComplaint = complaint;
    tamperNotice = "";
    actionMsg = "";
    actionError = "";
    userVote = null;

    try {
      currentUser = await ensureAnonymousAuth();
    } catch {
      // Proceed read-only if anon auth unavailable
    }

    // Read audit chain directly from Firestore Complaints/{id}/audit
    try {
      currentChain = await fetchFirestoreAuditChain(db, complaint.id, FS_AUDIT_FNS);
      lastVerifyResult = await verifyAuditChain(currentChain);
    } catch (err) {
      console.error("Error reading Firestore audit chain:", err);
      currentChain = [];
      lastVerifyResult = { valid: true, length: 0, brokenAtIndex: -1, headHash: "", reason: t("lock.auditEmpty") };
    }

    // Read current device's community vote if signed in
    if (currentUser) {
      try {
        const voteSnap = await getDoc(doc(db, "Complaints", complaint.id, "votes", currentUser.uid));
        if (voteSnap.exists()) {
          userVote = voteSnap.data().vote;
        }
      } catch {
        userVote = null;
      }
    }

    renderTrackPanel();
  }

  async function fetchVoteCounts(docId) {
    const snap = await getDocs(collection(db, "Complaints", docId, "votes"));
    let confirmVotes = 0;
    let disputeVotes = 0;
    snap.forEach((d) => {
      if (d.data().vote === "fixed") confirmVotes++;
      if (d.data().vote === "broken") disputeVotes++;
    });
    return { confirmVotes, disputeVotes };
  }

  function renderTrackPanel() {
    if (!currentComplaint) {
      panel.hidden = true;
      return;
    }
    panel.hidden = false;
    const c = currentComplaint;
    const ticketId = c.complaintId || c.id;
    const sla = evaluateSLA(c);
    const warranty = evaluateWarranty(c);
    const closure = c.closure || {
      evidence: c.afterHash ? { hasLivePhoto: true, afterHash: c.afterHash, beforeHash: c.beforeHash || "", capturedAtMs: Date.parse(c.afterLocation?.capturedAt || "") || null, gpsDistanceMeters: 0 } : {},
      citizen: {},
      community: { confirmVotes: 0, disputeVotes: 0, requiredVotes: 2 }
    };
    const locks = evaluateThreeLocks(closure);
    const isReporter = Boolean(currentUser && c.reporterUid && currentUser.uid === c.reporterUid);
    const isAlreadyClosed = c.status === "Resolved" || c.status === "VERIFIED_CLOSED";
    const headHash = lastVerifyResult?.headHash || "";
    const rtiText = generateRTIDraft(
      { ...c, status: locks.allPassed ? "VERIFIED_CLOSED" : c.status },
      { lang: currentRtiLang, auditHeadHash: headHash, sla, warranty }
    );

    panel.innerHTML = `
      <div class="gw3-head">
        <div>
          <h3 style="margin:0; font-size:1.1rem;">${escapeHtml(t("gw3.trackTitle", { id: ticketId }))}</h3>
          <span class="gw3-demo-pill" style="margin-top:0.25rem;">${escapeHtml(t("gw3.controlsBadge"))}</span>
        </div>
        <span class="gw3-pill ${locks.allPassed || isAlreadyClosed ? "gw3-pass" : locks.derivedStatus === "EVIDENCE_REJECTED" || locks.derivedStatus === "REOPENED_CITIZEN_REJECTED" ? "gw3-fail" : "gw3-info"}">
          ${escapeHtml(closure.derivedStatus || locks.derivedStatus)}
        </span>
      </div>

      ${actionMsg ? `<p style="color:#15803d; font-size:0.86rem; font-weight:600; margin-bottom:0.65rem;">${escapeHtml(actionMsg)}</p>` : ""}
      ${actionError ? `<p style="color:#dc2626; font-size:0.86rem; font-weight:600; margin-bottom:0.65rem;">${escapeHtml(actionError)}</p>` : ""}

      <div class="gw3-grid">
        <div class="gw3-card">
          <h4>${escapeHtml(t("gw3.slaClockTitle", { tier: sla.tier, label: sla.label }))}</h4>
          <p>${escapeHtml(t("gw3.elapsed"))} <strong>${escapeHtml(formatHours(sla.elapsedHours))}</strong></p>
          <p>${escapeHtml(t("issues.status"))} ${
            sla.isBreached
              ? `<span class="gw3-pill gw3-fail">${escapeHtml(sla.escalatedStatus)} (+${sla.overdueHours}h)</span>`
              : `<span class="gw3-pill gw3-pass">${escapeHtml(t("gw3.withinSla", { time: formatHours(sla.remainingHours) }))}</span>`
          }</p>
          <p>${escapeHtml(t("gw3.escalationOwner"))} ${escapeHtml(sla.escalatedTo)}</p>
        </div>

        <div class="gw3-card">
          <h4>${escapeHtml(t("gw3.warrantyTitle"))}</h4>
          ${
            c.status === "REOPENED_WARRANTY" || c.status === "Reopened"
              ? `<p><span class="gw3-pill gw3-fail">${escapeHtml(c.status)}</span></p><p>${escapeHtml(t("gw3.warrantyReopened"))}</p>`
              : warranty.active
              ? `<p><span class="gw3-pill gw3-info">${escapeHtml(t("gw3.warrantyActive"))}</span></p><p>${escapeHtml(t("gw3.warrantyDays", { elapsed: warranty.daysElapsed, remaining: warranty.daysRemaining }))}</p>`
              : `<p><span class="gw3-pill gw3-muted">${escapeHtml(t("gw3.warrantyPending"))}</span></p><p>${escapeHtml(t("gw3.warrantyPendingHint"))}</p>`
          }
        </div>
      </div>

      <h4 style="margin:1.1rem 0 0.5rem;">${escapeHtml(t("gw3.locksHeading"))}</h4>
      <div class="gw3-grid">
        <!-- LOCK 1: Evidence (read-only on public track page; submitted by staff on admin.html) -->
        <div class="gw3-card">
          <div style="display:flex; justify-content:space-between; align-items:center;">
            <h4>${escapeHtml(t("gw3.lock1Title"))}</h4>
            <span class="gw3-pill ${locks.lock1.passed ? "gw3-pass" : locks.lock1.hashCheck?.isDuplicate ? "gw3-fail" : "gw3-muted"}">${escapeHtml(locks.lock1.status)}</span>
          </div>
          <p>${escapeHtml(t("gw3.livePhoto"))} ${escapeHtml(locks.lock1.hasLivePhoto ? t("gw3.yes") : t("gw3.no"))} &bull; ${escapeHtml(t("gw3.freshPhoto"))} ${escapeHtml(locks.lock1.freshTimestamp ? t("gw3.yes") : t("gw3.no"))}</p>
          <p>${escapeHtml(t("gw3.gpsLabel"))} ${escapeHtml(locks.lock1.gpsDistanceMeters !== null ? `${locks.lock1.gpsDistanceMeters}m` : t("gw3.pending"))}</p>
          ${c.closureRemark ? `<p><strong>Remark:</strong> ${escapeHtml(maskPII(c.closureRemark))}</p>` : ""}
          ${c.imageUrl || c.afterImage ? `
            <div class="gw3-photo-pair">
              ${c.imageUrl ? `<img src="${escapeHtml(c.imageUrl)}" alt="Before" onerror="this.style.display='none'">` : ""}
              ${c.afterImage ? `<img src="${escapeHtml(c.afterImage)}" alt="After" onerror="this.style.display='none'">` : ""}
            </div>
          ` : ""}
        </div>

        <!-- LOCK 2: Citizen (reporterUid-only confirmation) -->
        <div class="gw3-card">
          <div style="display:flex; justify-content:space-between; align-items:center;">
            <h4>${escapeHtml(t("gw3.lock2Title"))}</h4>
            <span class="gw3-pill ${locks.lock2.passed ? "gw3-pass" : locks.lock2.status === "REJECTED" ? "gw3-fail" : "gw3-warn"}">${escapeHtml(locks.lock2.status)}</span>
          </div>
          <p>${escapeHtml(locks.lock2.note)}</p>
          ${isReporter && locks.lock1.passed && !isAlreadyClosed ? `
            <input type="text" id="gw3RejectReason" placeholder="${escapeHtml(t("gw3.rejectPlaceholder"))}" style="width:100%; padding:0.45rem; border:1px solid #cbd5e1; border-radius:6px; margin-top:0.4rem; font-size:0.82rem;">
            <div class="gw3-actions">
              <button type="button" id="gw3CitizenFixed" class="gw3-btn gw3-btn-success">${escapeHtml(t("gw3.fixedBtn"))}</button>
              <button type="button" id="gw3CitizenNotFixed" class="gw3-btn gw3-btn-danger">${escapeHtml(t("gw3.notFixedBtn"))}</button>
            </div>
          ` : !isReporter ? `<p class="gw3-note">${escapeHtml(t("lock.reporterOnly"))}</p>` : ""}
          <p class="gw3-note">${escapeHtml(t("lock.otpNote"))}</p>
        </div>

        <!-- LOCK 3: Community (50m GPS, one vote per uid in Complaints/{id}/votes/{uid}) -->
        <div class="gw3-card">
          <div style="display:flex; justify-content:space-between; align-items:center;">
            <h4>${escapeHtml(t("gw3.lock3Title"))}</h4>
            <span class="gw3-pill ${locks.lock3.passed ? "gw3-pass" : locks.lock3.status === "DISPUTED" ? "gw3-fail" : "gw3-muted"}">${escapeHtml(locks.lock3.status)}</span>
          </div>
          <p>${escapeHtml(locks.lock3.note)}</p>
          <p>${escapeHtml(t("gw3.confirmVotes"))} <strong>${locks.lock3.confirmVotes}</strong> &bull; ${escapeHtml(t("gw3.disputeVotes"))} <strong>${locks.lock3.disputeVotes}</strong> (${escapeHtml(t("gw3.targetVotes"))} ${locks.lock3.requiredVotes})</p>
          ${userVote ? `<p class="gw3-note">${escapeHtml(t("lock.alreadyVoted"))} (${escapeHtml(userVote)})</p>` : ""}
          ${locks.lock3.unlocked && !isAlreadyClosed && !userVote ? `
            <div class="gw3-actions">
              <button type="button" id="gw3VoteFixed" class="gw3-btn gw3-btn-success">${escapeHtml(t("lock.voteFixed"))}</button>
              <button type="button" id="gw3VoteBroken" class="gw3-btn gw3-btn-danger">${escapeHtml(t("lock.voteBroken"))}</button>
            </div>
          ` : ""}
        </div>
      </div>

      <!-- FIRESTORE SHA-256 AUDIT CHAIN -->
      <div style="margin-top:1.15rem;">
        <div class="gw3-head" style="margin-bottom:0.4rem;">
          <h4 style="margin:0;">${escapeHtml(t("gw3.auditTitle"))}</h4>
          <span class="gw3-pill ${lastVerifyResult?.valid ? "gw3-pass" : "gw3-fail"}">
            ${escapeHtml(lastVerifyResult?.valid ? t("gw3.chainVerified") : t("gw3.tamperDetected"))}
          </span>
        </div>
        <p style="font-size:0.82rem; color:#475569;">
          ${escapeHtml(lastVerifyResult?.reason || t("lock.auditEmpty"))}
          ${headHash ? ` &bull; ${escapeHtml(t("gw3.headLabel"))} <span class="gw3-hash">${escapeHtml(shortHash(headHash))}</span>` : ""}
        </p>
        ${tamperNotice ? `<p style="font-size:0.8rem; color:#b45309; font-weight:600;">${escapeHtml(tamperNotice)}</p>` : ""}
        <div class="gw3-actions">
          <button type="button" id="gw3VerifyChainBtn" class="gw3-btn gw3-btn-primary">${escapeHtml(t("gw3.verifyChainBtn"))}</button>
          <button type="button" id="gw3TamperTestBtn" class="gw3-btn gw3-btn-danger" ${currentChain.length > 0 ? "" : "disabled"}>${escapeHtml(t("gw3.tamperCheckBtn"))}</button>
        </div>
        <div class="gw3-audit-list">
          ${currentChain.length > 0
            ? currentChain
                .map(
                  (entry) => `
                <div class="gw3-audit-item ${lastVerifyResult && !lastVerifyResult.valid && entry.index === lastVerifyResult.brokenAtIndex ? "broken" : ""}">
                  <div><strong>#${entry.index} ${escapeHtml(entry.eventType)}</strong> &rarr; <code>${escapeHtml(entry.status)}</code> — ${escapeHtml(entry.actor)} (${escapeHtml(entry.role)})</div>
                  ${entry.details ? `<div style="color:#475569;">${escapeHtml(entry.details)}</div>` : ""}
                  <div style="margin-top:2px; color:#64748b;">prev: <span class="gw3-hash">${escapeHtml(shortHash(entry.prevHash))}</span> hash: <span class="gw3-hash">${escapeHtml(shortHash(entry.hash))}</span></div>
                </div>`
                )
                .join("")
            : `<p style="font-size:0.82rem; color:#64748b;">${escapeHtml(t("lock.auditEmpty"))}</p>`}
        </div>
      </div>

      <!-- ONE-CLICK RTI DRAFT GENERATOR -->
      <div style="margin-top:1.25rem;">
        <div class="gw3-head" style="margin-bottom:0.35rem;">
          <h4 style="margin:0;">${escapeHtml(t("gw3.rtiTitle"))}</h4>
          <div class="gw3-actions" style="margin-top:0;">
            <button type="button" id="gw3RtiEnBtn" class="gw3-btn ${currentRtiLang === "en" ? "gw3-btn-primary" : ""}">English</button>
            <button type="button" id="gw3RtiMrBtn" class="gw3-btn ${currentRtiLang === "mr" ? "gw3-btn-primary" : ""}">मराठी</button>
            <button type="button" id="gw3RtiCopyBtn" class="gw3-btn">${escapeHtml(t("gw3.copyDraft"))}</button>
            <button type="button" id="gw3RtiDownloadBtn" class="gw3-btn">${escapeHtml(t("gw3.downloadTxt"))}</button>
          </div>
        </div>
        <textarea id="gw3RtiText" class="gw3-rti-box" readonly>${escapeHtml(rtiText)}</textarea>
        <p id="gw3RtiMsg" style="font-size:0.82rem; color:#15803d; margin-top:0.25rem;"></p>
      </div>
    `;

    // Lock 2: Reporter-only Confirm Fixed
    document.getElementById("gw3CitizenFixed")?.addEventListener("click", async () => {
      actionError = "";
      actionMsg = "";
      try {
        const user = await ensureAnonymousAuth();
        const nowTs = Timestamp.now();
        const nextClosure = {
          ...closure,
          citizen: { decision: "FIXED", byUid: user.uid, at: new Date().toISOString() }
        };
        const evalRes = evaluateThreeLocks(nextClosure);
        nextClosure.derivedStatus = evalRes.derivedStatus;

        const updatePayload = {
          closure: nextClosure,
          history: arrayUnion({
            status: evalRes.allPassed ? "Resolved" : "CITIZEN_CONFIRMED_FIXED",
            by: "Reporter (Verified Device)",
            role: "citizen",
            at: nowTs
          })
        };
        if (evalRes.allPassed) {
          updatePayload.status = "Resolved";
          updatePayload.closedAt = nowTs;
        }

        await updateDoc(doc(db, "Complaints", c.id), updatePayload);
        await appendFirestoreAuditEntry(
          db,
          c.id,
          {
            ticketId,
            eventType: "LOCK_2_CITIZEN",
            status: evalRes.allPassed ? "VERIFIED_CLOSED" : evalRes.derivedStatus,
            actor: "Reporter",
            role: "citizen",
            details: evalRes.allPassed ? "Citizen confirmed fixed; all 3 locks passed." : "Citizen confirmed fixed."
          },
          FS_AUDIT_FNS
        );

        await reloadLiveComplaint(c.id);
      } catch (err) {
        console.error("Lock 2 confirm error:", err);
        actionError = err.message || t("report.error");
        renderTrackPanel();
      }
    });

    // Lock 2: Reporter-only Not Fixed (reason required -> Reopened + priorityBoost)
    document.getElementById("gw3CitizenNotFixed")?.addEventListener("click", async () => {
      const reason = document.getElementById("gw3RejectReason")?.value.trim() || "";
      if (!reason) {
        alert(t("gw3.rejectReasonAlert"));
        return;
      }
      actionError = "";
      try {
        const user = await ensureAnonymousAuth();
        const nowTs = Timestamp.now();
        const nextClosure = {
          ...closure,
          citizen: { decision: "NOT_FIXED", reason, byUid: user.uid, at: new Date().toISOString() },
          derivedStatus: "REOPENED_CITIZEN_REJECTED"
        };
        const nextBoost = (Number(c.priorityBoost) || 0) + 25;

        await updateDoc(doc(db, "Complaints", c.id), {
          status: "Reopened",
          priorityBoost: nextBoost,
          closure: nextClosure,
          history: arrayUnion({
            status: "Reopened",
            by: "Reporter (Verified Device)",
            role: "citizen",
            reason,
            at: nowTs
          })
        });

        await appendFirestoreAuditEntry(
          db,
          c.id,
          {
            ticketId,
            eventType: "LOCK_2_CITIZEN_REJECT",
            status: "Reopened",
            actor: "Reporter",
            role: "citizen",
            details: `Rejected fix (+25 priority boost). Reason: ${reason}`
          },
          FS_AUDIT_FNS
        );

        await reloadLiveComplaint(c.id);
      } catch (err) {
        console.error("Lock 2 reject error:", err);
        actionError = err.message || t("report.error");
        renderTrackPanel();
      }
    });

    // Lock 3: Community vote within 50m (Complaints/{id}/votes/{uid})
    async function castCommunityVote(voteType) {
      actionError = "";
      actionMsg = "";
      try {
        const user = await ensureAnonymousAuth();
        const voteRef = doc(db, "Complaints", c.id, "votes", user.uid);
        const existingVote = await getDoc(voteRef);
        if (existingVote.exists()) {
          actionError = t("lock.alreadyVoted");
          renderTrackPanel();
          return;
        }

        const voterLoc = await getBrowserLocation();
        const targetLoc = c.location || c.afterLocation || null;
        let distanceMeters = 0;
        if (targetLoc) {
          distanceMeters = Math.round(haversineDistanceMeters(voterLoc, targetLoc));
          if (distanceMeters > CLUSTER_RADIUS_METERS) {
            actionError = t("lock.tooFarToVote", { distance: distanceMeters });
            renderTrackPanel();
            return;
          }
        }

        await setDoc(voteRef, {
          vote: voteType,
          uid: user.uid,
          distanceMeters,
          at: Timestamp.now()
        });

        const counts = await fetchVoteCounts(c.id);
        const nextClosure = {
          ...closure,
          community: {
            confirmVotes: counts.confirmVotes,
            disputeVotes: counts.disputeVotes,
            requiredVotes: Number(closure.community?.requiredVotes) || 2
          }
        };
        const evalRes = evaluateThreeLocks(nextClosure);
        nextClosure.derivedStatus = evalRes.derivedStatus;

        const nowTs = Timestamp.now();
        const updatePayload = { closure: nextClosure };
        if (evalRes.allPassed) {
          updatePayload.status = "Resolved";
          updatePayload.closedAt = nowTs;
          updatePayload.history = arrayUnion({
            status: "VERIFIED_CLOSED",
            by: "3-Lock Closure Engine",
            role: "system",
            at: nowTs
          });
        }

        await updateDoc(doc(db, "Complaints", c.id), updatePayload);
        await appendFirestoreAuditEntry(
          db,
          c.id,
          {
            ticketId,
            eventType: "LOCK_3_COMMUNITY_VOTE",
            status: evalRes.allPassed ? "VERIFIED_CLOSED" : voteType.toUpperCase(),
            actor: "Community Voter (<=50m)",
            role: "community",
            details: `Vote: ${voteType} at ${distanceMeters}m (${counts.confirmVotes} confirm / ${counts.disputeVotes} dispute).`
          },
          FS_AUDIT_FNS
        );

        actionMsg = t("lock.voteSaved");
        await reloadLiveComplaint(c.id);
      } catch (err) {
        console.error("Community vote error:", err);
        actionError = err.message || t("gw3.gpsUnavailable");
        renderTrackPanel();
      }
    }

    document.getElementById("gw3VoteFixed")?.addEventListener("click", () => castCommunityVote("fixed"));
    document.getElementById("gw3VoteBroken")?.addEventListener("click", () => castCommunityVote("broken"));

    // Verify Hash Chain — reads fresh from Firestore
    document.getElementById("gw3VerifyChainBtn")?.addEventListener("click", async () => {
      tamperNotice = "";
      try {
        currentChain = await fetchFirestoreAuditChain(db, c.id, FS_AUDIT_FNS);
        lastVerifyResult = await verifyAuditChain(currentChain);
      } catch (err) {
        console.error("Verify chain error:", err);
      }
      renderTrackPanel();
    });

    // Tamper test — strictly in-memory copy ONLY (never mutates Firestore)
    document.getElementById("gw3TamperTestBtn")?.addEventListener("click", async () => {
      if (currentChain.length === 0) return;
      const tamperedCopy = structuredClone(currentChain);
      tamperedCopy[0].status = "TAMPERED_IN_MEMORY";
      lastVerifyResult = await verifyAuditChain(tamperedCopy);
      tamperNotice = t("lock.tamperInMemoryNote");
      renderTrackPanel();
    });

    // RTI export
    document.getElementById("gw3RtiEnBtn")?.addEventListener("click", () => {
      currentRtiLang = "en";
      renderTrackPanel();
    });
    document.getElementById("gw3RtiMrBtn")?.addEventListener("click", () => {
      currentRtiLang = "mr";
      renderTrackPanel();
    });
    document.getElementById("gw3RtiCopyBtn")?.addEventListener("click", async () => {
      await copyRTIDraft(rtiText);
      const msgEl = document.getElementById("gw3RtiMsg");
      if (msgEl) msgEl.textContent = t("gw3.rtiCopied");
    });
    document.getElementById("gw3RtiDownloadBtn")?.addEventListener("click", () => {
      downloadRTIDraft(`RTI_${ticketId}_${currentRtiLang}.txt`, rtiText);
    });
  }

  window.addEventListener("languagechange", () => {
    if (currentComplaint) renderTrackPanel();
  });

  async function lookupLiveByComplaintId(rawId) {
    const normalized = String(rawId || "").trim().toUpperCase();
    if (!normalized) return;
    try {
      const q = query(collection(db, "Complaints"), where("complaintId", "==", normalized));
      const snap = await getDocs(q);
      if (!snap.empty) {
        await loadComplaintForTrack({ id: snap.docs[0].id, ...snap.docs[0].data() });
      }
    } catch {
      // Handled by track.html lookup message
    }
  }

  trackForm.addEventListener("submit", () => {
    const rawId = document.getElementById("complaintIdInput")?.value;
    lookupLiveByComplaintId(rawId);
  });

  const queryId = new URLSearchParams(window.location.search).get("id");
  if (queryId) lookupLiveByComplaintId(queryId);
}

/* =====================================================================
 * 4. GOVERNANCE.HTML — Overview & Closure Reviews (isSynthetic ONLY)
 * ===================================================================== */
function initGovernancePage() {
  const overviewEl = document.getElementById("governanceOverview");
  const closureEl = document.getElementById("governanceClosureReviews");
  if (!overviewEl || !closureEl) return;

  let syntheticCases = [];
  let selectedId = null;
  let simChain = [];
  let simVerify = null;

  async function loadSyntheticCasesFromFirestore() {
    try {
      const q = query(collection(db, "Complaints"), where("isSynthetic", "==", true));
      const snap = await getDocs(q);
      syntheticCases = snap.docs
        .map((d) => ({ id: d.id, ...d.data() }))
        .sort((a, b) => (b.scenarioLabel ? 1 : 0) - (a.scenarioLabel ? 1 : 0));
      if (!selectedId && syntheticCases.length > 0) {
        await loadSyntheticInspector(syntheticCases[0]);
        return;
      }
    } catch (err) {
      console.error("Error loading synthetic cases from Firestore:", err);
      syntheticCases = [];
    }
    renderGovernance();
  }

  async function loadSyntheticInspector(item) {
    if (!item) return;
    selectedId = item.id;
    try {
      simChain = await fetchFirestoreAuditChain(db, item.id, FS_AUDIT_FNS);
    } catch {
      simChain = await buildChainFromHistory(item.complaintId || item.id, item.history || []);
    }
    simVerify = await verifyAuditChain(simChain);
    renderGovernance();
  }

  function renderGovernance() {
    const overviewTrust = computeTrustScore(syntheticCases);
    const byDept = computeGroupedTrustScores(syntheticCases, "department");
    const activeCase = syntheticCases.find((c) => c.id === selectedId) || syntheticCases[0];

    overviewEl.innerHTML = `
      <div class="gw3-panel" style="margin-top:0;">
        <div class="gw3-head">
          <div>
            <h2 style="margin:0; font-size:1.2rem;">${escapeHtml(t("gov.tabOverview"))}</h2>
            <p style="font-size:0.84rem; color:#64748b; margin:0.2rem 0 0;">${escapeHtml(t("gw3.adminGovSubtitle"))}</p>
          </div>
          <span class="gw3-demo-pill">${escapeHtml(t("gw3.adminGovBadge"))} (${syntheticCases.length})</span>
        </div>

        ${syntheticCases.length === 0
          ? `<p style="font-size:0.88rem; color:#64748b;">No seeded sample complaints found in Firestore. An admin can click <strong>Add sample data</strong> on <code>admin.html</code> to seed 30 realistic complaints.</p>`
          : `<div class="gw3-grid">
              <div class="gw3-card">
                <h4>${escapeHtml(t("gw3.portfolioTrust"))}</h4>
                <p style="font-size:1.5rem; font-weight:800; color:var(--navy);">${overviewTrust.trustScore} / 100</p>
                <p>${escapeHtml(t("gw3.verifiedClosure", { pct: overviewTrust.verifiedClosurePct }))} &bull; ${escapeHtml(t("gw3.slaShort", { pct: overviewTrust.slaCompliancePct }))} &bull; ${escapeHtml(t("gw3.durability", { pct: overviewTrust.durabilityPct }))} &bull; ${escapeHtml(t("gw3.rating", { rating: overviewTrust.avgRating }))}</p>
                <div>${overviewTrust.flags.map((f) => `<span class="gw3-flag">${escapeHtml(f.label)}</span>`).join("")}</div>
              </div>

              <div class="gw3-card">
                <h4>${escapeHtml(t("gw3.deptBreakdown"))}</h4>
                ${byDept
                  .map(
                    (d) => `<p><strong>${escapeHtml(tValue("dept", d.name))}:</strong> ${d.trustScore}/100 (${escapeHtml(t("gw3.slaShort", { pct: d.slaCompliancePct }))})</p>`
                  )
                  .join("")}
              </div>
            </div>`}
      </div>
    `;

    const activeLocks = activeCase ? evaluateThreeLocks(activeCase.closure || activeCase.lockState || {}) : null;
    const activeSla = activeCase ? evaluateSLA(activeCase) : null;
    const scenarioCards = syntheticCases.filter((c) => Boolean(c.scenarioLabel));
    const displayCases = scenarioCards.length > 0 ? scenarioCards : syntheticCases.slice(0, 5);

    closureEl.innerHTML = `
      <div class="gw3-panel" style="margin-top:0;">
        <div class="gw3-head">
          <h2 style="margin:0; font-size:1.2rem;">${escapeHtml(t("gw3.casesHeading"))}</h2>
          <span class="gw3-demo-pill">${escapeHtml(t("gw3.adminGovBadge"))} (Firestore)</span>
        </div>
        ${displayCases.length === 0
          ? `<p style="font-size:0.88rem; color:#64748b;">No synthetic scenario documents in Firestore yet. Click <strong>Add sample data</strong> on <code>admin.html</code>.</p>`
          : `<div class="gw3-grid">
              ${displayCases
                .map((d) => {
                  const sla = evaluateSLA(d);
                  const locks = evaluateThreeLocks(d.closure || d.lockState || {});
                  const isSelected = activeCase && d.id === activeCase.id;
                  return `
                    <div class="gw3-card" style="${isSelected ? "border:2px solid var(--primary);" : ""}">
                      <h4>${escapeHtml(d.scenarioLabel || d.issueType)}</h4>
                      <p><code>${escapeHtml(d.complaintId)}</code> &bull; ${escapeHtml(tValue("ward", d.ward))}</p>
                      <p>SLA: ${sla.isBreached ? `<span class="gw3-pill gw3-fail">${escapeHtml(sla.escalatedStatus)}</span>` : `<span class="gw3-pill gw3-pass">${escapeHtml(sla.label)}</span>`}</p>
                      <p><strong>${escapeHtml(locks.derivedStatus)}</strong></p>
                      <div class="gw3-actions">
                        <button type="button" class="gw3-btn ${isSelected ? "gw3-btn-primary" : ""}" data-select-synthetic="${escapeHtml(d.id)}">${escapeHtml(t("gw3.openInspector"))}</button>
                      </div>
                    </div>
                  `;
                })
                .join("")}
            </div>`}

        ${activeCase && activeLocks ? `
          <div class="gw3-card" style="margin-top:1rem; background:var(--white);">
            <div class="gw3-head" style="margin-bottom:0.5rem;">
              <h3 style="margin:0; font-size:1rem;">${escapeHtml(activeCase.scenarioLabel || activeCase.issueType)} (${escapeHtml(activeCase.complaintId)})</h3>
              <span class="gw3-pill ${activeLocks.allPassed ? "gw3-pass" : "gw3-warn"}">${escapeHtml(activeLocks.derivedStatus)}</span>
            </div>
            <p>${escapeHtml(maskPII(activeCase.description))}</p>
            <p><strong>SLA:</strong> ${escapeHtml(activeSla.tier)} (${escapeHtml(activeSla.label)}) — ${activeSla.isBreached ? escapeHtml(activeSla.escalatedStatus) : escapeHtml(t("gw3.withinSla", { time: formatHours(activeSla.remainingHours) }))}</p>
            <div class="gw3-grid" style="margin-top:0.65rem;">
              <div class="gw3-card">
                <h4>${escapeHtml(t("gw3.lock1Title"))}: ${escapeHtml(activeLocks.lock1.status)}</h4>
                <p>${escapeHtml(activeLocks.lock1.hashCheck.note)}</p>
              </div>
              <div class="gw3-card">
                <h4>${escapeHtml(t("gw3.lock2Title"))}: ${escapeHtml(activeLocks.lock2.status)}</h4>
                <p>${escapeHtml(activeLocks.lock2.note)}</p>
              </div>
              <div class="gw3-card">
                <h4>${escapeHtml(t("gw3.lock3Title"))}: ${escapeHtml(activeLocks.lock3.status)}</h4>
                <p>${escapeHtml(activeLocks.lock3.note)}</p>
              </div>
            </div>
            <div class="gw3-actions" style="margin-top:0.75rem;">
              <button type="button" id="govSimVerify" class="gw3-btn gw3-btn-primary">${escapeHtml(t("gw3.verifyChainBtn"))}</button>
              <button type="button" id="govSimTamper" class="gw3-btn gw3-btn-danger">${escapeHtml(t("gw3.tamperCheckBtn"))}</button>
            </div>
            ${simVerify ? `<p style="margin-top:0.4rem; font-size:0.82rem; color:${simVerify.valid ? "#15803d" : "#dc2626"};"><strong>${escapeHtml(simVerify.valid ? t("gw3.chainVerified") : t("gw3.tamperDetected"))}:</strong> ${escapeHtml(simVerify.reason)}</p>` : ""}
          </div>
        ` : ""}
      </div>
    `;

    closureEl.querySelectorAll("button[data-select-synthetic]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const match = syntheticCases.find((c) => c.id === btn.dataset.selectSynthetic);
        if (match) loadSyntheticInspector(match);
      });
    });

    document.getElementById("govSimVerify")?.addEventListener("click", async () => {
      simVerify = await verifyAuditChain(simChain);
      renderGovernance();
    });

    document.getElementById("govSimTamper")?.addEventListener("click", async () => {
      if (simChain.length === 0) return;
      const copy = structuredClone(simChain);
      copy[0].status = "TAMPERED_IN_MEMORY";
      simVerify = await verifyAuditChain(copy);
      renderGovernance();
    });
  }

  function initNoticesTab() {
    const noticesEl = document.getElementById("governanceNotices");
    if (!noticesEl) return;

    let cachedNotices = [];
    let sweepStatusMsg = "";

    function renderNotices() {
      const lang = getLang();
      noticesEl.innerHTML = `
        <div class="gw3-panel" style="margin-top:0;">
          <div class="gw3-head">
            <div>
              <h2 style="margin:0; font-size:1.2rem;">${escapeHtml(t("gov.tabNotices"))}</h2>
              ${sweepStatusMsg ? `<p style="font-size:0.82rem; color:#15803d; margin-top:0.2rem;">${escapeHtml(sweepStatusMsg)}</p>` : ""}
            </div>
            <button type="button" id="gw3RunSweepBtn" class="gw3-btn gw3-btn-primary">${escapeHtml(t("notice.sweepBtn"))}</button>
          </div>
          ${cachedNotices.length === 0
            ? `<p style="font-size:0.88rem; color:#64748b;">${escapeHtml(t("notice.empty"))}</p>`
            : `<div class="gw3-grid">
                ${cachedNotices.map((n, idx) => {
                  const bodyText = (n.text && (n.text[lang] || n.text.en)) || "";
                  return `
                    <div class="gw3-card">
                      <div style="display:flex; justify-content:space-between; align-items:center; gap:0.4rem;">
                        <h4>${escapeHtml(n.complaintId || n.id)}</h4>
                        <span class="gw3-pill gw3-fail">${escapeHtml(n.fromLevel || "L1")} &rarr; ${escapeHtml(n.toLevel || "L2")}</span>
                      </div>
                      <p><strong>${escapeHtml(tValue("dept", n.department))}</strong> &bull; ${escapeHtml(t("notice.overdue", { hours: n.hoursOverdue }))}</p>
                      <textarea class="gw3-rti-box" style="min-height:140px;" readonly>${escapeHtml(bodyText)}</textarea>
                      <div class="gw3-actions">
                        <button type="button" class="gw3-btn" data-copy-notice="${idx}">${escapeHtml(t("gw3.copyDraft"))}</button>
                        <button type="button" class="gw3-btn gw3-btn-primary" data-download-notice="${idx}">${escapeHtml(t("gw3.downloadTxt"))}</button>
                      </div>
                    </div>
                  `;
                }).join("")}
              </div>`}
        </div>
      `;

      document.getElementById("gw3RunSweepBtn")?.addEventListener("click", async (e) => {
        e.target.disabled = true;
        try {
          const count = typeof window.runCivicWatchEscalationSweep === "function"
            ? await window.runCivicWatchEscalationSweep()
            : 0;
          sweepStatusMsg = t("notice.sweepDone", { count });
          await loadNotices();
        } finally {
          e.target.disabled = false;
        }
      });

      noticesEl.querySelectorAll("button[data-copy-notice]").forEach((btn) => {
        btn.addEventListener("click", async () => {
          const n = cachedNotices[Number(btn.dataset.copyNotice)];
          const text = (n && n.text && (n.text[getLang()] || n.text.en)) || "";
          await copyRTIDraft(text);
          btn.textContent = t("issues.copied");
          setTimeout(() => { btn.textContent = t("gw3.copyDraft"); }, 1500);
        });
      });

      noticesEl.querySelectorAll("button[data-download-notice]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const n = cachedNotices[Number(btn.dataset.downloadNotice)];
          const text = (n && n.text && (n.text[getLang()] || n.text.en)) || "";
          downloadRTIDraft(`NOTICE_${n.complaintId || n.id}_${n.toLevel || "ESC"}_${getLang()}.txt`, text);
        });
      });
    }

    async function loadNotices() {
      try {
        const snap = await getDocs(collection(db, "notices"));
        cachedNotices = snap.docs
          .map((d) => ({ id: d.id, ...d.data() }))
          .sort((a, b) => {
            const am = a.createdAt && typeof a.createdAt.toMillis === "function" ? a.createdAt.toMillis() : 0;
            const bm = b.createdAt && typeof b.createdAt.toMillis === "function" ? b.createdAt.toMillis() : 0;
            return bm - am;
          });
      } catch (err) {
        console.error("Error loading notices:", err);
        cachedNotices = [];
      }
      renderNotices();
    }

    window.addEventListener("languagechange", renderNotices);
    window.addEventListener("democlockchange", loadNotices);
    loadNotices();
  }

  function initPatternsTab() {
    const el = document.getElementById("governancePatterns");
    if (!el) return;

    let liveList = [];
    let reviewDecisions = {};

    async function loadPatternsData() {
      try {
        const [cSnap, rSnap] = await Promise.all([
          getDocs(collection(db, "Complaints")),
          getDocs(collection(db, "reviews"))
        ]);
        liveList = cSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
        reviewDecisions = {};
        rSnap.forEach((d) => { reviewDecisions[d.id] = d.data(); });
      } catch (err) {
        console.error("Error loading patterns data:", err);
      }
      renderPatterns();
    }

    function renderTable(title, colHeader, rows) {
      return `
        <h3 style="margin:1rem 0 0.5rem; font-size:1rem;">${escapeHtml(title)}</h3>
        <div class="table-card" style="overflow-x:auto;">
          <table class="admin-table">
            <thead>
              <tr>
                <th>${escapeHtml(colHeader)}</th>
                <th>Median days to close<br><small style="font-weight:400; color:#64748b;">median(closedAt − createdAt)</small></th>
                <th>SLA breach rate<br><small style="font-weight:400; color:#64748b;">breached / total × 100</small></th>
                <th>Escalation count<br><small style="font-weight:400; color:#64748b;">count(level &gt; 0)</small></th>
                <th>Citizen rejection rate<br><small style="font-weight:400; color:#64748b;">rejected / lock2 × 100</small></th>
                <th>Suspicious closure rate<br><small style="font-weight:400; color:#64748b;">flagged / closed × 100</small></th>
                <th>Review Status</th>
              </tr>
            </thead>
            <tbody>
              ${rows.length
                ? rows.map((r) => `
                    <tr>
                      <td>${colHeader === "Officer ID" ? `<code>${escapeHtml(r.group)}</code>` : escapeHtml(tValue("dept", r.group))}</td>
                      <td>${r.medianDaysToClose} d</td>
                      <td>${r.slaBreachRate}%</td>
                      <td>${r.escalationCount}</td>
                      <td>${r.citizenRejectionRate}%</td>
                      <td>${r.suspiciousClosureRate}%</td>
                      <td>${r.forHumanReview ? `<span class="gw3-pill gw3-warn">For human review</span>` : `<span class="gw3-pill gw3-pass">Normal</span>`}</td>
                    </tr>
                  `).join("")
                : `<tr><td colspan="7">No records yet.</td></tr>`}
            </tbody>
          </table>
        </div>
      `;
    }

    function renderPatterns() {
      const deptRes = computePatterns(liveList, "department");
      const offRes = computePatterns(liveList, "officer");

      el.innerHTML = `
        <div class="gw3-panel" style="margin-top:0;">
          <div class="gw3-head">
            <div>
              <h2 style="margin:0; font-size:1.2rem;">Patterns &amp; Human Review Queue</h2>
              <p style="font-size:0.84rem; color:#64748b; margin:0.2rem 0 0;">
                Outliers are flagged <strong>For human review</strong> (never a finding of guilt). Officers appear by pseudonym ID (<code>OFF-xxx</code>).
              </p>
            </div>
          </div>

          ${renderTable("By Department", "Department", deptRes.rows)}
          ${renderTable("By Officer (Pseudonym IDs)", "Officer ID", offRes.rows)}

          <h3 style="margin:1.5rem 0 0.5rem; font-size:1rem;">Human Review Queue (Stored in <code>reviews</code>)</h3>
          ${deptRes.flaggedCases.length === 0
            ? `<p style="font-size:0.86rem; color:#64748b;">No flagged complaints awaiting human review.</p>`
            : `<div class="gw3-grid">
                ${deptRes.flaggedCases.map((f) => {
                  const decision = reviewDecisions[f.complaintDocId];
                  return `
                    <div class="gw3-card">
                      <div style="display:flex; justify-content:space-between; align-items:center; gap:0.4rem;">
                        <h4>${escapeHtml(f.complaintId)}</h4>
                        <span class="gw3-pill ${decision ? (decision.status === "concern_confirmed" ? "gw3-fail" : "gw3-pass") : "gw3-warn"}">
                          ${decision ? escapeHtml(decision.status === "concern_confirmed" ? "Concern confirmed" : "Cleared") : "For human review"}
                        </span>
                      </div>
                      <p><code>${escapeHtml(f.officerCode)}</code> &bull; ${escapeHtml(tValue("dept", f.department))}</p>
                      <div style="margin-top:0.35rem;">${f.rulesFired.map((rule) => `<span class="gw3-flag">${escapeHtml(rule)}</span>`).join("")}</div>
                      <div class="gw3-actions">
                        <button type="button" class="gw3-btn gw3-btn-danger" data-review-id="${escapeHtml(f.complaintDocId)}" data-ticket="${escapeHtml(f.complaintId)}" data-status="concern_confirmed">Concern confirmed</button>
                        <button type="button" class="gw3-btn gw3-btn-success" data-review-id="${escapeHtml(f.complaintDocId)}" data-ticket="${escapeHtml(f.complaintId)}" data-status="cleared">Cleared</button>
                      </div>
                    </div>
                  `;
                }).join("")}
              </div>`}
        </div>
      `;

      el.querySelectorAll("button[data-review-id]").forEach((btn) => {
        btn.addEventListener("click", async () => {
          const docId = btn.dataset.reviewId;
          const ticketId = btn.dataset.ticket;
          const status = btn.dataset.status;
          const staffName = (window.currentStaff && window.currentStaff.name) || "Staff";
          const payload = {
            complaintDocId: docId,
            complaintId: ticketId,
            status,
            reviewedBy: staffName,
            reviewedAt: Timestamp.now()
          };
          try {
            await setDoc(doc(db, "reviews", docId), payload);
            reviewDecisions[docId] = payload;
            renderPatterns();
          } catch (err) {
            console.error("Error saving review decision:", err);
          }
        });
      });
    }

    window.addEventListener("languagechange", renderPatterns);
    window.addEventListener("democlockchange", renderPatterns);
    loadPatternsData();
  }

  function initEvaluationTab() {
    const el = document.getElementById("governanceEvaluation");
    if (!el) return;

    const results = runEvaluationSuite(300);
    const escM = results.escalation;
    const cw = results.closureDetection.civicWatch;
    const bAll = results.closureDetection.baselineTrustEveryResolved;
    const b1d = results.closureDetection.baselineUnderOneDay;

    el.innerHTML = `
      <div class="gw3-panel" style="margin-top:0;">
        <div class="gw3-head">
          <div>
            <h2 style="margin:0; font-size:1.2rem;">Evaluation Suite (300 Seeded Cases)</h2>
            <p style="font-size:0.84rem; color:#64748b; margin:0.2rem 0 0;">
              Executed live in-browser against real <code>evaluateSLA()</code>, <code>evaluateThreeLocks()</code>, and <code>evaluateSuspiciousClosure()</code> code (seed <code>${results.seed}</code>).
            </p>
          </div>
          <button type="button" id="gw3DownloadEvalBtn" class="gw3-btn gw3-btn-primary">Download JSON</button>
        </div>

        <div class="gw3-grid">
          <div class="gw3-card">
            <h4>Escalation Accuracy</h4>
            <p style="font-size:1.5rem; font-weight:800; color:var(--navy);">${escM.accuracy}%</p>
            <p>Total: ${escM.total} cases</p>
          </div>

          <div class="gw3-card">
            <h4>Confusion Matrix (Escalation)</h4>
            <table style="width:100%; border-collapse:collapse; font-size:0.82rem; margin-top:0.3rem;">
              <tr><th></th><th>Pred Escalate</th><th>Pred OK</th></tr>
              <tr><td><strong>Actual Escalate</strong></td><td style="background:#dcfce7; padding:4px; text-align:center;">TP: ${escM.tp}</td><td style="background:#fee2e2; padding:4px; text-align:center;">FN: ${escM.fn}</td></tr>
              <tr><td><strong>Actual OK</strong></td><td style="background:#ffedd5; padding:4px; text-align:center;">FP: ${escM.fp}</td><td style="background:#dcfce7; padding:4px; text-align:center;">TN: ${escM.tn}</td></tr>
            </table>
          </div>
        </div>

        <h3 style="margin:1.25rem 0 0.5rem; font-size:1rem;">Closure-Evidence Detection vs Baselines</h3>
        <div class="table-card" style="overflow-x:auto;">
          <table class="admin-table">
            <thead>
              <tr>
                <th>Method</th>
                <th>Precision</th>
                <th>Recall</th>
                <th>F1 Score</th>
                <th>TP / FP / FN / TN</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td><strong>CivicWatch (3-Lock + Rules)</strong></td>
                <td>${cw.precision}%</td>
                <td>${cw.recall}%</td>
                <td><strong>${cw.f1}%</strong></td>
                <td>${cw.tp} / ${cw.fp} / ${cw.fn} / ${cw.tn}</td>
              </tr>
              <tr>
                <td>Baseline (a): Trust every Resolved</td>
                <td>${bAll.precision}%</td>
                <td>${bAll.recall}%</td>
                <td>${bAll.f1}%</td>
                <td>${bAll.tp} / ${bAll.fp} / ${bAll.fn} / ${bAll.tn}</td>
              </tr>
              <tr>
                <td>Baseline (b): Flag only closures &lt;1 day</td>
                <td>${b1d.precision}%</td>
                <td>${b1d.recall}%</td>
                <td>${b1d.f1}%</td>
                <td>${b1d.tp} / ${b1d.fp} / ${b1d.fn} / ${b1d.tn}</td>
              </tr>
            </tbody>
          </table>
        </div>

        <div class="gw3-card" style="margin-top:1rem;">
          <h4>Limitations</h4>
          <p>${results.limitations.map((line) => escapeHtml(line)).join(" ")}</p>
        </div>
      </div>
    `;

    document.getElementById("gw3DownloadEvalBtn")?.addEventListener("click", () => {
      downloadRTIDraft("civicwatch_evaluation_300.json", JSON.stringify(results, null, 2));
    });
  }

  window.addEventListener("languagechange", renderGovernance);
  window.addEventListener("democlockchange", renderGovernance);
  loadSyntheticCasesFromFirestore();
  initNoticesTab();
  initPatternsTab();
  initEvaluationTab();
}

// Bootstrap on page load
injectStyles();
initReportPage();
initIssuesPage();
initTrackPage();
initGovernancePage();
