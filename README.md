# CivicWatch — Close-the-Loop Civic Issue Accountability Platform

> **INCURSION 2027 — Track 04 (GW-3: Close the Loop)**
>
> A multi-page HTML/CSS/Vanilla JS web application backed by **Firebase Authentication** and **Cloud Firestore** enabling citizens to lodge, track, and verify civic infrastructure complaints through a **3-lock closure engine**, **dynamic L1/L2/L3 SLA escalation**, **30-day fix warranty**, **tamper-evident SHA-256 audit log**, **explainable pattern analysis**, **seeded evaluation benchmarks**, **EN / मराठी / हिंदी** localization, and **one-click RTI draft generation**.

- **Live Hosting:** https://failfirst.web.app
- **Repository:** https://github.com/Tejaswini-2006/incursion

---

## 1. Pages

| Page | Access | Purpose |
|---|---|---|
| `index.html` | Public | Landing page & ward resolution performance overview (`wardDashboard`) |
| `report.html` | Public (Anon Auth) | Citizen complaint submission with optional photo compression (`<150 KB` JPEG), GPS pin, `complaintId` generation, duplicate grouping, and `reporterUid` capture |
| `issues.html` | Public | Priority-sorted public feed (`issuesGrid`), PII-masked descriptions, Trust Score summary, and link to `transparency.html` |
| `track.html` | Public (Anon Auth) | Complaint tracker (`?id=`), hand-off timeline (`held by X for N days`), real Firestore 3-lock verification (reporter-only Lock 2 + 50 m Lock 3 community votes), SHA-256 audit verification + in-memory tamper test, and EN/मराठी RTI draft export |
| `transparency.html` | Public | Aggregated department and pseudonymized officer (`OFF-xxx`) metrics — no personal data |
| `about-data.html` | Public | Synthetic data methodology, assumptions, limitations, and anti-manipulation controls |
| `admin-login.html` | Public | Staff Login & Officer Registration (`role: "officer"`, `status: "pending"`), plus Forgot Password |
| `admin.html` | Approved Staff | Complaints table, `Assign to me`, `Transfer to department`, `Mark as Fixed` Lock 1 modal, Admin-only `Force Close` (`ADMIN_OVERRIDE`), and Admin-only `Officer Approvals` |
| `governance.html` | Approved Staff | Hash-routed tabs (`#overview`, `#closure-reviews`, `#patterns`, `#evaluation`, `#notices`, `#audit-log`, `#privacy-check`) plus Admin-only `Demo time` clock (`+3d`, `+7d`, `+15d`, `Reset`) |

---

## 2. Quick Demo Flow (Judges)

1. **Lodge or open a complaint:** Submit a synthetic complaint on `report.html` (or open an existing seeded `complaintId` on `track.html`).
2. **Submit Lock 1 evidence (staff):** Sign in as approved staff on `admin.html`, assign or transfer the ticket if needed, and submit proof via **Mark as Fixed** (remark, photo, GPS, and perceptual hash check).
3. **Complete Lock 2 & Lock 3 (citizen + community):** Confirm Lock 2 as the reporter on `track.html`, then submit Lock 3 community votes within 50 m. Unconfirmed Lock 2 tickets fall back to Lock 3 after **72 h**. Remote judges testing the 50 m geofence can either spoof coordinates in browser **DevTools → Sensors** or enable the **Demo Mode: Simulate being within 50m of complaint** checkbox inside Lock 3.
4. **Inspect accountability outputs:** Review Trust Scores, SLA escalations, SHA-256 audit chain verification (plus the in-memory tamper test), and EN/मराठी RTI draft export on `governance.html` and `transparency.html`.

---

## 3. Core Features

- **3-Lock Closure Engine (`closure-engine.js`):**
  - **Lock 1 (Evidence):** Staff submits via the **Mark as Fixed** modal on `admin.html` — mandatory remark (≥ 15 chars), fresh camera/file photo (≤ 24 h, compressed `<150 KB`), GPS within 50 m, and client-side 64-bit perceptual dHash check against the before-photo.
  - **Lock 2 (Citizen):** Only the matching anonymous `reporterUid` sees **Confirm Fixed** / **Not Fixed (reason required)**. Rejections reopen the complaint (`Reopened`, `+25` priority boost). Includes 72 h fallback routing to Lock 3.
  - **Lock 3 (Community):** Citizens within 50 m (browser GPS) vote once per `uid` in `Complaints/{id}/votes/{uid}`. `Resolved` is set by the system only when all 3 locks pass.
  - **Admin Override:** Admins may force-close with a mandatory reason logged as `ADMIN_OVERRIDE` — excluded from verified closures and flagged as suspicious in Trust Score & Patterns.
- **Dynamic Priority (`script.js`):** Computed on the fly via `getPriority(complaint)`:
  ```text
  score = severity × 10 + min(reports, 10) × 5 + min(daysPending, 30) × 2 + priorityBoost
  ```
  Severity weights: `Open Manhole: 10`, `Water Leakage: 7`, `Pothole: 6`, `Garbage Overflow: 4`, `Broken Streetlight: 3` (default `3`). Levels: `Critical` (≥ 100), `High` (70–99), `Medium` (40–69), `Low` (< 40). Hidden for `Resolved` complaints.
- **Ownership & Persisted SLA Escalation (`sla-warranty.js`):**
  - SLA tiers: Critical `24 h`, Medium `72 h`, Routine `7 d`.
  - Transfers never reset `createdAt`.
  - Idempotent `runEscalationSweep()` runs on staff load (`admin.html`, `governance.html`) and every 60 s, escalating **L1 / L2 / L3** once per level, appending `history` + `audit`, and generating immutable EN/MR/HI notices in `notices`.
- **30-Day Fix Warranty (`sla-warranty.js`):** Tracks a 30-day watch window after closure; repeat issues within 50 m trigger `REOPENED_WARRANTY` with priority boost and reliability penalty.
- **Tamper-Evident Audit Log (`audit-log.js`):** Append-only SHA-256 hash chain stored in `Complaints/{id}/audit`. Verify runs against live Firestore; Tamper Test runs strictly on an in-memory copy.
- **Trust Score (`trust-score.js`):** `40%` verified closure + `30%` SLA compliance + `20%` fix durability + `10%` citizen rating.
- **Patterns & Human Review Queue (`patterns.js`):** Per-department and per-officer (`OFF-xxx` pseudonym) tables with formulas under each column, 5 explainable suspicious-closure rules, `"For human review"` flags, and review decisions stored in `reviews`.
- **Fixed-Seed Evaluation (`evaluation.js`):** Runs real SLA and closure-validation code over 300 seeded cases (`mulberry32`, seed `20270401`) displaying escalation accuracy + confusion matrix, closure precision/recall/F1 vs. 2 baselines, JSON export, and limitations.
- **Multi-Language Support (`i18n.js`):** Full live **English (`en`) / Marathi (`mr`) / Hindi (`hi`)** switching with `Noto Sans Devanagari` fallback; stored Firestore values remain strictly in English.
- **One-Click RTI Drafts (`rti-export.js`):** Copy or download structured **English** or **Marathi** RTI drafts referencing ticket ID, ward, SLA breach, warranty status, and audit head hash (PII redacted).

---

## 4. Firestore Collections

| Collection / Path | Purpose |
|---|---|
| `Complaints/{id}` | Main complaint record (`complaintId`, `issueType`, `ward`, `department`, `ownerLevel`, `ownerName`, `description`, `imageUrl`, `beforeHash`, `afterImage`, `afterHash`, `afterLocation`, `closureRemark`, `closedBy`, `reporterUid`, `status`, `reports`, `priorityBoost`, `escalationLevel`, `escalatedLevels`, `closure`, `history`, `createdAt`, `closedAt`, `adminOverride`) |
| `Complaints/{id}/audit/{entryId}` | Append-only SHA-256 hash-chained audit entries (`index`, `prevHash`, `hash`, `eventType`, `status`, `actor`, `role`, `details`, `at`) |
| `Complaints/{id}/votes/{uid}` | 50 m community confirmation votes (strictly 1 vote per `uid`: `fixed` / `broken`) |
| `users/{uid}` | Staff profiles (`name`, `email`, `department`, `ward`, `employeeId`, `phone` *(synthetic/placeholder only — no real PII)*, `role`: `"officer"` / `"admin"`, `status`: `"pending"` / `"approved"` / `"rejected"`) |
| `notices/{docId}_L{n}` | Immutable auto-generated escalation notices with `en` / `mr` / `hi` text (no personal data) |
| `reviews/{complaintDocId}` | Staff human-review decisions (`concern_confirmed` / `cleared`) for flagged patterns |

---

## 5. Security Rules (`firestore.rules`)

- `Complaints`: public `read`; validated citizen `create` (`status == 'Reported'`, `reports == 1`, string fields) or `isAdmin()`; `update` by approved staff, duplicate report `+1` increment, matching `reporterUid` Lock 2 update, or signed-in community Lock 3 update; `delete` only `isAdmin()`.
- `Complaints/{id}/audit`: public `read`; create-only for signed-in users (`update, delete: false`).
- `Complaints/{id}/votes/{uid}`: public `read`; create-only when `request.auth.uid == uid` and `vote` is `'fixed'` or `'broken'` (`update, delete: false`).
- `users/{uid}`: owner or admin `read`; self-create strictly as `role: 'officer'`, `status: 'pending'`; `update, delete` only `isAdmin()`.
- `notices/{noticeId}`: public `read`; create-only for approved staff (`update, delete: false`).
- `reviews/{reviewId}`: `read, create, update` only for approved staff (`delete: false`).

---

## 6. Setup & Deployment

1. **Firebase Console (`failfirst`):**
   - Enable **Cloud Firestore**.
   - Under **Build → Authentication → Sign-in method**, enable **Email/Password** (for staff) **and Anonymous** (for citizen reporter identity & community voting).
   - Add the first admin user under **Authentication → Users** and copy the generated **UID**.
   - Create `users/{UID}` in Firestore with:
     ```json
     { "name": "Admin Name", "email": "admin@example.com", "role": "admin", "status": "approved" }
     ```
2. **Hosting Configuration (`firebase.json`):**
   - Serves the site directly from the project root (`"public": "."`) and ignores zip, dotfile/cache, debug log, and dependency artifacts (e.g., `Gal_tech-Cyberthon.zip`, `**/.*`, `firebase-debug.log`, `**/node_modules/**`).
3. **Deploy Hosting & Firestore Rules:**
   ```bash
   firebase deploy --only hosting,firestore:rules
   ```
4. **Run Locally:**
   ```bash
   python -m http.server 8000
   ```
   Open `http://localhost:8000/index.html` in your browser.

---

## 7. Data Disclosure & Note (INCURSION 2027 Round 2)

- **Synthetic / sample data only:** No organizer dataset is used, and no real citizen or staff PII is stored or displayed. The `phone` field in `users/{uid}` exists solely for synthetic/placeholder staff profiles in this demo (never enter real personal numbers). All sample complaints, local sample photos (`./assets/samples/`), and 300-case evaluation benchmarks are synthetic and clearly documented on `about-data.html`.
- **Known limitations:** SLA tiers are fixed policy rules, perceptual image hashing (64-bit dHash) runs client-side in-browser, and citizen identity uses Firebase Anonymous Auth (device-level ID) rather than OTP verification.
- *Demo prototype. All reference/evaluation data is simulated.*
