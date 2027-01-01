/**
 * Ghana mobile prefixes by network. Used only to warn about a likely typing mistake: numbers can be moved
 * between networks, so a mismatch never blocks a purchase and a match never counts as verification.
 */
const PREFIXES = {
  mtn: ["024", "025", "053", "054", "055", "059"],
  telecel: ["020", "050"],
  airteltigo: ["026", "027", "056", "057"],
} as const;
const NAMES = { mtn: "MTN", telecel: "Telecel", airteltigo: "AirtelTigo" } as const;
type NetworkKey = keyof typeof PREFIXES;

function networkKey(slug: string): NetworkKey {
  const value = slug.toLowerCase();
  return value.includes("mtn") ? "mtn" : value.includes("telecel") ? "telecel" : "airteltigo";
}

export const GHANA_PHONE = /^0\d{9}$/;

/** What is wrong with a typed number's format, or "" when it is a complete 10-digit number. */
export function phoneFormatProblem(phone: string): string {
  if (!phone) return "";
  if (!phone.startsWith("0")) return "Start with 0, for example 0241234567.";
  if (phone.length < 10) return `${10 - phone.length} more digit${10 - phone.length === 1 ? "" : "s"} needed.`;
  return GHANA_PHONE.test(phone) ? "" : "Enter 10 digits, for example 0241234567.";
}

/** A warning when a complete number's prefix belongs to a different network than the bundle, otherwise "". */
export function networkMismatchWarning(phone: string, networkSlug: string): string {
  if (!GHANA_PHONE.test(phone)) return "";
  const wanted = networkKey(networkSlug);
  const prefix = phone.slice(0, 3);
  if ((PREFIXES[wanted] as readonly string[]).includes(prefix)) return "";
  const other = (Object.keys(PREFIXES) as NetworkKey[]).find((key) => (PREFIXES[key] as readonly string[]).includes(prefix));
  return other
    ? `${phone} looks like a ${NAMES[other]} number, but this is a ${NAMES[wanted]} bundle. Only continue if the number was moved to ${NAMES[wanted]}.`
    : `${prefix} is not a usual ${NAMES[wanted]} prefix. Check the number before you pay.`;
}
