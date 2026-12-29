/**
 * CivicWatch GW-3 — Triage & Anti-Fraud Helpers (triage.js)
 * - 50m Haversine duplicate clustering
 * - Client-side perceptual image hash (dHash) for before/after reuse detection
 * - PII masking utility
 *
 * NOTE: Image hash / duplicate detection runs client-side as a DEMO / SIMULATED
 * check because no server-side ML/CV pipeline is connected in this prototype.
 */

export const CLUSTER_RADIUS_METERS = 50;
export const HASH_SIMILARITY_THRESHOLD = 6; // <= 6/64 bits differing => likely reused/duplicate

export function haversineDistanceMeters(a, b) {
  if (!a || !b) return Infinity;
  const lat1 = Number(a.lat);
  const lng1 = Number(a.lng);
  const lat2 = Number(b.lat);
  const lng2 = Number(b.lng);
  if ([lat1, lng1, lat2, lng2].some((v) => !Number.isFinite(v))) return Infinity;

  const R = 6371000;
  const toRad = (deg) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const sinLat = Math.sin(dLat / 2);
  const sinLng = Math.sin(dLng / 2);
  const h =
    sinLat * sinLat +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * sinLng * sinLng;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function getBrowserLocation(timeoutMs = 8000) {
  return new Promise((resolve, reject) => {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      reject(new Error("Geolocation unavailable in this browser"));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        resolve({
          lat: Number(pos.coords.latitude.toFixed(6)),
          lng: Number(pos.coords.longitude.toFixed(6)),
          accuracyMeters: Math.round(pos.coords.accuracy || 0),
          capturedAt: new Date().toISOString()
        });
      },
      (err) => reject(err),
      { enableHighAccuracy: true, timeout: timeoutMs, maximumAge: 30000 }
    );
  });
}

function loadImageElement(source) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Unable to decode image for perceptual hash"));
    if (typeof source === "string") {
      img.src = source;
      return;
    }
    if (typeof FileReader !== "undefined" && source instanceof Blob) {
      const reader = new FileReader();
      reader.onload = () => { img.src = reader.result; };
      reader.onerror = () => reject(new Error("Unable to read image file"));
      reader.readAsDataURL(source);
      return;
    }
    reject(new Error("Unsupported image source"));
  });
}

/**
 * Computes a 64-bit difference hash (dHash, 16 hex chars) in-browser via canvas.
 * Clearly marked simulated/client-side for demo verification.
 */
export async function computePerceptualHash(source) {
  if (typeof document === "undefined") {
    throw new Error("Canvas API not available outside the browser");
  }
  const img = await loadImageElement(source);
  const w = 9;
  const h = 8;
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  ctx.drawImage(img, 0, 0, w, h);
  const data = ctx.getImageData(0, 0, w, h).data;

  const gray = [];
  for (let i = 0; i < w * h; i++) {
    const idx = i * 4;
    gray.push(0.299 * data[idx] + 0.587 * data[idx + 1] + 0.114 * data[idx + 2]);
  }

  let bits = "";
  for (let row = 0; row < h; row++) {
    for (let col = 0; col < w - 1; col++) {
      bits += gray[row * w + col] < gray[row * w + col + 1] ? "1" : "0";
    }
  }

  let hex = "";
  for (let i = 0; i < 64; i += 4) {
    hex += parseInt(bits.slice(i, i + 4), 2).toString(16);
  }
  return { hash: hex, method: "dHash-64 (simulated client-side)" };
}

export function hammingDistanceHex(hexA, hexB) {
  const a = String(hexA || "").trim().toLowerCase();
  const b = String(hexB || "").trim().toLowerCase();
  if (!a || !b || a.length !== b.length) return 64;
  let dist = 0;
  for (let i = 0; i < a.length; i++) {
    const n1 = parseInt(a[i], 16);
    const n2 = parseInt(b[i], 16);
    if (Number.isNaN(n1) || Number.isNaN(n2)) return 64;
    let x = n1 ^ n2;
    while (x) {
      dist += x & 1;
      x >>= 1;
    }
  }
  return dist;
}

/**
 * Compares before vs after photo perceptual hashes.
 * Flags identical/near-duplicate reused photos as suspicious.
 */
export function compareBeforeAfterHash(beforeHash, afterHash, threshold = HASH_SIMILARITY_THRESHOLD) {
  if (!beforeHash || !afterHash) {
    return {
      checked: false,
      isDuplicate: false,
      hammingDistance: null,
      flag: "MISSING_HASH",
      simulated: true,
      note: "Both before and after photo hashes are required for comparison (simulated check)."
    };
  }
  const distance = hammingDistanceHex(beforeHash, afterHash);
  const isDuplicate = distance <= threshold;
  return {
    checked: true,
    isDuplicate,
    hammingDistance: distance,
    similarityPct: Math.round(((64 - distance) / 64) * 100),
    flag: isDuplicate ? "REUSED_OR_DUPLICATE_PHOTO" : "DISTINCT_AFTER_PHOTO",
    simulated: true,
    note: isDuplicate
      ? `Flagged: before/after photos are ${Math.round(((64 - distance) / 64) * 100)}% similar (Hamming distance ${distance}/64).`
      : `Passed: distinct after photo detected (Hamming distance ${distance}/64).`
  };
}

/**
 * Finds an active complaint within ~50m sharing the same issueType.
 */
export function findNearbyCluster(complaints, target, radiusMeters = CLUSTER_RADIUS_METERS) {
  if (!Array.isArray(complaints) || !target || !target.location) {
    return null;
  }
  const targetType = String(target.issueType || "").trim().toLowerCase();
  const matches = [];

  for (const c of complaints) {
    if (!c || c.status === "Resolved" || c.status === "VERIFIED_CLOSED") continue;
    if (String(c.issueType || "").trim().toLowerCase() !== targetType) continue;
    if (!c.location) continue;
    const distance = haversineDistanceMeters(c.location, target.location);
    if (distance <= radiusMeters) {
      matches.push({ complaint: c, distanceMeters: Math.round(distance) });
    }
  }

  if (matches.length === 0) return null;
  matches.sort((a, b) => a.distanceMeters - b.distanceMeters);
  const primary = matches[0].complaint;
  const memberCount = (Number(primary.reports) || 1) + matches.length;
  return {
    clusterId: primary.clusterId || `CL-${primary.complaintId || primary.id || "LOCAL"}`,
    parentComplaint: primary,
    minDistanceMeters: matches[0].distanceMeters,
    nearbyCount: matches.length,
    memberCount,
    priorityBoost: Math.min(25, memberCount * 5)
  };
}

export function maskPII(text) {
  const s = String(text ?? "");
  const noEmails = s.replace(
    /([A-Za-z0-9._%+-])([A-Za-z0-9._%+-]*)@([A-Za-z0-9.-]+\.[A-Za-z]{2,})/g,
    (_, first, _rest, domain) => `${first}***@${domain}`
  );
  return noEmails.replace(/(?<!\w)(?:\+?\d[\d\s\-()]{8,}\d)(?!\w)/g, (m) => {
    const d = m.replace(/\D/g, "");
    if (d.length < 10 || d.length > 15) return m;
    return `${d.slice(0, 2)}${"x".repeat(d.length - 4)}${d.slice(-2)}`;
  });
}
