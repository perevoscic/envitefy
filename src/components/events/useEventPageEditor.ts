"use client";

import { useEffect, useRef, useState, type Dispatch, type SetStateAction } from "react";
import {
  normalizeEventPageComposition,
  type EventPageComposition,
} from "@/lib/event-page-composition";
import { useRouter, useSearchParams } from "next/navigation";
import { useEventProgress } from "@/components/UnsavedProgressProvider";
import { useTemplateEditor } from "@/components/templates/TemplateEditorContext";
import { saveTemplateDraftToAccount } from "@/lib/template-draft-handoff";
import { buildTemplateDraftPayload } from "@/lib/template-draft-payload";
import { getPublicTemplate, getPublicTemplates } from "@/lib/public-template-catalog";
import { saveManualEventProgress } from "@/lib/manual-event-progress";
import type { TemplateCategory } from "@/lib/template-categories";
import type { EditorSnapshot, TemplateDraft } from "@/lib/template-draft-storage";
import type { createEventHistoryClient } from "@/lib/event-history-client";
import {
  eventEditorContent,
  eventEditorChangeContent,
  eventEditorPublicHref,
  persistEventEditorPayload,
  type EventEditorPayload,
} from "@/lib/event-editor";
import { ownerEventEditorReturnHref } from "@/lib/event-preview-viewport";
import { buildEventPath } from "@/utils/event-url";
import { isEventDraft } from "@/lib/event-draft-access";
import { getSession } from "next-auth/react";
import { attachCreationIntakeEvent, creationIntakeOwner, readCreationIntake, writeCreationIntake } from "@/lib/create/creation-intake";
import { creationComposition, creationNativePayload } from "@/lib/create/editor-handoff";
import { UNIFIED_CREATION_ENABLED } from "@/lib/create/release";
import type { EventUrlUpdate } from "./EventUrlEditor";
import { applyEventLocationTimezone, validEventTimeZone } from "@/lib/event-location-timezone";
import type { useEventLocationTimezone } from "./useEventLocationTimezone";
import { useEventEditorHistory } from "./useEventEditorHistory";
import { acceptedSourceBaseline, applySourceChanges, eventSourceUrl, informationSourceFacts, readSourceUpdateState, snapshotSourceFacts, snapshotWithSourceFacts, sourceUpdateCutoff, type SourceChange, type SourceUpdateState } from "@/lib/event-source-updates";

export type EventPageEditorSession = {
  eventId?: string;
  ownerActions?: { title: string; shareHref: string };
  published: boolean;
  dirty: boolean;
  busy: boolean;
  saveIntent?: "draft" | "publish" | "changes" | null;
  ready: boolean;
  calendarFields?: { date?: unknown; time?: unknown; endDate?: unknown; endTime?: unknown; timezone?: unknown };
  authenticated: boolean;
  error: string;
  message: string;
  sourceUpdates?: {
    url: string; lastCheckedAt?: string; ended: boolean; reason?: string; isEnded: () => boolean;
    current: () => Record<string, any>;
    apply: (changes: SourceChange[], previous: Record<string, any> | undefined, checkedAt: string, incoming: Record<string, any>) => void;
  };
  saveDraft: () => Promise<void>;
  saveChanges: () => Promise<void>;
  publishWithAccount?: (mode: "signup" | "login") => Promise<void>;
  cancel: () => void;
  undo?: { canUndo: boolean; last: () => void; all: () => void };
  allowNavigation: (navigate: () => void) => void;
  requestLeave: (navigate: () => void) => void;
  composition?: EventPageComposition;
  setComposition?: Dispatch<SetStateAction<EventPageComposition | undefined>>;
  urlEditor?: {
    historyClient: ReturnType<typeof createEventHistoryClient>;
    onUpdated?: (update: EventUrlUpdate) => void;
    onBusyChange: (busy: boolean) => void;
  };
};

/** Creation supplies content; every page module shares this editing lifecycle. */
export function useEventPageEditor<S extends object>({
  snapshot,
  restoreSnapshot,
  category,
  templateCategory,
  templateId,
  eventId,
  historyClient,
  ready = true,
  busy: externalBusy = false,
  onBusyChange,
  buildPayload,
  resolveForSave,
  onSaved,
  savePage,
  published: suppliedPublished,
  initialDirty = false,
  initialComposition,
  cancelHref,
}: {
  snapshot: S;
  restoreSnapshot?: (snapshot: S) => void;
  category: string;
  templateCategory?: TemplateCategory;
  templateId?: string;
  eventId?: string;
  historyClient: ReturnType<typeof createEventHistoryClient>;
  ready?: boolean;
  busy?: boolean;
  onBusyChange?: (busy: boolean) => void;
  buildPayload?: () => Promise<EventEditorPayload>;
  resolveForSave?: ReturnType<typeof useEventLocationTimezone>["resolveForSave"];
  onSaved?: (id: string) => void;
  savePage?: (publish: boolean, metadata?: { sourceUpdates?: SourceUpdateState }) => Promise<{ id: string; href: string; snapshot: object }>;
  published?: boolean;
  initialDirty?: boolean;
  initialComposition?: EventPageComposition;
  cancelHref?: string;
}): EventPageEditorSession {
  const router = useRouter();
  const search = useSearchParams();
  const template = useTemplateEditor();
  const id = useRef(eventId || template?.eventId);
  const clientDraftId = useRef<string | null>(null);
  const templateDraft = useRef<TemplateDraft | null>(null);
  const remoteMedia = useRef<Record<string, string>>({});
  const saving = useRef(false);
  const savedEventId = eventId || template?.eventId;
  if (savedEventId && savedEventId !== id.current) id.current = savedEventId;
  const [busy, setBusy] = useState(false);
  const [saveIntent, setSaveIntent] = useState<EventPageEditorSession["saveIntent"]>(null);
  const [urlBusy, setUrlBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const loaded = id.current
    ? template?.historyClient?.read(`/api/history/${encodeURIComponent(id.current)}`) || historyClient.read(`/api/history/${encodeURIComponent(id.current)}`)
    : null;
  const [sourceUpdates, setSourceUpdates] = useState<SourceUpdateState | undefined>(() =>
    readSourceUpdateState((snapshot as Record<string, any>).sourceUpdates || template?.initial.sourceUpdates || loaded?.data.sourceUpdates));
  const hydratedSource = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (hydratedSource.current === loaded?.id) return;
    if (loaded) {
      const changedEvent = Boolean(hydratedSource.current && hydratedSource.current !== loaded.id);
      hydratedSource.current = loaded.id;
      setSourceUpdates(current => (!changedEvent && current) || readSourceUpdateState(loaded.data.sourceUpdates || (loaded.data.manualEditor as Record<string, any>)?.snapshot?.sourceUpdates) || (eventSourceUrl(loaded.data) ? { version: 1, url: eventSourceUrl(loaded.data) } : undefined));
    }
  }, [loaded]);
  useEffect(() => {
    if (!loaded || sourceUpdates?.url || eventSourceUrl(loaded.data) || readSourceUpdateState((loaded.data.manualEditor as Record<string, any>)?.snapshot?.sourceUpdates)?.url) return;
    const controller = new AbortController();
    // Discovery imports can retain their original URL exclusively in the protected
    // server record. This metadata request does not start an import or source check.
    void fetch(`/api/events/${encodeURIComponent(loaded.id)}/source-updates`, {
      credentials: "include", cache: "no-store", signal: controller.signal,
    }).then(async response => {
      if (!response.ok) return;
      const metadata = await response.json();
      if (!controller.signal.aborted && metadata.eligible) {
        const restored = readSourceUpdateState({ version: 1, url: metadata.url, lastCheckedAt: metadata.lastCheckedAt });
        if (restored) setSourceUpdates(current => current || restored);
      }
    }).catch(() => {});
    return () => controller.abort();
  }, [loaded?.id, sourceUpdates?.url]);
  const canEditUrl = useRef<boolean | null>(null);
  if (loaded?.permissions?.role) canEditUrl.current = loaded.permissions.role === "owner";
  const published =
    suppliedPublished ?? template?.published ?? (loaded ? !isEventDraft(loaded.data) : false);
  const [composition, setComposition] = useState<EventPageComposition | undefined>(() =>
    normalizeEventPageComposition(template?.initial.pageComposition || initialComposition),
  );
  const [compositionReady, setCompositionReady] = useState(!id.current || Boolean(template));
  const hydratedComposition = useRef(Boolean(template) || !id.current);
  const intakeId = search?.get("intake");
  useEffect(() => {
    if (!intakeId || id.current) return;
    let active = true;
    void getSession().then(async session => {
      const intake = await readCreationIntake(creationIntakeOwner(session?.user), intakeId);
      const url = intake?.source.url;
      if (active && url) setSourceUpdates(current => current || { version: 1, url, ...(intake.source.text ? { hostNotes: intake.source.text } : {}), ...(intake.information ? { facts: informationSourceFacts(intake.information.details) } : {}) });
    }).catch(() => {});
    return () => { active = false; };
  }, [intakeId]);
  const [intakeCompositionReady, setIntakeCompositionReady] = useState(!intakeId || Boolean(id.current) || Boolean(template) || Boolean(savePage));
  useEffect(() => {
    if (!intakeId || id.current || template || intakeCompositionReady) return;
    let active = true;
    void getSession().then(async session => {
      const intake = await readCreationIntake(creationIntakeOwner(session?.user), intakeId);
      if (!active || !intake) return;
      setComposition(normalizeEventPageComposition(intake.editorSnapshot?.pageComposition) || creationComposition(intake.information));
      setIntakeCompositionReady(true);
    }).catch(() => setError("Your imported sections could not be restored. Reload this editor or return to Create."));
    return () => { active = false; };
  }, [intakeId, template, intakeCompositionReady]);
  useEffect(() => {
    if (hydratedComposition.current || !ready || !loaded) return;
    hydratedComposition.current = true;
    const draft = loaded.data.manualEditor as
      | { snapshot?: { pageComposition?: unknown } }
      | undefined;
    setComposition(
      normalizeEventPageComposition(
        draft?.snapshot?.pageComposition ?? loaded.data.eventPageComposition,
      ),
    );
    setCompositionReady(true);
  }, [loaded, ready]);
  const normalizedComposition = normalizeEventPageComposition(composition);
  const editorReady = ready && intakeCompositionReady && (Boolean(savePage) || compositionReady);
  const composedSnapshot = {
    ...(
    !savePage
      ? { ...snapshot, pageComposition: normalizedComposition ?? null }
      : snapshot),
    ...(sourceUpdates ? { sourceUpdates } : {}),
  };
  const content = eventEditorContent(composedSnapshot);
  const history = useEventEditorHistory(content, editorReady);
  const restore = (value: object) => {
    if (!restoreSnapshot) return;
    restoreSnapshot(value as S);
    setSourceUpdates(readSourceUpdateState((value as Record<string, unknown>).sourceUpdates));
    if (!savePage) setComposition(normalizeEventPageComposition((value as EditorSnapshot).pageComposition));
    setError("");
    setMessage("");
  };
  const latest = useRef<{
    snapshot: object;
    buildPayload?: (captured: EditorSnapshot) => Promise<EventEditorPayload>;
  }>({ snapshot });
  latest.current = {
    snapshot: composedSnapshot,
    buildPayload: buildPayload
      ? async (captured) => {
          const originalPayload = await buildPayload();
          const payload = applyEventLocationTimezone(
            creationNativePayload({
              ...originalPayload,
              data: { ...originalPayload.data, ...(captured.sourceUpdates ? { sourceUpdates: captured.sourceUpdates } : {}) },
            }, captured),
            (captured as { data?: Record<string, any> }).data || {},
          );
          return !savePage
            ? {
                ...payload,
                data: {
                  ...payload.data,
                  eventPageComposition: normalizeEventPageComposition(composition) ?? null,
                },
              }
            : payload;
        }
      : undefined,
  };
  useEffect(() => {
    if (!intakeId || !ready || id.current || template || !intakeCompositionReady) return;
    const timer = window.setTimeout(() => {
      void getSession().then(async session => {
        const intake = await readCreationIntake(creationIntakeOwner(session?.user), intakeId);
        if (intake) await writeCreationIntake({ ...intake, editorSnapshot: JSON.parse(JSON.stringify(latest.current.snapshot)) });
      }).catch(() => setError("Browser recovery could not be updated. Keep this tab open or explicitly save a draft."));
    }, 300);
    return () => window.clearTimeout(timer);
  }, [content, intakeId, ready, template, intakeCompositionReady]);
  useEffect(() => {
    if (template && !savePage)
      template.record(
        "pageComposition",
        composition ? JSON.parse(JSON.stringify(composition)) : null,
      );
  }, [template, composition, savePage]);
  useEffect(() => {
    if (template && sourceUpdates) template.record("sourceUpdates", JSON.parse(JSON.stringify(sourceUpdates)));
  }, [template, sourceUpdates]);

  const perform = async (publish: boolean, navigate: boolean, authMode: "signup" | "login" = "signup") => {
    if (!editorReady || externalBusy || urlBusy || saving.current)
      throw new Error("Wait for the current work to finish, then save your event.");
    if (template && !template.authenticated) {
      if (publish) await template.requestPublish(authMode);
      else await template.requestSave();
      return;
    }
    saving.current = true;
    setBusy(true);
    setSaveIntent(publish ? (published ? "changes" : "publish") : "draft");
    onBusyChange?.(true);
    setError("");
    setMessage("");
    const capturedSnapshot = JSON.parse(JSON.stringify(latest.current.snapshot)) as EditorSnapshot;
    const builder = latest.current.buildPayload;
    clientDraftId.current ||= crypto.randomUUID();
    try {
      const dateFields = (capturedSnapshot as { data?: Record<string, any> }).data;
      if ((publish || !id.current) && dateFields?.date && dateFields.time) {
        const resolved = resolveForSave
          ? await resolveForSave(dateFields, publish ? !published : "if-granted")
          : dateFields;
        if (publish && !validEventTimeZone(resolved?.timezone)) {
          throw new Error("Add the event city or full address so its local time can be confirmed.");
        }
        if (resolved) Object.assign(dateFields, resolved);
        else if (dateFields.timezone) {
          dateFields.timezone = "";
          delete dateFields.timezoneLocation;
          delete dateFields.timezoneSource;
        }
      }
      let href: string | undefined;
      let savedContent = eventEditorContent(capturedSnapshot);
      if (savePage) {
        const saved = await savePage(publish, { sourceUpdates: readSourceUpdateState(capturedSnapshot.sourceUpdates) });
        id.current = saved.id;
        href = saved.href;
        savedContent = eventEditorContent({ ...saved.snapshot, ...(capturedSnapshot.sourceUpdates ? { sourceUpdates: capturedSnapshot.sourceUpdates } : {}) });
      } else if (templateCategory && !template) {
        const selected =
          (templateId && getPublicTemplate(templateCategory, templateId)) ||
          getPublicTemplates(templateCategory)[0];
        if (!selected)
          throw new Error(
            "The selected template could not be opened. Your changes are still here.",
          );
        const current = templateDraft.current || {
          version: 1 as const,
          id: clientDraftId.current,
          category: templateCategory,
          templateId: selected.id,
          updatedAt: Date.now(),
          snapshot: {},
          assets: {},
          eventId: id.current,
        };
        current.snapshot = capturedSnapshot;
        current.updatedAt = Date.now();
        templateDraft.current = current;
        if (publish && !builder) throw new Error("This event's fields are still loading.");
        const payload =
          publish && builder
            ? await builder(capturedSnapshot)
            : buildTemplateDraftPayload(
                capturedSnapshot,
                templateCategory,
                Intl.DateTimeFormat().resolvedOptions().timeZone,
              );
        id.current = await saveTemplateDraftToAccount({
          draft: current,
          payload,
          category: templateCategory,
          templateId: selected.id,
          status: publish ? "published" : "draft",
          authenticated: true,
          remoteMedia: remoteMedia.current,
          existing: loaded,
          request: (input, options) =>
            typeof input === "string" ? historyClient.fetch(input, options) : fetch(input, options),
        });
        const row = historyClient.read(`/api/history/${encodeURIComponent(id.current)}`);
        href = row
          ? eventEditorPublicHref(row, payload.title)
          : buildEventPath(id.current, payload.title);
      } else if (publish) {
        if (!builder) throw new Error("This event's fields are still loading.");
        const payload = await builder(capturedSnapshot);
        if (template) {
          id.current = await template.persist(payload, "published", {
            navigate: false,
            snapshot: capturedSnapshot,
            showMessage: false,
          });
          const row = historyClient.read(`/api/history/${encodeURIComponent(id.current)}`);
          href = row
            ? eventEditorPublicHref(row, payload.title)
            : buildEventPath(id.current, payload.title);
        } else {
          const row = await persistEventEditorPayload({
            payload,
            eventId: id.current,
            clientDraftId: clientDraftId.current,
            historyFetch: historyClient.fetch,
            existing: loaded,
          });
          id.current = row.id;
          href = eventEditorPublicHref(row, payload.title);
        }
      } else if (template) {
        id.current = await template.persist(
          buildTemplateDraftPayload(
            capturedSnapshot,
            template.category,
            Intl.DateTimeFormat().resolvedOptions().timeZone,
          ),
          "draft",
          { navigate: false, snapshot: capturedSnapshot, showMessage: false },
        );
      } else {
        id.current = await saveManualEventProgress({
          snapshot: capturedSnapshot,
          category,
          templateId,
          eventId: id.current,
          path: window.location.pathname,
          clientDraftId: clientDraftId.current,
          historyFetch: historyClient.fetch,
        });
      }
      progress.markSaved(eventEditorChangeContent(savedContent));
      history.markSaved(savedContent);
      if (id.current) onSaved?.(id.current);
      if (intakeId && id.current) {
        const savedId = id.current;
        void getSession().then(session => attachCreationIntakeEvent(creationIntakeOwner(session?.user), intakeId, savedId)).catch(() => {});
      }
      window.dispatchEvent(new CustomEvent("history:updated", { detail: { id: id.current } }));
      setMessage(publish ? (published ? "Changes saved." : "Event published.") : "Draft saved.");
      if (navigate && publish && href)
        progress.allowNavigation(() => {
          if (search?.get("embed") === "1" && window.parent !== window)
            window.parent.postMessage(
              { type: "envitefy:discovery-edit-saved", eventId: id.current, redirectUrl: href },
              window.location.origin,
            );
          else router.push(href);
        });
      else if (!eventId && !template?.eventId && id.current) {
        const params = new URLSearchParams(search?.toString());
        params.delete("draft");
        params.delete("themePreview");
        params.delete("ready");
        params.set("edit", id.current);
        // Keep the mounted editor and its current form state after the first explicit save.
        window.history.replaceState(
          window.history.state,
          "",
          `${window.location.pathname}?${params}`,
        );
      }
    } catch (failure) {
      setError(
        failure instanceof Error
          ? failure.message
          : "Your event could not be saved. Your changes are still here.",
      );
      throw failure;
    } finally {
      saving.current = false;
      setBusy(false);
      setSaveIntent(null);
      onBusyChange?.(false);
    }
  };
  const currentPublisher = useRef<(publish?: boolean) => Promise<void>>(async () => {});
  currentPublisher.current = (publish = true) => perform(publish, publish && !published);
  const registerPublisher = template?.registerPublisher;
  useEffect(() => editorReady ? registerPublisher?.((publish) => currentPublisher.current(publish)) : undefined, [registerPublisher, editorReady]);
  const progress = useEventProgress({
    snapshot: eventEditorChangeContent(content),
    ready: editorReady,
    initialDirty,
    busy: busy || externalBusy || urlBusy,
    save: async () => {
      if (template && !template.authenticated) {
        throw new Error(
          "Choose Keep editing, then Save and continue to sign in and save your event.",
        );
      }
      await perform(published, false);
    },
    discard: async () => {
      // Recovery must not resurrect edits the host explicitly discarded.
      await template?.discardChanges?.();
      restore(history.baseline());
    },
  });
  const cancel = () => {
    const creationHref = template && !template.authenticated
      ? `/${template.category}/templates`
      : UNIFIED_CREATION_ENABLED ? "/create" : "/";
    // An explicit draft save creates an identity, but not a published page to return to.
    const href = published
      ? cancelHref ||
        ownerEventEditorReturnHref(search) ||
        (id.current
          ? buildEventPath(id.current, loaded?.title, { tab: "event" }, loaded?.public_slug)
          : creationHref)
      : creationHref;
    progress.requestLeave(() => {
      if (search?.get("embed") === "1" && window.parent !== window) {
        window.parent.postMessage(
          { type: "envitefy:discovery-preview-reset", eventId: id.current },
          window.location.origin,
        );
        try {
          window.parent.location.assign(href);
        } catch {
          router.push(href);
        }
      } else router.push(href);
    });
  };
  return {
    eventId: id.current,
    ...(loaded && canEditUrl.current === true ? {
      ownerActions: { title: loaded.title || "Event", shareHref: eventEditorPublicHref(loaded) },
    } : {}),
    published,
    dirty: progress.dirty,
    busy: busy || externalBusy || urlBusy,
    saveIntent,
    ready: editorReady,
    calendarFields: (snapshot as { data?: Record<string, unknown>; page?: { details?: Record<string, unknown> } }).data || (snapshot as { page?: { details?: Record<string, unknown> } }).page?.details,
    authenticated: template?.authenticated ?? true,
    error,
    message,
    ...(sourceUpdates && restoreSnapshot ? { sourceUpdates: {
      url: sourceUpdates.url,
      lastCheckedAt: sourceUpdates.lastCheckedAt,
      ...sourceUpdateCutoff({ ...loaded?.data, ...((snapshot as Record<string, any>).data || {}), ...((snapshot as Record<string, any>).page ? { customEventPage: (snapshot as Record<string, any>).page } : {}) }),
      isEnded: () => sourceUpdateCutoff(loaded?.data || {}).ended,
      current: () => snapshotSourceFacts(latest.current.snapshot),
      apply: (changes: SourceChange[], previous: Record<string, any> | undefined, checkedAt: string, incoming: Record<string, any>) => {
        if (saving.current || externalBusy || urlBusy) throw new Error("Wait for the current save to finish.");
        if (sourceUpdateCutoff(loaded?.data || {}).ended) throw new Error("Updates are available until the event ends.");
        const current = latest.current.snapshot as Record<string, any>;
        const facts = applySourceChanges(snapshotSourceFacts(current), changes, incoming);
        const baseline = acceptedSourceBaseline(previous, changes);
        restore(snapshotWithSourceFacts(current, facts));
        setSourceUpdates({ ...sourceUpdates, version: 1, url: sourceUpdates.url, facts: baseline, lastCheckedAt: checkedAt });
        setMessage("Updates applied to your editor. Save changes to publish them.");
      },
    } } : {}),
    saveDraft: () => perform(false, false),
    saveChanges: () => perform(true, !published),
    ...(template ? { publishWithAccount: (mode: "signup" | "login") => perform(true, true, mode) } : {}),
    cancel,
    ...(restoreSnapshot ? { undo: {
      canUndo: progress.dirty && history.canUndo,
      last: () => { if (!saving.current && !externalBusy && !urlBusy) restore(history.undo()); },
      all: () => { if (!saving.current && !externalBusy && !urlBusy) restore(history.reset()); },
    } } : {}),
    allowNavigation: progress.allowNavigation,
    requestLeave: progress.requestLeave,
    ...(template?.canManageCollaborators !== false && canEditUrl.current !== false
      ? { urlEditor: { historyClient: template?.historyClient || historyClient, onUpdated: template?.publicUrlUpdated, onBusyChange: setUrlBusy } }
      : {}),
    ...(!savePage ? { composition: normalizedComposition, setComposition } : {}),
  };
}
