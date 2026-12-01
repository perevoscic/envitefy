import { dayOrdinalSuffix } from "../utils/format-month-day-ordinal";

export function anniversaryTitle(title?: string, coupleNames?: string, years?: number | string) {
  const authored = title?.trim();
  // Older invitations could save the possessive even when both names were blank.
  const missingName = authored?.match(/^['’]s\s+(?:(\d+)(?:st|nd|rd|th)\s+)?anniversary$/i);
  if (authored && !missingName) return authored;

  const names = coupleNames?.trim();
  const year = Number(years || missingName?.[1]);
  const milestone = Number.isInteger(year) && year > 0 ? `${year}${dayOrdinalSuffix(year)} ` : "";
  return `${names ? `${names}’s ` : ""}${milestone}Anniversary`;
}
