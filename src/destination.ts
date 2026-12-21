// Whether an outbound SMS destination is held to US A2P 10DLC registration.
//
// 10DLC is a US-carrier regime. The one supported non-US texting case is
// Canada-to-Canada, so only Canadian (+1 CA area code) destinations are
// exempt. Everything else, including other countries and unknown/malformed
// numbers, is treated as needing registration (fail closed).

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
  if (!/^\+1\d{10}$/.test(e164)) return true; // only well-formed Canadian numbers are exempt; fail closed
  return !CANADIAN_AREA_CODES.has(e164.slice(2, 5));
}
