import { normalizeSchoolTemplate, type SchoolTemplateKind } from "./school-events";
import { schoolMemoLocationValue } from "./school-memo";
import { normalizeScanSchedule, scanScheduleHistoryFields, type ScanSchedule } from "./scan-schedule";
import { addCalendarDays, parseCalendarDateTimeToIso } from "./calendar-date-time";
import { normalizeArrivalMap, type EventArrivalMap } from "./event-arrival-map";
import { normalizeEventGuestActions, type EventGuestActionVisibility } from "./event-guest-actions";
import { colorContrast } from "./color-contrast";
import { normalizeEventSectionLayout, type EventSectionLayout } from "./event-section-layout";
import { GALLERY_FONT_PAIRS, LIBRARY_FONT_PAIRS, type GalleryFontPairId } from "./font-library";
import { normalizeEventHeroLayout, type EventHeroLayout } from "./event-hero-layout";
import { normalizeEventSectionExtras, type EventSectionExtras } from "./event-section-extras";

export const CUSTOM_EVENT_CATEGORIES = {
  general: "General Events",
  birthdays: "Birthdays",
  weddings: "Weddings",
  anniversaries: "Anniversaries",
  "baby-showers": "Baby Showers",
  "bridal-showers": "Bridal Showers",
  "gender-reveal": "Gender Reveal",
  gymnastics: "Gymnastics",
  football: "Football",
  "sport-events": "Sports",
  soccer: "Soccer",
  cheerleading: "Cheerleading",
  "dance-ballet": "Dance / Ballet",
  appointments: "Appointments",
  workshops: "Workshops",
  "special-events": "Special Events",
} as const;
export type CustomEventCategory = keyof typeof CUSTOM_EVENT_CATEGORIES;
export function customEventCategory(value: unknown): CustomEventCategory | null {
  return typeof value === "string" && Object.hasOwn(CUSTOM_EVENT_CATEGORIES, value)
    ? (value as CustomEventCategory)
    : null;
}
export const EVENT_DESIGN_LAYOUTS = ["split", "banner", "poster", "editorial", "spotlight", "minimal", "cards"] as const;
export const EVENT_DESIGN_LAYOUT_OPTIONS = [
  { id: "split", label: "Split", description: "Image and details side by side." },
  { id: "banner", label: "Banner", description: "Wide image with centered details." },
  { id: "poster", label: "Poster", description: "Framed image and a centered page." },
  { id: "editorial", label: "Editorial", description: "Title above an image and text spread." },
  { id: "spotlight", label: "Spotlight", description: "Wide image with an overlapping details card." },
  { id: "minimal", label: "Minimal", description: "A clean, narrow page with stacked details." },
  { id: "cards", label: "Cards", description: "Guest information arranged in two columns." },
] as const;
type EventDesignFontId = "editorial" | "modern" | "classic" | "friendly" | GalleryFontPairId;
export const EVENT_DESIGN_FONTS: Record<EventDesignFontId, string> = {
  editorial: '"Playfair Display", Georgia, serif',
  modern: '"Space Grotesk", Arial, sans-serif',
  classic: 'Georgia, "Times New Roman", serif',
  friendly: '"Nunito", Arial, sans-serif',
  ...Object.fromEntries([...GALLERY_FONT_PAIRS, ...LIBRARY_FONT_PAIRS].map((pair) => [pair.id, pair.heading])) as Record<GalleryFontPairId, string>,
} as const;
export const EVENT_DESIGN_FONT_PAIRS = [
  ...(["editorial", "modern", "classic", "friendly"] as const).map((id) => ({
    id,
    name: id.charAt(0).toUpperCase() + id.slice(1),
    heading: EVENT_DESIGN_FONTS[id],
    body: "system-ui, sans-serif",
  })),
  ...GALLERY_FONT_PAIRS,
  ...LIBRARY_FONT_PAIRS,
];
export const EVENT_DESIGN_PROMPT_LIMIT = 12000;
export const EVENT_DESIGN_REFERENCE_LIMIT = 2 * 1024 * 1024;
export type EventCustomDesign = {
  version: 1;
  name: string;
  description: string;
  layout: (typeof EVENT_DESIGN_LAYOUTS)[number];
  hero?: EventHeroLayout;
  font: keyof typeof EVENT_DESIGN_FONTS;
  /** Exact catalog typography retained when an older template enters this editor. */
  fontFamily?: string;
  accentCombination?: number;
  colors: { page: string; surface: string; ink: string; accent: string };
};
export const EVENT_DETAIL_FIELDS = [
  "title",
  "description",
  "date",
  "time",
  "endDate",
  "endTime",
  "timezone",
  "venue",
  "location",
  "host",
  "rsvpName",
  "rsvpEmail",
  "rsvpPhone",
  "rsvpDeadline",
] as const;
export type CustomEventDetails = Record<(typeof EVENT_DETAIL_FIELDS)[number], string> & {
  timezoneSource?: "location" | "creation-location" | "manual";
  timezoneLocation?: string;
  schoolTemplate?: SchoolTemplateKind;
  scanSchedule?: ScanSchedule;
  guestActions?: EventGuestActionVisibility;
  weather?: { enabled: boolean; units: "f" | "c" };
  arrivalMapEnabled?: boolean;
  sectionOrder?: string[];
  sectionLayout?: EventSectionLayout;
  rsvpEnabled: boolean;
  sections: Array<{ title: string; body: string; map?: EventArrivalMap } & EventSectionExtras>;
  registryLinks: Array<{ label: string; url: string }>;
};
export type CustomEventPage = {
  version: 1;
  sourceTemplateId?: string;
  category: CustomEventCategory;
  design: EventCustomDesign;
  artwork: string;
  details: CustomEventDetails;
};
// Information extraction cannot be staged or published as a finished page.
export type CustomEventInformation = Omit<CustomEventPage, "artwork"> & { kind: "information" };
export function normalizeCustomEventInformation(value: unknown): CustomEventInformation | null {
  const raw = record(value);
  const category = customEventCategory(raw?.category);
  const design = normalizeEventCustomDesign(raw?.design);
  const details = normalizeCustomEventDetails(raw?.details);
  if (raw?.version !== 1 || raw.kind !== "information" || !category || !design || !details) return null;
  return { version: 1, kind: "information", category, design, details };
}
export const emptyCustomEventDetails = (): CustomEventDetails => ({
  ...(Object.fromEntries(EVENT_DETAIL_FIELDS.map((field) => [field, ""])) as Record<
    (typeof EVENT_DETAIL_FIELDS)[number],
    string
  >),
  rsvpEnabled: false,
  sections: [],
  registryLinks: [],
});
export function customEventSectionOrder(details: CustomEventDetails): string[] {
  const keys = ["overview", ...details.sections.map((_, index) => `section:${index}`), "registry"];
  const saved = [...new Set(details.sectionOrder || [])].filter((key) => keys.includes(key));
  return [...saved, ...keys.filter((key) => !saved.includes(key))];
}
export function removeCustomEventSection(details: CustomEventDetails, index: number): CustomEventDetails {
  const next = {
    ...details,
    sections: details.sections.filter((_, i) => i !== index),
    sectionOrder: customEventSectionOrder(details).filter((key) => key !== `section:${index}`).map((key) => {
      if (!key.startsWith("section:")) return key;
      const position = Number(key.slice(8));
      return `section:${position > index ? position - 1 : position}`;
    }),
  };
  const defaultOrder = customEventSectionOrder({ ...next, sectionOrder: undefined });
  return { ...next, sectionOrder: JSON.stringify(next.sectionOrder) === JSON.stringify(defaultOrder) ? undefined : next.sectionOrder };
}
export function customEventWording(details: CustomEventDetails): string[] {
  return [
    details.title,
    details.description,
    ...details.sections.flatMap((section) => [section.title, section.body]),
  ];
}
export function applyCustomEventWording(
  details: CustomEventDetails,
  wording: unknown,
): CustomEventDetails {
  const before = customEventWording(details);
  if (!Array.isArray(wording) || wording.length !== before.length)
    throw new Error("The wording could not be prepared. Please try again.");
  const protectedValues = (text: string) =>
    (
      text.match(
        /https?:\/\/[^\s<>]+|[\w.+-]+@[\w.-]+\.[a-z]{2,}|\d+(?:[./:-]\d+)*|\b[ap]\.?m\.?\b/gi,
      ) || []
    )
      .map((value) => value.replace(/[.,;!?]+$/, "").toLowerCase())
      .sort();
  const polished = before.map((original, index) => {
    const next = wording[index];
    if (
      typeof next !== "string" ||
      next.length > 6000 ||
      Boolean(original.trim()) !== Boolean(next.trim()) ||
      JSON.stringify(protectedValues(original)) !== JSON.stringify(protectedValues(next))
    )
      throw new Error("The wording changed an event detail. Please try again.");
    return next.trim();
  });
  return {
    ...details,
    title: polished[0],
    description: polished[1],
    sections: details.sections.map((section, i) => ({
      ...section,
      title: polished[2 + i * 2],
      body: polished[3 + i * 2],
    })),
  };
}
const record = (value: unknown): Record<string, unknown> | null =>
  value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
export function safeEventLink(value: unknown): string | null {
  if (typeof value !== "string" || value.length > 2000) return null;
  try {
    const url = new URL(value);
    return ["https:", "http:"].includes(url.protocol) ? url.href : null;
  } catch {
    return null;
  }
}
export function normalizeEventCustomDesign(value: unknown): EventCustomDesign | null {
  const raw = record(value),
    colors = record(raw?.colors);
  if (
    raw?.version !== 1 ||
    typeof raw.name !== "string" ||
    !raw.name.trim() ||
    raw.name.length > 80 ||
    typeof raw.description !== "string" ||
    raw.description.length > 800 ||
    !EVENT_DESIGN_LAYOUTS.includes(raw.layout as EventCustomDesign["layout"]) ||
    !Object.hasOwn(EVENT_DESIGN_FONTS, String(raw.font)) ||
    !colors ||
    !["page", "surface", "ink", "accent"].every(
      (key) => typeof colors[key] === "string" && /^#[0-9a-f]{6}$/i.test(colors[key] as string),
    )
  )
    return null;
  const palette = {
    page: String(colors.page),
    surface: String(colors.surface),
    ink: String(colors.ink),
    accent: String(colors.accent),
  };
  if ([palette.page, palette.surface].some((color) => colorContrast(palette.ink, color) < 4.5)) {
    const ink = ["#17212b", "#ffffff"].find((candidate) =>
      [palette.page, palette.surface].every((color) => colorContrast(candidate, color) >= 4.5),
    );
    if (!ink) return null;
    palette.ink = ink;
  }
  if (colorContrast(palette.accent, "#ffffff") < 4.5) palette.accent = "#57406d";
  const hero = normalizeEventHeroLayout(raw.hero);
  return {
    version: 1,
    name: raw.name.trim(),
    description: raw.description.trim(),
    layout: raw.layout as EventCustomDesign["layout"],
    ...(hero ? { hero } : {}),
    font: raw.font as EventCustomDesign["font"],
    ...(typeof raw.fontFamily === "string" && /^[a-zA-Z0-9 '"(),-]{1,300}$/.test(raw.fontFamily) ? { fontFamily: raw.fontFamily } : {}),
    ...(Number.isInteger(raw.accentCombination) && Number(raw.accentCombination) >= 0 && Number(raw.accentCombination) < 6
      ? { accentCombination: Number(raw.accentCombination) } : {}),
    colors: palette,
  };
}
export function normalizeCustomEventDetails(value: unknown): CustomEventDetails | null {
  const raw = record(value);
  if (!raw) return null;
  const details = emptyCustomEventDetails();
  if (raw.timezoneSource === "location" || raw.timezoneSource === "creation-location" || raw.timezoneSource === "manual") {
    details.timezoneSource = raw.timezoneSource;
  }
  if (typeof raw.timezoneLocation === "string") details.timezoneLocation = raw.timezoneLocation.slice(0, 1000);
  const schoolTemplate = normalizeSchoolTemplate(raw.schoolTemplate);
  if (schoolTemplate) details.schoolTemplate = schoolTemplate;
  const scanSchedule = normalizeScanSchedule(raw.scanSchedule);
  if (scanSchedule?.kind === "school-memo") details.scanSchedule = scanSchedule;
  for (const field of EVENT_DETAIL_FIELDS) {
    if (raw[field] != null && typeof raw[field] !== "string") return null;
    const text = String(raw[field] || "").trim();
    if (text.length > (field === "description" ? 6000 : field === "location" ? 1000 : 300))
      return null;
    details[field] = text;
  }
  if (scanSchedule?.kind === "school-memo") {
    details.venue = schoolMemoLocationValue(details.venue) || "";
    details.location = schoolMemoLocationValue(details.location) || "";
  }
  for (const field of ["date", "endDate", "rsvpDeadline"] as const) {
    if (
      details[field] &&
      (!/^\d{4}-\d{2}-\d{2}$/.test(details[field]) ||
        !parseCalendarDateTimeToIso(details[field], "UTC"))
    )
      return null;
  }
  for (const field of ["time", "endTime"] as const)
    if (details[field] && !/^([01]\d|2[0-3]):[0-5]\d$/.test(details[field])) return null;
  if (details.timezone) {
    try {
      new Intl.DateTimeFormat("en", { timeZone: details.timezone });
    } catch {
      return null;
    }
  }
  if (raw.rsvpEnabled != null && typeof raw.rsvpEnabled !== "boolean") return null;
  details.rsvpEnabled = raw.rsvpEnabled === true;
  if (raw.arrivalMapEnabled != null && typeof raw.arrivalMapEnabled !== "boolean") return null;
  if (raw.arrivalMapEnabled === false) details.arrivalMapEnabled = false;
  const sectionLayout = normalizeEventSectionLayout(raw.sectionLayout);
  if (sectionLayout) details.sectionLayout = sectionLayout;
  if (raw.guestActions != null) details.guestActions = normalizeEventGuestActions(raw.guestActions);
  if (raw.weather != null) {
    const weather = record(raw.weather);
    if (!weather || typeof weather.enabled !== "boolean" || !["f", "c"].includes(String(weather.units))) return null;
    details.weather = { enabled: weather.enabled, units: weather.units as "f" | "c" };
  }
  for (const key of ["sections", "registryLinks"] as const) {
    if (raw[key] != null && !Array.isArray(raw[key])) return null;
    const rows = (raw[key] || []) as unknown[];
    if (rows.length > 20) return null;
    for (const item of rows) {
      const row = record(item);
      if (!row) return null;
      if (key === "sections") {
        if (
          typeof row.title !== "string" ||
          row.title.length > 180 ||
          typeof row.body !== "string" ||
          row.body.length > 6000
        )
          return null;
        const map = row.map == null ? undefined : normalizeArrivalMap(row.map);
        if (map === null) return null;
        details.sections.push({ title: row.title, body: row.body, ...(map ? { map } : {}), ...normalizeEventSectionExtras(row) });
      } else {
        const url = safeEventLink(row.url);
        if ((row.url !== "" && !url) || typeof row.label !== "string" || row.label.length > 180)
          return null;
        details.registryLinks.push({ label: row.label, url: url || "" });
      }
    }
  }
  if (raw.sectionOrder != null) {
    const keys = customEventSectionOrder(details);
    if (!Array.isArray(raw.sectionOrder) || raw.sectionOrder.length > keys.length ||
      raw.sectionOrder.some((key) => typeof key !== "string" || !keys.includes(key)) ||
      new Set(raw.sectionOrder).size !== raw.sectionOrder.length) return null;
    const order = customEventSectionOrder({ ...details, sectionOrder: raw.sectionOrder });
    if (JSON.stringify(order) !== JSON.stringify(keys)) details.sectionOrder = order;
  }
  return details;
}
function isStoredEventArtworkPath(value: string): boolean {
  if (!value.startsWith("/api/blob/")) return false;
  try {
    const url = new URL(value, "https://envitefy.com");
    return url.origin === "https://envitefy.com" && url.pathname.startsWith("/api/blob/") && url.pathname.length > "/api/blob/".length;
  } catch {
    return false;
  }
}
export function normalizeCustomEventPage(value: unknown): CustomEventPage | null {
  const raw = record(value);
  const category = customEventCategory(raw?.category);
  const design = normalizeEventCustomDesign(raw?.design);
  const details = normalizeCustomEventDetails(raw?.details);
  if (
    raw?.version !== 1 ||
    !category ||
    !design ||
    !details ||
    typeof raw.artwork !== "string" ||
    raw.artwork.length > 12_000_000 ||
    !(
      /^data:image\/webp;base64,[A-Za-z0-9+/=]+$/.test(raw.artwork) ||
      /^\/templates\/[\w/.-]+\.webp$/.test(raw.artwork) ||
      isStoredEventArtworkPath(raw.artwork) ||
      safeEventLink(raw.artwork)
    )
  )
    return null;
  return { version: 1, category, design, details, artwork: raw.artwork,
    ...(typeof raw.sourceTemplateId === "string" && /^[a-z0-9-]{1,300}$/.test(raw.sourceTemplateId) ? { sourceTemplateId: raw.sourceTemplateId } : {}) };
}
export function customEventGalleryHref(category: CustomEventCategory): string {
  return category === "bridal-showers" ? "/bridal-showers/templates" : `/event/${category}`;
}
export function customEventPageData(page: CustomEventPage) {
  const d = page.details;
  const sourceCollection = page.sourceTemplateId?.split("--")[0];
  const timezone = d.timezone || (d.time ? "" : "UTC");
  const start = d.date
    ? d.time && !d.timezone ? null : parseCalendarDateTimeToIso(`${d.date}${d.time ? `T${d.time}` : ""}`, d.timezone || "UTC")
    : null;
  const end = !d.time && d.endDate && d.endDate >= d.date
    ? addCalendarDays(d.endDate, 1)
    :
    d.endTime && d.timezone && (d.endDate || d.date)
      ? parseCalendarDateTimeToIso(`${d.endDate || d.date}T${d.endTime}`, d.timezone || "UTC")
      : null;
  return {
    title: d.title,
    description: d.description,
    category: d.schoolTemplate ? "School & classroom" : CUSTOM_EVENT_CATEGORIES[page.category],
    ...(page.sourceTemplateId ? { bodyDesignId: page.sourceTemplateId } : {}),
    ...(sourceCollection === "holidays" ? { creationCollection: "holidays-seasonal", holidayOccasion: page.sourceTemplateId?.split("--")[1] } :
      sourceCollection && ["graduations", "housewarming", "open-house", "religious-events"].includes(sourceCollection) ? { creationCollection: sourceCollection } : {}),
    ...(d.schoolTemplate ? { creationCollection: "school", schoolTemplate: d.schoolTemplate } : {}),
    customEventPage: page,
    customEventPageDraft: null,
    createdVia: "custom-event-page",
    ownership: "owned",
    primaryOutput: "event_page",
    templateId: "custom-event-page",
    heroImage: page.artwork,
    startAt: start,
    startISO: start,
    start,
    endAt: end,
    endISO: end,
    end,
    date: d.date,
    time: d.time,
    allDay: Boolean(d.date && !d.time),
    timezone,
    tz: timezone,
    timezoneSource: d.timezoneSource,
    timezoneLocation: d.timezoneLocation,
    venue: d.venue,
    location: d.location || d.venue,
    hostName: d.host,
    rsvpEnabled: d.rsvpEnabled,
    rsvpName: d.rsvpName,
    rsvpEmail: d.rsvpEmail,
    rsvpPhone: d.rsvpPhone,
    rsvpDeadline: d.rsvpDeadline,
    registryLinks: d.registryLinks,
    ...(d.scanSchedule?.kind === "school-memo" ? { scanSchedule: d.scanSchedule, ...scanScheduleHistoryFields(d.scanSchedule), visibility: "private", noindex: true } : {}),
  };
}

// Candidates cross a client-side route transition only; generation never saves a draft.
const previews = new Map<string, { page: CustomEventPage; expires: number }>();
export function stageCustomEventPage(page: CustomEventPage): string {
  for (const [key, value] of previews) if (value.expires < Date.now()) previews.delete(key);
  while (previews.size >= 3) previews.delete(previews.keys().next().value!);
  const token = crypto.randomUUID();
  previews.set(token, { page: structuredClone(page), expires: Date.now() + 10 * 60 * 1000 });
  return token;
}
export function takeCustomEventPage(
  token: string,
  category: CustomEventCategory,
): CustomEventPage | null {
  const preview = previews.get(token);
  if (!preview || preview.page.category !== category) return null;
  previews.delete(token);
  return preview.expires > Date.now() ? preview.page : null;
}
