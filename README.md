# CivicWatch — Public Civic Issue Transparency Platform

> **Cyberthon Submission (`Gal_tech-Cyberthon`)**
> A multi-page HTML/CSS/JavaScript web application backed by **Firebase Cloud Firestore** enabling citizens to report civic infrastructure issues, view public complaint cards with priority scoring and pending-day counters, monitor ward resolution progress bars, and update statuses from an officer admin panel.

---

## 1. Project Overview

Traditional municipal complaint portals hide submitted issues from public view. **CivicWatch** introduces a public accountability layer using four static pages connected to Cloud Firestore (`Complaints` collection):

- **`index.html`:** Landing page & ward performance dashboard (`wardDashboard`).
- **`report.html`:** Citizen complaint submission form (`Pothole`, `Garbage Overflow`, `Broken Streetlight`, `Open Manhole`, `Water Leakage` across `Ward A`, `Ward B`, `Ward C`, optional image URL).
- **`issues.html`:** Public issues feed (`issuesGrid`) displaying status badges, days pending, report counts, and calculated priority scores.
- **`admin.html`:** Officer control table (`adminTableBody`) to transition complaint statuses (`Reported` → `Acknowledged` → `In Progress` → `Resolved`).

---

## 2. Implemented Features

Verified directly against `index.html`, `report.html`, `issues.html`, `admin.html`, `script.js`, and `firebase.js`:

- **Issue Reporting (`report.html`):** Writes new documents to Firestore collection `Complaints` with `issueType`, `ward`, `description`, `imageUrl`, `status: "Reported"`, `reports: 1`, and `createdAt: Timestamp.now()`.
- **Public Transparency Feed (`issues.html`):** Reads all documents from `Complaints` in real time via `onSnapshot()`, computes priority on the fly (never stored in Firestore), sorts unresolved complaints highest-first, and lists `Resolved` complaints at the end.

### How Priority Is Calculated

Priority is computed dynamically in `script.js` via `getPriority(complaint)` (and is not displayed for `Resolved` complaints):

```text
score = severity × 10 + min(reports, 10) × 5 + min(daysPending, 30) × 2
```

- **Severity weights:** `Open Manhole: 10`, `Water Leakage: 7`, `Pothole: 6`, `Garbage Overflow: 4`, `Broken Streetlight: 3`, any other type: `3`.
- **Priority levels:** `Critical` (`≥ 100`, dark red), `High` (`70–99`, red), `Medium` (`40–69`, orange), `Low` (`< 40`, green).
- **Ward Performance Dashboard (`index.html`):** Aggregates total vs. `Resolved` complaints per ward and renders percentage progress bars.
- **Status Lifecycle Updates (`admin.html`):** Dropdown calling `updateDoc(doc(db, "Complaints", id), { status })` and refreshing views.

> **Current Code Caveat:** Although comments mention real-time listeners and duplicate grouping, `onSnapshot()` is commented out in `script.js` (reads use one-shot `getDocs()`), and duplicate-complaint grouping is not yet implemented.

---

## 3. Architecture & Data Flow

```mermaid
flowchart TD
    Citizen["Citizen Browser"] --> Report["report.html\n(Lodge Complaint)"]
    Citizen --> Issues["issues.html\n(Public Grid + Priority Score)"]
    Citizen --> Home["index.html\n(Ward Performance Bars)"]
    Officer["Admin Browser"] --> Admin["admin.html\n(Status Dropdown Table)"]
    Report & Issues & Home & Admin --> Script["script.js\n(ES Module Controller)"]
    Script --> FB["firebase.js\n(Firebase SDK v10.7.1 CDN)"]
    FB <--> Firestore[("Cloud Firestore\nCollection: 'Complaints'")]
```

### Technology Stack

| Layer | Technology |
|---|---|
| **Frontend** | HTML5, CSS3 (`style.css`), Vanilla JavaScript ES Modules (`script.js`) |
| **Backend / Database** | Firebase Cloud Firestore (Web SDK `10.7.1` via `gstatic.com` CDN) |
| **Auth (initialized)** | Firebase Auth imported in `firebase.js` (guard script currently missing) |
| **Hosting Config** | Firebase Hosting (`firebase.json`, `.firebaserc`) |

---

## 4. Project Structure

```text
Gal_tech-Cyberthon/
├── .firebaserc       # Firebase CLI default project alias
├── firebase.json     # Firebase Hosting configuration
├── firebase.js       # Firebase app, Firestore & Auth initialization
├── index.html        # Landing page & ward performance bars
├── report.html       # Citizen complaint submission form
├── issues.html       # Public issues listing page
├── admin.html        # Officer status update table
├── script.js         # Firestore CRUD, priority scoring & DOM rendering
├── style.css         # Stylesheet
└── README.md         # Project documentation
```

---

## 5. Prerequisites & Setup

- Modern browser and a local static HTTP server (ES modules require HTTP, not `file://`).
- Your own Firebase project with **Cloud Firestore** enabled if deploying an independent instance.

### Running Locally

```bash
# 1. Clone the repository
git clone https://github.com/Tejaswini-2006/Gal_tech-Cyberthon.git
cd Gal_tech-Cyberthon

# 2. Start a local static server
python -m http.server 8000
# Open http://localhost:8000/index.html
```

*(To use your own Firebase project, update the Firebase config object in `firebase.js` and `.firebaserc`.)*

### Creating the Admin User (Firebase Authentication)

The admin panel (`admin.html`) requires signing in through `admin-login.html` (**Staff Login**) using Firebase Email/Password authentication and a matching `users/{uid}` document in Firestore:

1. Open the [Firebase Console](https://console.firebase.google.com/) and select your project (`failfirst`, or your own project).
2. In the left sidebar, go to **Build → Authentication** and click **Get started** if it is not yet enabled.
3. Under the **Sign-in method** tab, select **Email/Password**, enable it, and click **Save**.
4. Go to the **Users** tab and click **Add user**.
5. Enter the first admin **Email** and **Password**, click **Add user**, and copy the generated **User UID**.
6. Go to **Build → Firestore Database**, open the `users` collection, and create a document whose **Document ID** is that exact **User UID** with:
   - `name` (string): admin's display name
   - `email` (string): admin's email
   - `role` (string): `"admin"`
   - `status` (string): `"approved"`
7. Deploy or paste `firestore.rules` into **Build → Firestore Database → Rules**.

Officers can then register from the **Register Officer** tab on `admin-login.html`; their account starts with `role: "officer"` and `status: "pending"` until an approved admin clicks **Approve** in the **Officer Approvals** section on `admin.html`.

#### Firestore Security Rules (`firestore.rules`)

```javascript
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    function isSignedIn() {
      return request.auth != null;
    }

    function userDoc() {
      return get(/databases/$(database)/documents/users/$(request.auth.uid)).data;
    }

    function hasUserDoc() {
      return isSignedIn()
        && exists(/databases/$(database)/documents/users/$(request.auth.uid));
    }

    function isAdmin() {
      return hasUserDoc()
        && userDoc().role == 'admin'
        && userDoc().status == 'approved';
    }

    function isApprovedOfficer() {
      return hasUserDoc()
        && userDoc().role == 'officer'
        && userDoc().status == 'approved';
    }

    function isValidCitizenComplaintCreate() {
      return request.resource.data.keys().hasAll([
          'issueType',
          'ward',
          'description',
          'status',
          'reports',
          'complaintId'
        ])
        && request.resource.data.issueType is string
        && request.resource.data.ward is string
        && request.resource.data.description is string
        && request.resource.data.complaintId is string
        && request.resource.data.status == 'Reported'
        && request.resource.data.reports == 1;
    }

    function isDuplicateReportIncrement() {
      return request.resource.data.diff(resource.data).affectedKeys().hasOnly(['reports'])
        && request.resource.data.reports is int
        && resource.data.reports is int
        && request.resource.data.reports == resource.data.reports + 1;
    }

    match /users/{uid} {
      allow read: if isSignedIn() && (request.auth.uid == uid || isAdmin());
      allow create: if isSignedIn()
        && request.auth.uid == uid
        && request.resource.data.role == 'officer'
        && request.resource.data.status == 'pending';
      allow update, delete: if isAdmin();
    }

    match /Complaints/{complaintId} {
      allow read: if true;
      allow create: if isValidCitizenComplaintCreate() || isAdmin();
      allow update: if isAdmin()
        || isApprovedOfficer()
        || isDuplicateReportIncrement();
      allow delete: if isAdmin();
    }
  }
}
```

---

## 6. Configuration Mismatches Observed

Verified directly in repository configuration files:

1. **`firebase.json` Public Directory:** `"public": "public"` is configured, while HTML/CSS/JS files reside in the repository root. Move static files into `public/` or change `"public"` to `"."` before running `firebase deploy`.
2. **Firebase Project ID Alignment:** Both `.firebaserc` and `firebase.js` are now set to `failfirst`.
3. **Missing `admin-guard.js`:** `admin.html` loads `<script type="module" src="admin-guard.js"></script>`, which is not present in the repository (and the logout block is commented out).

---

## 7. Security Analysis

- **Firebase Web Config:** `firebase.js` contains standard client-side Firebase web configuration (identifiers intentionally omitted from this README). Security for Firestore apps depends on **Firestore Security Rules**, not hiding the web config.
- **Admin Access Control (High Priority):** Because `admin-guard.js` is missing and authentication isn't wired into `admin.html`, anyone able to open `admin.html` can invoke status updates unless Firestore Security Rules restrict writes to authenticated admin UIDs/claims.
- **Stored XSS Risk (High Priority):** `loadIssues()`, `loadAdmin()`, and `wardDashboard()` build HTML via `innerHTML` using unescaped Firestore values (`issueType`, `ward`, `imageUrl`, `status`) and inline `onchange` handlers. Switch to `document.createElement()` / `textContent` and validate `imageUrl` schemes (`https://` only) before accepting untrusted public submissions.

---

## 8. Feasibility & Scalability

- **Feasibility:** Strong rapid-prototype architecture using serverless Firebase Firestore with zero custom backend server to maintain.
- **Scalability:** Firestore scales reads/writes automatically, though `getDocs(collection(db, "Complaints"))` fetches the **entire** collection on every page load without pagination or server-side aggregation. Add query limits, ward/status indexes, and server-side Cloud Functions for ward stats before scaling to city-level volume.

---

## 9. Future Scope

- Implement `admin-guard.js` + Firebase Authentication login page and enforce strict **Firestore Security Rules** (public read, validated citizen create, admin-only status updates).
- Replace `innerHTML` rendering with XSS-safe DOM builders (`textContent`) and URL protocol validation.
- Re-enable `onSnapshot()` for real-time dashboard updates and add duplicate-issue grouping/upvoting.
- Fix `firebase.json` (`"public"`) and align `.firebaserc` with `firebase.js`.
- Replace external image URL text input with direct Firebase Storage uploads (with file type/size limits).

---

## 10. Contributing

1. Fork the repository and create a branch (`git checkout -b feature/your-feature`).
2. Never commit Firebase service-account private keys or `.env` files.
3. Test all 4 pages over a local HTTP server and verify Firestore security rules before deploying.

---

## 11. Repository & License

- **Repository:** https://github.com/Tejaswini-2006/Gal_tech-Cyberthon
- **License:** No `LICENSE` file is currently present in the repository.
