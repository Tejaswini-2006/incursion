/**
 * CivicWatch GW-3 — Tamper-Evident Hash-Chained Audit Log (audit-log.js)
 *
 * Each entry hashes: prevHash + "|" + canonical JSON payload -> SHA-256 hex.
 * Any modification to status, actor, timestamp, or prevHash breaks verification.
 *
 * NOTE: Client-side localStorage persistence is clearly labeled DEMO / SIMULATED
 * when not backed by server-verified Firestore subcollections.
 */

export const GENESIS_HASH = "0".repeat(64);
const AUDIT_STORAGE_KEY = "civicwatch_gw3_audit_v1";

function canonicalize(obj) {
  if (obj === null || typeof obj !== "object") {
    return JSON.stringify(obj);
  }
  if (Array.isArray(obj)) {
    return `[${obj.map(canonicalize).join(",")}]`;
  }
  const keys = Object.keys(obj).sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalize(obj[k])}`).join(",")}}`;
}

/**
 * Pure-JS fallback only used if Web Crypto subtle API is unavailable.
 */
function fallbackHashHex(str) {
  let h1 = 0xdeadbeef ^ str.length;
  let h2 = 0x41c6ce57 ^ str.length;
  for (let i = 0; i < str.length; i++) {
    const ch = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  const part = (n) => (n >>> 0).toString(16).padStart(8, "0");
  return (part(h1) + part(h2)).repeat(4);
}

export async function sha256Hex(message) {
  if (typeof crypto !== "undefined" && crypto.subtle && typeof TextEncoder !== "undefined") {
    const data = new TextEncoder().encode(message);
    const digest = await crypto.subtle.digest("SHA-256", data);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");
  }
  return fallbackHashHex(message);
}

function buildEntryPayload(entry) {
  return {
    index: entry.index,
    ticketId: entry.ticketId,
    eventType: entry.eventType,
    status: entry.status,
    actor: entry.actor,
    role: entry.role,
    details: entry.details || "",
    at: entry.at
  };
}

export async function appendAuditEntry(chain, { ticketId, eventType, status, actor, role, details = "", at }) {
  const list = Array.isArray(chain) ? [...chain] : [];
  const prevHash = list.length > 0 ? list[list.length - 1].hash : GENESIS_HASH;
  const entry = {
    index: list.length,
    ticketId: String(ticketId || "UNKNOWN"),
    eventType: String(eventType || "STATUS_CHANGE"),
    status: String(status || ""),
    actor: String(actor || "System"),
    role: String(role || "system"),
    details: String(details || ""),
    at: at || new Date().toISOString(),
    prevHash
  };
  const preimage = `${prevHash}|${canonicalize(buildEntryPayload(entry))}`;
  entry.hash = await sha256Hex(preimage);
  list.push(entry);
  return list;
}

export async function verifyAuditChain(chain) {
  const list = Array.isArray(chain) ? chain : [];
  if (list.length === 0) {
    return {
      valid: true,
      length: 0,
      brokenAtIndex: -1,
      headHash: GENESIS_HASH,
      reason: "No audit entries recorded yet."
    };
  }

  let expectedPrev = GENESIS_HASH;
  for (let i = 0; i < list.length; i++) {
    const entry = list[i];
    if (entry.prevHash !== expectedPrev) {
      return {
        valid: false,
        length: list.length,
        brokenAtIndex: i,
        headHash: list[list.length - 1].hash || "",
        reason: `Broken link at entry #${i}: prevHash mismatch.`
      };
    }
    const preimage = `${entry.prevHash}|${canonicalize(buildEntryPayload(entry))}`;
    const recomputed = await sha256Hex(preimage);
    if (recomputed !== entry.hash) {
      return {
        valid: false,
        length: list.length,
        brokenAtIndex: i,
        headHash: list[list.length - 1].hash || "",
        reason: `Tampering detected at entry #${i}: payload hash mismatch.`
      };
    }
    expectedPrev = entry.hash;
  }

  return {
    valid: true,
    length: list.length,
    brokenAtIndex: -1,
    headHash: list[list.length - 1].hash,
    reason: `All ${list.length} hash-chained entries verified intact.`
  };
}

function readAllStoredChains() {
  if (typeof localStorage === "undefined") return {};
  try {
    return JSON.parse(localStorage.getItem(AUDIT_STORAGE_KEY) || "{}") || {};
  } catch {
    return {};
  }
}

export function loadAuditChain(ticketId) {
  const all = readAllStoredChains();
  return Array.isArray(all[ticketId]) ? all[ticketId] : [];
}

export function saveAuditChain(ticketId, chain) {
  if (typeof localStorage === "undefined") return;
  try {
    const all = readAllStoredChains();
    all[ticketId] = chain;
    localStorage.setItem(AUDIT_STORAGE_KEY, JSON.stringify(all));
  } catch {
    // Ignore storage quota errors
  }
}

export function getAllAuditChains() {
  return readAllStoredChains();
}

export async function buildChainFromHistory(ticketId, history = []) {
  let chain = [];
  for (const item of history) {
    const atIso =
      item.at && typeof item.at.toDate === "function"
        ? item.at.toDate().toISOString()
        : item.at instanceof Date
        ? item.at.toISOString()
        : String(item.at || new Date().toISOString());
    chain = await appendAuditEntry(chain, {
      ticketId,
      eventType: item.eventType || "STATUS_CHANGE",
      status: item.status || "Reported",
      actor: item.by || item.actor || "Staff",
      role: item.role || "officer",
      details: item.details || "",
      at: atIso
    });
  }
  return chain;
}

export async function fetchFirestoreAuditChain(db, complaintDocId, fs) {
  const q = fs.query(
    fs.collection(db, "Complaints", complaintDocId, "audit"),
    fs.orderBy("index", "asc")
  );
  const snap = await fs.getDocs(q);
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}

export async function appendFirestoreAuditEntry(db, complaintDocId, payload, fs) {
  const existing = await fetchFirestoreAuditChain(db, complaintDocId, fs);
  const updated = await appendAuditEntry(existing, payload);
  const latest = updated[updated.length - 1];
  await fs.addDoc(fs.collection(db, "Complaints", complaintDocId, "audit"), {
    index: latest.index,
    ticketId: latest.ticketId,
    prevHash: latest.prevHash,
    hash: latest.hash,
    eventType: latest.eventType,
    status: latest.status,
    actor: latest.actor,
    role: latest.role,
    details: latest.details || "",
    at: latest.at
  });
  return updated;
}

export function shortHash(hash) {
  const s = String(hash || "");
  if (s.length <= 16) return s || "-";
  return `${s.slice(0, 8)}...${s.slice(-8)}`;
}
