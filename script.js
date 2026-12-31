import { db, auth } from "./firebase.js";
import { t, tValue, formatDate } from "./i18n.js";
import { signInAnonymously } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-auth.js";
import {
  collection,
  addDoc,
  getDoc,
  getDocs,
  updateDoc,
  doc,
  query,
  where,
  orderBy,
  Timestamp,
  increment,
  arrayUnion,
  onSnapshot
} from "https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js";
import { computePerceptualHash, getBrowserLocation } from "./triage.js";
import { evaluateThreeLocks } from "./closure-engine.js";
import { appendFirestoreAuditEntry } from "./audit-log.js";
import { getNow } from "./sla-warranty.js";
import { inferDepartment } from "./trust-score.js";

const FIRESTORE_AUDIT_FNS = { collection, addDoc, getDocs, query, orderBy };

async function ensureCitizenAuth() {
  if (auth.currentUser) return auth.currentUser;
  const cred = await signInAnonymously(auth);
  return cred.user;
}

console.log("Firestore script loaded");

/* ---------- SEVERITY MAP & PRIORITY CALCULATION ---------- */
const severityMap = {
  "Open Manhole": 10,
  "Water Leakage": 7,
  "Pothole": 6,
  "Garbage Overflow": 4,
  "Broken Streetlight": 3
};

function getPriority(complaint) {
  const severity = severityMap[complaint.issueType] || 3;
  const reports = Number(complaint.reports) || 0;
  const daysPending = complaint.createdAt && typeof complaint.createdAt.toMillis === "function"
    ? Math.max(0, Math.floor((getNow() - complaint.createdAt.toMillis()) / 86400000))
    : 0;

  const boost = Number(complaint.priorityBoost) || 0;
  const score = severity * 10 + Math.min(reports, 10) * 5 + Math.min(daysPending, 30) * 2 + boost;

  let level = "Low";
  if (score >= 100) {
    level = "Critical";
  } else if (score >= 70) {
    level = "High";
  } else if (score >= 40) {
    level = "Medium";
  }

  return {
    score,
    level,
    levelKey: `priority.${level}`,
    daysPending
  };
}

function renderPriority(priority, includeLabel = true) {
  const badgeClass = `priority-${priority.level.toLowerCase()}`;
  const levelText = escapeHtml(t(priority.levelKey));
  const prefix = includeLabel ? `<strong>${escapeHtml(t("issues.priority"))}</strong> ` : "";
  return `${prefix}<span class="badge ${badgeClass}">${levelText}</span> (${priority.score})`;
}

/* ---------- COMPLAINT ID & IMAGE HELPERS ---------- */
function generateComplaintId(ward) {
  const match = String(ward || "").trim().match(/([A-Za-z0-9])$/);
  const wardLetter = match ? match[1].toUpperCase() : "X";
  const year = new Date().getFullYear();
  const randomDigits = String(Math.floor(10000 + Math.random() * 90000));
  return `CW-${wardLetter}-${year}-${randomDigits}`;
}

function dataUrlByteSize(dataUrl) {
  const commaIdx = dataUrl.indexOf(",");
  if (commaIdx === -1) return dataUrl.length;
  const base64Len = dataUrl.length - commaIdx - 1;
  return Math.round((base64Len * 3) / 4);
}

function compressImageToBase64(file, maxWidth = 800, maxBytes = 150 * 1024) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Failed to read image file"));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error("Invalid image file"));
      img.onload = () => {
        const canvas = document.createElement("canvas");
        const ctx = canvas.getContext("2d");

        let width = img.width > maxWidth ? maxWidth : img.width;
        let height = Math.round(img.height * (width / img.width));
        let dataUrl = "";

        for (let pass = 0; pass < 4; pass++) {
          canvas.width = width;
          canvas.height = height;
          ctx.fillStyle = "#ffffff";
          ctx.fillRect(0, 0, width, height);
          ctx.drawImage(img, 0, 0, width, height);

          for (let quality = 0.8; quality >= 0.2; quality -= 0.1) {
            dataUrl = canvas.toDataURL("image/jpeg", Number(quality.toFixed(1)));
            if (dataUrlByteSize(dataUrl) <= maxBytes) {
              resolve(dataUrl);
              return;
            }
          }

          width = Math.max(200, Math.round(width * 0.75));
          height = Math.round(img.height * (width / img.width));
        }

        resolve(dataUrl);
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

/* ---------- REPORT CONFIRMATION BOX ---------- */
let lastConfirmationState = null;

function showComplaintConfirmation(titleKey, titleParams, complaintId) {
  lastConfirmationState = { titleKey, titleParams, complaintId };
  const titleText = t(titleKey, titleParams);
  message.style.color = "green";
  const safeId = escapeHtml(complaintId);
  const trackUrl = `track.html?id=${encodeURIComponent(complaintId)}`;
  message.innerHTML = `
    <div style="margin-top:0.5rem; padding:1rem; border-radius:8px; background:#eff6ff; border:1px solid #93c5fd; color:#1e3a8a;">
      <p style="margin-bottom:0.5rem; font-weight:600;">${escapeHtml(titleText)}</p>
      <div style="display:flex; align-items:center; justify-content:space-between; gap:0.5rem; flex-wrap:wrap; background:#ffffff; padding:0.5rem 0.75rem; border-radius:6px; border:1px solid #cbd5e1;">
        <code style="font-size:0.95rem; font-weight:700; color:#0f172a;">${safeId}</code>
        <button type="button" id="copyNewComplaintId" class="btn btn-primary" style="padding:4px 10px; font-size:0.8rem;">${escapeHtml(t("issues.copy"))}</button>
      </div>
      <p style="margin-top:0.65rem;">
        <a href="${trackUrl}" style="color:#2563eb; font-weight:600; text-decoration:underline;">${escapeHtml(t("report.trackLink"))}</a>
      </p>
    </div>
  `;

  const copyBtn = document.getElementById("copyNewComplaintId");
  if (copyBtn) {
    copyBtn.addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText(complaintId);
        copyBtn.textContent = t("issues.copied");
        setTimeout(() => { copyBtn.textContent = t("issues.copy"); }, 1500);
      } catch (err) {
        console.error("Failed to copy complaint ID:", err);
      }
    });
  }
}

/* ---------- REPORT ISSUE (WITH DUPLICATE GROUPING) ---------- */
const form = document.getElementById("reportForm");
const message = document.getElementById("message");
let lastReportMsgState = null;

if (form) {
  ensureCitizenAuth().catch((err) => console.error("Anonymous auth error:", err));

  form.addEventListener("submit", async (e) => {
    e.preventDefault();

    const issueType = document.getElementById("issueType").value;
    const ward = document.getElementById("ward").value;
    const description = document.getElementById("description").value.trim();
    const imageUrlInput = document.getElementById("imageUrl");
    let imageUrl = imageUrlInput ? imageUrlInput.value.trim() : "";
    const imageFileInput = document.getElementById("imageFile");
    lastConfirmationState = null;
    lastReportMsgState = null;

    try {
      const user = await ensureCitizenAuth();
      let beforeHash = "";
      if (imageFileInput && imageFileInput.files && imageFileInput.files[0]) {
        imageUrl = await compressImageToBase64(imageFileInput.files[0]);
        try {
          const hashRes = await computePerceptualHash(imageFileInput.files[0]);
          beforeHash = hashRes.hash;
        } catch {
          beforeHash = "";
        }
      }

      // Check for an existing unresolved complaint with the same issueType and ward
      const existingQuery = query(
        collection(db, "Complaints"),
        where("issueType", "==", issueType),
        where("ward", "==", ward)
      );
      const existingSnap = await getDocs(existingQuery);
      const existingDoc = existingSnap.docs.find(
        (d) => d.data().status !== "Resolved"
      );

      if (existingDoc) {
        const newReports = (Number(existingDoc.data().reports) || 0) + 1;
        const dupKey = newReports === 1 ? "report.duplicateOne" : "report.duplicateMany";
        const dupParams = { count: newReports };
        const existingComplaintId = existingDoc.data().complaintId;

        await updateDoc(doc(db, "Complaints", existingDoc.id), {
          reports: increment(1)
        });

        if (existingComplaintId) {
          showComplaintConfirmation(dupKey, dupParams, existingComplaintId);
        } else {
          lastReportMsgState = { key: dupKey, params: dupParams, color: "green" };
          message.innerText = t(dupKey, dupParams);
          message.style.color = "green";
        }
      } else {
        const complaintId = generateComplaintId(ward);
        const nowTs = Timestamp.now();
        const docPayload = {
          complaintId,
          issueType,
          ward,
          department: inferDepartment({ issueType }),
          ownerLevel: "L1",
          ownerName: "Unassigned",
          description,
          imageUrl,
          beforeHash,
          reporterUid: user.uid,
          status: "Reported",
          reports: 1,
          createdAt: nowTs,
          closure: {
            evidence: { beforeHash },
            citizen: {},
            community: { confirmVotes: 0, disputeVotes: 0, requiredVotes: 2 },
            derivedStatus: "OPEN"
          }
        };
        if (window.gw3PinnedLocation) {
          docPayload.location = window.gw3PinnedLocation;
        }

        // ✅ New issue → create document
        const docRef = await addDoc(collection(db, "Complaints"), docPayload);

        try {
          await appendFirestoreAuditEntry(
            db,
            docRef.id,
            {
              ticketId: complaintId,
              eventType: "CREATED",
              status: "Reported",
              actor: "Citizen",
              role: "citizen",
              details: "Initial complaint filed."
            },
            FIRESTORE_AUDIT_FNS
          );
        } catch (auditErr) {
          console.error("Audit log create warning:", auditErr);
        }

        window.gw3PinnedLocation = null;
        showComplaintConfirmation("report.success", null, complaintId);
      }

      form.reset();

    } catch (err) {
      console.error(err);
      lastReportMsgState = { key: "report.error", params: null, color: "red" };
      message.innerText = t("report.error");
      message.style.color = "red";
    }
  });
}

/* ---------- HTML ESCAPE & PRIVACY HELPERS ---------- */
function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function maskSensitiveInfo(text) {
  const str = String(text ?? "");

  // Mask email addresses (e.g. alice@gmail.com -> a***@gmail.com)
  const maskedEmails = str.replace(
    /([A-Za-z0-9._%+-])([A-Za-z0-9._%+-]*)@([A-Za-z0-9.-]+\.[A-Za-z]{2,})/g,
    (_, first, _rest, domain) => `${first}***@${domain}`
  );

  // Mask phone numbers with 10 to 15 digits (e.g. 9876543210 -> 98xxxxxx10)
  return maskedEmails.replace(
    /(?<!\w)(?:\+?\d[\d\s\-()]{8,}\d)(?!\w)/g,
    (match) => {
      const digits = match.replace(/\D/g, "");
      if (digits.length < 10 || digits.length > 15) return match;
      return `${digits.slice(0, 2)}${"x".repeat(digits.length - 4)}${digits.slice(-2)}`;
    }
  );
}

/* ---------- PUBLIC ISSUES LIST ---------- */
const issuesGridEl = document.getElementById("issuesGrid");
if (issuesGridEl) {
  issuesGridEl.addEventListener("click", async (e) => {
    const btn = e.target.closest("button[data-copy-id]");
    if (!btn) return;
    const idToCopy = btn.dataset.copyId;
    if (!idToCopy) return;
    try {
      await navigator.clipboard.writeText(idToCopy);
      btn.textContent = t("issues.copied");
      setTimeout(() => { btn.textContent = t("issues.copyId"); }, 1500);
    } catch (err) {
      console.error("Failed to copy complaint ID:", err);
    }
  });
}

async function loadIssues(existingSnap) {
  const list = document.getElementById("issuesGrid");
  if (!list) return;

  const snap = existingSnap || await getDocs(collection(db, "Complaints"));
  list.innerHTML = "";

  const sortedItems = snap.docs
    .map((d) => {
      const data = d.data();
      return { id: d.id, data, priority: getPriority(data) };
    })
    .sort((a, b) => {
      const aResolved = a.data.status === "Resolved";
      const bResolved = b.data.status === "Resolved";
      if (aResolved !== bResolved) return aResolved ? 1 : -1;
      return b.priority.score - a.priority.score;
    });

  sortedItems.forEach(({ data: i, priority }) => {
    const days = priority.daysPending;

    const statusClass = escapeHtml(String(i.status ?? "").toLowerCase().replace(/\s+/g, ""));
    const reportCount = Number(i.reports) || 0;
    const reportText = reportCount === 1
      ? t("issues.reportedOne", { count: reportCount })
      : t("issues.reportedMany", { count: reportCount });
    const complaintIdText = i.complaintId ? escapeHtml(i.complaintId) : "-";
    const copyIdButton = i.complaintId
      ? ` <button type="button" data-copy-id="${complaintIdText}" style="font-size:0.72rem; padding:2px 6px; margin-left:4px; border:1px solid #cbd5e1; border-radius:4px; background:#f8fafc; color:#475569; cursor:pointer;">${escapeHtml(t("issues.copyId"))}</button>`
      : "";

    list.innerHTML += `
      <div class="issue-card">
        ${i.imageUrl ? `<img src="${escapeHtml(i.imageUrl)}" onerror="this.style.display='none'">` : ""}
        <h3>${escapeHtml(tValue("issue", i.issueType))}</h3>
        <p style="font-size:0.78rem; color:#64748b;">${escapeHtml(t("issues.idPrefix"))} ${complaintIdText}${copyIdButton}</p>
        <p><strong>${escapeHtml(t("issues.ward"))}</strong> ${escapeHtml(tValue("ward", i.ward))}</p>
        ${i.description ? `<p>${escapeHtml(maskSensitiveInfo(i.description))}</p>` : ""}
        <p>${escapeHtml(t("issues.status"))}
  <span class="status status-${statusClass}">
    ${escapeHtml(tValue("status", i.status))}
  </span>
</p>

        <p>${escapeHtml(t("issues.pendingDays", { days }))}</p>
        <p>${escapeHtml(reportText)}</p>
        ${i.status !== "Resolved" ? `<p>${renderPriority(priority)}</p>` : ""}
      </div>
    `;
  });
}

/* ---------- ADMIN PANEL: PLAIN WORDS, SEARCH, CHIPS, PAGINATION & DRAWER ---------- */
const adminComplaintCache = new Map();
const ADMIN_PAGE_SIZE = 10;
let adminSearchQuery = "";
let adminActiveFilter = "all";
let adminCurrentPage = 1;
let adminLastSnap = null;
let openDrawerDocId = null;

const PLAIN_STATUS_LABELS = {
  "Reported": "Reported",
  "Acknowledged": "Acknowledged",
  "In Progress": "In progress",
  "Resolution Submitted": "Fix submitted",
  "Reopened": "Reopened",
  "Resolved": "Closed",
  "VERIFIED_CLOSED": "Verified & closed",
  "REOPENED_WARRANTY": "Reopened (within 30-day warranty)",
  "REOPENED_CITIZEN_REJECTED": "Reopened by citizen",
  "EVIDENCE_REJECTED": "Photo proof rejected",
  "AWAITING_COMMUNITY_FALLBACK": "Waiting for community check",
  "RESOLUTION_PENDING_LOCKS": "Waiting for verification",
  "SLA_BREACHED_L1": "Deadline missed - Level 1",
  "SLA_BREACHED_L2": "Deadline missed - Level 2",
  "SLA_BREACHED_L3": "Deadline missed - Level 3",
  "ADMIN_OVERRIDE": "Closed by admin override",
  "CITIZEN_CONFIRMED_FIXED": "Citizen confirmed fixed",
  "OPEN": "Open"
};

function plainStatusLabel(code) {
  const raw = String(code || "");
  return PLAIN_STATUS_LABELS[raw] || tValue("status", raw);
}

function isComplaintClosed(c) {
  return c.status === "Resolved" || c.status === "VERIFIED_CLOSED";
}

function isComplaintEscalated(c) {
  return (Number(c.escalationLevel) || 0) > 0 || String(c.slaStatus || "").startsWith("SLA_BREACHED");
}

function isComplaintAwaitingCitizen(c) {
  return c.status === "Resolution Submitted" && !isComplaintClosed(c);
}

function isComplaintNeedsAction(c) {
  return !isComplaintClosed(c) && !isComplaintAwaitingCitizen(c);
}

function getStatusBadgeClass(c) {
  if (isComplaintEscalated(c) && !isComplaintClosed(c)) return "status-reported";
  return `status-${escapeHtml(String(c.status ?? "").toLowerCase().replace(/\s+/g, ""))}`;
}

function normalizeSamplePath(url) {
  const s = String(url || "").trim();
  if (!s) return "";
  if (s.startsWith("assets/samples/")) return `./${s}`;
  return s;
}

const PHOTO_ICON_SVG = `<span class="admin-thumb-placeholder" aria-label="No photo"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="M21 15l-5-5L5 21"/></svg></span>`;

function matchesAdminFilter(c) {
  if (adminActiveFilter === "needs_action") return isComplaintNeedsAction(c);
  if (adminActiveFilter === "escalated") return isComplaintEscalated(c) && !isComplaintClosed(c);
  if (adminActiveFilter === "awaiting_citizen") return isComplaintAwaitingCitizen(c);
  if (adminActiveFilter === "closed") return isComplaintClosed(c);
  return true;
}

function matchesAdminSearch(c) {
  if (!adminSearchQuery) return true;
  const q = adminSearchQuery.toLowerCase();
  const idStr = String(c.complaintId || c.id || "").toLowerCase();
  const issueStr = String(c.issueType || "").toLowerCase();
  const issueLocal = String(tValue("issue", c.issueType) || "").toLowerCase();
  const wardStr = String(c.ward || "").toLowerCase();
  return idStr.includes(q) || issueStr.includes(q) || issueLocal.includes(q) || wardStr.includes(q);
}

function sortAdminComplaints(items) {
  return items.sort((a, b) => {
    const aClosed = isComplaintClosed(a.data);
    const bClosed = isComplaintClosed(b.data);
    if (aClosed !== bClosed) return aClosed ? 1 : -1;

    const aNeeds = isComplaintNeedsAction(a.data);
    const bNeeds = isComplaintNeedsAction(b.data);
    if (aNeeds !== bNeeds) return aNeeds ? -1 : 1;

    return b.priority.score - a.priority.score;
  });
}

function renderAdminPagination(totalItems, totalPages) {
  const el = document.getElementById("adminPagination");
  if (!el) return;
  if (totalItems === 0) {
    el.innerHTML = `<span>No matching complaints</span>`;
    return;
  }
  const start = (adminCurrentPage - 1) * ADMIN_PAGE_SIZE + 1;
  const end = Math.min(totalItems, adminCurrentPage * ADMIN_PAGE_SIZE);
  el.innerHTML = `
    <span>Showing ${start}–${end} of ${totalItems} complaints</span>
    <div style="display:flex; align-items:center; gap:0.5rem;">
      <button type="button" class="btn btn-secondary" id="adminPrevPage" style="color:var(--navy); border:1px solid #cbd5e1; padding:5px 12px; font-size:14px;" ${adminCurrentPage <= 1 ? "disabled" : ""}>Previous</button>
      <span style="font-weight:600;">Page ${adminCurrentPage} of ${totalPages}</span>
      <button type="button" class="btn btn-secondary" id="adminNextPage" style="color:var(--navy); border:1px solid #cbd5e1; padding:5px 12px; font-size:14px;" ${adminCurrentPage >= totalPages ? "disabled" : ""}>Next</button>
    </div>
  `;
  document.getElementById("adminPrevPage")?.addEventListener("click", () => {
    if (adminCurrentPage > 1) {
      adminCurrentPage--;
      renderAdminTableFromCache();
    }
  });
  document.getElementById("adminNextPage")?.addEventListener("click", () => {
    if (adminCurrentPage < totalPages) {
      adminCurrentPage++;
      renderAdminTableFromCache();
    }
  });
}

function renderAdminTableFromCache() {
  const body = document.getElementById("adminTableBody");
  if (!body) return;

  const filtered = [];
  for (const [id, data] of adminComplaintCache.entries()) {
    if (matchesAdminFilter(data) && matchesAdminSearch(data)) {
      filtered.push({ id, data, priority: getPriority(data) });
    }
  }
  sortAdminComplaints(filtered);

  const totalPages = Math.max(1, Math.ceil(filtered.length / ADMIN_PAGE_SIZE));
  if (adminCurrentPage > totalPages) adminCurrentPage = totalPages;
  const pageItems = filtered.slice((adminCurrentPage - 1) * ADMIN_PAGE_SIZE, adminCurrentPage * ADMIN_PAGE_SIZE);

  body.innerHTML = pageItems.map(({ id, data: i, priority }) => {
    const safeId = escapeHtml(id);
    const closed = isComplaintClosed(i);
    const ownerDept = i.department || inferDepartment(i);
    const ownerName = i.ownerName || t("own.unassigned");
    const displayCode = (isComplaintEscalated(i) && !closed && i.slaStatus)
      ? i.slaStatus
      : (i.closure && i.closure.derivedStatus && i.closure.derivedStatus !== "OPEN" && i.status === "Resolution Submitted"
          ? i.closure.derivedStatus
          : i.status);
    const plainStatus = plainStatusLabel(displayCode);
    const btnLabel = closed ? "View details" : "Manage";
    const btnClass = closed ? "btn btn-secondary" : "btn btn-primary";
    const btnStyle = closed
      ? "color:var(--navy); border:1px solid #cbd5e1; padding:8px 14px; font-size:14px;"
      : "padding:8px 16px; font-size:14px;";

    return `
      <tr>
        <td>
          ${i.imageUrl
            ? `<img src="${escapeHtml(normalizeSamplePath(i.imageUrl))}" class="admin-thumb" alt="" onerror="this.outerHTML='${PHOTO_ICON_SVG.replace(/"/g, "&quot;")}'">`
            : PHOTO_ICON_SVG}
        </td>
        <td>
          <div class="admin-complaint-title">${escapeHtml(tValue("issue", i.issueType))}</div>
          <div class="admin-complaint-id">${escapeHtml(i.complaintId || "-")}</div>
          <div class="admin-complaint-meta">
            <span class="admin-ward-nowrap">${escapeHtml(tValue("ward", i.ward))}</span> &bull; ${escapeHtml(tValue("dept", ownerDept))}
          </div>
        </td>
        <td>${!closed ? renderPriority(priority, false) : `<span style="color:#94a3b8;">-</span>`}</td>
        <td>
          <span class="badge ${getStatusBadgeClass(i)}" title="${escapeHtml(displayCode)}">${escapeHtml(plainStatus)}</span>
        </td>
        <td style="font-size:14px; color:#334155;">${escapeHtml(ownerName)}</td>
        <td style="text-align:right;">
          <button type="button" class="${btnClass}" style="${btnStyle}" onclick="openManageDrawer('${safeId}')">${btnLabel}</button>
        </td>
      </tr>
    `;
  }).join("");

  renderAdminPagination(filtered.length, totalPages);

  if (openDrawerDocId && adminComplaintCache.has(openDrawerDocId)) {
    renderManageDrawer(openDrawerDocId);
  }
}

async function loadAdmin(existingSnap) {
  const body = document.getElementById("adminTableBody");
  if (!body) return;

  const snap = existingSnap || await getDocs(collection(db, "Complaints"));
  adminLastSnap = snap;
  adminComplaintCache.clear();
  snap.forEach((d) => {
    adminComplaintCache.set(d.id, { id: d.id, ...d.data() });
  });
  renderAdminTableFromCache();
}

// Toolbar wiring (search + filter chips)
const adminSearchInput = document.getElementById("adminSearchInput");
if (adminSearchInput) {
  adminSearchInput.addEventListener("input", () => {
    adminSearchQuery = adminSearchInput.value.trim();
    adminCurrentPage = 1;
    renderAdminTableFromCache();
  });
}

const adminFilterChips = document.getElementById("adminFilterChips");
if (adminFilterChips) {
  adminFilterChips.addEventListener("click", (e) => {
    const chip = e.target.closest("button[data-filter]");
    if (!chip) return;
    adminActiveFilter = chip.dataset.filter;
    adminCurrentPage = 1;
    adminFilterChips.querySelectorAll(".admin-chip").forEach((c) => c.classList.toggle("active", c === chip));
    renderAdminTableFromCache();
  });
}

// Right-side Manage Drawer
function closeManageDrawer() {
  const drawer = document.getElementById("manageDrawer");
  if (!drawer) return;
  drawer.classList.remove("open");
  drawer.hidden = true;
  openDrawerDocId = null;
}

document.getElementById("closeManageDrawerBtn")?.addEventListener("click", closeManageDrawer);
document.getElementById("manageDrawer")?.addEventListener("click", (e) => {
  if (e.target.id === "manageDrawer") closeManageDrawer();
});

function renderManageDrawer(id) {
  const drawer = document.getElementById("manageDrawer");
  const titleEl = document.getElementById("manageDrawerTitle");
  const subEl = document.getElementById("manageDrawerSubtitle");
  const bodyEl = document.getElementById("manageDrawerBody");
  if (!drawer || !bodyEl) return;

  const i = adminComplaintCache.get(id);
  if (!i) return;

  const safeId = escapeHtml(id);
  const closed = isComplaintClosed(i);
  const isAdminUser = Boolean(window.currentStaff && window.currentStaff.role === "admin");
  const ownerDept = i.department || inferDepartment(i);
  const ownerName = i.ownerName || t("own.unassigned");
  const priority = getPriority(i);
  const displayCode = (isComplaintEscalated(i) && !closed && i.slaStatus)
    ? i.slaStatus
    : (i.closure && i.closure.derivedStatus && i.closure.derivedStatus !== "OPEN" && i.status === "Resolution Submitted"
        ? i.closure.derivedStatus
        : i.status);
  const departments = [
    "Roads & Infrastructure",
    "Sanitation",
    "Electrical / Streetlights",
    "Water Supply",
    "Drainage & Sewerage",
    "General"
  ];
  const history = Array.isArray(i.history) ? i.history : [];

  titleEl.textContent = `${tValue("issue", i.issueType)}`;
  subEl.textContent = `${i.complaintId || id} • ${tValue("ward", i.ward)} • ${tValue("dept", ownerDept)}`;

  bodyEl.innerHTML = `
    <div class="drawer-section">
      <h3>Details</h3>
      <p style="font-size:14px; margin:4px 0;"><strong>Status:</strong> <span class="badge ${getStatusBadgeClass(i)}" title="${escapeHtml(displayCode)}">${escapeHtml(plainStatusLabel(displayCode))}</span></p>
      ${!closed ? `<p style="font-size:14px; margin:4px 0;">${renderPriority(priority)}</p>` : ""}
      <p style="font-size:14px; margin:4px 0;"><strong>Owner:</strong> ${escapeHtml(ownerName)} (${escapeHtml(i.ownerLevel || "L1")})</p>
      <p style="font-size:14px; margin:4px 0;"><strong>Reported on:</strong> ${escapeHtml(formatDate(i.createdAt))}</p>
      ${i.description ? `<p style="font-size:14px; color:#334155; margin-top:8px;">${escapeHtml(maskSensitiveInfo(i.description))}</p>` : ""}
      ${i.closureRemark ? `<p style="font-size:14px; color:#334155; margin-top:8px;"><strong>Closure remark:</strong> ${escapeHtml(maskSensitiveInfo(i.closureRemark))}</p>` : ""}
    </div>

    ${i.imageUrl || i.afterImage ? `
      <div class="drawer-section">
        <h3>Photos</h3>
        <div class="drawer-photo-grid">
          ${i.imageUrl ? `<div><small style="color:#64748b;">Before</small><img src="${escapeHtml(normalizeSamplePath(i.imageUrl))}" alt="Before" onerror="this.style.display='none'"></div>` : ""}
          ${i.afterImage ? `<div><small style="color:#64748b;">After</small><img src="${escapeHtml(normalizeSamplePath(i.afterImage))}" alt="After" onerror="this.style.display='none'"></div>` : ""}
        </div>
      </div>
    ` : ""}

    ${!closed ? `
      <div class="drawer-section">
        <h3>Assign to me</h3>
        <button type="button" class="btn btn-primary btn-full" onclick="assignToMe('${safeId}')">${escapeHtml(t("own.assignToMe"))}</button>
      </div>

      <div class="drawer-section">
        <h3>Transfer to department</h3>
        <select id="transferDept_${safeId}" style="width:100%; padding:0.55rem; border:1px solid #cbd5e1; border-radius:8px; font-size:14px; margin-bottom:0.5rem;">
          ${departments.map((dept) => `<option value="${escapeHtml(dept)}" ${dept===ownerDept?"selected":""}>${escapeHtml(tValue("dept", dept))}</option>`).join("")}
        </select>
        <input type="text" id="transferReason_${safeId}" placeholder="Reason required for transfer" style="width:100%; padding:0.55rem; border:1px solid #cbd5e1; border-radius:8px; font-size:14px; margin-bottom:0.5rem;">
        <button type="button" class="btn btn-secondary btn-full" style="color:var(--navy); border:1px solid #cbd5e1;" onclick="transferComplaint('${safeId}')">Transfer department</button>
      </div>

      <div class="drawer-section">
        <h3>Change status</h3>
        <div style="display:flex; gap:0.5rem;">
          <button type="button" class="btn btn-secondary" style="flex:1; color:var(--navy); border:1px solid #cbd5e1;" onclick="updateStatus('${safeId}', 'Acknowledged')">Acknowledged</button>
          <button type="button" class="btn btn-secondary" style="flex:1; color:var(--navy); border:1px solid #cbd5e1;" onclick="updateStatus('${safeId}', 'In Progress')">In progress</button>
        </div>
      </div>

      <div class="drawer-section">
        <h3>Mark as fixed</h3>
        <button type="button" class="btn btn-primary btn-full" onclick="openMarkFixedModal('${safeId}')">${escapeHtml(t("lock.markFixedBtn"))}</button>
        ${isAdminUser ? `<button type="button" class="btn btn-full" style="margin-top:0.5rem; background:#7f1d1d; color:#fff;" onclick="forceCloseComplaint('${safeId}')">${escapeHtml(t("lock.forceCloseBtn"))}</button>` : ""}
      </div>
    ` : ""}

    <div class="drawer-section">
      <h3>History timeline</h3>
      ${history.length === 0
        ? `<p style="font-size:14px; color:#64748b;">No updates yet.</p>`
        : history.map((h) => {
            const rawCode = h.status || h.action || "";
            const label = h.action === "TRANSFER"
              ? `Transferred: ${tValue("dept", h.from || "-")} → ${tValue("dept", h.to || "-")}`
              : h.action === "ASSIGNED"
              ? `Assigned to ${h.to || h.by || "-"}`
              : plainStatusLabel(rawCode);
            return `
              <div class="drawer-timeline-item">
                <div><strong title="${escapeHtml(rawCode)}">${escapeHtml(label)}</strong></div>
                <div style="font-size:12.5px; color:#64748b;">${escapeHtml(h.by || "System")} &bull; ${escapeHtml(formatDate(h.at))}</div>
                ${h.reason ? `<div style="font-size:13px; color:#334155;">${escapeHtml(h.reason)}</div>` : ""}
              </div>
            `;
          }).join("")}
    </div>
  `;

  drawer.hidden = false;
  drawer.classList.add("open");
}

window.openManageDrawer = (id) => {
  openDrawerDocId = id;
  renderManageDrawer(id);
};

/* ---------- WARD PERFORMANCE ---------- */
async function wardDashboard(existingSnap) {
  const div = document.getElementById("wardDashboard");
  if (!div) return;

  const snap = existingSnap || await getDocs(collection(db, "Complaints"));
  const wardStats = {};

  snap.forEach(d => {
    const i = d.data();

    if (!wardStats[i.ward]) {
      wardStats[i.ward] = { total: 0, resolved: 0 };
    }

    wardStats[i.ward].total++;

    if (i.status === "Resolved" || i.status === "VERIFIED_CLOSED") {
      wardStats[i.ward].resolved++;
    }
  });

  div.innerHTML = "";

  for (let ward in wardStats) {
    const total = wardStats[ward].total;
    const resolved = wardStats[ward].resolved;

    const percent = total === 0
      ? 0
      : Math.round((resolved / total) * 100);
    const label = total === 0
      ? t("issues.noComplaints")
      : `${percent}%`;

    div.innerHTML += `
      <div class="ward-stat-item">
        <div class="ward-header">
          <span>${escapeHtml(tValue("ward", ward))}</span>
          <span>${escapeHtml(label)}</span>
        </div>

        <div class="progress-bar">
          <div class="progress-fill" style="width:${percent}%"></div>
        </div>
      </div>
    `;
  }
}


// ---------- STAFF PROFILE HELPER ----------
async function getCurrentStaffInfo() {
  let staff = window.currentStaff;
  if (!staff && auth.currentUser) {
    const profileSnap = await getDoc(doc(db, "users", auth.currentUser.uid));
    if (profileSnap.exists()) {
      const profile = profileSnap.data();
      staff = {
        uid: auth.currentUser.uid,
        name: profile.name || auth.currentUser.email || "Staff",
        role: profile.role || "officer"
      };
      window.currentStaff = staff;
    }
  }
  return staff || { uid: "", name: "Staff", role: "officer" };
}

// ---------- OWNERSHIP: ASSIGN TO ME & TRANSFER TO DEPARTMENT ----------
window.assignToMe = async (id) => {
  try {
    const staff = await getCurrentStaffInfo();
    const cached = adminComplaintCache.get(id) || {};
    const prevOwner = cached.ownerName || "Unassigned";
    const nowTs = Timestamp.now();

    await updateDoc(doc(db, "Complaints", id), {
      ownerName: staff.name,
      ownerUid: staff.uid || "",
      ownerLevel: cached.ownerLevel || "L1",
      history: arrayUnion({
        action: "ASSIGNED",
        status: cached.status || "Reported",
        from: prevOwner,
        to: staff.name,
        by: staff.name,
        role: staff.role,
        reason: "Self-assigned",
        at: nowTs
      })
    });

    await appendFirestoreAuditEntry(
      db,
      id,
      {
        ticketId: cached.complaintId || id,
        eventType: "ASSIGNED",
        status: cached.status || "Reported",
        actor: staff.name,
        role: staff.role,
        details: `Assigned from ${prevOwner} to ${staff.name}.`
      },
      FIRESTORE_AUDIT_FNS
    );
  } catch (err) {
    console.error("Error assigning complaint:", err);
  }
};

window.transferComplaint = async (id) => {
  const selectEl = document.getElementById(`transferDept_${id}`);
  if (!selectEl) return;
  const nextDept = selectEl.value;
  const cached = adminComplaintCache.get(id) || {};
  const prevDept = cached.department || inferDepartment(cached);

  const reasonInput = document.getElementById(`transferReason_${id}`);
  const reason = reasonInput ? reasonInput.value.trim() : (prompt(t("own.transferPrompt", { dept: tValue("dept", nextDept) })) || "").trim();
  if (!reason) {
    alert(t("own.transferRequired"));
    return;
  }
  const trimmed = reason;

  try {
    const staff = await getCurrentStaffInfo();
    const nowTs = Timestamp.now();

    // Note: createdAt is intentionally NEVER touched so SLA clock keeps running
    await updateDoc(doc(db, "Complaints", id), {
      department: nextDept,
      ownerName: "Unassigned",
      history: arrayUnion({
        action: "TRANSFER",
        status: cached.status || "Reported",
        from: prevDept,
        to: nextDept,
        by: staff.name,
        role: staff.role,
        reason: trimmed,
        at: nowTs
      })
    });

    await appendFirestoreAuditEntry(
      db,
      id,
      {
        ticketId: cached.complaintId || id,
        eventType: "TRANSFER",
        status: cached.status || "Reported",
        actor: staff.name,
        role: staff.role,
        details: `Transferred ${prevDept} -> ${nextDept}. Reason: ${trimmed}`
      },
      FIRESTORE_AUDIT_FNS
    );
  } catch (err) {
    console.error("Error transferring complaint:", err);
  }
};

// ---------- UPDATE ISSUE STATUS (Resolved removed; system-only via 3 locks) ----------
window.updateStatus = async (id, status) => {
  if (status === "Resolved" || status === "VERIFIED_CLOSED") {
    alert(t("lock.forceCloseRequired"));
    return;
  }
  try {
    const staff = await getCurrentStaffInfo();
    const cached = adminComplaintCache.get(id);
    const historyEntry = {
      status: status,
      by: staff.name,
      role: staff.role,
      at: Timestamp.now()
    };

    await updateDoc(doc(db, "Complaints", id), {
      status: status,
      history: arrayUnion(historyEntry)
    });

    await appendFirestoreAuditEntry(
      db,
      id,
      {
        ticketId: (cached && cached.complaintId) || id,
        eventType: "STATUS_CHANGE",
        status: status,
        actor: staff.name,
        role: staff.role,
        details: `Status updated to ${status}.`
      },
      FIRESTORE_AUDIT_FNS
    );

    console.log("Status updated:", id, status);
  } catch (error) {
    console.error("Error updating status:", error);
  }
};

// ---------- ADMIN FORCE CLOSE (MANDATORY REASON, LOGGED AS ADMIN_OVERRIDE) ----------
window.forceCloseComplaint = async (id) => {
  const staff = await getCurrentStaffInfo();
  if (staff.role !== "admin") return;

  const reason = prompt(t("lock.forceClosePrompt"));
  if (reason === null) return;
  const trimmed = reason.trim();
  if (!trimmed) {
    alert(t("lock.forceCloseRequired"));
    return;
  }

  try {
    const cached = adminComplaintCache.get(id) || {};
    const nowTs = Timestamp.now();
    const closure = {
      ...(cached.closure || {}),
      derivedStatus: "ADMIN_OVERRIDE",
      overrideReason: trimmed,
      overrideBy: staff.name
    };

    await updateDoc(doc(db, "Complaints", id), {
      status: "Resolved",
      adminOverride: true,
      overrideReason: trimmed,
      closedBy: staff.name,
      closedAt: nowTs,
      closure,
      history: arrayUnion({
        status: "ADMIN_OVERRIDE",
        by: staff.name,
        role: "admin",
        reason: trimmed,
        at: nowTs
      })
    });

    await appendFirestoreAuditEntry(
      db,
      id,
      {
        ticketId: cached.complaintId || id,
        eventType: "ADMIN_OVERRIDE",
        status: "Resolved",
        actor: staff.name,
        role: "admin",
        details: `Force-closed by admin. Reason: ${trimmed}`
      },
      FIRESTORE_AUDIT_FNS
    );
  } catch (error) {
    console.error("Error force closing complaint:", error);
  }
};

// ---------- LOCK 1: MARK AS FIXED MODAL ----------
let markFixedGps = null;

async function captureModalGps() {
  const gpsStatus = document.getElementById("markFixedGpsStatus");
  markFixedGps = null;
  if (gpsStatus) {
    gpsStatus.textContent = t("lock.gpsCapturing");
    gpsStatus.style.color = "#334155";
  }
  try {
    markFixedGps = await getBrowserLocation();
    if (gpsStatus) {
      gpsStatus.textContent = t("lock.gpsReady", { accuracy: markFixedGps.accuracyMeters });
      gpsStatus.style.color = "#15803d";
    }
  } catch {
    if (gpsStatus) {
      gpsStatus.textContent = t("lock.gpsError");
      gpsStatus.style.color = "#dc2626";
    }
  }
}

window.openMarkFixedModal = (id) => {
  const modal = document.getElementById("markFixedModal");
  const meta = document.getElementById("markFixedComplaintMeta");
  const docInput = document.getElementById("markFixedDocId");
  const errorsEl = document.getElementById("markFixedErrors");
  const formEl = document.getElementById("markFixedForm");
  if (!modal || !docInput || !formEl) return;

  const item = adminComplaintCache.get(id);
  formEl.reset();
  docInput.value = id;
  if (errorsEl) errorsEl.innerHTML = "";
  if (meta && item) {
    meta.textContent = `${item.complaintId || id} • ${tValue("issue", item.issueType)} • ${tValue("ward", item.ward)}`;
  }

  modal.hidden = false;
  modal.style.display = "flex";
  captureModalGps();
};

function closeMarkFixedModal() {
  const modal = document.getElementById("markFixedModal");
  if (!modal) return;
  modal.hidden = true;
  modal.style.display = "none";
}

const markFixedCancel = document.getElementById("markFixedCancel");
if (markFixedCancel) markFixedCancel.addEventListener("click", closeMarkFixedModal);

const markFixedRetryGps = document.getElementById("markFixedRetryGps");
if (markFixedRetryGps) markFixedRetryGps.addEventListener("click", captureModalGps);

const markFixedForm = document.getElementById("markFixedForm");
if (markFixedForm) {
  markFixedForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const docId = document.getElementById("markFixedDocId")?.value;
    const remark = document.getElementById("closureRemarkInput")?.value.trim() || "";
    const photoInput = document.getElementById("afterPhotoInput");
    const errorsEl = document.getElementById("markFixedErrors");
    const submitBtn = document.getElementById("markFixedSubmit");

    if (errorsEl) errorsEl.innerHTML = "";
    const errors = [];
    if (remark.length < 15) errors.push(t("lock.remarkError"));
    if (!photoInput || !photoInput.files || !photoInput.files[0]) errors.push(t("lock.photoError"));
    if (!markFixedGps) errors.push(t("lock.gpsError"));

    if (errors.length > 0) {
      if (errorsEl) errorsEl.innerHTML = errors.map((m) => `<div>• ${escapeHtml(m)}</div>`).join("");
      return;
    }

    submitBtn.disabled = true;
    try {
      const item = adminComplaintCache.get(docId) || {};
      const photoFile = photoInput.files[0];
      const afterImage = await compressImageToBase64(photoFile, 800, 145 * 1024);
      const afterHashRes = await computePerceptualHash(photoFile);
      const afterHash = afterHashRes.hash;

      let beforeHash = item.beforeHash || (item.closure && item.closure.evidence && item.closure.evidence.beforeHash) || "";
      if (!beforeHash && item.imageUrl) {
        try {
          const bRes = await computePerceptualHash(item.imageUrl);
          beforeHash = bRes.hash;
        } catch {
          beforeHash = "";
        }
      }

      const nowMs = Date.now();
      const capturedAtMs = Date.parse(markFixedGps.capturedAt) || nowMs;
      const effectiveBeforeHash = beforeHash || `no-before-photo-${docId}`;
      const evidenceState = {
        hasLivePhoto: true,
        capturedAtMs,
        reportLocation: item.location || null,
        afterLocation: { lat: markFixedGps.lat, lng: markFixedGps.lng },
        gpsDistanceMeters: item.location ? undefined : 0,
        beforeHash: effectiveBeforeHash,
        afterHash
      };

      const existingClosure = item.closure || {};
      const lockEval = evaluateThreeLocks({
        evidence: evidenceState,
        citizen: existingClosure.citizen || {},
        community: existingClosure.community || { confirmVotes: 0, disputeVotes: 0, requiredVotes: 2 },
        lock1PassedAtMs: nowMs
      }, nowMs);

      if (!lockEval.lock1.passed) {
        if (errorsEl) {
          errorsEl.innerHTML = `<div><strong>${escapeHtml(t("lock.failedPrefix"))}</strong></div>` +
            lockEval.lock1.reasons.map((r) => `<div>• ${escapeHtml(r)}</div>`).join("");
        }
        return;
      }

      const staff = await getCurrentStaffInfo();
      const nowTs = Timestamp.now();
      const updatedClosure = {
        evidence: {
          status: "PASSED",
          verified: true,
          freshAtSubmission: true,
          hasLivePhoto: true,
          capturedAtMs,
          gpsDistanceMeters: lockEval.lock1.gpsDistanceMeters,
          beforeHash: effectiveBeforeHash,
          noBeforePhoto: !beforeHash,
          afterHash,
          hashFlag: lockEval.lock1.hashCheck.flag
        },
        citizen: existingClosure.citizen || {},
        community: existingClosure.community || { confirmVotes: 0, disputeVotes: 0, requiredVotes: 2 },
        lock1PassedAtMs: nowMs,
        derivedStatus: lockEval.derivedStatus
      };

      await updateDoc(doc(db, "Complaints", docId), {
        afterImage,
        afterHash,
        afterLocation: markFixedGps,
        closureRemark: remark,
        closedBy: staff.name,
        status: "Resolution Submitted",
        closure: updatedClosure,
        history: arrayUnion({
          status: "Resolution Submitted",
          by: staff.name,
          role: staff.role,
          remark,
          at: nowTs
        })
      });

      await appendFirestoreAuditEntry(
        db,
        docId,
        {
          ticketId: item.complaintId || docId,
          eventType: "LOCK_1_EVIDENCE",
          status: "Resolution Submitted",
          actor: staff.name,
          role: staff.role,
          details: `Lock 1 verified (GPS ${lockEval.lock1.gpsDistanceMeters}m, distinct photo). Remark: ${remark}`
        },
        FIRESTORE_AUDIT_FNS
      );

      closeMarkFixedModal();
      alert(t("lock.passedMsg"));
    } catch (err) {
      console.error("Error submitting Lock 1 evidence:", err);
      if (errorsEl) errorsEl.textContent = t("report.error");
    } finally {
      submitBtn.disabled = false;
    }
  });
}


let lastSnapshot = null;

window.addEventListener("languagechange", () => {
  if (lastSnapshot) {
    loadAdmin(lastSnapshot);
    loadIssues(lastSnapshot);
    wardDashboard(lastSnapshot);
  }
  if (lastConfirmationState && message) {
    showComplaintConfirmation(
      lastConfirmationState.titleKey,
      lastConfirmationState.titleParams,
      lastConfirmationState.complaintId
    );
  } else if (lastReportMsgState && message) {
    message.innerText = t(lastReportMsgState.key, lastReportMsgState.params);
    message.style.color = lastReportMsgState.color;
  }
});

window.addEventListener("democlockchange", () => {
  if (lastSnapshot) {
    loadAdmin(lastSnapshot);
    loadIssues(lastSnapshot);
    wardDashboard(lastSnapshot);
  }
});

if (
  document.getElementById("issuesGrid") ||
  document.getElementById("adminTableBody") ||
  document.getElementById("wardDashboard")
) {
  onSnapshot(
    collection(db, "Complaints"),
    (snap) => {
      lastSnapshot = snap;
      loadAdmin(snap);
      loadIssues(snap);
      wardDashboard(snap);
    },
    (error) => {
      console.error("Error listening to Complaints updates:", error);
    }
  );
}
