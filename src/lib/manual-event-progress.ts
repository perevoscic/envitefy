import { readEventRsvpSettings } from "./event-rsvp-settings";
import { readEventRsvpContact } from "./event-rsvp-contact";
import { normalizeSchoolTemplate } from "./school-events";
import { normalizeScanSchedule, scanScheduleHistoryFields } from "./scan-schedule";
import { parseCalendarDateTimeToIso } from "./calendar-date-time";
import { normalizeEventPageComposition } from "./event-page-composition";
import { normalizeFootballPageText } from "./football-page-text";
import { getHolidayBackground, normalizeHolidayBackgroundChoice } from "./holiday-backgrounds";
import { replaceDraftMedia, retainDraftMedia, type EditorSnapshot } from "./template-draft-storage";

const EDITOR_PATHS = new Set([
  "/event/manual",
  "/event/general",
  "/event/special-events",
  ...[
    "general",
    "special-events",
    "appointments",
    "workshops",
    "soccer",
    "football",
    "football-season",
    "cheerleading",
    "dance-ballet",
  ].map((category) => `/event/${category}/customize`),
]);

export function manualEventEditHref(
  eventId: string,
  data: Record<string, unknown> | null | undefined,
): string | null {
  const editor = data?.manualEditor;
  if (!editor || typeof editor !== "object" || Array.isArray(editor)) return null;
  const path = (editor as Record<string, unknown>).path;
  return typeof path === "string" && EDITOR_PATHS.has(path)
    ? `${path === "/event/general" || path === "/event/general/customize" ? "/event/design/customize" : path}?edit=${encodeURIComponent(eventId)}`
    : null;
}

/** Save incomplete manual input without invoking publish validation or calendars. */
export async function saveManualEventProgress({
  eventId,
  snapshot,
  category,
  templateId,
  path,
  clientDraftId,
  historyFetch = fetch,
}: {
  eventId?: string;
  snapshot: EditorSnapshot;
  category: string;
  templateId?: string;
  path: string;
  clientDraftId: string;
  historyFetch?: (input: string, options?: RequestInit) => Promise<Response>;
}): Promise<string> {
  if (!EDITOR_PATHS.has(path)) throw new Error("This editor cannot save progress here.");
  let existing: EditorSnapshot = {};
  if (eventId) {
    const response = await historyFetch(`/api/history/${encodeURIComponent(eventId)}`, {
      credentials: "include",
    });
    if (!response.ok) throw new Error("Unable to open this event. Please retry saving.");
    const row = await response.json();
    existing = row.data || {};
  }
  const assets: Record<string, Blob> = {};
  await retainDraftMedia(snapshot, assets);
  const remoteMedia: Record<string, string> = {};
  for (const [key, file] of Object.entries(assets)) {
    const body = new FormData();
    body.set(
      "file",
      file,
      file instanceof File
        ? file.name
        : file.type === "application/pdf"
          ? "event-document.pdf"
          : "event-photo",
    );
    body.set("usage", file.type === "application/pdf" ? "attachment" : "header");
    body.set("uploadToken", `manual-${clientDraftId}`);
    if (eventId) body.set("eventId", eventId);
    const response = await fetch("/api/upload", {
      method: "POST",
      credentials: "include",
      body,
    });
    const result = await response.json();
    const url =
      result.stored?.source?.url || result.stored?.display?.url || result.eventMedia?.thumbnail;
    if (!response.ok || !result.ok || !url)
      throw new Error(result.error || "A photo could not be saved. Please retry.");
    remoteMedia[key] = url;
  }
  const saved = replaceDraftMedia(snapshot, remoteMedia);
  const raw = saved.data || saved;
  const data = raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
  // Event Page editors resolve their timezone from the venue or the permitted creation location.
  // Older manual forms use flat snapshots with browser-local times.
  const timezone = String(data.timezone || (saved.data ? "" : Intl.DateTimeFormat().resolvedOptions().timeZone));
  const date = data.date || data.whenDate;
  const time = data.time || data.startTime;
  const start = date && (!time || data.fullDay || timezone)
    ? parseCalendarDateTimeToIso(`${date}${time && !data.fullDay ? `T${time}` : ""}`, timezone)
    : null;
  const endDate = data.endDate || date;
  const end =
    endDate && data.endTime && timezone
      ? parseCalendarDateTimeToIso(`${endDate}T${data.endTime}`, timezone)
      : null;
  const title = String(data.title || "Event draft");
  const rsvpSettings = readEventRsvpSettings(data);
  const bodyDesignId = typeof data.bodyDesignId === "string" ? data.bodyDesignId : "";
  const holidayDesign = getHolidayBackground(bodyDesignId);
  const savedBackgroundChoice = normalizeHolidayBackgroundChoice(data.pageBackground);
  const matchingBackground = savedBackgroundChoice ? getHolidayBackground(bodyDesignId, savedBackgroundChoice) : undefined;
  const pageBackground = matchingBackground?.id === savedBackgroundChoice?.presetId ? savedBackgroundChoice : undefined;
  const background = pageBackground ? matchingBackground : undefined;
  const literalTheme = saved.theme && typeof saved.theme === "object" && !Array.isArray(saved.theme)
    ? saved.theme
    : existing.theme && typeof existing.theme === "object" && !Array.isArray(existing.theme)
      ? existing.theme
      : undefined;
  // Draft owner views need the same explicit appearance as the mounted editor.
  // Published events continue to receive only the new editing snapshot below.
  const holidayFields = holidayDesign ? {
    bodyDesignId,
    themeId: saved.themeId || existing.themeId || bodyDesignId,
    creationCollection: data.creationCollection || "holidays-seasonal",
    holidayOccasion: data.holidayOccasion || holidayDesign.occasion,
    pageBackground,
    ...(literalTheme || background ? {
      theme: background ? {
        ...literalTheme,
        bg: "",
        text: "text-inherit",
        accent: "text-inherit",
        bgStyle: { backgroundColor: background.page, color: background.ink },
        backgroundColor: background.page,
        ink: background.ink,
        accentColor: background.accent,
      } : literalTheme,
    } : {}),
  } : {};
  const schoolTemplate = normalizeSchoolTemplate(data.schoolTemplate);
  const schoolSchedule = normalizeScanSchedule(data.scanSchedule);
  const schoolFields = schoolTemplate || schoolSchedule?.kind === "school-memo" ? {
    category: "School & classroom", creationCollection: "school", schoolTemplate: schoolTemplate || "weekly-memo",
    bodyDesignId, themeId: saved.themeId || existing.themeId || bodyDesignId,
    ...(literalTheme ? { theme: literalTheme } : {}),
    ...(schoolSchedule?.kind === "school-memo" ? {
      scanSchedule: schoolSchedule, ...scanScheduleHistoryFields(schoolSchedule), visibility: "private", noindex: true,
    } : {}),
  } : {};
  const response = await historyFetch(
    eventId ? `/api/history/${encodeURIComponent(eventId)}` : "/api/history",
    {
      method: eventId ? "PATCH" : "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        clientDraftId,
        title: existing.status === "published" ? existing.title || title : title,
        data: {
          ...existing,
          ...(existing.status === "published"
            ? {}
            : {
                title,
                ...readEventRsvpContact(data),
                rsvpEnabled: rsvpSettings.isEnabled,
                rsvpDeadline: rsvpSettings.deadline,
                rsvp: rsvpSettings.isEnabled ? rsvpSettings.deadline : "",
                category,
                templateId,
                timezone,
                tz: timezone,
                timezoneSource: data.timezoneSource,
                timezoneLocation: data.timezoneLocation,
                venue: data.venue || null,
                location: data.location || null,
                description: data.description || data.details || null,
                heroImage: data.hero || data.headerPreviewUrl || null,
                startAt: start,
                startISO: start,
                start,
                endAt: end,
                endISO: end,
                end,
                allDay: data.fullDay || data.allDay || false,
                status: "draft",
                draftStatus: "draft",
                ownership: "owned",
                createdVia: "manual",
                createdManually: true,
                ...(saved.sourceUpdates ? { sourceUpdates: saved.sourceUpdates } : {}),
                eventPageComposition: normalizeEventPageComposition(saved.pageComposition) ?? null,
                ...holidayFields,
                ...schoolFields,
                ...(templateId === "football-season"
                  ? {
                      footballPageText: normalizeFootballPageText(data.footballPageText),
                      footballHiddenSections: data.footballHiddenSections || [],
                      pageTemplateId: saved.pageTemplateId,
                      heroImageFilterEnabled: data.heroImageFilterEnabled !== false,
                      extra: data.extra || {},
                      customFields: data.extra || {},
                      advancedSections: saved.advancedState || {},
                      guestPlanning: data.guestPlanning || {},
                      rsvpEnabled: data.rsvpEnabled === true,
                      rsvpDeadline: data.rsvpDeadline || "",
                    }
                  : {}),
              }),
          manualEditor: { path, snapshot: saved },
        },
      }),
    },
  );
  const result = await response.json();
  if (!response.ok || !result.id)
    throw new Error(result.error || "Unable to save your progress. Please try again.");
  if (!eventId && JSON.stringify(result.data?.manualEditor?.snapshot) !== JSON.stringify(saved)) {
    // A retried POST can recover a previously created identity without applying
    // newer input. Update that same owned draft before reporting success.
    return saveManualEventProgress({
      eventId: result.id,
      snapshot: saved,
      category,
      templateId,
      path,
      clientDraftId,
      historyFetch,
    });
  }
  window.dispatchEvent(new CustomEvent("history:updated", { detail: { id: result.id } }));
  return result.id;
}
