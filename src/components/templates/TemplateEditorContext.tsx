"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useSession } from "next-auth/react";
import {
  createContext,
  type Dispatch,
  type ReactNode,
  type SetStateAction,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import AuthModal from "@/components/auth/AuthModal";
import { useUnsavedProgress } from "@/components/UnsavedProgressProvider";
import { useEventHistoryClient } from "@/lib/event-history-client";
import type { EventUrlUpdate } from "@/components/events/EventUrlEditor";
import { isEventDraft } from "@/lib/event-draft-access";
import { buildOwnerEventEditHref, ownerEventEditorReturnHref } from "@/lib/event-preview-viewport";
import { getFamilyTemplateDesign } from "@/lib/family-template-designs";
import { hydrateCreationValue } from "@/lib/create/editor-handoff";
import { attachCreationIntakeEvent, creationIntakeOwner, readCreationIntake } from "@/lib/create/creation-intake";
import type { CustomEventInformation } from "@/lib/event-custom-design";
import { trackTemplateEvent } from "@/lib/template-tracking";
import { BRIDAL_PRESETS, getPublicTemplate } from "@/lib/public-template-catalog";
import { getThemedEventDesign, getThemedEventTheme } from "@/lib/event-page-themed-designs";
import { allowsPublicSignup } from "@/lib/signup-access";
import { createEmptySignupTemplateForm, getSignupTemplateTheme } from "@/lib/signup-starters";
import { stageSignupTheme, takeSignupTheme } from "@/lib/signup-theme-handoff";
import { copySignupForm } from "@/lib/signup-editor";
import { createSignupAppearance } from "@/lib/signup-themes";
import { getSportEventPreset, getSportStyleThemeIds } from "@/lib/sport-event-presets";
import {
  getTemplateCategory,
  type TemplateCategory,
  templateEditorHref,
} from "@/lib/template-categories";
import {
  saveTemplateDraftToAccount,
  type TemplateHistoryPayload,
} from "@/lib/template-draft-handoff";
import { buildTemplateDraftPayload } from "@/lib/template-draft-payload";
import {
  type DraftValue,
  deleteTemplateDraft,
  type EditorSnapshot,
  readTemplateEditorDraft,
  replaceDraftMedia,
  prepareTemplateDraftForStorage,
  retainDraftMedia,
  type TemplateDraft,
  writeTemplateDraft,
} from "@/lib/template-draft-storage";
import type { SignupForm } from "@/types/signup";
import { validateClientUploadFile } from "@/utils/media-upload-client";
import TemplateEditorLoading from "./TemplateEditorLoading";
import styles from "./template-editor.module.css";

export { trackTemplateEvent } from "@/lib/template-tracking";
export type { TemplateHistoryPayload } from "@/lib/template-draft-handoff";
export type TemplateEditorRuntime = {
  category: TemplateCategory;
  templateId: string;
  initial: EditorSnapshot;
  authenticated: boolean;
  ready: boolean;
  busy: boolean;
  startOver: () => void;
  published?: boolean;
  hasUnpublishedChanges?: boolean;
  signupRequiresInvitation?: boolean;
  canManageCollaborators?: boolean;
  eventId?: string;
  /** Saved import metadata supplements the snapshot without replacing editable fields. */
  eventData?: Record<string, unknown>;
  historyClient?: ReturnType<typeof useEventHistoryClient>;
  publicUrlUpdated?: (update: EventUrlUpdate) => void;
  publicUrlBusyChanged?: (busy: boolean) => void;
  leave?: () => void;
  duplicateSignup?: (form: SignupForm) => void;
  record: (key: string, value: DraftValue) => void;
  discardChanges?: () => Promise<void>;
  requestSave: () => Promise<void>;
  requestPublish: (mode?: "login" | "signup") => Promise<void>;
  /** Resume the same native draft or publication path after authentication. */
  registerPublisher: (save: (publish?: boolean) => Promise<void>) => () => void;
  persist: (payload: TemplateHistoryPayload, status: "draft" | "published", options?: { navigate?: boolean; snapshot?: EditorSnapshot; showMessage?: boolean }) => Promise<string>;
  previewPhoto: (file: File) => string;
};
const Context = createContext<TemplateEditorRuntime | null>(null);
export const useTemplateEditor = () => useContext(Context);

/** Existing editors keep their state types and behavior outside the public editor. */
export function useTemplateState<S>(
  key: string,
  initial: S | (() => S),
): [S, Dispatch<SetStateAction<S>>] {
  const editor = useTemplateEditor();
  const [value, setValue] = useState<S>(() => {
    if (editor && Object.hasOwn(editor.initial, key)) return editor.initial[key] as S;
    const value = typeof initial === "function" ? (initial as () => S)() : initial;
    return hydrateCreationValue(editor?.category || "", key, value, editor?.initial.creationInformation as unknown as CustomEventInformation | undefined, editor?.templateId);
  });
  useEffect(() => {
    if (editor) editor.record(key, JSON.parse(JSON.stringify(value ?? null)) as DraftValue);
  }, [editor, key, value]);
  return [value, setValue];
}

export function useTemplateSearchParams() {
  const search = useSearchParams();
  const editor = useTemplateEditor();
  const router = useRouter();
  useEffect(() => {
    if (editor || !search?.get("edit")) return;
    let active = true;
    const id = search.get("edit");
    fetch(`/api/history/${encodeURIComponent(id || "")}`, { credentials: "include" })
      .then(async (response) => {
        if (!response.ok) return;
        const row = await response.json();
        const saved = row.data?.templateEditor;
        const category = saved && getTemplateCategory(saved.category);
        if (active && category && typeof saved.templateId === "string") {
          const href = `${templateEditorHref(category.slug, saved.templateId)}?edit=${encodeURIComponent(id || "")}`;
          router.replace(
            search.get("editor") === "menu"
              ? buildOwnerEventEditHref(
                  href,
                  ownerEventEditorReturnHref(search) || undefined,
                  search.get("eventColor") || undefined,
                )
              : href,
          );
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [editor, router, search]);
  return useMemo(() => {
    if (!editor) return search;
    const params = new URLSearchParams(search?.toString());
    params.delete("edit");
    params.delete("demo");
    params.delete("newDraft");
    params.set("templateId", editor.templateId);
    if (editor.category === "bridal-showers") params.set("occasion", "bridal-shower");
    if (editor.category === "sport-events") {
      const [sport, style] = editor.templateId.split("--");
      params.set("sport", sport);
      params.set("style", style || "stadium");
    }
    return params;
  }, [editor, search]);
}

export default function TemplateEditorProvider({
  category,
  templateId,
  children,
}: {
  category: TemplateCategory;
  templateId: string;
  children: ReactNode;
}) {
  const router = useRouter();
  const eventHistoryClient = useEventHistoryClient();
  const search = useSearchParams();
  const { data: session, status, update } = useSession();
  const authenticated = status === "authenticated";
  const [initial, setInitial] = useState<EditorSnapshot | null>(null);
  const [eventData, setEventData] = useState<Record<string, unknown> | undefined>();
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [published, setPublished] = useState(false);
  const [canManageCollaborators, setCanManageCollaborators] = useState(true);
  const [authOpen, setAuthOpen] = useState(false);
  const [resetOpen, setResetOpen] = useState(false);
  const [authMode, setAuthMode] = useState<"login" | "signup">("signup");
  const [authAction, setAuthAction] = useState<"save" | "publish">("save");
  const [publisherReady, setPublisherReady] = useState(false);
  const [storageReady, setStorageReady] = useState(true);
  const [generation, setGeneration] = useState(0);
  const [editorReady, setEditorReady] = useState(false);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const draft = useRef<TemplateDraft | null>(null);
  const [dirty, setDirty] = useState(false);
  const savedFields = useRef<Record<string, string>>({});
  const interacted = useRef(false);
  const busyRef = useRef(false);
  const pendingHandled = useRef(false);
  const publisher = useRef<((publish?: boolean) => Promise<void>) | null>(null);
  const pendingLeaveSave = useRef<{
    draftId: string;
    resolve: () => void;
    reject: (failure: Error) => void;
  } | null>(null);
  const initializedSource = useRef("");
  const mediaUrls = useRef<Record<string, string>>({});
  const remoteMedia = useRef<Record<string, string>>({});
  const firstEdit = useRef(false);
  const writeQueue = useRef<Promise<void>>(Promise.resolve());
  const recoveryTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const editId = search?.get("edit");
  const requestedDraft = search?.get("draft");
  const requestedIntake = search?.get("intake");
  const draftOwnerId = creationIntakeOwner(session?.user);
  const activeAccount = useRef<string | null>(null);
  activeAccount.current = authenticated ? draftOwnerId : null;
  const themePreview =
    category === "signup-forms" && !editId && !requestedDraft ? search?.get("themePreview") : null;
  const themeHandoff = useRef<{ token: string; form: SignupForm } | null>(null);
  const savedEventId = useRef<string | null>(null);
  const info = getTemplateCategory(category)!;
  const sourceKey = JSON.stringify([category, templateId, editId, requestedDraft, requestedIntake, themePreview]);

  const flush = useCallback(async () => {
    if (!draft.current) return;
    const current = prepareTemplateDraftForStorage({
      ...draft.current,
      snapshot: structuredClone(draft.current.snapshot),
      assets: { ...draft.current.assets },
    });
    // Serialize retention so a slower photo write cannot replace a newer edit.
    const write = writeQueue.current
      .catch(() => {})
      .then(async () => {
        await retainDraftMedia(current.snapshot, current.assets);
        if (draft.current?.id === current.id) Object.assign(draft.current.assets, current.assets);
        await writeTemplateDraft(current);
      });
    writeQueue.current = write;
    await write;
    setStorageReady(true);
  }, []);

  useEffect(() => {
    // Replacing the temporary URL after saving must not reload over newer in-memory edits.
    if (editId && savedEventId.current === editId && draft.current?.eventId === editId && (!draft.current.ownerId || draft.current.ownerId === draftOwnerId)) return;
    let cancelled = false;
    async function initialize() {
      if (draft.current && initializedSource.current === sourceKey && !editId) {
        // Credentials authentication updates the session in this tab. Keep the
        // mounted fields and photos instead of restoring an older browser copy.
        if (status === "loading") return;
        if (draft.current.ownerId && draft.current.ownerId !== draftOwnerId) {
          draft.current = null;
          setInitial(null);
          pendingLeaveSave.current?.reject(new Error("The account changed before your progress could be saved."));
          pendingLeaveSave.current = null;
          if (requestedDraft || requestedIntake) {
            throw new Error("Sign in to the account that started this browser draft.");
          }
          // An ordinary gallery entry remains usable after another account
          // signs out; its private recovery copy must not become this draft.
          setEditorReady(false);
          setDirty(false);
          setError("");
          savedFields.current = {};
          interacted.current = false;
          remoteMedia.current = {};
        } else {
          if (draftOwnerId) draft.current.ownerId = draftOwnerId;
          return;
        }
      }
      let saved: TemplateDraft | null = null;
      let loadedEventData: Record<string, unknown> | undefined;
      const intakeId = requestedIntake;
      if (intakeId && !editId) {
        if (status === "loading") return;
        const owned = await readCreationIntake(creationIntakeOwner(session?.user), intakeId);
        if (!owned) throw new Error("This creation belongs to another account or has expired. Return to Create to start again.");
      }
      if (themePreview) {
        // Let Strict Mode clean up its first effect before consuming the one-use handoff.
        await Promise.resolve();
        if (cancelled) return;
        const form =
          themeHandoff.current?.token === themePreview
            ? themeHandoff.current.form
            : takeSignupTheme(themePreview);
        if (!form) {
          router.replace("/signup-forms/templates?customTheme=1&themeExpired=1");
          return;
        }
        themeHandoff.current = { token: themePreview, form };
        saved = {
          version: 1,
          id: crypto.randomUUID(),
          category,
          templateId,
          updatedAt: Date.now(),
          assets: {},
          snapshot: { form: JSON.parse(JSON.stringify(form)) as DraftValue },
        };
      } else
        try {
          saved = await readTemplateEditorDraft(category, requestedDraft, editId, draftOwnerId);
        } catch {
          setStorageReady(false);
          setError(
            "Temporary browser storage is unavailable. Keep this tab open; email signup can save your work here.",
          );
        }
      if (editId) {
        const response = await eventHistoryClient.fetch(`/api/history/${encodeURIComponent(editId)}`, {
          credentials: "include",
        });
        if (!response.ok)
          throw new Error(
            response.status === 401
              ? "Log in to reopen this private draft."
              : "This draft is unavailable for this account.",
          );
        const row = await response.json();
        loadedEventData = row.data;
        setPublished(!isEventDraft(row.data));
        setCanManageCollaborators(row.permissions?.canManageCollaborators !== false);
        const stored = row.data?.templateEditor;
        if (!stored || stored.category !== category)
          throw new Error("This event uses a different editor.");
        if (!saved || saved.eventId !== editId || saved.templateId !== templateId || saved.hasUnsavedChanges === false)
          saved = {
            version: 1,
            id: crypto.randomUUID(),
            category,
            templateId,
            updatedAt: Date.now(),
            snapshot: {
              ...(stored.snapshot || {}),
              ...(category === "signup-forms" && row.data?.signupForm
                ? { form: row.data.signupForm }
                : {}),
            },
            signupRevision: row.data?.signupForm?.revision,
            signupRequiresInvitation:
              category === "signup-forms" &&
              !allowsPublicSignup({
                ...row.data,
                status: "published",
                draftStatus: "published",
              }),
            assets: {},
            eventId: editId,
            eventRevision: row.revision,
            hasUnsavedChanges: false,
          };
        if (typeof saved.eventRevision === "string") eventHistoryClient.remember(`/api/history/${encodeURIComponent(editId)}`, saved.eventRevision);
        else if (typeof row.revision === "string") saved.eventRevision = row.revision;
      }
      if (cancelled) return;
      if (!editId) { setPublished(false); setCanManageCollaborators(true); }
      savedEventId.current = editId || null;
      if (requestedDraft && !saved)
        setError(
          "This browser draft has expired or is unavailable. You can start again with this template.",
        );
      const current: TemplateDraft = prepareTemplateDraftForStorage(saved || {
        version: 1,
        id: crypto.randomUUID(),
        category,
        templateId,
        updatedAt: Date.now(),
        snapshot: {},
        assets: {},
      });
      remoteMedia.current = {};
      if (current.ownerId && current.ownerId !== creationIntakeOwner(session?.user)) throw new Error("Sign in to the account that started this browser draft.");
      if (draftOwnerId) current.ownerId = draftOwnerId;
      if (current.templateId !== templateId && (!requestedDraft || Boolean(intakeId))) {
        const previousTemplate = getPublicTemplate(category, current.templateId);
        const selected = getPublicTemplate(category, templateId)!;
        const raw = current.snapshot.data;
        const data = raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
        const rawTheme = data.theme;
        const theme =
          rawTheme && typeof rawTheme === "object" && !Array.isArray(rawTheme) ? rawTheme : {};
        if (category === "weddings") data.theme = { ...theme, themeId: templateId };
        if (category === "birthdays" || category === "anniversaries") {
          data.theme = { ...theme, professionalThemeId: templateId };
          current.snapshot.activeVariationId = templateId;
        }
        if (category === "gymnastics") data.pageTemplateId = templateId;
        if (category === "baby-showers" || category === "gender-reveal") {
          const design = getFamilyTemplateDesign(category, templateId);
          data.theme = { ...theme, themeId: design.themeId, font: design.font };
          data.templateId = templateId;
        }
        const themed = getThemedEventDesign(templateId);
        if (category === "bridal-showers")
          data.theme = {
            ...theme,
            themeId: themed?.id || BRIDAL_PRESETS.find((item) => item.id === templateId)?.themeId || "golden_hour",
            ...(themed ? { font: themed.id } : {}),
          };
        if (themed) data.fontFamily = themed.font;
        if (category === "sport-events") {
          const [sport, style] = templateId.split("--");
          const preset = getSportEventPreset(sport);
          current.snapshot.themeId = themed?.id || getSportStyleThemeIds(preset, style)[0];
          if (themed) {
            data.themeFontOverride = false;
            data.bodyDesignId = themed.id;
            data.theme = getThemedEventTheme(themed);
          }
          const extra = data.extra;
          data.extra = {
            ...(extra && typeof extra === "object" && !Array.isArray(extra) ? extra : {}),
            sport: preset.key,
            sportLabel: preset.label,
          };
        }
        const imageFields = ["hero", "heroImage"];
        for (const key of imageFields)
          if (data[key] === previousTemplate?.heroImage ||
            (category === "sport-events" && data[key] === "/templates/hero-images/general-sport-hero.webp")) data[key] = selected.heroImage;
        const images = data.images;
        if (
          images &&
          typeof images === "object" &&
          !Array.isArray(images) &&
          images.hero === previousTemplate?.heroImage
        )
          images.hero = selected.heroImage;
        if (category === "signup-forms") {
          const form = current.snapshot.form;
          if (form && typeof form === "object" && !Array.isArray(form)) {
            const theme = getSignupTemplateTheme(selected);
            form.appearance = JSON.parse(
              JSON.stringify(createSignupAppearance(theme.id, selected.id)),
            );
            const header = form.header;
            form.header = {
              ...(header && typeof header === "object" && !Array.isArray(header) ? header : {}),
              images: [],
              templateId: theme.headerLayout,
              backgroundImage: {
                name: selected.name,
                type: "image/webp",
                dataUrl: selected.heroImage,
              },
            };
          }
        } else current.snapshot.data = data;
        current.snapshot.activeTemplateId = templateId;
        current.templateId = templateId;
      }
      const replacements: Record<string, string> = {};
      for (const [key, blob] of Object.entries(current.assets)) {
        const url = URL.createObjectURL(blob);
        replacements[key] = url;
        mediaUrls.current[key] = url;
      }
      current.snapshot = replaceDraftMedia(current.snapshot, replacements);
      current.assets = Object.fromEntries(
        Object.entries(current.assets).map(([key, blob]) => [replacements[key] || key, blob]),
      );
      draft.current = current;
      setAuthAction(current.pendingPublish ? "publish" : "save");
      initializedSource.current = sourceKey;
      savedFields.current = themePreview
        ? { form: JSON.stringify(createEmptySignupTemplateForm()) }
        : {};
      interacted.current = Boolean(themePreview);
      setDirty(Boolean(themePreview));
      setEventData(loadedEventData);
      setInitial(current.snapshot);
      setGeneration((value) => value + 1);
      trackTemplateEvent("template_editor_view", category, templateId);
    }
    initialize().catch((failure: Error) => {
      if (!cancelled) setError(failure.message);
    });
    return () => {
      cancelled = true;
    };
  }, [category, templateId, requestedDraft, editId, themePreview, router, loadAttempt, status, draftOwnerId, requestedIntake, sourceKey]);

  useEffect(
    () => () => {
      for (const url of Object.values(mediaUrls.current)) URL.revokeObjectURL(url);
      pendingLeaveSave.current?.reject(new Error("Keep editing, then save your progress before leaving."));
      pendingLeaveSave.current = null;
    },
    [],
  );

  const record = useCallback(
    (key: string, value: DraftValue) => {
      const current = draft.current;
      if (key === "data" || key === "form") setEditorReady(true);
      if (!current) return;
      const editable = [
        "data",
        "form",
        "themeId",
        "advancedState",
        "activeTemplateId",
        "activeVariationId",
        "newHost",
        "newRegistry",
        "newEvent",
        "newItem",
        "tempHotel",
        "tempAirport",
      ].includes(key);
      if (editable && (!interacted.current || !Object.hasOwn(savedFields.current, key)))
        savedFields.current[key] = JSON.stringify(value);
      if (JSON.stringify(current.snapshot[key]) === JSON.stringify(value)) return;
      const wasPresent = Object.hasOwn(current.snapshot, key);
      current.snapshot = { ...current.snapshot, [key]: value };
      current.updatedAt = Date.now();
      if (requestedIntake && !current.eventId) {
        if (recoveryTimer.current) clearTimeout(recoveryTimer.current);
        recoveryTimer.current = setTimeout(() => {
          void flush().catch(() => setError("Browser recovery could not be updated. Keep this tab open or explicitly save a draft."));
        }, 250);
      }
      if (
        wasPresent &&
        ["data", "form", "themeId", "advancedState"].includes(key) &&
        !firstEdit.current
      ) {
        firstEdit.current = true;
        trackTemplateEvent("template_first_edit", category, templateId);
      }
      if (editable) {
        if (!Object.hasOwn(savedFields.current, key))
          savedFields.current[key] = JSON.stringify(value);
        current.hasUnsavedChanges = Object.entries(savedFields.current).some(
          ([field, saved]) => JSON.stringify(current.snapshot[field]) !== saved,
        );
        setDirty(current.hasUnsavedChanges);
      }
    },
    [category, templateId, requestedIntake, flush],
  );
  useEffect(() => () => {
    if (recoveryTimer.current) { clearTimeout(recoveryTimer.current); void flush().catch(() => {}); }
  }, [flush]);

  const persist = useCallback(
    async (payload: TemplateHistoryPayload, nextStatus: "draft" | "published", options: { navigate?: boolean; snapshot?: EditorSnapshot; showMessage?: boolean } = {}) => {
      if (busyRef.current) throw new Error("Your progress is still saving. Please wait.");
      if (!draft.current) throw new Error("Your editor is still loading.");
      if (!authenticated) throw new Error("Sign in to save your event.");
      busyRef.current = true;
      setBusy(true);
      setError("");
      setMessage("");
      try {
        const current = { ...draft.current, uploadedMedia: draft.current.uploadedMedia ||= {}, snapshot: options.snapshot || structuredClone(draft.current.snapshot) };
        const eventId = await saveTemplateDraftToAccount({
          request: (input, options) => typeof input === "string" ? eventHistoryClient.fetch(input, options) : fetch(input, options),
          draft: current,
          payload,
          category,
          templateId,
          status: nextStatus,
          authenticated,
          remoteMedia: remoteMedia.current,
          existing: current.eventId ? eventHistoryClient.read(`/api/history/${encodeURIComponent(current.eventId)}`) : null,
        });
        Object.assign(draft.current, { eventId: current.eventId, eventRevision: current.eventRevision, signupRevision: current.signupRevision, pendingSave: current.pendingSave, pendingPublish: current.pendingPublish });
        // An explicit save attaches this mounted editor to its event; changing the URL
        // must not reload the saved snapshot over edits made while the request ran.
        savedEventId.current = eventId;
        if (search?.get("intake")) void attachCreationIntakeEvent(creationIntakeOwner(session?.user), search.get("intake")!, eventId).catch(() => {});
        savedFields.current = Object.fromEntries(
          Object.keys(savedFields.current).map((key) => [
            key,
            JSON.stringify(current.snapshot[key]),
          ]),
        );
        draft.current.hasUnsavedChanges = Object.entries(savedFields.current).some(([key, saved]) => JSON.stringify(draft.current?.snapshot[key]) !== saved);
        setDirty(draft.current.hasUnsavedChanges);
        window.dispatchEvent(new CustomEvent("history:updated", { detail: { id: eventId } }));
        setPublished(nextStatus === "published");
        trackTemplateEvent(
          nextStatus === "draft" ? "template_draft_saved" : "template_published",
          category,
          templateId,
        );
        try {
          await flush();
        } catch {
          /* The server has safely retained this snapshot. */
        }
        if (options.showMessage !== false) {
          setMessage(
            nextStatus === "draft"
              ? "Draft saved. Only you and accepted co-hosts can view it until you publish."
              : "Published.",
          );
        }
        if (nextStatus === "draft") {
          // Reload reopens this exact saved event; a plain gallery entry remains a new event.
          savedEventId.current = eventId;
          themeHandoff.current = null;
          window.history.replaceState(
            null,
            "",
            `${templateEditorHref(category, templateId)}?edit=${encodeURIComponent(eventId)}`,
          );
        }
        if (nextStatus === "published" && options.navigate !== false) {
          await deleteTemplateDraft(current.id).catch(() => {});
          progress.allowNavigation(() =>
            router.push(
              category === "signup-forms"
                ? `/smart-signup-form/${eventId}?published=1`
                : `/event/${eventId}`,
            ),
          );
        }
      return eventId;
      } catch (failure) {
        // Keep successful upload URLs even when a later upload or event save fails.
        await flush().catch(() => {});
        throw failure;
      } finally {
        busyRef.current = false;
        setBusy(false);
      }
    },
    [authenticated, category, templateId, themePreview, info.historyCategory, flush, router],
  );

  const saveDraft = useCallback(async () => {
    await persist(
      buildTemplateDraftPayload(
        draft.current?.snapshot || {},
        category,
        Intl.DateTimeFormat().resolvedOptions().timeZone,
      ),
      category === "signup-forms" && published && !canManageCollaborators ? "published" : "draft",
      { navigate: false },
    );
  }, [persist, category, info.name, published, canManageCollaborators]);

  const progress = useUnsavedProgress({
    dirty: category === "signup-forms" && dirty,
    busy,
    save: async () => {
      if (!authenticated) {
        if (!draft.current) throw new Error("Your editor is still loading.");
        const beforeLeaving = new Promise<void>((resolve, reject) => {
          pendingLeaveSave.current?.reject(new Error("A newer save replaced this request."));
          pendingLeaveSave.current = { draftId: draft.current!.id, resolve, reject };
        });
        const pending = pendingLeaveSave.current;
        void requestSave().catch((failure: Error) => {
          if (pendingLeaveSave.current === pending) {
            pending?.reject(failure);
            pendingLeaveSave.current = null;
          }
        });
        return { beforeLeaving };
      }
      await saveDraft();
      setDirty(false);
    },
    discard: async () => {
      await writeQueue.current.catch(() => {});
      setDirty(false);
    },
  });

  const requestSave = useCallback(async () => {
    trackTemplateEvent("template_save_attempt", category, templateId);
    if (authenticated) {
      const save = category !== "signup-forms" && publisher.current ? publisher.current(false) : saveDraft();
      await save.catch((failure: Error) => setError(failure.message));
      return;
    }
    if (!draft.current) return;
    draft.current.pendingSave = true;
    draft.current.pendingPublish = false;
    pendingHandled.current = false;
    try {
      await flush();
    } catch {
      setStorageReady(false);
      setError(
        "Use email to save in this tab. Google signup needs working browser storage so your edits survive the redirect.",
      );
    }
    setAuthMode("signup");
    setAuthAction("save");
    setAuthOpen(true);
  }, [authenticated, category, templateId, saveDraft, flush]);

  const registerPublisher = useCallback((publish: (publish?: boolean) => Promise<void>) => {
    publisher.current = publish;
    setPublisherReady(true);
    return () => {
      if (publisher.current !== publish) return;
      publisher.current = null;
      setPublisherReady(false);
    };
  }, []);

  const requestPublish = useCallback(async (mode: "login" | "signup" = "signup") => {
    if (!draft.current || !editorReady || !publisher.current) {
      setError("Your editor is still loading. Please try publishing again in a moment.");
      return;
    }
    if (authenticated) {
      await publisher.current().catch((failure: Error) => setError(failure.message));
      return;
    }
    trackTemplateEvent("template_publish_attempt", category, templateId);
    draft.current.pendingSave = false;
    draft.current.pendingPublish = true;
    pendingHandled.current = false;
    try {
      await flush();
    } catch {
      setStorageReady(false);
      setError("Use email to publish in this tab. Google sign-in needs working browser storage so your edits survive the redirect.");
    }
    setAuthAction("publish");
    setAuthMode(mode);
    setAuthOpen(true);
  }, [authenticated, category, templateId, editorReady, flush]);

  useEffect(() => {
    const publishing = draft.current?.pendingPublish === true;
    if (
      !initial ||
      !editorReady ||
      !authenticated ||
      (!draft.current?.pendingSave && !publishing) ||
      ((publishing || category !== "signup-forms") && (!publisherReady || !publisher.current)) ||
      pendingHandled.current
    )
      return;
    pendingHandled.current = true;
    setAuthOpen(false);
    trackTemplateEvent("template_auth_completed", category, templateId);
    const pending = pendingLeaveSave.current;
    const complete = async () => {
      if (!publishing && category === "signup-forms") return saveDraft();
      const current = draft.current!;
      const nativeSave = publisher.current!;
      const owner = activeAccount.current;
      // A failed save or later login must not replay a previously requested write.
      current.pendingPublish = false;
      current.pendingSave = false;
      await flush().catch(() => {});
      if (draft.current?.id !== current.id || publisher.current !== nativeSave || !owner || activeAccount.current !== owner) {
        throw new Error("Your account or editor changed. Your edits are retained. Save again when ready.");
      }
      await nativeSave(publishing);
    };
    complete().then(() => {
      if (pending && pendingLeaveSave.current === pending && draft.current?.id === pending.draftId) {
        pendingLeaveSave.current = null;
        pending.resolve();
      }
    }).catch((failure: Error) => {
      setError(failure.message);
      if (pending && pendingLeaveSave.current === pending) {
        pendingLeaveSave.current = null;
        pending.reject(failure);
      }
    });
  }, [initial, editorReady, authenticated, category, templateId, saveDraft, publisherReady, flush]);

  const leave = useCallback(() => {
    if (window.history.length > 1) router.back();
    else router.push(draft.current?.eventId ? `/smart-signup-form/${draft.current.eventId}` : "/");
  }, [router]);

  const currentEventId = draft.current?.eventId;
  const runtime = useMemo<TemplateEditorRuntime>(
    () => ({
      category,
      templateId,
      initial: initial || {},
      authenticated,
      published,
      hasUnpublishedChanges: !published || dirty,
      signupRequiresInvitation: draft.current?.signupRequiresInvitation,
      canManageCollaborators,
      eventId: currentEventId,
      eventData,
      historyClient: eventHistoryClient,
      publicUrlBusyChanged(nextBusy) {
        busyRef.current = nextBusy;
        setBusy(nextBusy);
      },
      publicUrlUpdated(update) {
        if (draft.current?.eventId !== update.id) return;
        draft.current.eventRevision = update.revision;
        setEventData(previous => ({ ...previous, publicSlug: update.publicSlug }));
      },
      leave,
      duplicateSignup(form) {
        progress.requestLeave(() => {
          const copy = copySignupForm(form);
          if (draft.current?.signupRequiresInvitation) copy.visibility = "restricted";
          const token = stageSignupTheme(copy);
          router.push(`${templateEditorHref(category, templateId)}?themePreview=${token}`);
        });
      },
      ready: editorReady,
      busy,
      startOver: () => setResetOpen(true),
      record,
      async discardChanges() {
        if (recoveryTimer.current) {
          clearTimeout(recoveryTimer.current);
          recoveryTimer.current = null;
        }
        const discarded = draft.current;
        // Stop record/unmount flushes before awaiting any outstanding recovery write.
        draft.current = null;
        await writeQueue.current.catch(() => {});
        if (discarded) await deleteTemplateDraft(discarded.id);
        setDirty(false);
      },
      requestSave,
      requestPublish,
      registerPublisher,
      persist,
      previewPhoto(file) {
        const issue = validateClientUploadFile(file, "header");
        if (issue) {
          setError(issue);
          return "";
        }
        const url = URL.createObjectURL(file);
        mediaUrls.current[url] = url;
        if (draft.current) draft.current.assets[url] = file;
        return url;
      },
    }),
    [category, templateId, initial, eventData, eventHistoryClient, authenticated, published, dirty, canManageCollaborators, currentEventId, record, requestSave, requestPublish, registerPublisher, persist, leave, progress, router, editorReady, busy],
  );

  const returnUrl = `${templateEditorHref(category, templateId)}?${editId && !draft.current ? `edit=${encodeURIComponent(editId)}` : `draft=${draft.current?.id || ""}`}`;
  return (
    <Context.Provider value={runtime}>
      <div className={styles.shell}>
        <div data-app-surface="true" className={styles.toolbar} hidden={!error && !message && !resetOpen && (authenticated || storageReady)}>
          {!authenticated && !storageReady && (
            <p role="status" className={styles.notice}>
              Browser storage is unavailable. Keep this tab open until your draft is saved to your account.
            </p>
          )}
          {resetOpen && (
            <div
              role="group"
              aria-label="Confirm start over"
              className="mx-auto mt-3 max-w-[1500px] rounded-xl border border-[#ded5ca] bg-white p-4"
              onKeyDown={(event) => {
                if (event.key === "Escape") setResetOpen(false);
              }}
            >
              <p className="text-sm">Discard this temporary browser draft and start again?</p>
              <div className="mt-3 flex flex-wrap gap-4">
                <button
                  type="button"
                  className="rounded-full border px-4 py-2 text-sm"
                  onClick={() => setResetOpen(false)}
                >
                  Keep editing
                </button>
                <button
                  type="button"
                  className="rounded-full bg-[#59405c] px-4 py-2 text-sm text-white"
                  onClick={async () => {
                    await writeQueue.current.catch(() => {});
                    if (draft.current) await deleteTemplateDraft(draft.current.id).catch(() => {});
                    draft.current = {
                      version: 1,
                      id: crypto.randomUUID(),
                      category,
                      templateId,
                      updatedAt: Date.now(),
                      snapshot: {},
                      assets: {},
                    };
                    window.history.replaceState(null, "", templateEditorHref(category, templateId));
                    remoteMedia.current = {};
                    setEditorReady(false);
                    setPublished(false);
                    setEventData(undefined);
                    setInitial({});
                    setGeneration((n) => n + 1);
                    setMessage("");
                    setError("");
                    firstEdit.current = false;
                    savedFields.current = {};
                    interacted.current = false;
                    setDirty(false);
                    pendingHandled.current = false;
                    setResetOpen(false);
                  }}
                >
                  Discard browser draft
                </button>
              </div>
            </div>
          )}
          {error && (
            <p role="alert" className="mx-auto mt-2 max-w-[1500px] text-sm text-red-700">
              {error}{" "}
              <button
                type="button"
                className="underline"
                onClick={() =>
                  void flush()
                    .then(() => setError(""))
                    .catch((failure: Error) => setError(failure.message))
                }
              >
                Retry storage
              </button>
            </p>
          )}
          {message && (
            <p role="status" className="mx-auto mt-2 max-w-[1500px] text-sm text-green-800">
              {message}
            </p>
          )}
        </div>
        {initial ? (
          <div
            className={styles.workspace}
            onInputCapture={() => {
              interacted.current = true;
            }}
            onChangeCapture={() => {
              interacted.current = true;
            }}
            onPointerDownCapture={() => {
              interacted.current = true;
            }}
            onKeyDownCapture={() => {
              interacted.current = true;
            }}
            key={generation}
            inert={busy || authOpen || resetOpen ? true : undefined}
          >
            {children}
          </div>
        ) : (
          <TemplateEditorLoading error={Boolean(error)}>
            {editId && !authenticated && (
              <button
                type="button"
                className={styles.openingLogin}
                onClick={() => {
                  setAuthMode("login");
                  setAuthOpen(true);
                }}
              >
                Log in
              </button>
            )}
          </TemplateEditorLoading>
        )}
      </div>
      <AuthModal
        open={authOpen}
        mode={authMode}
        action={authAction}
        onClose={() => {
          setAuthOpen(false);
          if (draft.current) {
            draft.current.pendingSave = false;
            draft.current.pendingPublish = false;
          }
          pendingLeaveSave.current?.reject(new Error("Your progress has not been saved. Keep editing or sign in to save."));
          pendingLeaveSave.current = null;
          void flush().catch(() => {});
        }}
        onModeChange={setAuthMode}
        successRedirectUrl={returnUrl}
        signupIntent={info.intent}
        signupSource={category === "gymnastics" ? "gymnastics" : "snap"}
        description={
          authAction === "publish"
            ? `${authMode === "login" ? "Sign in" : "Create an account"} to publish your ${category === "signup-forms" ? "sign-up form" : "event page"}. Your current details and design will be published after authentication.`
            : category === "signup-forms"
            ? "Create an account to save your signup form and keep editing."
            : "Create an account to save your invitation and keep editing."
        }
        allowGoogleAuth={storageReady}
        onAuthenticated={async () => {
          await update();
          setAuthOpen(false);
          if (!initial) setLoadAttempt((value) => value + 1);
        }}
      />
    </Context.Provider>
  );
}
