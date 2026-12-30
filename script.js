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

/* ---------- ADMIN PANEL ---------- */
const adminComplaintCache = new Map();

async function loadAdmin(existingSnap) {
  const body = document.getElementById("adminTableBody");
  if (!body) return;

  const snap = existingSnap || await getDocs(collection(db, "Complaints"));
  body.innerHTML = "";
  adminComplaintCache.clear();
  const isAdminUser = Boolean(window.currentStaff && window.currentStaff.role === "admin");

  snap.forEach(d => {
    const i = d.data();
    adminComplaintCache.set(d.id, { id: d.id, ...i });
    const dateText = formatDate(i.createdAt);
    const statusClass = escapeHtml(String(i.status ?? "").toLowerCase().replace(/\s+/g, ""));
    const priority = getPriority(i);
    const safeId = escapeHtml(d.id);
    const isResolved = i.status === "Resolved" || i.status === "VERIFIED_CLOSED";

    const ownerDept = i.department || inferDepartment(i);
    const ownerLevel = i.ownerLevel || "L1";
    const ownerName = i.ownerName || t("own.unassigned");
    const departments = [
      "Roads & Infrastructure",
      "Sanitation",
      "Electrical / Streetlights",
      "Water Supply",
      "Drainage & Sewerage",
      "General"
    ];

    body.innerHTML += `
      <tr>
        <td>
          ${i.imageUrl 
            ? `<img src="${escapeHtml(i.imageUrl)}" class="thumb-img">` 
            : `<span>${escapeHtml(t("issues.noImage"))}</span>`}
        </td>
        <td>${escapeHtml(i.complaintId || "-")}</td>
        <td>
          <div>${escapeHtml(tValue("issue", i.issueType))}</div>
          <div style="font-size:0.74rem; color:#64748b; margin-top:2px;">
            ${escapeHtml(tValue("dept", ownerDept))} &bull; <strong>${escapeHtml(ownerLevel)}</strong> (${escapeHtml(ownerName)})
          </div>
        </td>
        <td>${escapeHtml(tValue("ward", i.ward))}</td>
        <td>${escapeHtml(dateText)}</td>
        <td>${!isResolved ? renderPriority(priority, false) : "-"}</td>
        <td>
          <span class="badge status-${statusClass}">
            ${escapeHtml(tValue("status", i.status))}
          </span>
        </td>
        <td>
          <div style="display:flex; flex-direction:column; gap:0.35rem; min-width:165px;">
            <select onchange="updateStatus('${safeId}', this.value)" ${isResolved ? "disabled" : ""}>
              <option value="Reported" ${i.status==="Reported"?"selected":""}>${escapeHtml(tValue("status", "Reported"))}</option>
              <option value="Acknowledged" ${i.status==="Acknowledged"?"selected":""}>${escapeHtml(tValue("status", "Acknowledged"))}</option>
              <option value="In Progress" ${i.status==="In Progress"?"selected":""}>${escapeHtml(tValue("status", "In Progress"))}</option>
              <option value="Resolution Submitted" ${i.status==="Resolution Submitted"?"selected":""}>${escapeHtml(tValue("status", "Resolution Submitted"))}</option>
              <option value="Reopened" ${i.status==="Reopened"?"selected":""}>${escapeHtml(tValue("status", "Reopened"))}</option>
            </select>
            ${!isResolved ? `<button type="button" class="btn btn-secondary" style="color:var(--navy); border:1px solid #cbd5e1; padding:4px 8px; font-size:0.74rem;" onclick="assignToMe('${safeId}')">${escapeHtml(t("own.assignToMe"))}</button>` : ""}
            ${!isResolved ? `
              <div style="display:flex; gap:4px;">
                <select id="transferDept_${safeId}" style="font-size:0.72rem; padding:3px; flex:1;">
                  ${departments.map((dept) => `<option value="${escapeHtml(dept)}" ${dept===ownerDept?"selected":""}>${escapeHtml(tValue("dept", dept))}</option>`).join("")}
                </select>
                <button type="button" class="btn btn-secondary" style="color:var(--navy); border:1px solid #cbd5e1; padding:3px 6px; font-size:0.72rem;" onclick="transferComplaint('${safeId}')">${escapeHtml(t("own.transferBtn"))}</button>
              </div>
            ` : ""}
            ${!isResolved ? `<button type="button" class="btn btn-primary" style="padding:4px 8px; font-size:0.75rem;" onclick="openMarkFixedModal('${safeId}')">${escapeHtml(t("lock.markFixedBtn"))}</button>` : ""}
            ${!isResolved && isAdminUser ? `<button type="button" class="btn" style="padding:4px 8px; font-size:0.75rem; background:#7f1d1d; color:#fff;" onclick="forceCloseComplaint('${safeId}')">${escapeHtml(t("lock.forceCloseBtn"))}</button>` : ""}
          </div>
        </td>
      </tr>
    `;
  });
}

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

    if (i.status === "Resolved") {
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

  const reason = prompt(t("own.transferPrompt", { dept: tValue("dept", nextDept) }));
  if (reason === null) return;
  const trimmed = reason.trim();
  if (!trimmed) {
    alert(t("own.transferRequired"));
    return;
  }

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
          hasLivePhoto: true,
          capturedAtMs,
          gpsDistanceMeters: lockEval.lock1.gpsDistanceMeters,
          beforeHash,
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
