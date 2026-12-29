import { db, auth } from "./firebase.js";
import { t, tValue, formatDate } from "./i18n.js";
import {
  collection,
  addDoc,
  getDoc,
  getDocs,
  updateDoc,
  doc,
  query,
  where,
  Timestamp,
  increment,
  arrayUnion,
  onSnapshot
} from "https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js";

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
    ? Math.max(0, Math.floor((Date.now() - complaint.createdAt.toMillis()) / 86400000))
    : 0;

  const score = severity * 10 + Math.min(reports, 10) * 5 + Math.min(daysPending, 30) * 2;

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
      if (imageFileInput && imageFileInput.files && imageFileInput.files[0]) {
        imageUrl = await compressImageToBase64(imageFileInput.files[0]);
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

        // ✅ New issue → create document
        await addDoc(collection(db, "Complaints"), {
          complaintId,
          issueType,
          ward,
          description,
          imageUrl,
          status: "Reported",
          reports: 1,
          createdAt: Timestamp.now()
        });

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
async function loadAdmin(existingSnap) {
  const body = document.getElementById("adminTableBody");
  if (!body) return;

  const snap = existingSnap || await getDocs(collection(db, "Complaints"));
  body.innerHTML = "";

  snap.forEach(d => {
    const i = d.data();
    const dateText = formatDate(i.createdAt);
    const statusClass = escapeHtml(String(i.status ?? "").toLowerCase().replace(/\s+/g, ""));
    const priority = getPriority(i);

    body.innerHTML += `
      <tr>
        <td>
          ${i.imageUrl 
            ? `<img src="${escapeHtml(i.imageUrl)}" class="thumb-img">` 
            : `<span>${escapeHtml(t("issues.noImage"))}</span>`}
        </td>
        <td>${escapeHtml(i.complaintId || "-")}</td>
        <td>${escapeHtml(tValue("issue", i.issueType))}</td>
        <td>${escapeHtml(tValue("ward", i.ward))}</td>
        <td>${escapeHtml(dateText)}</td>
        <td>${i.status !== "Resolved" ? renderPriority(priority, false) : "-"}</td>
        <td>
          <span class="badge status-${statusClass}">
            ${escapeHtml(tValue("status", i.status))}
          </span>
        </td>
        <td>
          <select onchange="updateStatus('${escapeHtml(d.id)}', this.value)">
            <option value="Reported" ${i.status==="Reported"?"selected":""}>${escapeHtml(tValue("status", "Reported"))}</option>
            <option value="Acknowledged" ${i.status==="Acknowledged"?"selected":""}>${escapeHtml(tValue("status", "Acknowledged"))}</option>
            <option value="In Progress" ${i.status==="In Progress"?"selected":""}>${escapeHtml(tValue("status", "In Progress"))}</option>
            <option value="Resolution Submitted" ${i.status==="Resolution Submitted"?"selected":""}>${escapeHtml(tValue("status", "Resolution Submitted"))}</option>
            <option value="Resolved" ${i.status==="Resolved"?"selected":""}>${escapeHtml(tValue("status", "Resolved"))}</option>
          </select>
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


// ---------- UPDATE ISSUE STATUS ----------
window.updateStatus = async (id, status) => {
  try {
    let staff = window.currentStaff;
    if (!staff && auth.currentUser) {
      const profileSnap = await getDoc(doc(db, "users", auth.currentUser.uid));
      if (profileSnap.exists()) {
        const profile = profileSnap.data();
        staff = {
          name: profile.name || auth.currentUser.email || "Staff",
          role: profile.role || "officer"
        };
        window.currentStaff = staff;
      }
    }

    const historyEntry = {
      status: status,
      by: (staff && staff.name) || "Staff",
      role: (staff && staff.role) || "officer",
      at: Timestamp.now()
    };

    await updateDoc(doc(db, "Complaints", id), {
      status: status,
      history: arrayUnion(historyEntry)
    });

    console.log("Status updated:", id, status);
    // Views refresh automatically via onSnapshot below
  } catch (error) {
    console.error("Error updating status:", error);
  }
};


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
