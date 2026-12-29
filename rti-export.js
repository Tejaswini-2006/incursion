/**
 * CivicWatch GW-3 — One-Click RTI Draft Generator (rti-export.js)
 * Generates structured English and Marathi drafts under the Right to Information Act, 2005.
 * Never includes citizen phone numbers, emails, or personal IDs.
 */

import { evaluateSLA, evaluateWarranty } from "./sla-warranty.js";
import { maskPII } from "./triage.js";

function formatDateSafe(value, locale = "en-IN") {
  if (!value) return "N/A";
  if (typeof value.toDate === "function") return value.toDate().toLocaleDateString(locale);
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? "N/A" : d.toLocaleDateString(locale);
}

/**
 * Generates an English or Marathi RTI draft for an overdue or repeat-failure complaint.
 */
export function generateRTIDraft(complaint, options = {}) {
  const lang = options.lang === "mr" ? "mr" : "en";
  const auditHeadHash = options.auditHeadHash || "NOT_RECORDED";
  const sla = options.sla || evaluateSLA(complaint);
  const warranty = options.warranty || evaluateWarranty(complaint);
  const ticketId = complaint.complaintId || complaint.id || "UNKNOWN";
  const ward = complaint.ward || "Unknown Ward";
  const issueType = complaint.issueType || "Civic Issue";
  const status = complaint.status || "Reported";
  const safeDesc = maskPII(complaint.description || "N/A");
  const filedDate = formatDateSafe(complaint.createdAt, lang === "mr" ? "mr-IN" : "en-IN");
  const todayDate = new Date().toLocaleDateString(lang === "mr" ? "mr-IN" : "en-IN");
  const isRepeatFailure = status === "REOPENED_WARRANTY" || Boolean(complaint.reopenedInWarranty);

  if (lang === "mr") {
    return [
      `प्रति,`,
      `जन माहिती अधिकारी (Public Information Officer),`,
      `महानगरपालिका कार्यालय — ${ward}.`,
      ``,
      `दिनांक: ${todayDate}`,
      `विषय: माहितीचा अधिकार अधिनियम, २००५ (कलम ६(१)) अंतर्गत तक्रार क्र. ${ticketId} संदर्भात माहिती मिळणेबाबत.`,
      ``,
      `महोदय/महोदया,`,
      ``,
      `मी माहितीचा अधिकार अधिनियम, २००५ अंतर्गत खालील सार्वजनिक तक्रारीबाबत प्रमाणित माहितीची मागणी करीत आहे:`,
      ``,
      `१. तक्रार क्रमांक (Ticket ID): ${ticketId}`,
      `२. प्रभाग (Ward): ${ward}`,
      `३. समस्येचा प्रकार: ${issueType}`,
      `४. तक्रार नोंदणी दिनांक: ${filedDate}`,
      `५. सध्याची स्थिती: ${status}`,
      `६. संक्षिप्त वर्णन (वैयक्तिक माहिती वगळून): ${safeDesc}`,
      `७. SLA मर्यादा व उल्लंघन: ${sla.tier} श्रेणी (${sla.label}) — ${
        sla.isBreached
          ? `मर्यादा ओलांडली (${sla.overdueHours} तास उशीर, स्थिती: ${sla.escalatedStatus})`
          : `प्रलंबित वेळ ${sla.elapsedHours} तास`
      }`,
      isRepeatFailure
        ? `८. ३०-दिवस हमी कालावधीत पुनरावृत्ती: होय (स्थिती: REOPENED_WARRANTY)`
        : `८. ३०-दिवस हमी स्थिती: ${warranty.active ? `सक्रिय (${warranty.daysRemaining} दिवस बाकी)` : "संपली / लागू नाही"}`,
      `९. ऑडिट लॉग SHA-256 हॅश (Audit Head Hash): ${auditHeadHash}`,
      ``,
      `कृपया खालील माहिती उपलब्ध करून द्यावी:`,
      `अ) सदर तक्रारीवर नियुक्त अधिकारी/कंत्राटदाराचा तपशील व आतापर्यंत केलेल्या कार्यवाहीची नोंद.`,
      `ब) SLA कालमर्यादेचे उल्लंघन झाले असल्यास त्यामागील अधिकृत कारणे आणि घेतलेली जबाबदारीची कारवाई.`,
      `क) काम पूर्ण झाल्याचे फोटो पुरावे, जिओ-टॅग व तारीख तसेच नागरिक/स्थानिक पडताळणी नोंदी.`,
      `ड) दुरुस्तीनंतर पुन्हा समस्या उद्भवली असल्यास हमी अंतर्गत दंडात्मक कारवाईचा तपशील.`,
      ``,
      `अर्ज शुल्क नियमाप्रमाणे जोडलेले आहे (किव्हा ऑनलाइन भरलेले आहे). कृपया विहित ३० दिवसांच्या आत लेखी उत्तर द्यावे.`,
      ``,
      `आपला/आपली विश्वासू,`,
      `[अर्जदाराचे नाव]`,
      `[पत्रव्यवहाराचा पत्ता]`,
      `[संपर्क क्रमांक]`
    ].join("\n");
  }

  return [
    `To,`,
    `The Public Information Officer (PIO),`,
    `Municipal Corporation Office — ${ward}.`,
    ``,
    `Date: ${todayDate}`,
    `Subject: Application under the Right to Information Act, 2005 (Section 6(1)) regarding Ticket ID ${ticketId}.`,
    ``,
    `Sir / Madam,`,
    ``,
    `Under the Right to Information Act, 2005, I request certified information regarding the following civic grievance:`,
    ``,
    `1. Ticket ID: ${ticketId}`,
    `2. Ward / Area: ${ward}`,
    `3. Issue Type: ${issueType}`,
    `4. Date Filed: ${filedDate}`,
    `5. Current Status: ${status}`,
    `6. Issue Summary (PII redacted): ${safeDesc}`,
    `7. SLA Tier & Breach Status: ${sla.tier} (${sla.label}) — ${
      sla.isBreached
        ? `BREACHED (${sla.overdueHours}h overdue; escalated to ${sla.escalatedStatus} / ${sla.escalatedTo})`
        : `Elapsed ${sla.elapsedHours}h of ${sla.slaHours}h`
    }`,
    isRepeatFailure
      ? `8. 30-Day Warranty Status: REPEAT FAILURE (REOPENED_WARRANTY)`
      : `8. 30-Day Warranty Status: ${warranty.active ? `Active (${warranty.daysRemaining} days remaining)` : "Not active / Expired"}`,
    `9. Audit Log SHA-256 Head Hash: ${auditHeadHash}`,
    ``,
    `Please provide certified copies of the following records:`,
    `(a) Name/designation of assigned officers, department/contractor details, and complete action/hand-off log.`,
    `(b) Recorded reasons for any SLA breach or escalation and accountability action initiated.`,
    `(c) Live photo-evidence timestamps, geo-verification logs, and citizen/community closure confirmations.`,
    `(d) Details of warranty penalties or rework orders if this issue re-occurred within 30 days of closure.`,
    ``,
    `Prescribed RTI application fee is enclosed/paid as applicable. Kindly respond within 30 days as mandated under the Act.`,
    ``,
    `Sincerely,`,
    `[Applicant Name]`,
    `[Postal Address]`,
    `[Contact Number]`
  ].join("\n");
}

export async function copyRTIDraft(text) {
  if (typeof navigator !== "undefined" && navigator.clipboard) {
    await navigator.clipboard.writeText(text);
    return true;
  }
  return false;
}

export function downloadRTIDraft(filename, text) {
  if (typeof document === "undefined") return false;
  const blob = new Blob([text], { type: "text/plain;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
  return true;
}
