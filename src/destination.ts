// Whether an outbound SMS destination is held to US A2P 10DLC registration.
//
// Mirrors the backend send gate (send_gate.bandwidth_campaign_required): 10DLC
// is a US-carrier regime, so only US destinations need the number on an
// approved campaign. Canadian and other non-US destinations are sendable
// without one. Unknown/unparseable +1 numbers fail closed (treated as US),
// matching the backend.

// Canadian NANP area codes (CNAC). Kept in sync with libphonenumber's CA region,
// which is what the backend's get_destination_country uses.
const CANADIAN_AREA_CODES = new Set([
  "204", "226", "236", "249", "250", "257", "263", "289", "306", "343", "354",
  "365", "367", "368", "382", "403", "416", "418", "428", "431", "437",
  "438", "450", "468", "474", "506", "514", "519", "548", "579", "581",
  "584", "587", "600", "604", "613", "622", "633", "639", "647",
  "672", "683", "705", "709", "742", "753", "778", "780", "782",
  "807", "819", "825", "867", "873", "879", "902", "905", "942",
]);

/** True when texting `e164` requires US A2P 10DLC registration. */
export function requiresUsRegistration(e164: string): boolean {
  const digits = e164.replace(/[^\d]/g, "");
  if (!e164.startsWith("+1")) return false; // non-NANP: never 10DLC
  if (digits.length !== 11) return true; // malformed +1: fail closed like the backend
  return !CANADIAN_AREA_CODES.has(digits.slice(1, 4));
}
