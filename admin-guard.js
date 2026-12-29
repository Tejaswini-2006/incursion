import { auth, db } from "./firebase.js";
import { t, tValue } from "./i18n.js";
import {
  onAuthStateChanged,
  signOut
} from "https://www.gstatic.com/firebasejs/10.7.1/firebase-auth.js";
import {
  addDoc,
  collection,
  doc,
  getDoc,
  onSnapshot,
  query,
  Timestamp,
  updateDoc,
  where
} from "https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js";

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

let lastPendingSnap = null;
let lastSampleMsgState = null;

function renderPendingOfficers(snap) {
  lastPendingSnap = snap;
  const section = document.getElementById("officerApprovalsSection");
  const body = document.getElementById("officerApprovalsBody");
  if (!section || !body) return;

  section.hidden = false;

  const pendingOfficers = snap.docs.filter((d) => d.data().role === "officer");
  const badge = document.getElementById("pendingOfficersBadge");
  if (badge) {
    if (pendingOfficers.length > 0) {
      const badgeKey = pendingOfficers.length === 1
        ? "admin.pendingBadgeOne"
        : "admin.pendingBadgeMany";
      badge.textContent = t(badgeKey, { count: pendingOfficers.length });
      badge.hidden = false;
      badge.style.display = "inline-block";
    } else {
      badge.textContent = "";
      badge.hidden = true;
      badge.style.display = "none";
    }
  }

  if (pendingOfficers.length === 0) {
    body.innerHTML = `<tr><td colspan="7">${escapeHtml(t("admin.noPendingOfficers"))}</td></tr>`;
    return;
  }

  body.innerHTML = pendingOfficers
    .map((d) => {
      const u = d.data();
      const uid = escapeHtml(d.id);
      return `
        <tr>
          <td>${escapeHtml(u.name)}</td>
          <td>${escapeHtml(u.email)}</td>
          <td>${escapeHtml(tValue("dept", u.department))}</td>
          <td>${escapeHtml(tValue("ward", u.ward))}</td>
          <td>${escapeHtml(u.employeeId)}</td>
          <td>${escapeHtml(u.phone)}</td>
          <td>
            <button type="button" class="btn btn-primary" data-action="approved" data-uid="${uid}" style="padding:6px 12px;">${escapeHtml(t("admin.approve"))}</button>
            <button type="button" class="btn" data-action="rejected" data-uid="${uid}" style="background:#dc2626; color:#fff; padding:6px 12px; margin-left:0.4rem;">${escapeHtml(t("admin.reject"))}</button>
          </td>
        </tr>
      `;
    })
    .join("");
}

const pendingBadgeEl = document.getElementById("pendingOfficersBadge");
if (pendingBadgeEl) {
  pendingBadgeEl.addEventListener("click", (e) => {
    e.preventDefault();
    const section = document.getElementById("officerApprovalsSection");
    if (section) {
      section.scrollIntoView({ behavior: "smooth" });
    }
  });
}

const approvalsBody = document.getElementById("officerApprovalsBody");
if (approvalsBody) {
  approvalsBody.addEventListener("click", async (e) => {
    const btn = e.target.closest("button[data-action][data-uid]");
    if (!btn) return;

    const uid = btn.dataset.uid;
    const status = btn.dataset.action;
    try {
      await updateDoc(doc(db, "users", uid), { status });
    } catch (err) {
      console.error("Error updating officer status:", err);
    }
  });
}

const SAMPLE_COMPLAINTS = [
  { issueType: "Pothole", ward: "Ward A", status: "Reported", reports: 1, daysAgo: 2, description: "[DEMO] Large pothole near main bus stop causing slow traffic." },
  { issueType: "Open Manhole", ward: "Ward A", status: "Acknowledged", reports: 6, daysAgo: 5, description: "[DEMO] Uncovered manhole beside pedestrian crossing." },
  { issueType: "Garbage Overflow", ward: "Ward B", status: "In Progress", reports: 4, daysAgo: 9, description: "[DEMO] Community bins overflowing near market lane." },
  { issueType: "Broken Streetlight", ward: "Ward C", status: "Resolved", reports: 2, daysAgo: 35, description: "[DEMO] Streetlight pole out near park entrance." },
  { issueType: "Water Leakage", ward: "Ward B", status: "Resolution Submitted", reports: 5, daysAgo: 12, description: "[DEMO] Continuous pipe leakage along cross road." },
  { issueType: "Pothole", ward: "Ward C", status: "In Progress", reports: 3, daysAgo: 18, description: "[DEMO] Deep crater forming after rain near school gate." },
  { issueType: "Garbage Overflow", ward: "Ward A", status: "Reported", reports: 1, daysAgo: 1, description: "[DEMO] Waste pile uncollected outside residential block." },
  { issueType: "Broken Streetlight", ward: "Ward B", status: "Resolved", reports: 3, daysAgo: 40, description: "[DEMO] Two dark lamps on colony loop road." },
  { issueType: "Water Leakage", ward: "Ward A", status: "Acknowledged", reports: 4, daysAgo: 7, description: "[DEMO] Valve dripping heavily near water tank corner." },
  { issueType: "Open Manhole", ward: "Ward C", status: "In Progress", reports: 8, daysAgo: 14, description: "[DEMO] Cracked manhole cover posing hazard at night." },
  { issueType: "Pothole", ward: "Ward B", status: "Resolution Submitted", reports: 2, daysAgo: 22, description: "[DEMO] Uneven road patch breaking apart near junction." },
  { issueType: "Garbage Overflow", ward: "Ward C", status: "Acknowledged", reports: 3, daysAgo: 11, description: "[DEMO] Overflowing dumpster blocking sidewalk." },
  { issueType: "Broken Streetlight", ward: "Ward A", status: "Resolved", reports: 1, daysAgo: 28, description: "[DEMO] Flickering streetlight repaired near library." },
  { issueType: "Water Leakage", ward: "Ward C", status: "Reported", reports: 2, daysAgo: 3, description: "[DEMO] Roadside pipeline seepage flooding gutter." },
  { issueType: "Open Manhole", ward: "Ward B", status: "Resolved", reports: 5, daysAgo: 31, description: "[DEMO] Missing drain slab replaced by maintenance team." }
];

function buildSampleHistory(item, createdMs, staffName) {
  const statusOrder = ["Reported", "Acknowledged", "In Progress", "Resolution Submitted", "Resolved"];
  const targetIdx = statusOrder.indexOf(item.status);
  const nowMs = Date.now();
  const totalSpan = Math.max(nowMs - createdMs, 3600000);
  const entries = [];

  for (let idx = 0; idx <= targetIdx; idx++) {
    const stepMs = idx === 0
      ? createdMs
      : Math.min(nowMs, createdMs + Math.round((totalSpan * idx) / (targetIdx + 1)));
    entries.push({
      status: statusOrder[idx],
      by: idx === 0 ? "Citizen Report (Demo)" : staffName,
      role: idx === 0 ? "citizen" : "admin",
      at: Timestamp.fromMillis(stepMs)
    });
  }
  return entries;
}

function setupSampleDataButton(staffName) {
  const btn = document.getElementById("addSampleDataBtn");
  const msg = document.getElementById("sampleDataMsg");
  if (!btn) return;

  btn.hidden = false;
  if (btn.dataset.bound === "true") return;
  btn.dataset.bound = "true";

  btn.addEventListener("click", async () => {
    btn.disabled = true;
    if (msg) {
      lastSampleMsgState = { key: "admin.addingSample", params: null, color: "#475569" };
      msg.textContent = t("admin.addingSample");
      msg.style.color = "#475569";
    }

    try {
      const year = new Date().getFullYear();
      let added = 0;

      for (let idx = 0; idx < SAMPLE_COMPLAINTS.length; idx++) {
        const item = SAMPLE_COMPLAINTS[idx];
        const wardLetter = item.ward.trim().slice(-1).toUpperCase();
        const randomDigits = String(Math.floor(10000 + Math.random() * 90000));
        const complaintId = `CW-${wardLetter}-${year}-${randomDigits}`;
        const createdMs = Date.now() - item.daysAgo * 86400000;

        await addDoc(collection(db, "Complaints"), {
          complaintId,
          issueType: item.issueType,
          ward: item.ward,
          description: item.description,
          imageUrl: "",
          status: item.status,
          reports: item.reports,
          createdAt: Timestamp.fromMillis(createdMs),
          history: buildSampleHistory(item, createdMs, staffName)
        });
        added++;
      }

      if (msg) {
        lastSampleMsgState = { key: "admin.addedSample", params: { count: added }, color: "green" };
        msg.textContent = t("admin.addedSample", { count: added });
        msg.style.color = "green";
      }
    } catch (err) {
      console.error("Error adding sample data:", err);
      if (msg) {
        lastSampleMsgState = { key: "admin.errorSample", params: null, color: "red" };
        msg.textContent = t("admin.errorSample");
        msg.style.color = "red";
      }
    } finally {
      btn.disabled = false;
    }
  });
}

function updateStaffInfoDisplay() {
  const staffInfo = document.getElementById("staffInfo");
  if (!staffInfo || !window.currentStaff) return;
  const roleLabel = tValue("role", window.currentStaff.role);
  staffInfo.textContent = `${window.currentStaff.name} (${roleLabel})`;
}

window.addEventListener("languagechange", () => {
  updateStaffInfoDisplay();
  if (lastPendingSnap) renderPendingOfficers(lastPendingSnap);
  const msg = document.getElementById("sampleDataMsg");
  if (msg && lastSampleMsgState) {
    msg.textContent = t(lastSampleMsgState.key, lastSampleMsgState.params);
    msg.style.color = lastSampleMsgState.color;
  }
});

let stopApprovalsListener = null;

onAuthStateChanged(auth, async (user) => {
  if (!user) {
    window.location.href = "admin-login.html";
    return;
  }

  try {
    const profileSnap = await getDoc(doc(db, "users", user.uid));

    if (!profileSnap.exists()) {
      await signOut(auth);
      window.location.href = "admin-login.html?reason=no-profile";
      return;
    }

    const profile = profileSnap.data();
    const isAllowed =
      profile.role === "admin" ||
      (profile.role === "officer" && profile.status === "approved");

    if (!isAllowed) {
      await signOut(auth);
      if (profile.role === "officer" && profile.status === "pending") {
        window.location.href = "admin-login.html?reason=pending";
      } else if (profile.role === "officer" && profile.status === "rejected") {
        window.location.href = "admin-login.html?reason=rejected";
      } else {
        window.location.href = "admin-login.html?reason=no-profile";
      }
      return;
    }

    const staffName = profile.name || user.email || "Staff";
    window.currentStaff = {
      uid: user.uid,
      name: staffName,
      role: profile.role,
      status: profile.status
    };

    updateStaffInfoDisplay();

    if (profile.role === "admin") {
      setupSampleDataButton(staffName);
      if (stopApprovalsListener) stopApprovalsListener();
      const pendingQuery = query(
        collection(db, "users"),
        where("status", "==", "pending")
      );
      stopApprovalsListener = onSnapshot(
        pendingQuery,
        (snap) => renderPendingOfficers(snap),
        (err) => console.error("Error loading officer approvals:", err)
      );
    }
  } catch (err) {
    console.error("Error verifying staff access:", err);
    await signOut(auth);
    window.location.href = "admin-login.html";
  }
});
