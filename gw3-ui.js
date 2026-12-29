/**
 * CivicWatch GW-3 — Progressive Enhancement UI Module (gw3-ui.js)
 * Wires the Track 04 ("Close the Loop") modules behind clean, non-destructive
 * UI hooks on report.html, issues.html, track.html, and admin.html without
 * modifying or breaking existing working flows, IDs, or style.css.
 */

import { db } from "./firebase.js";
import {
  collection,
  getDocs,
  query,
  where
} from "https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js";
import {
  getBrowserLocation,
  computePerceptualHash,
  findNearbyCluster,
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
  verifyAuditChain,
  buildChainFromHistory,
  loadAuditChain,
  saveAuditChain,
  shortHash
} from "./audit-log.js";
import {
  evaluateThreeLocks,
  loadLockState,
  saveLockState,
  buildSyntheticDemoScenarios
} from "./closure-engine.js";
import {
  computeTrustScore,
  computeGroupedTrustScores
} from "./trust-score.js";
import {
  generateRTIDraft,
  copyRTIDraft,
  downloadRTIDraft
} from "./rti-export.js";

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
      background: #ffffff;
      border: 1px solid #e2e8f0;
      border-radius: 12px;
      padding: 1.25rem;
      box-shadow: 0 4px 16px rgba(15, 23, 42, 0.05);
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
      background: #fef3c7;
      color: #92400e;
      border: 1px solid #fcd34d;
      font-size: 0.7rem;
      font-weight: 700;
      letter-spacing: 0.02em;
      text-transform: uppercase;
    }
    .gw3-pill {
      display: inline-block;
      padding: 3px 9px;
      border-radius: 999px;
      font-size: 0.72rem;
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
      background: #f8fafc;
    }
    .gw3-card h4 { margin-bottom: 0.35rem; font-size: 0.95rem; color: #0f172a; }
    .gw3-card p { margin: 0.25rem 0; font-size: 0.84rem; color: #475569; }
    .gw3-actions { display: flex; flex-wrap: wrap; gap: 0.45rem; margin-top: 0.65rem; }
    .gw3-btn {
      padding: 5px 10px;
      border-radius: 6px;
      border: 1px solid #cbd5e1;
      background: #ffffff;
      color: #0f172a;
      font-size: 0.8rem;
      font-weight: 600;
      cursor: pointer;
    }
    .gw3-btn-primary { background: #2563eb; border-color: #2563eb; color: #ffffff; }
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
      line-height: 1.45;
      background: #f8fafc;
      color: #0f172a;
    }
    .gw3-audit-list {
      margin-top: 0.65rem;
      display: flex;
      flex-direction: column;
      gap: 0.5rem;
    }
    .gw3-audit-item {
      border: 1px solid #e2e8f0;
      border-left: 4px solid #2563eb;
      border-radius: 6px;
      padding: 0.5rem 0.7rem;
      background: #ffffff;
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
      font-size: 0.82rem;
      color: #1e3a8a;
    }
  `;
  document.head.appendChild(style);
}

/* =====================================================================
 * 1. REPORT.HTML — GPS Pin + 50m Cluster/Warranty Check + Photo Hash
 * ===================================================================== */
function initReportPage() {
  const form = document.getElementById("reportForm");
  if (!form) return;

  const submitBtn = form.querySelector('button[type="submit"]');
  if (!submitBtn) return;

  const box = document.createElement("div");
  box.className = "gw3-inline-box";
  box.innerHTML = `
    <div style="display:flex; align-items:center; justify-content:space-between; gap:0.5rem; flex-wrap:wrap;">
      <strong>GW-3 Checks</strong>
      <span class="gw3-demo-pill">Demo / Simulated</span>
    </div>
    <p style="margin:0.35rem 0 0.5rem;">
      Optional: pin your GPS location for 50m duplicate clustering and 30-day warranty detection. Photo hash is computed locally in-browser.
    </p>
    <div class="gw3-actions" style="margin-top:0.25rem;">
      <button type="button" id="gw3PinGpsBtn" class="gw3-btn">Pin GPS Location</button>
    </div>
    <div id="gw3ReportMeta" style="margin-top:0.5rem; color:#334155;"></div>
  `;
  form.insertBefore(box, submitBtn);

  let pinnedLocation = null;
  let lastPhotoHash = null;
  const metaEl = document.getElementById("gw3ReportMeta");
  const gpsBtn = document.getElementById("gw3PinGpsBtn");
  const fileInput = document.getElementById("imageFile");

  async function renderPrecheck() {
    const lines = [];
    if (pinnedLocation) {
      lines.push(
        `GPS pinned (approx. &plusmn;${escapeHtml(pinnedLocation.accuracyMeters)}m — not displayed publicly)`
      );
      const issueType = document.getElementById("issueType")?.value || "";
      const ward = document.getElementById("ward")?.value || "";
      if (issueType) {
        const demos = buildSyntheticDemoScenarios();
        const cluster = findNearbyCluster(demos, { issueType, location: pinnedLocation });
        if (cluster) {
          lines.push(
            `50m Cluster Match (Demo): ${escapeHtml(cluster.clusterId)} (~${cluster.minDistanceMeters}m away, +${cluster.priorityBoost} priority boost).`
          );
        }
        const reopen = checkWarrantyReopen(demos, { issueType, ward, location: pinnedLocation });
        if (reopen) {
          lines.push(
            `Warranty Alert (Demo): REOPENED_WARRANTY on ${escapeHtml(reopen.parentComplaintId)} (day ${reopen.warrantyDay}/30, +${reopen.priorityBoost} priority boost).`
          );
        }
      }
    }
    if (lastPhotoHash) {
      lines.push(
        `Photo dHash: <span class="gw3-hash">${escapeHtml(lastPhotoHash)}</span> (simulated client-side check)`
      );
    }
    metaEl.innerHTML = lines.map((l) => `<div>${l}</div>`).join("");
  }

  gpsBtn.addEventListener("click", async () => {
    gpsBtn.disabled = true;
    gpsBtn.textContent = "Locating...";
    try {
      pinnedLocation = await getBrowserLocation();
      gpsBtn.textContent = "Location Pinned";
      await renderPrecheck();
    } catch {
      metaEl.textContent = "Location permission unavailable. You can still submit normally.";
      gpsBtn.textContent = "Pin GPS Location";
    } finally {
      gpsBtn.disabled = false;
    }
  });

  if (fileInput) {
    fileInput.addEventListener("change", async () => {
      const file = fileInput.files && fileInput.files[0];
      if (!file) {
        lastPhotoHash = null;
        renderPrecheck();
        return;
      }
      try {
        const res = await computePerceptualHash(file);
        lastPhotoHash = res.hash;
        renderPrecheck();
      } catch {
        lastPhotoHash = null;
        metaEl.textContent = "Could not compute photo hash (demo check skipped).";
      }
    });
  }

  document.getElementById("issueType")?.addEventListener("change", renderPrecheck);
}

/* =====================================================================
 * 2. ISSUES.HTML — Trust Score Panel + Synthetic Demo Scenarios Toggle
 * ===================================================================== */
function initIssuesPage() {
  const grid = document.getElementById("issuesGrid");
  if (!grid) return;

  const feedSection = grid.closest(".issues-feed") || grid.parentElement;
  if (!feedSection) return;

  const panel = document.createElement("section");
  panel.className = "gw3-panel";
  panel.id = "gw3IssuesPanel";
  panel.innerHTML = `
    <div class="gw3-head">
      <div>
        <h3 style="margin:0; font-size:1.1rem;">GW-3 Trust Score, SLA &amp; Demo Scenarios</h3>
        <p style="font-size:0.82rem; color:#64748b; margin:0.2rem 0 0;">
          Trust Score = 40% verified closure + 30% SLA compliance + 20% fix durability + 10% citizen rating.
        </p>
      </div>
      <div style="display:flex; align-items:center; gap:0.5rem;">
        <span class="gw3-demo-pill">Synthetic Demo Toggle</span>
        <button type="button" id="gw3ToggleDemoBtn" class="gw3-btn gw3-btn-primary">Show Synthetic Demo</button>
      </div>
    </div>
    <div id="gw3TrustSummary"></div>
    <div id="gw3DemoGrid" class="gw3-grid" style="margin-top:0.9rem;" hidden></div>
  `;
  feedSection.appendChild(panel);

  const toggleBtn = document.getElementById("gw3ToggleDemoBtn");
  const demoGrid = document.getElementById("gw3DemoGrid");
  const trustSummary = document.getElementById("gw3TrustSummary");
  let showDemo = false;

  async function refreshPanel() {
    let liveComplaints = [];
    try {
      const snap = await getDocs(collection(db, "Complaints"));
      liveComplaints = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    } catch {
      liveComplaints = [];
    }

    const demoComplaints = buildSyntheticDemoScenarios();
    const dataset = showDemo ? [...liveComplaints, ...demoComplaints] : liveComplaints;
    const grouped = computeGroupedTrustScores(dataset, "ward");

    if (grouped.length === 0) {
      trustSummary.innerHTML = `<p style="font-size:0.84rem; color:#64748b;">No live complaints loaded yet. Click <strong>Show Synthetic Demo</strong> to explore all 5 Track 04 scenarios.</p>`;
    } else {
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
                  <div style="display:flex; justify-content:space-between; align-items:center;">
                    <h4>${escapeHtml(g.name)}</h4>
                    <span class="gw3-pill ${scoreCls}">Trust: ${g.trustScore}/100</span>
                  </div>
                  <p>Verified Closure: ${g.verifiedClosurePct}% &bull; SLA: ${g.slaCompliancePct}%</p>
                  <p>Durability: ${g.durabilityPct}% &bull; Citizen Rating: ${g.avgRating}/5</p>
                  ${flagsHtml ? `<div style="margin-top:0.35rem;">${flagsHtml}</div>` : `<p style="color:#15803d;">No anomaly flags detected.</p>`}
                </div>
              `;
            })
            .join("")}
        </div>
      `;
    }

    demoGrid.hidden = !showDemo;
    if (showDemo) {
      demoGrid.innerHTML = demoComplaints
        .map((d) => {
          const sla = evaluateSLA(d);
          const locks = evaluateThreeLocks(d.lockState);
          const warranty = evaluateWarranty(d);
          const slaBadge = sla.isBreached
            ? `<span class="gw3-pill gw3-fail">${escapeHtml(sla.escalatedStatus)} (+${sla.overdueHours}h)</span>`
            : `<span class="gw3-pill gw3-pass">SLA ${escapeHtml(sla.label)}</span>`;
          const l1 = locks.lock1.passed ? "gw3-pass" : locks.lock1.hashCheck?.isDuplicate ? "gw3-fail" : "gw3-muted";
          const l2 = locks.lock2.passed ? "gw3-pass" : locks.lock2.status === "REJECTED" ? "gw3-fail" : "gw3-warn";
          const l3 = locks.lock3.passed ? "gw3-pass" : "gw3-muted";
          return `
            <div class="gw3-card" style="background:#fffbeb; border-color:#fcd34d;">
              <span class="gw3-demo-pill">Synthetic Demo</span>
              <h4 style="margin-top:0.35rem;">${escapeHtml(d.scenarioLabel)}</h4>
              <p><strong>${escapeHtml(d.complaintId)}</strong> &bull; ${escapeHtml(d.issueType)} &bull; ${escapeHtml(d.ward)}</p>
              <p>${escapeHtml(maskPII(d.description))}</p>
              <div style="display:flex; flex-wrap:wrap; gap:0.3rem; margin-top:0.4rem;">
                ${slaBadge}
                <span class="gw3-pill ${l1}">L1 ${escapeHtml(locks.lock1.status)}</span>
                <span class="gw3-pill ${l2}">L2 ${escapeHtml(locks.lock2.status)}</span>
                <span class="gw3-pill ${l3}">L3 ${escapeHtml(locks.lock3.status)}</span>
                ${warranty.active ? `<span class="gw3-pill gw3-info">Warranty: ${warranty.daysRemaining}d left</span>` : ""}
              </div>
              <div class="gw3-actions">
                <a class="gw3-btn gw3-btn-primary" style="text-decoration:none;" href="track.html?demo=${encodeURIComponent(d.id)}">Inspect Locks, Audit &amp; RTI</a>
              </div>
            </div>
          `;
        })
        .join("");
    }
  }

  toggleBtn.addEventListener("click", () => {
    showDemo = !showDemo;
    toggleBtn.textContent = showDemo ? "Hide Synthetic Demo" : "Show Synthetic Demo";
    refreshPanel();
  });

  refreshPanel();
}

/* =====================================================================
 * 3. TRACK.HTML — 3-Lock Closure + SLA + Warranty + Audit + RTI Export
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

  let currentComplaint = null;
  let currentLockState = null;
  let currentChain = [];
  let currentRtiLang = "en";
  let lastVerifyResult = null;

  async function loadComplaintForGW3(complaint) {
    currentComplaint = complaint;
    const ticketId = complaint.complaintId || complaint.id;

    // Load saved lock state or start from complaint's seed state
    const savedLocks = loadLockState(ticketId);
    currentLockState = savedLocks || structuredClone(complaint.lockState || {
      evidence: {},
      citizen: {},
      community: { confirmVotes: 0, disputeVotes: 0, requiredVotes: 2 }
    });

    // Load saved audit chain or initialize deterministically from history
    const savedChain = loadAuditChain(ticketId);
    if (savedChain.length > 0) {
      currentChain = savedChain;
    } else {
      const seedHistory = Array.isArray(complaint.history) && complaint.history.length > 0
        ? complaint.history
        : [{ status: complaint.status || "Reported", by: "Citizen Intake", role: "citizen", at: complaint.createdAt || new Date().toISOString() }];
      currentChain = await buildChainFromHistory(ticketId, seedHistory);
      saveAuditChain(ticketId, currentChain);
    }

    lastVerifyResult = await verifyAuditChain(currentChain);
    renderTrackGW3();
  }

  async function recordEvent(eventType, status, actor, role, details) {
    const ticketId = currentComplaint.complaintId || currentComplaint.id;
    currentChain = await appendAuditEntry(currentChain, {
      ticketId,
      eventType,
      status,
      actor,
      role,
      details
    });
    saveAuditChain(ticketId, currentChain);
    lastVerifyResult = await verifyAuditChain(currentChain);
    renderTrackGW3();
  }

  function renderTrackGW3() {
    if (!currentComplaint) {
      panel.hidden = true;
      return;
    }
    panel.hidden = false;
    const c = currentComplaint;
    const ticketId = c.complaintId || c.id;
    const sla = evaluateSLA(c);
    const warranty = evaluateWarranty(c);
    const locks = evaluateThreeLocks(currentLockState);
    const headHash = lastVerifyResult?.headHash || "";
    const rtiText = generateRTIDraft(
      { ...c, status: locks.allPassed ? "VERIFIED_CLOSED" : c.status },
      { lang: currentRtiLang, auditHeadHash: headHash, sla, warranty }
    );

    panel.innerHTML = `
      <div class="gw3-head">
        <div>
          <h3 style="margin:0; font-size:1.1rem;">Close-the-Loop Verification (${escapeHtml(ticketId)})</h3>
          ${c.isSyntheticDemo ? `<span class="gw3-demo-pill" style="margin-top:0.25rem;">Synthetic Demo — ${escapeHtml(c.scenarioLabel)}</span>` : `<span class="gw3-demo-pill" style="margin-top:0.25rem;">Client-Side Simulated Controls</span>`}
        </div>
        <span class="gw3-pill ${locks.allPassed ? "gw3-pass" : locks.derivedStatus === "EVIDENCE_REJECTED" || locks.derivedStatus === "REOPENED_CITIZEN_REJECTED" ? "gw3-fail" : "gw3-info"}">
          ${escapeHtml(locks.derivedStatus)}
        </span>
      </div>

      <!-- SLA & 30-Day Warranty -->
      <div class="gw3-grid">
        <div class="gw3-card">
          <h4>Dynamic SLA Clock (${escapeHtml(sla.tier)} — ${escapeHtml(sla.label)})</h4>
          <p>Elapsed: <strong>${escapeHtml(formatHours(sla.elapsedHours))}</strong></p>
          <p>Status: ${
            sla.isBreached
              ? `<span class="gw3-pill gw3-fail">${escapeHtml(sla.escalatedStatus)} (${sla.overdueHours}h overdue)</span>`
              : `<span class="gw3-pill gw3-pass">Within SLA (${escapeHtml(formatHours(sla.remainingHours))} left)</span>`
          }</p>
          <p>Escalation Owner: ${escapeHtml(sla.escalatedTo)}</p>
        </div>

        <div class="gw3-card">
          <h4>30-Day Fix Warranty</h4>
          ${
            c.status === "REOPENED_WARRANTY" || c.reopenedInWarranty
              ? `<p><span class="gw3-pill gw3-fail">REOPENED_WARRANTY</span></p><p>Repeat failure detected inside 30-day window (+25 priority boost, reliability penalty applied).</p>`
              : warranty.active
              ? `<p><span class="gw3-pill gw3-info">Active Watch Window</span></p><p>Day ${warranty.daysElapsed} / 30 (${warranty.daysRemaining} days remaining)</p>`
              : `<p><span class="gw3-pill gw3-muted">Starts after VERIFIED_CLOSED</span></p><p>Re-reporting within 50m inside 30 days triggers REOPENED_WARRANTY.</p>`
          }
        </div>
      </div>

      <!-- 3-Lock Closure Engine -->
      <h4 style="margin:1.1rem 0 0.5rem;">3-Lock Closure Engine</h4>
      <div class="gw3-grid">
        <div class="gw3-card">
          <div style="display:flex; justify-content:space-between; align-items:center;">
            <h4>Lock 1: Evidence</h4>
            <span class="gw3-pill ${locks.lock1.passed ? "gw3-pass" : locks.lock1.hashCheck?.isDuplicate ? "gw3-fail" : "gw3-muted"}">${escapeHtml(locks.lock1.status)}</span>
          </div>
          <p>Live Photo: ${locks.lock1.hasLivePhoto ? "Yes" : "No"} &bull; Fresh (&le;24h): ${locks.lock1.freshTimestamp ? "Yes" : "No"}</p>
          <p>GPS (&le;50m): ${locks.lock1.gpsDistanceMeters !== null ? `${locks.lock1.gpsDistanceMeters}m` : "Pending"}</p>
          <p>${escapeHtml(locks.lock1.hashCheck.note)}</p>
          <div class="gw3-actions">
            <button type="button" id="gw3SimulateValidEvidence" class="gw3-btn gw3-btn-primary">Simulate Valid Photo</button>
            <button type="button" id="gw3SimulateFakeEvidence" class="gw3-btn gw3-btn-danger">Simulate Reused Photo</button>
          </div>
        </div>

        <div class="gw3-card">
          <div style="display:flex; justify-content:space-between; align-items:center;">
            <h4>Lock 2: Citizen</h4>
            <span class="gw3-pill ${locks.lock2.passed ? "gw3-pass" : locks.lock2.status === "REJECTED" ? "gw3-fail" : "gw3-warn"}">${escapeHtml(locks.lock2.status)}</span>
          </div>
          <p>${escapeHtml(locks.lock2.note)}</p>
          <input type="text" id="gw3RejectReason" placeholder="Reason required if Not Fixed" style="width:100%; padding:0.4rem; border:1px solid #cbd5e1; border-radius:6px; margin-top:0.4rem; font-size:0.8rem;">
          <div class="gw3-actions">
            <button type="button" id="gw3CitizenFixed" class="gw3-btn gw3-btn-success">Fixed</button>
            <button type="button" id="gw3CitizenNotFixed" class="gw3-btn gw3-btn-danger">Not Fixed</button>
            <button type="button" id="gw3Trigger72hFallback" class="gw3-btn">Simulate 72h Fallback</button>
          </div>
        </div>

        <div class="gw3-card">
          <div style="display:flex; justify-content:space-between; align-items:center;">
            <h4>Lock 3: Community (50m)</h4>
            <span class="gw3-pill ${locks.lock3.passed ? "gw3-pass" : locks.lock3.status === "DISPUTED" ? "gw3-fail" : "gw3-muted"}">${escapeHtml(locks.lock3.status)}</span>
          </div>
          <p>${escapeHtml(locks.lock3.note)}</p>
          <p>Confirm: <strong>${locks.lock3.confirmVotes}</strong> &bull; Dispute: <strong>${locks.lock3.disputeVotes}</strong> (Target: ${locks.lock3.requiredVotes})</p>
          <div class="gw3-actions">
            <button type="button" id="gw3CommunityConfirm" class="gw3-btn gw3-btn-success" ${locks.lock3.unlocked ? "" : "disabled"}>Confirm Fixed</button>
            <button type="button" id="gw3CommunityDispute" class="gw3-btn gw3-btn-danger" ${locks.lock3.unlocked ? "" : "disabled"}>Dispute</button>
          </div>
        </div>
      </div>

      <!-- Hash-Chained Audit Log -->
      <div style="margin-top:1.15rem;">
        <div class="gw3-head" style="margin-bottom:0.4rem;">
          <h4 style="margin:0;">Tamper-Evident SHA-256 Audit Log</h4>
          <span class="gw3-pill ${lastVerifyResult?.valid ? "gw3-pass" : "gw3-fail"}">
            ${lastVerifyResult?.valid ? "CHAIN VERIFIED" : "TAMPER DETECTED"}
          </span>
        </div>
        <p style="font-size:0.82rem; color:#475569;">
          ${escapeHtml(lastVerifyResult?.reason || "")} &bull; Head: <span class="gw3-hash">${escapeHtml(shortHash(headHash))}</span>
        </p>
        <div class="gw3-actions">
          <button type="button" id="gw3VerifyChainBtn" class="gw3-btn gw3-btn-primary">Verify Hash Chain</button>
          <button type="button" id="gw3TamperTestBtn" class="gw3-btn gw3-btn-danger">Simulate Tamper Test</button>
        </div>
        <div class="gw3-audit-list">
          ${currentChain
            .map(
              (entry) => `
            <div class="gw3-audit-item ${lastVerifyResult && !lastVerifyResult.valid && entry.index === lastVerifyResult.brokenAtIndex ? "broken" : ""}">
              <div><strong>#${entry.index} ${escapeHtml(entry.eventType)}</strong> &rarr; <code>${escapeHtml(entry.status)}</code> by ${escapeHtml(entry.actor)} (${escapeHtml(entry.role)})</div>
              ${entry.details ? `<div style="color:#475569;">${escapeHtml(entry.details)}</div>` : ""}
              <div style="margin-top:2px; color:#64748b;">prev: <span class="gw3-hash">${escapeHtml(shortHash(entry.prevHash))}</span> hash: <span class="gw3-hash">${escapeHtml(shortHash(entry.hash))}</span></div>
            </div>`
            )
            .join("")}
        </div>
      </div>

      <!-- One-Click RTI Draft Generator -->
      <div style="margin-top:1.25rem;">
        <div class="gw3-head" style="margin-bottom:0.35rem;">
          <h4 style="margin:0;">One-Click RTI Draft Generator (EN / मराठी)</h4>
          <div class="gw3-actions" style="margin-top:0;">
            <button type="button" id="gw3RtiEnBtn" class="gw3-btn ${currentRtiLang === "en" ? "gw3-btn-primary" : ""}">English</button>
            <button type="button" id="gw3RtiMrBtn" class="gw3-btn ${currentRtiLang === "mr" ? "gw3-btn-primary" : ""}">मराठी</button>
            <button type="button" id="gw3RtiCopyBtn" class="gw3-btn">Copy Draft</button>
            <button type="button" id="gw3RtiDownloadBtn" class="gw3-btn">Download .txt</button>
          </div>
        </div>
        <textarea id="gw3RtiText" class="gw3-rti-box" readonly>${escapeHtml(rtiText)}</textarea>
        <p id="gw3RtiMsg" style="font-size:0.8rem; color:#15803d; margin-top:0.25rem;"></p>
      </div>
    `;

    // Lock 1 buttons
    document.getElementById("gw3SimulateValidEvidence")?.addEventListener("click", async () => {
      currentLockState.evidence = {
        hasLivePhoto: true,
        capturedAtMs: Date.now() - 300000,
        gpsDistanceMeters: 12,
        beforeHash: "1122334455667788",
        afterHash: "99aa77bb55cc33dd"
      };
      currentLockState.lock1PassedAtMs = Date.now();
      saveLockState(ticketId, currentLockState);
      await recordEvent("LOCK_1_EVIDENCE", "EVIDENCE_PASSED", "Evidence Verifier (Demo)", "system", "Distinct after-photo hash & GPS <=50m.");
    });

    document.getElementById("gw3SimulateFakeEvidence")?.addEventListener("click", async () => {
      currentLockState.evidence = {
        hasLivePhoto: true,
        capturedAtMs: Date.now() - 300000,
        gpsDistanceMeters: 12,
        beforeHash: "a1b2c3d4e5f60718",
        afterHash: "a1b2c3d4e5f60718"
      };
      saveLockState(ticketId, currentLockState);
      await recordEvent("LOCK_1_EVIDENCE", "EVIDENCE_REJECTED", "Evidence Verifier (Demo)", "system", "Reused photo rejected (Hamming distance 0/64).");
    });

    // Lock 2 buttons
    document.getElementById("gw3CitizenFixed")?.addEventListener("click", async () => {
      currentLockState.citizen = { decision: "FIXED", reason: "" };
      saveLockState(ticketId, currentLockState);
      const next = evaluateThreeLocks(currentLockState);
      await recordEvent("LOCK_2_CITIZEN", next.derivedStatus, "Citizen (Demo)", "citizen", "Confirmed Fixed (one-tap).");
    });

    document.getElementById("gw3CitizenNotFixed")?.addEventListener("click", async () => {
      const reason = document.getElementById("gw3RejectReason")?.value.trim();
      if (!reason) {
        alert("Please enter a reason before rejecting the fix.");
        return;
      }
      currentLockState.citizen = { decision: "NOT_FIXED", reason };
      saveLockState(ticketId, currentLockState);
      await recordEvent("LOCK_2_CITIZEN", "REOPENED_CITIZEN_REJECTED", "Citizen (Demo)", "citizen", `Not Fixed: ${reason}`);
    });

    document.getElementById("gw3Trigger72hFallback")?.addEventListener("click", async () => {
      currentLockState.lock1PassedAtMs = Date.now() - 74 * 3600000;
      currentLockState.citizen = {};
      saveLockState(ticketId, currentLockState);
      await recordEvent("LOCK_2_FALLBACK", "AWAITING_COMMUNITY_FALLBACK", "SLA Engine (Demo)", "system", "72h citizen silence -> auto-routed to Lock 3.");
    });

    // Lock 3 buttons
    document.getElementById("gw3CommunityConfirm")?.addEventListener("click", async () => {
      currentLockState.community = currentLockState.community || { confirmVotes: 0, disputeVotes: 0, requiredVotes: 2 };
      currentLockState.community.confirmVotes = (Number(currentLockState.community.confirmVotes) || 0) + 1;
      saveLockState(ticketId, currentLockState);
      const next = evaluateThreeLocks(currentLockState);
      await recordEvent("LOCK_3_COMMUNITY", next.allPassed ? "VERIFIED_CLOSED" : "COMMUNITY_VOTE", "50m Cluster Neighbor (Demo)", "community", "Confirmed Fixed.");
    });

    document.getElementById("gw3CommunityDispute")?.addEventListener("click", async () => {
      currentLockState.community = currentLockState.community || { confirmVotes: 0, disputeVotes: 0, requiredVotes: 2 };
      currentLockState.community.disputeVotes = (Number(currentLockState.community.disputeVotes) || 0) + 1;
      saveLockState(ticketId, currentLockState);
      await recordEvent("LOCK_3_COMMUNITY", "DISPUTED", "50m Cluster Neighbor (Demo)", "community", "Disputed resolution.");
    });

    // Audit buttons
    document.getElementById("gw3VerifyChainBtn")?.addEventListener("click", async () => {
      lastVerifyResult = await verifyAuditChain(currentChain);
      renderTrackGW3();
    });

    document.getElementById("gw3TamperTestBtn")?.addEventListener("click", async () => {
      if (currentChain.length === 0) return;
      const tampered = structuredClone(currentChain);
      tampered[0].status = "TAMPERED_STATUS";
      lastVerifyResult = await verifyAuditChain(tampered);
      renderTrackGW3();
    });

    // RTI buttons
    document.getElementById("gw3RtiEnBtn")?.addEventListener("click", () => {
      currentRtiLang = "en";
      renderTrackGW3();
    });
    document.getElementById("gw3RtiMrBtn")?.addEventListener("click", () => {
      currentRtiLang = "mr";
      renderTrackGW3();
    });
    document.getElementById("gw3RtiCopyBtn")?.addEventListener("click", async () => {
      await copyRTIDraft(rtiText);
      const msgEl = document.getElementById("gw3RtiMsg");
      if (msgEl) msgEl.textContent = "RTI draft copied to clipboard.";
    });
    document.getElementById("gw3RtiDownloadBtn")?.addEventListener("click", () => {
      downloadRTIDraft(`RTI_${ticketId}_${currentRtiLang}.txt`, rtiText);
    });
  }

  // Handle ?demo=<id> deep links without touching Firestore
  const demoId = new URLSearchParams(window.location.search).get("demo");
  if (demoId) {
    const match = buildSyntheticDemoScenarios().find((d) => d.id === demoId);
    if (match) {
      const input = document.getElementById("complaintIdInput");
      if (input) input.value = match.complaintId;
      loadComplaintForGW3(match);
      return;
    }
  }

  // Automatically load GW-3 panel after normal trackForm lookups
  trackForm.addEventListener("submit", async () => {
    const rawId = document.getElementById("complaintIdInput")?.value.trim().toUpperCase();
    if (!rawId) return;
    const demoMatch = buildSyntheticDemoScenarios().find((d) => d.complaintId === rawId);
    if (demoMatch) {
      loadComplaintForGW3(demoMatch);
      return;
    }
    try {
      const q = query(collection(db, "Complaints"), where("complaintId", "==", rawId));
      const snap = await getDocs(q);
      if (!snap.empty) {
        loadComplaintForGW3({ id: snap.docs[0].id, ...snap.docs[0].data() });
      }
    } catch {
      // Existing track.html error handler covers lookup failures
    }
  });

  // Also check ?id=<ID> auto-load
  const queryId = new URLSearchParams(window.location.search).get("id");
  if (queryId) {
    const normalized = queryId.trim().toUpperCase();
    (async () => {
      try {
        const q = query(collection(db, "Complaints"), where("complaintId", "==", normalized));
        const snap = await getDocs(q);
        if (!snap.empty) {
          loadComplaintForGW3({ id: snap.docs[0].id, ...snap.docs[0].data() });
        }
      } catch {
        // Ignore
      }
    })();
  }
}

/* =====================================================================
 * 4. ADMIN.HTML — GW-3 Governance Suite (Trust, Audit & Demo Cases)
 * ===================================================================== */
function initAdminPage() {
  const adminTableBody = document.getElementById("adminTableBody");
  if (!adminTableBody) return;

  const wrapper = document.querySelector(".admin-wrapper");
  if (!wrapper) return;

  const section = document.createElement("section");
  section.className = "gw3-panel";
  section.id = "gw3AdminGovernance";
  const demos = buildSyntheticDemoScenarios();
  const demoTrust = computeTrustScore(demos);
  const demoByDept = computeGroupedTrustScores(demos, "department");

  section.innerHTML = `
    <div class="gw3-head">
      <div>
        <h2 style="margin:0; font-size:1.25rem;">GW-3 Governance Suite (Close the Loop)</h2>
        <p style="font-size:0.84rem; color:#64748b; margin:0.2rem 0 0;">
          Non-destructive overview of synthetic demo scenarios, trust scores, anomaly flags, and hash-chain verification.
        </p>
      </div>
      <span class="gw3-demo-pill">Synthetic Demo Dataset</span>
    </div>

    <div class="gw3-grid">
      <div class="gw3-card">
        <h4>Synthetic Portfolio Trust Score</h4>
        <p style="font-size:1.5rem; font-weight:800; color:#0f172a;">${demoTrust.trustScore} / 100</p>
        <p>Verified: ${demoTrust.verifiedClosurePct}% &bull; SLA: ${demoTrust.slaCompliancePct}% &bull; Durability: ${demoTrust.durabilityPct}% &bull; Rating: ${demoTrust.avgRating}/5</p>
        <div>${demoTrust.flags.map((f) => `<span class="gw3-flag">${escapeHtml(f.label)}</span>`).join("")}</div>
      </div>

      <div class="gw3-card">
        <h4>Department Breakdown (Synthetic)</h4>
        ${demoByDept
          .map(
            (d) => `<p><strong>${escapeHtml(d.name)}:</strong> ${d.trustScore}/100 (SLA ${d.slaCompliancePct}%)</p>`
          )
          .join("")}
      </div>
    </div>

    <h3 style="margin:1.15rem 0 0.5rem; font-size:1rem;">Track 04 Required Demo Scenarios</h3>
    <div class="gw3-grid">
      ${demos
        .map((d) => {
          const sla = evaluateSLA(d);
          const locks = evaluateThreeLocks(d.lockState);
          return `
            <div class="gw3-card">
              <h4>${escapeHtml(d.scenarioLabel)}</h4>
              <p><code>${escapeHtml(d.complaintId)}</code> &bull; ${escapeHtml(d.ward)}</p>
              <p>SLA: ${sla.isBreached ? `<span class="gw3-pill gw3-fail">${escapeHtml(sla.escalatedStatus)}</span>` : `<span class="gw3-pill gw3-pass">OK (${escapeHtml(sla.label)})</span>`}</p>
              <p>Locks: <strong>${escapeHtml(locks.derivedStatus)}</strong></p>
              <div class="gw3-actions">
                <a class="gw3-btn gw3-btn-primary" style="text-decoration:none;" href="track.html?demo=${encodeURIComponent(d.id)}">Open Demo Inspector</a>
              </div>
            </div>
          `;
        })
        .join("")}
    </div>
  `;
  wrapper.appendChild(section);
}

// Bootstrap on page load
injectStyles();
initReportPage();
initIssuesPage();
initTrackPage();
initAdminPage();
