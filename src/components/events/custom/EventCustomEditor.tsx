"use client";

import HeroImageEditor from "@/components/events/HeroImageEditor";
import EventAccentColorPicker from "@/components/events/EventAccentColorPicker";
import SchoolMemoDates from "@/components/SchoolMemoDates";
import { CloudSun, Link2, ListPlus, MapPinned, PanelsTopLeft } from "lucide-react";
import { useEventHistoryClient } from "@/lib/event-history-client";
import { readEventResponse } from "@/lib/event-response";
import { isEventDraft } from "@/lib/event-draft-access";
import { prepareCustomEventHeroImage } from "@/lib/custom-event-hero-image";
import { FontPairingSelect } from "@/components/design-panel/FontPairingSelect";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import {
  EventEditorInput,
  EventEditorSwitch,
  EventEditorSections,
  EventEditorToggle,
} from "@/components/events/EventEditorFields";
import EventEditorWorkspace from "@/components/events/EventEditorWorkspace";
import { useEventLocationTimezone } from "@/components/events/useEventLocationTimezone";
import { EventSectionBuilderProvider, EventSectionsReadOnly } from "@/components/events/EventSectionBuilder";
import EventSectionExtrasEditor from "@/components/events/EventSectionExtrasEditor";
import { useEventPageEditor } from "@/components/events/useEventPageEditor";
import {
  applyCustomEventWording,
  type CustomEventDetails,
  type CustomEventPage,
  customEventCategory,
  customEventGalleryHref,
  customEventSectionOrder,
  customEventWording,
  EVENT_DESIGN_FONT_PAIRS,
  normalizeCustomEventPage,
  takeCustomEventPage,
} from "@/lib/event-custom-design";
import {
  customEventFieldErrors,
  saveCustomEventPage,
  withCustomEventTimezone,
} from "@/lib/event-custom-save";
import { buildEventPath } from "@/utils/event-url";
import { EventUrlEditor } from "@/components/events/EventUrlEditor";
import CustomEventPageContent from "./CustomEventPageContent";
import CustomEventLayoutPicker from "./CustomEventLayoutPicker";
import {
  normalizeArrivalMap,
  type EventArrivalMap as EventArrivalMapData,
} from "@/lib/event-arrival-map";
import styles from "./custom-event.module.css";
import EventCustomThemeDialog from "./EventCustomThemeDialog";
import EventPageLoading from "./EventPageLoading";
import { getSession } from "next-auth/react";
import { creationIntakeOwner, readCreationIntake, writeCreationIntake } from "@/lib/create/creation-intake";

const arrivalMapSectionIndex = (details: CustomEventDetails) => {
  const candidates = details.sections.flatMap((section, index) =>
    /\bparking\b/i.test(section.title) && /\bdrop[\s-]*off\b/i.test(section.title) ? [index] : [],
  );
  return candidates.length === 1 ? candidates[0] : -1;
};

const prepareArrivalMapImage = async (source: string) => {
  const image = await prepareCustomEventHeroImage(source);
  if (image.length > 2_800_000) throw new Error("Choose a smaller map image (under 2 MB).");
  return image;
};

const editorSnapshot = (page: CustomEventPage | null) => {
  if (!page) return { page };
  const details = page.details;
  // Legacy pages omit the default layout. Compare it with the explicit default
  // produced when a host moves a section and then restores its original order.
  return {
    page: {
      ...page,
      details: {
        ...details,
        sectionLayout: details.sectionLayout ?? {
          version: 1,
          order: customEventSectionOrder(details).filter((id) =>
            id === "overview" ? Boolean(details.description.trim()) :
              id === "registry" ? details.registryLinks.length > 0 : true,
          ),
          hidden: [],
          added: [],
        },
      },
    },
  };
};

export default function EventCustomEditor({ initialPage }: { initialPage?: CustomEventPage } = {}) {
  const eventHistoryClient = useEventHistoryClient();
  const search = useSearchParams(),
    router = useRouter();
  const editId = search?.get("edit") || undefined;
  const category = customEventCategory(search?.get("category")) || "general";
  const token = search?.get("themePreview");
  const intakeId = search?.get("intake");
  const [activeSection, setActiveSection] = useState("main");
  const [page, setPage] = useState<CustomEventPage | null>(null);
  const { resolveForSave } = useEventLocationTimezone({
    data: page?.details || {},
    enabled: Boolean(page),
    setData: updater => setPage(current => {
      if (!current) return current;
      const details = typeof updater === "function" ? updater(current.details) : updater;
      return current.details === details ? current : { ...current, details };
    }),
  });
  const currentPage = useRef(page);
  currentPage.current = page;
  const [baseline, setBaseline] = useState("");
  const [operationBusy, setBusy] = useState(false);
  const [imageBusy, setImageBusy] = useState(false);
  const busy = operationBusy || imageBusy;
  const [error, setError] = useState("");
  const [validationMode, setValidationMode] = useState<"draft" | "published" | null>(null);
  const fieldErrors =
    page && validationMode ? customEventFieldErrors(page, validationMode === "published") : {};
  const focusField = (key: string) => {
    setActiveSection(
      key.startsWith("registry-")
        ? "registry"
        : key.startsWith("section-")
          ? "sections"
          : key.startsWith("rsvp")
            ? "rsvp"
            : "details",
    );
    setPreviewOnly(false);
    requestAnimationFrame(() => {
      const field = document.getElementById(`event-field-${key}`);
      field?.scrollIntoView({ block: "center", behavior: "instant" });
      field?.focus({ preventScroll: true });
    });
  };
  const fieldProps = (key: string) => ({
    id: `event-field-${key}`,
    "aria-invalid": Boolean(fieldErrors[key]),
    "aria-describedby": fieldErrors[key] ? `event-error-${key}` : undefined,
  });
  const fieldError = (key: string) =>
    fieldErrors[key] ? (
      <span id={`event-error-${key}`} className={styles.error}>
        {fieldErrors[key]}
      </span>
    ) : null;
  const [redesign, setRedesign] = useState(false);
  const [published, setPublished] = useState(false);
  const [savedPublicSlug, setSavedPublicSlug] = useState("");
  const [previewOnly, setPreviewOnly] = useState(false);
  const previewDialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = previewDialog.current;
    if (!previewOnly || !dialog) return;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    dialog.showModal();
    return () => {
      dialog.close();
      document.body.style.overflow = overflow;
    };
  }, [previewOnly]);
  const [retry, setRetry] = useState(0);
  const existing = useRef<Record<string, unknown>>({});
  const savedId = useRef<string | undefined>(editId);
  const handoff = useRef<{ token: string; page: CustomEventPage } | null>(null);
  const clientDraftId = useRef<string | null>(null);
  const saving = useRef(false);
  const preparedWording = useRef("");
  useEffect(() => {
    if (editId && savedId.current === editId && page) return;
    let cancelled = false;
    async function load() {
      setError("");
      if (initialPage && !editId) {
        setPage(withCustomEventTimezone(initialPage));
        setBaseline("");
        return;
      }
      if (editId) {
        setPage(null);
        const response = await eventHistoryClient.fetch(
          `/api/history/${encodeURIComponent(editId)}`,
          {
            credentials: "include",
          },
        );
        if (!response.ok)
          throw new Error(
            "This event page could not be opened. Sign in to its host account and retry.",
          );
        const row = await readEventResponse(response);
        const saved = normalizeCustomEventPage(
          row.data?.customEventPageDraft || row.data?.customEventPage,
        ) || (await import("@/lib/general-event-page-compat")).legacyGeneralEventPage(row.data, row.title);
        if (!saved) throw new Error("This event uses a different editor.");
        if (cancelled) return;
        existing.current = row.data;
        savedId.current = editId;
        setSavedPublicSlug(row.public_slug || row.data?.publicSlug || "");
        const initialized = withCustomEventTimezone(saved);
        setPage(initialized);
        setBaseline(JSON.stringify(initialized));
        setPublished(!isEventDraft(row.data));
      } else if (intakeId) {
        const session = await getSession();
        const intake = await readCreationIntake(creationIntakeOwner(session?.user), intakeId);
        if (cancelled) return;
        const selected = normalizeCustomEventPage(intake?.customPage) || (intake?.editorFamily === "general"
          ? (await import("@/lib/general-event-page-compat")).legacyGeneralEventPage({ ...intake.information?.details, category: "general", bodyDesignId: intake.selectedTemplateId, manualEditor: { snapshot: intake.editorSnapshot } }) : null);
        if (!selected) throw new Error("This creation belongs to another account or has expired. Return to Create to start again.");
        setPage(withCustomEventTimezone(selected));
        setBaseline("");
        preparedWording.current = JSON.stringify(customEventWording(selected.details));
      } else if (search?.get("templateId") || search?.get("collection") || search?.get("mode") === "manual") {
        const { generalTemplateEventPage } = await import("@/lib/general-event-page-compat");
        const selected = generalTemplateEventPage(search?.get("templateId"), { date: search?.get("d") || "" }, search?.get("collection"));
        if (!selected) throw new Error("This template is unavailable. Return to Create and choose another design.");
        if (!cancelled) {
          setPage(withCustomEventTimezone(selected));
          setBaseline("");
          preparedWording.current = JSON.stringify(customEventWording(selected.details));
        }
      } else {
        await Promise.resolve();
        if (cancelled) return;
        const selected =
          token &&
          (handoff.current?.token === token
            ? handoff.current.page
            : takeCustomEventPage(token, category));
        if (!selected) {
          router.replace(`${customEventGalleryHref(category)}?customTheme=1&themeExpired=1`);
          return;
        }
        handoff.current = { token: token!, page: selected };
        preparedWording.current = JSON.stringify(customEventWording(selected.details));
        setPage(withCustomEventTimezone(selected));
        setBaseline("");
      }
    }
    void load().catch((failure) => {
      if (!cancelled) setError(failure instanceof Error ? failure.message : "Please try again.");
    });
    return () => {
      cancelled = true;
    };
    // Only a route change or explicit retry initializes the editor.
  }, [category, editId, token, intakeId, router, retry, initialPage]);
  useEffect(() => {
    if (!intakeId || editId || !page) return;
    const timer = window.setTimeout(() => {
      void getSession().then(async session => {
        const intake = await readCreationIntake(creationIntakeOwner(session?.user), intakeId);
        if (intake) await writeCreationIntake({ ...intake, customPage: page });
      }).catch(() => setError("Browser recovery could not be updated. Keep this tab open or save a draft."));
    }, 300);
    return () => window.clearTimeout(timer);
  }, [editId, intakeId, page]);
  const prepareWording = async (current: CustomEventPage): Promise<CustomEventPage> => {
    const key = JSON.stringify(customEventWording(current.details));
    if (preparedWording.current === key) return current;
    const response = await fetch("/api/event-themes/generate", {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        eventId: editId || undefined,
        mode: "wording",
        category: current.category,
        prompt: "Prepare the current guest-facing wording.",
        currentDesign: current.design,
        currentDetails: current.details,
      }),
    });
    const result = await readEventResponse(response);
    if (!response.ok || !result.details)
      throw new Error(result.error || "Your wording could not be prepared. Please try again.");
    const details = applyCustomEventWording(current.details, customEventWording(result.details));
    preparedWording.current = JSON.stringify(customEventWording(details));
    return { ...current, details };
  };

  const persist = async (status: "draft" | "published", navigate = true, metadata?: { sourceUpdates?: import("@/lib/event-source-updates").SourceUpdateState }) => {
    if (!page || saving.current || imageBusy)
      throw new Error("Wait for your event page to finish saving.");
    const publishing = status === "published";
    const validate = (candidate: CustomEventPage, requireTimezone: boolean) => {
      if (!Object.keys(customEventFieldErrors(candidate, publishing, { requireTimezone })).length) return;
      setValidationMode(status);
      setError("");
      setPreviewOnly(false);
      throw new Error("Correct the highlighted fields.");
    };
    validate(page, false);
    setValidationMode(null);
    saving.current = true;
    setBusy(true);
    setError("");
    clientDraftId.current ||= crypto.randomUUID();
    try {
      let candidate = page;
      if ((publishing || !savedId.current) && page.details.date && page.details.time) {
        const resolved = await resolveForSave(page.details, publishing ? !published : "if-granted");
        if (!resolved && publishing) {
          setValidationMode(status);
          setPreviewOnly(false);
          throw new Error("Add the event city or full address so its local time can be confirmed.");
        }
        if (resolved) candidate = { ...page, details: { ...page.details, ...resolved } };
        else if (page.details.timezone) {
          candidate = { ...page, details: { ...page.details, timezone: "", timezoneLocation: undefined, timezoneSource: undefined } };
        }
        if (publishing) validate(candidate, true);
      }
      const matchesCandidate = (current: CustomEventPage | null) =>
        current === page || JSON.stringify(current) === JSON.stringify(candidate);
      const prepared = publishing ? await prepareWording(candidate) : candidate;
      if (prepared !== candidate) {
        // Retain successful wording on a later save failure, without replacing newer edits.
        setPage(current => matchesCandidate(current) ? prepared : current);
      }
      const result = await saveCustomEventPage({
        historyFetch: eventHistoryClient.fetch,
        page: prepared,
        status,
        eventId: savedId.current,
        clientDraftId: clientDraftId.current,
        existing: { ...existing.current, ...(metadata?.sourceUpdates ? { sourceUpdates: metadata.sourceUpdates } : {}) },
      });
      savedId.current = result.id;
      existing.current = result.data;
      const nextPublicSlug =
        typeof result.data.publicSlug === "string" ? result.data.publicSlug : savedPublicSlug;
      setSavedPublicSlug(nextPublicSlug);
      setPage(current => current === prepared || matchesCandidate(current) ? result.page : current);
      setBaseline(JSON.stringify(result.page));
      if (status === "published" && navigate)
        navigation.allowNavigation(() =>
          router.push(
            buildEventPath(result.id, result.page.details.title, undefined, nextPublicSlug),
          ),
        );
      else if (status === "draft") {
        if (navigate) {
          navigation.allowNavigation(() =>
            router.replace(`/event/design/customize?edit=${encodeURIComponent(result.id)}`),
          );
        }
      }

      return result;
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Your event page could not be saved.");
      throw failure;
    } finally {
      saving.current = false;
      setBusy(false);
    }
  };
  const editor = useEventPageEditor({
    snapshot: editorSnapshot(page),
    restoreSnapshot: (snapshot) => setPage(snapshot.page),
    category,
    eventId: editId,
    historyClient: eventHistoryClient,
    ready: Boolean(page),
    busy,
    published,
    initialDirty: !editId && !baseline,
    cancelHref: savedId.current
      ? buildEventPath(
          savedId.current,
          typeof existing.current.title === "string" ? existing.current.title : undefined,
          undefined,
          savedPublicSlug,
        )
      : undefined,
    savePage: async (publish, metadata) => {
      const result = await persist(publish ? "published" : "draft", false, metadata);
      return {
        id: result.id,
        href: buildEventPath(
          result.id,
          result.page.details.title,
          undefined,
          typeof result.data.publicSlug === "string" ? result.data.publicSlug : savedPublicSlug,
        ),
        snapshot: editorSnapshot(result.page),
      };
    },
  });
  const navigation = editor;

  const updateDetail = <K extends keyof CustomEventDetails>(key: K, value: CustomEventDetails[K]) =>
    setPage((previous) =>
      previous ? { ...previous, details: { ...previous.details, [key]: value } } : previous,
    );
  const updateArrivalMapSource = async (sourceImage: string, sectionIndex?: number) => {
    const current = currentPage.current;
    if (
      !current ||
      (sectionIndex === undefined && current.details.sections.some((section) => section.map))
    )
      return;
    const sections = [...current.details.sections];
    const index = sectionIndex ?? arrivalMapSectionIndex(current.details);
    if (index < 0 && sections.length >= 20) return;
    const section: CustomEventDetails["sections"][number] =
      index < 0 ? { title: "Parking & drop-off", body: "" } : sections[index];
    if (!section) return;
    const map: EventArrivalMapData = {
      version: 1,
      sourceImage,
      status: "location_unavailable",
      markers: section.map
        ? section.map.markers.map((marker) => ({ ...marker, point: null, confirmed: false }))
        : [
            { label: "Parking", kind: "parking", note: "", point: null, confirmed: false },
            {
              label: "Student drop-off",
              kind: "dropoff",
              note: "",
              point: null,
              confirmed: false,
            },
          ],
    };
    if (index < 0) sections.push({ ...section, map });
    else sections[index] = { ...section, map };
    const next = { ...current, details: { ...current.details, sections } };
    currentPage.current = next;
    setPage(next);
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/event-themes/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          eventId: editId || undefined,
          mode: "arrival-map",
          category: next.category,
          prompt: "Prepare the parking and drop-off map screenshot with the marked locations.",
          currentDesign: next.design,
          currentDetails: next.details,
          arrivalMapSection: index < 0 ? sections.length - 1 : index,
        }),
      });
      const result = await readEventResponse(response);
      const prepared = normalizeArrivalMap(result.map);
      if (!response.ok || !prepared || prepared.sourceImage !== sourceImage)
        throw new Error(result.error || "The parking map screenshot could not be prepared.");
      setPage((latest) => {
        if (!latest || latest.details.location !== next.details.location) return latest;
        return {
          ...latest,
          details: {
            ...latest.details,
            sections: latest.details.sections.map((item) =>
              item.map?.sourceImage === sourceImage ? { ...item, map: prepared } : item,
            ),
          },
        };
      });
    } catch (failure) {
      setError(
        failure instanceof Error
          ? failure.message
          : "The parking map screenshot could not be prepared.",
      );
    } finally {
      setBusy(false);
    }
  };
  if (!page && !error) return <EventPageLoading />;
  if (!page)
    return (
      <main className={styles.editor}>
        <div className={styles.loadError}>
          <p role="alert">{error}</p>
          <button
            type="button"
            className={styles.secondary}
            onClick={() => setRetry((value) => value + 1)}
          >
            Retry
          </button>
        </div>
      </main>
    );
  const d = page.details;
  const sectionName = (key: string) =>
    key === "overview"
      ? "Welcome & overview"
      : key === "registry"
        ? "Registry"
        : d.sections[Number(key.slice(8))]?.title || `Section ${Number(key.slice(8)) + 1}`;
  const field = (
    key: keyof Pick<
      CustomEventDetails,
      | "title"
      | "description"
      | "host"
      | "venue"
      | "location"
      | "date"
      | "time"
      | "endDate"
      | "endTime"
      | "rsvpName"
      | "rsvpEmail"
      | "rsvpPhone"
      | "rsvpDeadline"
    >,
    label: string,
    type = "text",
  ) => (
    <EventEditorInput
      label={label}
      id={`event-field-${key}`}
      value={d[key]}
      type={key === "description" ? "textarea" : type}
      maxLength={key === "description" ? 6000 : key === "location" ? 1000 : 300}
      error={fieldErrors[key]}
      onChange={(value) => updateDetail(key, value)}
    />
  );
  const menuWeather = (
    <EventEditorToggle
      label="Show weather"
      icon={<CloudSun size={20} />}
      checked={d.weather?.enabled === true}
      onChange={(enabled) => updateDetail("weather", { enabled, units: d.weather?.units || "f" })}
      controls={d.weather?.enabled && (
        <div className={styles.weatherUnits} role="group" aria-label="Weather units">
          {(["f", "c"] as const).map((units) => (
            <button
              type="button"
              key={units}
              aria-label={units === "f" ? "Fahrenheit" : "Celsius"}
              aria-pressed={d.weather?.units === units}
              onClick={() => updateDetail("weather", { enabled: true, units })}
            >
              {units === "f" ? "°F" : "°C"}
            </button>
          ))}
        </div>
      )}
    />
  );
  return (
    <EventSectionBuilderProvider layout={d.sectionLayout}
      initialEntries={customEventSectionOrder(d).filter((id) => id === "overview" ? Boolean(d.description.trim()) : id === "registry" ? d.registryLinks.length > 0 : true).map((id) => ({ id, label: sectionName(id) }))}
      onChange={(sectionLayout) => setPage((current) => current ? { ...current, details: { ...current.details, sectionLayout } } : current)}
      catalog={customEventSectionOrder(d).map((id) => ({ id, label: sectionName(id) }))}
      sectionLimitReached={d.sections.length >= 20}
      createSection={(content) => {
        if (d.sections.length >= 20) return undefined;
        const id = `section:${d.sections.length}`;
        setPage((current) => current ? { ...current, details: { ...current.details, sections: [...current.details.sections, content] } } : current);
        return { id, label: content.title };
      }}
      renderEditor={(id) => {
        if (id === "overview") return <EventEditorInput label="Welcome message" type="textarea" value={d.description} onChange={(value) => updateDetail("description", value)} />;
        if (id === "registry") return <>{d.registryLinks.map((link, index) => <div key={index}><EventEditorInput label="Link label" value={link.label} onChange={(label) => updateDetail("registryLinks", d.registryLinks.map((item, i) => i === index ? { ...item, label } : item))} /><EventEditorInput label="Link URL" value={link.url} onChange={(url) => updateDetail("registryLinks", d.registryLinks.map((item, i) => i === index ? { ...item, url } : item))} /></div>)}</>;
        const index = Number(id.slice(8)), section = d.sections[index];
        const updateSection = (patch: Partial<CustomEventDetails["sections"][number]>) =>
          setPage((current) => current ? {
            ...current,
            details: {
              ...current.details,
              sections: current.details.sections.map((item, i) => i === index ? { ...item, ...patch } : item),
            },
          } : current);
        return section ? <><EventEditorInput label="Title" value={section.title} maxLength={180} onChange={(title) => updateSection({ title })} /><EventEditorInput label="Section content" type="textarea" value={section.body} maxLength={6000} onChange={(body) => updateSection({ body })} /><EventSectionExtrasEditor key={id} value={section} onChange={updateSection} /></> : null;
      }}>
    <EventEditorWorkspace
      editor={editor}
      pageEditing
      viewLabels={{ page: "Close settings", controls: "Page settings" }}
      customUrlMenu={false}
      revealControls={activeSection}
      onBackWithinControls={() => {
        if (activeSection === "main") return false;
        setActiveSection("main");
        return true;
      }}
      templatesHref={customEventGalleryHref(page.category)}
      notices={
        Object.keys(fieldErrors).length > 0 ? (
          <div role="alert" className={styles.error}>
            <p>Correct these fields to continue:</p>
            {Object.entries(fieldErrors).map(([key, message]) => (
              <button
                key={key}
                type="button"
                className={styles.errorLink}
                onClick={() => focusField(key)}
              >
                {message}
              </button>
            ))}
          </div>
        ) : null
      }
      preview={
        <div className={styles.sharedPreview}>
          <CustomEventPageContent
            page={page}
            scheduleEditor={d.scanSchedule?.kind === "school-memo" ? <SchoolMemoDates schedule={d.scanSchedule}
              calendarNeedsSave={editor.dirty} onScheduleChange={(scanSchedule) => updateDetail("scanSchedule", scanSchedule)} /> : undefined}
            showGuestActions
            onGuestActionsChange={
              busy
                ? undefined
                : (guestActions) =>
                    setPage((current) =>
                      current
                        ? { ...current, details: { ...current.details, guestActions } }
                        : current,
                    )
            }
          />
        </div>
      }
      controls={(headerAction) => (
        <fieldset
          disabled={busy}
          className={styles.sharedControls}
          aria-label="Event editing controls"
        >
          <EventEditorSections
            headerAction={headerAction}
            menuContent={menuWeather}
            menuFooter={d.sections.some((section) => section.map) && (
              <EventEditorToggle
                label="Show parking map"
                icon={<MapPinned size={20} />}
                checked={d.arrivalMapEnabled !== false}
                onChange={(enabled) => updateDetail("arrivalMapEnabled", enabled ? undefined : false)}
              />
            )}
            activeSection={activeSection}
            onSectionChange={setActiveSection}
            sections={[
              ...(d.scanSchedule?.kind === "school-memo" ? [{ id: "schedule", title: "Dates from this memo", description: "Review the dates before publishing.",
                content: <SchoolMemoDates schedule={d.scanSchedule} interactive={false} onScheduleChange={(scanSchedule) => updateDetail("scanSchedule", scanSchedule)} /> }] : []),
              {
                id: "details",
                title: "Event details",
                description: "Title, welcome, host, date and location.",
                content: (
                  <>
                    {field("title", "Event title")}
                    {field("description", "Welcome & overview")}
                    {field("host", "Hosted by")}
                    <div className={styles.columns}>
                      {field("date", "Date", "date")}
                      {field("time", "Begins", "time")}
                      {field("endTime", "End time (optional)", "time")}
                      {field("endDate", "End date (optional)", "date")}
                    </div>
                    {field("venue", "Venue")}
                    {field("location", "Address or location")}
                  </>
                ),
              },
              {
                id: "design",
                title: "Design",
                description: "Typography and colors.",
                content: (
                  <>
                    <div className={styles.group}>
                      <h2>Design</h2>
                      <fieldset className={styles.field}>
                        <legend>Font style</legend>
                      <FontPairingSelect options={EVENT_DESIGN_FONT_PAIRS} value={page.design.font} onChange={(font) => setPage({ ...page, design: { ...page.design, font, fontFamily: undefined } })} />
                      </fieldset>
                      <EventAccentColorPicker
                        palette={{ id: "custom", name: page.design.name, background: page.design.colors.page,
                          foreground: page.design.colors.ink, accent: page.design.colors.accent }}
                        value={page.design.accentCombination}
                        onChange={(accentCombination) => setPage(current => current ? {
                          ...current, design: { ...current.design, accentCombination },
                        } : current)}
                      />
                      <button
                        type="button"
                        className={styles.secondary}
                        onClick={() => setRedesign(true)}
                      >
                        Redesign with Envitefy
                      </button>
                    </div>
                  </>
                ),
              },
              {
                id: "rsvp",
                title: "RSVP",
                description: "Guest response settings and contacts.",
                action: <EventEditorSwitch label="Enable RSVP" checked={d.rsvpEnabled} onChange={enabled => updateDetail("rsvpEnabled", enabled)} />,
                content: d.rsvpEnabled ? (
                  <div className={styles.group}>
                    {field("rsvpDeadline", "RSVP deadline", "date")}
                    {field("rsvpName", "RSVP contact name")}
                    {field("rsvpEmail", "RSVP email (optional)", "email")}
                    {field("rsvpPhone", "RSVP phone (optional)", "tel")}
                  </div>
                ) : null,
              },
              {
                id: "registry",
                title: "Gift List",
                description: "Gift list and registry links.",
                content: (
                  <>
                    <div className={styles.group}>
                      <h2>Registry</h2>
                      {d.registryLinks.map((link, index) => (
                        <div key={index} className={styles.group}>
                          <label className={styles.field}>
                            Label
                            <input
                              {...fieldProps(`registry-${index}-label`)}
                              value={link.label}
                              maxLength={180}
                              onChange={(e) =>
                                updateDetail(
                                  "registryLinks",
                                  d.registryLinks.map((item, i) =>
                                    i === index ? { ...item, label: e.target.value } : item,
                                  ),
                                )
                              }
                            />
                            {fieldError(`registry-${index}-label`)}
                          </label>
                          <label className={styles.field}>
                            Link
                            <input
                              {...fieldProps(`registry-${index}-url`)}
                              type="url"
                              value={link.url}
                              onChange={(e) =>
                                updateDetail(
                                  "registryLinks",
                                  d.registryLinks.map((item, i) =>
                                    i === index ? { ...item, url: e.target.value } : item,
                                  ),
                                )
                              }
                            />
                            {fieldError(`registry-${index}-url`)}
                          </label>
                          <button
                            type="button"
                            className={styles.secondary}
                            onClick={() =>
                              updateDetail(
                                "registryLinks",
                                d.registryLinks.filter((_, i) => i !== index),
                              )
                            }
                          >
                            Remove link
                          </button>
                        </div>
                      ))}
                      <button
                        type="button"
                        className={styles.secondary}
                        disabled={d.registryLinks.length >= 20}
                        onClick={() =>
                          updateDetail("registryLinks", [
                            ...d.registryLinks,
                            { label: "", url: "" },
                          ])
                        }
                      >
                        Add registry link
                      </button>
                    </div>
                  </>
                ),
              },
              {
                id: "sections",
                title: "Parking / drop-off map",
                description: "Add an arrival map for your guests.",
                icon: <ListPlus size={20} />,
                tool: true,
                content: (
                  <>
                    <div className={styles.group}>
                      {!d.sections.some((section) => section.map) &&
                        (d.sections.length >= 20 && arrivalMapSectionIndex(d) < 0 ? (
                          <button type="button" className={styles.secondary} disabled>
                            Add parking / drop-off map
                          </button>
                        ) : (
                          <HeroImageEditor
                            label="Add parking / drop-off map"
                            onBusyChange={setImageBusy}
                            prepareImage={prepareArrivalMapImage}
                            onChange={updateArrivalMapSource}
                          />
                        ))}
                    </div>
                  </>
                ),
              },
              {
                id: "layout",
                title: "Event image settings",
                description: "Upload an image and choose a design.",
                icon: <PanelsTopLeft size={20} />,
                tool: true,
                content: (
                  <>
                      <HeroImageEditor
                        label="Upload image"
                        prepareImage={prepareCustomEventHeroImage}
                        onBusyChange={setImageBusy}
                        onChange={(artwork) =>
                          setPage((current) =>
                            current
                              ? {
                                  ...current,
                                  artwork,
                                  design: {
                                    ...current.design,
                                    description: "Hero image selected by the host.",
                                  },
                                }
                              : current,
                          )
                        }
                      />
                      <p>
                        {published
                          ? "Your selected image is saved when you choose Save changes."
                          : "Your selected image is saved when you choose Save draft or Publish."}
                      </p>

                  <CustomEventLayoutPicker
                    page={page}
                    onChange={(hero) =>
                      setPage((current) =>
                        current
                          ? { ...current, design: { ...current.design, hero } }
                          : current,
                      )
                    }
                  />
                  </>
                ),
              },
              ...(editor.urlEditor
                ? [{
                    id: "link",
                    title: "Custom URL",
                    description: "Choose your shareable web address.",
                    icon: <Link2 size={20} />,
                    tool: true,
                    content: (
                      <EventUrlEditor
                        eventId={savedId.current}
                        historyClient={eventHistoryClient}
                        disabled={busy}
                        onBusyChange={setBusy}
                        onUpdated={(update) => {
                          existing.current = { ...existing.current, publicSlug: update.publicSlug };
                          setSavedPublicSlug(update.publicSlug);
                        }}
                      />
                    ),
                  }]
                : []),
            ]}
          />
        </fieldset>
      )}
    >
      {previewOnly && (
        <dialog
          ref={previewDialog}
          className={styles.pagePreviewDialog}
          aria-label="Event Page preview"
          onCancel={() => setPreviewOnly(false)}
        >
          <header className={styles.pagePreviewHeader}>
            <span>Event Page preview</span>
            <button
              type="button"
              className={styles.secondary}
              onClick={() => setPreviewOnly(false)}
            >
              Close
            </button>
          </header>
          <EventSectionsReadOnly><CustomEventPageContent page={page} showGuestActions /></EventSectionsReadOnly>
        </dialog>
      )}
      {redesign && (
        <EventCustomThemeDialog
          category={page.category}
          initialPage={page}
          onClose={() => setRedesign(false)}
          onUseDesign={(candidate) => {
            setPage((current) => (current ? { ...candidate, details: current.details } : current));
            setRedesign(false);
          }}
        />
      )}
    </EventEditorWorkspace>
    </EventSectionBuilderProvider>
  );
}
