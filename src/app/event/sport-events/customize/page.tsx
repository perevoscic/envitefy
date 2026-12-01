// @ts-nocheck
"use client";
import ResponsiveEventNavigation from "@/components/events/ResponsiveEventNavigation";
import { EventEditorInput as InputGroup, EventEditorMenuCard as MenuCard, EventEditorSection as EditorLayout } from "@/components/events/EventEditorFields";
import ImportedThemeControls from "@/components/event-create/ImportedThemeControls";
import ImportedThemeArtwork from "@/components/event-create/ImportedThemeArtwork";
import { readImportedEventTheme } from "@/lib/imported-event-theme";
import { importedThemeStyle, importedSportsTheme, importedArtworkSrc, activeImportedTheme } from "@/lib/imported-event-design";
import { IMPORTED_THEME_FONTS } from "@/lib/imported-event-theme";
import EventEditorFontStyle from "@/components/events/EventEditorFontStyle";
import { useEventLocationTimezone } from "@/components/events/useEventLocationTimezone";
import EventEditorWorkspace, { EventEditorPageSettings } from "@/components/events/EventEditorWorkspace";
import EventEditorRsvpSection from "@/components/events/EventEditorRsvpSection";
import EventRsvpContactEditor from "@/components/events/EventRsvpContactEditor";
import { readEventRsvpContact } from "@/lib/event-rsvp-contact";
import { useEventPageEditor } from "@/components/events/useEventPageEditor";
import { useEventHistoryClient } from "@/lib/event-history-client";
import TemplateImageTone from "@/components/events/TemplateImageTone";

import HeroImageEditor from "@/components/events/HeroImageEditor";
import EventCanvas from "@/components/EventCanvas";

import { useProgressNavigation } from "@/components/UnsavedProgressProvider";
import { useTemplateEditor, useTemplateState, useTemplateSearchParams } from "@/components/templates/TemplateEditorContext";

import { normalizeEventGuestActions } from "@/lib/event-guest-actions";
import EventGuestActions from "@/components/event-templates/EventGuestActions";
import TemplateGalleryBackLink from "@/components/templates/TemplateGalleryBackLink";
import EventGuestPlanningEditor from "@/components/event-templates/EventGuestPlanningEditor";
import EventGuestPlanningNotes from "@/components/event-templates/EventGuestPlanningNotes";
import { type EventGuestPlanning, normalizeEventGuestPlanning, eventLocalDateParts, getEventEndLocal } from "@/lib/event-guest-planning";
import EnvitefyEventBranding from "@/components/branding/EnvitefyEventBranding";
import {
  CheckSquare,
  ChevronDown,
  ChevronUp,
  Edit2,
  MapPin,
  Palette,
  Type,
} from "lucide-react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import ScrollHandoffContainer from "@/components/ScrollHandoffContainer";
import { useMobileDrawer } from "@/hooks/useMobileDrawer";
import TemplateBodyLayout from "@/components/templates/TemplateBodyLayout";
import { getTemplateBodyPresentation } from "@/lib/template-body-presentations";
import { getDeliveredThemedEventDesign, getThemedEventTheme, isThemedEventDesignDark } from "@/lib/event-page-themed-designs";
import { getPublicTemplate } from "@/lib/public-template-catalog";
import ThemedEventHeader from "@/components/templates/ThemedEventHeader";
import { persistImageMediaValue as persistExistingImage } from "@/utils/media-upload-client";

type FieldSpec = {
  key: string;
  label: string;
  placeholder?: string;
  type?: "text" | "textarea";
};

type ThemeSpec = {
  id: string;
  name: string;
  bg: string;
  text: string;
  accent: string;
  preview: string;
};

type AdvancedSectionRenderContext = {
  state: any;
  setState: (updater: any) => void;
  setActiveView: (view: string) => void;
  inputClass: string;
  textareaClass: string;
};

type AdvancedSectionPreviewContext = {
  state: any;
  textClass: string;
  accentClass: string;
  headingShadow?: React.CSSProperties;
  bodyShadow?: React.CSSProperties;
  titleColor?: React.CSSProperties;
  headingFontStyle?: React.CSSProperties;
};

type AdvancedSectionSpec = {
  id: string;
  menuTitle: string;
  menuDesc: string;
  initialState: any;
  renderEditor: (ctx: AdvancedSectionRenderContext) => React.ReactNode;
  renderPreview?: (ctx: AdvancedSectionPreviewContext) => React.ReactNode;
};

type SimpleTemplateConfig = {
  slug: string;
  displayName: string;
  category: string;
  categoryLabel?: string;
  defaultHero: string;
  detailFields: FieldSpec[];
  themes: ThemeSpec[];
  themesExpandedByDefault?: boolean;
  rsvpCopy?: {
    menuTitle?: string;
    menuDesc?: string;
    editorTitle?: string;
    toggleLabel?: string;
    deadlineLabel?: string;
    helperText?: string;
  };
  prefill?: {
    title?: string;
    date?: string;
    time?: string;
    city?: string;
    state?: string;
    venue?: string;
    details?: string;
    hero?: string;
    rsvpEnabled?: boolean;
    rsvpDeadline?: string;
    extra?: Record<string, string>;
  };
  advancedSections?: AdvancedSectionSpec[];
};

const SPORT_FONTS = [
  {
    id: "anton",
    name: "Anton",
    css: "'Anton', 'Impact', 'Arial Black', sans-serif",
  },
  {
    id: "bebas",
    name: "Bebas Neue",
    css: "'Bebas Neue', 'Oswald', 'Arial Narrow', sans-serif",
  },
  {
    id: "oswald",
    name: "Oswald",
    css: "'Oswald', 'Bebas Neue', 'Roboto Condensed', sans-serif",
  },
  {
    id: "teko",
    name: "Teko",
    css: "'Teko', 'Bebas Neue', 'Arial Narrow', sans-serif",
  },
  {
    id: "russo-one",
    name: "Russo One",
    css: "'Russo One', 'Anton', 'Impact', sans-serif",
  },
  {
    id: "bangers",
    name: "Bangers",
    css: "'Bangers', 'Titan One', 'Comic Sans MS', cursive",
  },
  {
    id: "black-ops-one",
    name: "Black Ops One",
    css: "'Black Ops One', 'Russo One', 'Anton', sans-serif",
  },
  {
    id: "archivo-black",
    name: "Archivo Black (Impact-like)",
    css: "'Archivo Black', 'Impact', 'Anton', sans-serif",
  },
  {
    id: "chakra-petch",
    name: "Chakra Petch",
    css: "'Chakra Petch', 'Rajdhani', 'Barlow Condensed', sans-serif",
  },
  {
    id: "rajdhani",
    name: "Rajdhani",
    css: "'Rajdhani', 'Barlow Condensed', 'Roboto Condensed', sans-serif",
  },
  {
    id: "barlow-condensed",
    name: "Barlow Condensed",
    css: "'Barlow Condensed', 'Roboto Condensed', 'Arial Narrow', sans-serif",
  },
  {
    id: "league-spartan",
    name: "League Spartan",
    css: "'League Spartan', 'Montserrat', 'Arial Black', sans-serif",
  },
];

const SPORT_GOOGLE_FONT_FAMILIES = [
  "Anton",
  "Bebas+Neue",
  "Oswald:wght@400;600;700",
  "Teko:wght@500;700",
  "Russo+One",
  "Bangers",
  "Black+Ops+One",
  "Archivo+Black",
  "Chakra+Petch:wght@600;700",
  "Rajdhani:wght@500;600;700",
  "Barlow+Condensed:wght@500;700",
  "League+Spartan:wght@600;700",
];

const SPORT_GOOGLE_FONTS_URL = `https://fonts.googleapis.com/css2?family=${SPORT_GOOGLE_FONT_FAMILIES.join(
  "&family=",
)}&display=swap`;

const FONT_SIZE_OPTIONS = [
  { id: "small", label: "Small", className: "text-3xl md:text-4xl" },
  { id: "medium", label: "Medium", className: "text-4xl md:text-5xl" },
  { id: "large", label: "Large", className: "text-5xl md:text-6xl" },
];

const baseInputClass =
  "w-full p-3 rounded-lg border border-slate-200 bg-white focus:ring-2 focus:ring-indigo-500 focus:border-transparent outline-none transition-shadow";
const baseTextareaClass =
  "w-full p-3 rounded-lg border border-slate-200 bg-white focus:ring-2 focus:ring-indigo-500 focus:border-transparent outline-none transition-shadow min-h-[90px]";


const ThemeSwatch = ({
  theme,
  active,
  onClick,
}: {
  theme: ThemeSpec;
  active: boolean;
  onClick: () => void;
}) => (
  <button
    type="button"
    aria-pressed={active}
    onClick={onClick}
    className={`relative overflow-hidden rounded-lg border text-left transition-all ${
      active
        ? "border-indigo-600 ring-1 ring-indigo-600 shadow-md"
        : "border-slate-200 hover:border-slate-400 hover:shadow-sm"
    }`}
  >
    <div className={`h-12 w-full ${theme.preview} border-b border-black/5`} />
    <div className="p-3">
      <div className="text-sm font-semibold text-slate-700">{theme.name}</div>
      <div className="text-xs text-slate-400">Palette preset</div>
    </div>
  </button>
);


function buildSportSpecificConfig(
  baseConfig: SimpleTemplateConfig,
  sportPreset: ReturnType<typeof getSportEventPreset>,
  style: string | null,
): SimpleTemplateConfig {
  const preferredThemeIds = getSportStyleThemeIds(sportPreset, style);
  const themes = [
    ...preferredThemeIds
      .map((id) => baseConfig.themes.find((theme) => theme.id === id))
      .filter(Boolean),
    ...baseConfig.themes.filter((theme) => !preferredThemeIds.includes(theme.id)),
  ];

  return {
    ...baseConfig,
    slug: `sport-event-${sportPreset.key}`,
    displayName: sportPreset.routeLabel,
    category: "sport_event",
    categoryLabel: sportPreset.routeLabel,
    detailFields: baseConfig.detailFields.map((field) => {
      if (field.key === "opponent") {
        return { ...field, placeholder: sportPreset.opponentPlaceholder };
      }
      if (field.key === "league") {
        return { ...field, placeholder: sportPreset.leaguePlaceholder };
      }
      return field;
    }),
    themes: themes.length ? (themes as ThemeSpec[]) : baseConfig.themes,
    prefill: {
      ...baseConfig.prefill,
      title: sportPreset.defaultTitle,
      venue: sportPreset.venuePlaceholder,
      details: sportPreset.defaultDetails,
      extra: {
        ...baseConfig.prefill?.extra,
        sport: sportPreset.key,
        sportLabel: sportPreset.label,
      },
    },
  };
}

function createSimpleCustomizePage(baseConfig: SimpleTemplateConfig) {
  return function SimpleCustomizePage() {
  const eventHistoryClient = useEventHistoryClient();
    const templateEditor = useTemplateEditor();
  const persistImageMediaValue = async ({ value, fallbackValue }: Parameters<typeof persistExistingImage>[0]) => value || fallbackValue || null;
  const search = useTemplateSearchParams();
    const router = useRouter();
  const { allowNavigation } = useProgressNavigation();
    const [activeTemplateId, setActiveTemplateId] = useTemplateState("activeTemplateId", templateEditor?.templateId || search?.get("templateId") || `${search?.get("sport") || "football"}--${search?.get("style") || "stadium"}`);
    const themedDesign = getDeliveredThemedEventDesign(activeTemplateId);
    const sportPreset = getSportEventPreset(themedDesign?.collection || search?.get("sport") || activeTemplateId.split("--")[0]);
    const style = search?.get("style");
    const config = useMemo(
      () => {
        const result = buildSportSpecificConfig(baseConfig, sportPreset, style);
        const selected = getPublicTemplate("sport-events", activeTemplateId);
        return { ...result, defaultHero: selected?.heroImage || result.defaultHero,
          themes: themedDesign ? [getThemedEventTheme(themedDesign), ...result.themes] : result.themes,
          prefill: { ...result.prefill, hero: selected?.heroImage || result.prefill?.hero } };
      },
      [sportPreset, style, activeTemplateId, themedDesign],
    );
    const editEventId = search?.get("edit") ?? undefined;
    const defaultDate = search?.get("d") ?? undefined;
    const initialDate = useMemo(() => {
      if (!defaultDate) {
        const d = new Date();
        d.setDate(d.getDate() + 7);
        return d.toISOString().split("T")[0];
      }
      try {
        const d = new Date(defaultDate);
        return Number.isNaN(d.getTime())
          ? new Date().toISOString().split("T")[0]
          : d.toISOString().split("T")[0];
      } catch {
        return new Date().toISOString().split("T")[0];
      }
    }, [defaultDate]);

    const [data, setData] = useTemplateState("data", () => ({
      guestActions: normalizeEventGuestActions(null),
      guestPlanning: {} as EventGuestPlanning,
      endTime: "",
      endDate: "",
      title: config.prefill?.title || `${config.displayName}`,
      date: config.prefill?.date || initialDate,
      time: config.prefill?.time || "14:00",
      city: config.prefill?.city || "Chicago",
      state: config.prefill?.state || "IL",
      venue: config.prefill?.venue || "",
      details: config.prefill?.details || "Tell guests what to expect.",
      importedTheme: null,
      themeFontOverride: false,
      theme: config.themes[0],
      fontFamily: themedDesign?.font || SPORT_FONTS[0].css,
      heroImageFilterEnabled: true,
      hero: config.prefill?.hero || "",
      rsvpEnabled: config.prefill?.rsvpEnabled ?? true,
      rsvpDeadline:
        config.prefill?.rsvpDeadline ||
        (() => {
          const d = new Date();
          d.setDate(d.getDate() + 10);
          return d.toISOString().split("T")[0];
        })(),
      fontId: (config as any)?.prefill?.fontId || SPORT_FONTS[0]?.id || "anton",
      fontSize: (config as any)?.prefill?.fontSize || "medium",
      extra: { ...config.prefill?.extra, ...Object.fromEntries(
        config.detailFields.map((f) => [
          f.key,
          config.prefill?.extra?.[f.key] ?? (f.placeholder || ""),
        ]),
      ) },
    }));
    const [advancedState, setAdvancedState] = useTemplateState("advancedState", () => {
      const entries =
        config.advancedSections?.map((section) => [section.id, section.initialState]) || [];
      return Object.fromEntries(entries);
    });
    const [themeId, setThemeId] = useTemplateState("themeId", config.themes[0]?.id ?? "default-theme");
    const [activeView, setActiveView] = useTemplateState<string>("activeView", "main");
    const existingEventDataRef = useRef<Record<string, any>>({});
    const [rsvpSubmitted, setRsvpSubmitted] = useState(false);
    const [rsvpAttending, setRsvpAttending] = useState("yes");
    const [submitting, setSubmitting] = useState(false);
    const [themesExpanded, setThemesExpanded] = useState(config.themesExpandedByDefault ?? false);
    const [_loadingExisting, setLoadingExisting] = useState(false);
    const {
      mobileMenuOpen,
      openMobileMenu,
      closeMobileMenu,
      dismissMobileMenu, previewTouchHandlers,
      drawerTouchHandlers,
    } = useMobileDrawer(true, "event-actions", true);
    const fontListRef = useRef<HTMLDivElement | null>(null);
    const [fontScrollTop, setFontScrollTop] = useState(0);

    // Load shared sporty headline fonts for the general sports template
    useEffect(() => {
      let link = document.querySelector<HTMLLinkElement>('link[data-sport-fonts="true"]') || null;
      let added = false;

      if (!link) {
        link = document.createElement("link");
        link.rel = "stylesheet";
        link.setAttribute("data-sport-fonts", "true");
        added = true;
      }

      link.href = SPORT_GOOGLE_FONTS_URL;

      if (added) {
        document.head.appendChild(link);
      }

      return () => {
        if (added && link?.parentElement) {
          link.parentElement.removeChild(link);
        }
      };
    }, []);

    useEffect(() => {
      if (fontListRef.current) {
        fontListRef.current.scrollTop = fontScrollTop;
      }
    }, [fontScrollTop, data.fontId]);

    // Load existing event data when editing
    useEffect(() => {
      const loadExisting = async () => {
        if (!editEventId) return;
        setLoadingExisting(true);
        try {
          const res = await eventHistoryClient.fetch(`/api/history/${editEventId}`, {
            cache: "no-store",
          });
          if (!res.ok) {
            console.error("[Edit] Failed to load event:", res.status);
            setLoadingExisting(false);
            return;
          }
          const json = await res.json();
          const existing = json?.data || {};
          existingEventDataRef.current = existing;
          const restoredDesignId = existing.bodyDesignId || existing.templateEditor?.templateId;
          const restoredDesign = getDeliveredThemedEventDesign(restoredDesignId);
          if (restoredDesignId) setActiveTemplateId(restoredDesignId);

          const startIso = existing.start || existing.startISO || existing.startIso;
          let loadedDate: string | undefined;
          let loadedTime: string | undefined;
          if (startIso) {
            const d = new Date(startIso);
            if (!Number.isNaN(d.getTime())) {
              loadedDate = eventLocalDateParts(d.toISOString()).date;
              loadedTime = eventLocalDateParts(d.toISOString()).time;
            }
          }

          setData((prev) => ({
            ...prev,
          ...readEventRsvpContact(existing),
            title: json?.title || existing.title || prev.title,
            guestActions: normalizeEventGuestActions(existing.guestActions),
            guestPlanning: normalizeEventGuestPlanning(existing.guestPlanning),
            endTime: existing.endTime || eventLocalDateParts(existing.endISO || existing.endAt || existing.end).time,
            endDate: existing.endDate || eventLocalDateParts(existing.endISO || existing.endAt || existing.end).date,
            date: existing.date || loadedDate || prev.date,
            time: existing.time || loadedTime || prev.time,
            city: existing.city || prev.city,
            state: existing.state || prev.state,
            venue: existing.venue || existing.location || prev.venue,
            details: existing.details || existing.description || prev.details,
            heroImageFilterEnabled: existing.heroImageFilterEnabled !== false,
            importedTheme: readImportedEventTheme(existing.importedTheme),
            themeFontOverride: existing.themeFontOverride === true,
            theme: existing.theme || prev.theme,
            fontFamily: existing.fontFamily || existing.theme?.fontFamily || prev.fontFamily,
            hero: existing.heroImage || existing.hero || prev.hero,
            rsvpEnabled:
              typeof existing.rsvpEnabled === "boolean" ? existing.rsvpEnabled : prev.rsvpEnabled,
            rsvpDeadline: existing.rsvpDeadline || prev.rsvpDeadline,
            fontId:
              existing.fontId && SPORT_FONTS.find((f) => f.id === existing.fontId)
                ? existing.fontId
                : prev.fontId,
            fontSize:
              existing.fontSize && FONT_SIZE_OPTIONS.find((o) => o.id === existing.fontSize)
                ? existing.fontSize
                : prev.fontSize,
            extra: {
              ...prev.extra,
              ...(existing.extra || {}),
              ...(existing.customFields || {}),
            },
          }));

          const incomingAdvanced =
            existing.advancedSections ||
            existing.customFields?.advancedSections ||
            existing.advanced ||
            {};
          if (incomingAdvanced && Object.keys(incomingAdvanced).length) {
            setAdvancedState((prev) => ({ ...prev, ...incomingAdvanced }));
          }

          if (search?.get("intake") && style) {
            setThemeId(config.themes[0]?.id ?? "default-theme");
          } else if (restoredDesign && (!existing.themeId || existing.themeId === restoredDesign.id)) {
            setThemeId(restoredDesign.id);
          } else if (existing.themeId && config.themes.find((t) => t.id === existing.themeId)) {
            setThemeId(existing.themeId);
          } else if (existing.theme?.id && config.themes.find((t) => t.id === existing.theme.id)) {
            setThemeId(existing.theme.id);
          } else {
            setThemeId(config.themes[0]?.id ?? "default-theme");
          }

          setLoadingExisting(false);
        } catch (err) {
          console.error("[Edit] Error loading event:", err);
          setLoadingExisting(false);
          alert("Failed to load event data. Please refresh the page.");
        }
      };
      loadExisting();
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [editEventId]);
    const updateData = useCallback((field: string, value: any) => {
      setData((prev) => ({ ...prev, [field]: value }));
    }, []);

    const setAdvancedSectionState = useCallback((id: string, updater: any) => {
      setAdvancedState((prev: Record<string, any>) => {
        const current = prev?.[id];
        const next = typeof updater === "function" ? updater(current) : updater;
        return { ...prev, [id]: next };
      });
    }, []);

    const savedImportedTheme = activeImportedTheme(data.importedTheme);
    const importedTheme = savedImportedTheme?.preserveTemplateStyle ? null : savedImportedTheme;
    const currentTheme = importedSportsTheme(data.importedTheme) || config.themes.find((t) => t.id === themeId) || config.themes[0];
    const authoredTheme = !importedTheme && themedDesign && currentTheme.id === themedDesign.id;
    const authoredFont = !data.themeFontOverride && themedDesign?.font;

    const selectedFont = SPORT_FONTS.find((f) => f.id === data.fontId) || SPORT_FONTS[0];
    const selectedSize =
      FONT_SIZE_OPTIONS.find((o) => o.id === data.fontSize) || FONT_SIZE_OPTIONS[1];

    const isDarkBackground = useMemo(() => {
      if (authoredTheme && themedDesign) return isThemedEventDesignDark(themedDesign);
      const bg = currentTheme?.bg?.toLowerCase() ?? "";
      const id = currentTheme?.id?.toLowerCase() ?? "";
      const darkTokens = [
        "black",
        "slate-9",
        "stone-9",
        "neutral-9",
        "gray-9",
        "grey-9",
        "indigo-9",
        "purple-9",
        "violet-9",
        "emerald-9",
        "teal-9",
        "blue-9",
        "navy",
        "midnight",
      ];
      const hasDarkToken = darkTokens.some((token) => bg.includes(token));
      const hasDarkHex = /#0[0-9a-f]{5,}/i.test(bg);
      const idHintsDark = /(night|dark)/i.test(id);
      return hasDarkToken || hasDarkHex || idHintsDark;
    }, [currentTheme, authoredTheme, themedDesign]);


const rawTextClass = currentTheme?.text || "";
    const forceLightText = isDarkBackground && !rawTextClass.toLowerCase().includes("text-white");
    const textClass = authoredTheme ? "text-inherit" : forceLightText ? "text-white" : rawTextClass || "text-white";
    const accentClass = authoredTheme ? "text-inherit" : forceLightText ? "text-white" : currentTheme?.accent || textClass;
    const usesLightText = /text-(white|slate-50|neutral-50|gray-50)/.test(textClass);
    const headingShadow = usesLightText ? { textShadow: "0 2px 6px rgba(0,0,0,0.55)" } : undefined;
    const bodyShadow = usesLightText ? { textShadow: "0 1px 3px rgba(0,0,0,0.45)" } : undefined;
    // Title color for dark backgrounds - light gold/beige
    const titleColor = authoredTheme ? { color: themedDesign.ink } : isDarkBackground
      ? { color: "#f5e6d3" } // Light beige/gold
      : undefined;
    const headingFontStyle = {
      fontFamily: importedTheme && !data.themeFontOverride ? IMPORTED_THEME_FONTS[importedTheme.font] : authoredFont || selectedFont?.css,
      ...(headingShadow || {}),
      ...(titleColor || {}),
    };
    const headingSizeClass = selectedSize?.className || FONT_SIZE_OPTIONS[1].className;

    const locationParts = [data.venue, data.city, data.state].filter(Boolean).join(", ");
    const addressLine = "";

    const navItems = useMemo(
      () =>
        [
          { id: "details", label: "Details", enabled: true },
          { id: "rsvp", label: "RSVP", enabled: data.rsvpEnabled },
        ].filter((item) => item.enabled),
      [data.rsvpEnabled],
    );

    const [activeSection, setActiveSection] = useTemplateState<string>("activeSection", navItems[0]?.id || "details");

    useEffect(() => {
      if (!navItems.length) return;
      if (!navItems.some((i) => i.id === activeSection)) {
        setActiveSection(navItems[0].id);
      }
    }, [activeSection, navItems]);

    useEffect(() => {
      if (typeof window === "undefined" || !navItems.length) return;
      const hash = window.location.hash.replace("#", "");
      if (hash && navItems.some((i) => i.id === hash)) {
        setActiveSection(hash);
      }
    }, [navItems]);

    useEffect(() => {
      if (!navItems.length) return;

      const observer = new IntersectionObserver(
        (entries) => {
          entries.forEach((entry) => {
            if (entry.isIntersecting) {
              const id = entry.target.id;
              if (id && navItems.some((i) => i.id === id)) {
                setActiveSection(id);
                if (typeof window !== "undefined" && window.location.hash !== `#${id}`) {
                  window.history.replaceState(null, "", `#${id}`);
                }
              }
            }
          });
        },
        {
          root: null,
          rootMargin: "-25% 0px -60% 0px",
          threshold: 0,
        },
      );

      const targets = navItems
        .map((item) => document.getElementById(item.id))
        .filter(Boolean) as HTMLElement[];
      targets.forEach((el) => {
        observer.observe(el);
      });

      return () => observer.disconnect();
    }, [navItems]);

    const updateExtra = useCallback((key: string, value: string) => {
      setData((prev) => ({
        ...prev,
        extra: { ...prev.extra, [key]: value },
      }));
    }, []);

    const buildEventPayload = useCallback(async () => {
      if (data.endTime && !getEventEndLocal(data.date, data.time || "14:00", data.endTime, data.endDate)) {
        throw new Error("End time must be after the start. For an overnight event, choose the next end date.");
      }
      let startISO: string | null = null;
      let endISO: string | null = null;
      if (data.date) {
        const start = new Date(`${data.date}T${data.time || "14:00"}:00`);
        const endLocal = getEventEndLocal(data.date, data.time || "14:00", data.endTime, data.endDate);
        const end = endLocal ? new Date(endLocal) : null;
        startISO = start.toISOString();
        endISO = end?.toISOString() || null;
      }
      const heroToSave =
        (await persistImageMediaValue({
          value: data.hero,
          eventId: editEventId || undefined,
          fileName: `${config.slug}-hero.png`,
          fallbackValue: importedSportsTheme(data.importedTheme) ? "" : config.defaultHero,
        })) || (importedSportsTheme(data.importedTheme) ? "" : config.defaultHero);
      const validThemeId =
        themeId && config.themes.find((t) => t.id === themeId)
          ? themeId
          : config.themes[0]?.id || "default-theme";
      const themeToSave = importedSportsTheme(data.importedTheme) || config.themes.find((t) => t.id === validThemeId) || config.themes[0];
      const validFontId =
        data.fontId && SPORT_FONTS.find((f) => f.id === data.fontId)
          ? data.fontId
          : SPORT_FONTS[0]?.id || "anton";
      const validFontSize =
        data.fontSize && FONT_SIZE_OPTIONS.find((o) => o.id === data.fontSize)
          ? data.fontSize
          : "medium";
      const currentSelectedFont = SPORT_FONTS.find((f) => f.id === validFontId) || SPORT_FONTS[0];
      const currentSelectedSize =
        FONT_SIZE_OPTIONS.find((o) => o.id === validFontSize) || FONT_SIZE_OPTIONS[1];
      const payload: any = {
        title: data.title || config.displayName,
        data: {
          category: config.category,
          createdVia:
            existingEventDataRef.current.createdVia === "sports-discovery-v1"
              ? "sports-discovery-v1"
              : "simple-template",
          createdManually: existingEventDataRef.current.createdVia !== "sports-discovery-v1",
          primaryOutput: "event_page",
          requestedOutputs: ["event_page"],
          activityProfile: existingEventDataRef.current.activityProfile || sportPreset.key,
          eventArchetype: existingEventDataRef.current.eventArchetype || undefined,
          discoverySource: existingEventDataRef.current.discoverySource || undefined,
          startISO,
          endISO,
          endAt: endISO,
          end: endISO,
          endTime: data.endTime,
          endDate: data.endDate,
          guestActions: data.guestActions,
          guestPlanning: data.guestPlanning,
          location: locationParts || undefined,
          venue: data.venue || undefined,
          description: data.details || undefined,
          rsvp: data.rsvpEnabled ? data.rsvpDeadline || "" : "",
          rsvpEnabled: data.rsvpEnabled,
          rsvpDeadline: data.rsvpDeadline,
          numberOfGuests: 0,
          templateId: config.slug,
          bodyDesignId: activeTemplateId,
          templateConfig: {
            displayName: config.displayName,
            categoryLabel: config.categoryLabel || config.displayName,
            detailFields: config.detailFields,
            rsvpCopy: config.rsvpCopy,
          },
          customFields: {
            ...data.extra,
            advancedSections: advancedState,
          },
          advancedSections: advancedState,
          heroImageFilterEnabled: data.heroImageFilterEnabled !== false,
          importedTheme: data.importedTheme,
          themeFontOverride: data.themeFontOverride,
          heroImage: heroToSave,
          themeId: validThemeId,
          theme: themeToSave,
          fontId: validFontId,
          fontSize: validFontSize,
          fontFamily: importedSportsTheme(data.importedTheme) && !data.themeFontOverride ? IMPORTED_THEME_FONTS[data.importedTheme.font] : authoredFont || currentSelectedFont?.css,
          fontSizeClass: currentSelectedSize?.className,
          time: data.time,
          date: data.date,
        },
      };
      return payload;
    }, [data.importedTheme, data.themeFontOverride, data.heroImageFilterEnabled, templateEditor,
      submitting,
    data.date,
    data.time,
    data.title,
    data.details,
    data.guestActions,
    data.guestPlanning,
    data.endTime,
    data.endDate,
    data.venue,
    data.hero,
    data.rsvpEnabled,
    data.rsvpDeadline,
    data.extra,
      advancedState,
      locationParts,
    config.category,
    config.displayName,
    config.slug,
    config.defaultHero,
    config.detailFields,
    config.rsvpCopy,
      router,
      themeId,
    sportPreset.key,
      activeTemplateId, authoredFont,
      style,
    ]);

    const { resolveForSave } = useEventLocationTimezone({ data, setData, enabled: !_loadingExisting, saved: editEventId ? eventHistoryClient.read(`/api/history/${encodeURIComponent(editEventId)}`)?.data : undefined });
    const editor = useEventPageEditor({ resolveForSave, snapshot: { data, advancedState, themeId, activeTemplateId }, restoreSnapshot: (snapshot) => { setData(snapshot.data); setAdvancedState(snapshot.advancedState); setThemeId(snapshot.themeId); setActiveTemplateId(snapshot.activeTemplateId); }, category: config.category, templateId: activeTemplateId, eventId: editEventId, historyClient: eventHistoryClient, ready: !_loadingExisting, busy: false, onBusyChange: setSubmitting, buildPayload: buildEventPayload, templateCategory: "sport-events" });

    const rsvpCopy = {
      menuTitle: config.rsvpCopy?.menuTitle || "RSVP",
      menuDesc: config.rsvpCopy?.menuDesc || "RSVP settings.",
      editorTitle: config.rsvpCopy?.editorTitle || "RSVP",
      toggleLabel: config.rsvpCopy?.toggleLabel || "Enable RSVP",
      deadlineLabel: config.rsvpCopy?.deadlineLabel || "RSVP Deadline",
      helperText:
        config.rsvpCopy?.helperText || "The RSVP card in the preview updates with these settings.",
    };

    const buildEventDetails = () => {
      const title = data.title || config.displayName;
      let start: Date | null = null;
      if (data.date) {
        const tentative = new Date(`${data.date}T${data.time || "14:00"}`);
        if (!Number.isNaN(tentative.getTime())) start = tentative;
      }
      if (!start) start = new Date();
      const endLocal = getEventEndLocal(data.date, data.time || "14:00", data.endTime, data.endDate);
          const end = endLocal ? new Date(endLocal) : start;
      const location = [data.venue, data.city, data.state].filter(Boolean).join(", ");
      const description = data.details || "";
      return { title, start, end, location, description };
    };

    const _handleShare = () => {
      const details = buildEventDetails();
      const shareUrl = typeof window !== "undefined" ? window.location.href : undefined;
      if (typeof navigator !== "undefined" && (navigator as any).share && shareUrl) {
        (navigator as any)
          .share({
            title: details.title,
            text: details.description || details.location || details.title,
            url: shareUrl,
          })
          .catch(() => {
            window.open(shareUrl, "_blank", "noopener,noreferrer");
          });
      } else if (shareUrl) {
        window.open(shareUrl, "_blank", "noopener,noreferrer");
      }
    };

    const renderMainMenu = () => (
      <div className="space-y-4 animate-fade-in pb-8 flex flex-col items-center">
        <div className="mb-2 w-full max-w-sm text-center">
          {!editEventId && (
            <TemplateGalleryBackLink href="/sport-events/templates">
              All sports designs
            </TemplateGalleryBackLink>
          )}
          <EditorLayout title="Edit event page" showBack={false}>{null}</EditorLayout>
          <p className="text-slate-500 text-sm">
            Customize every aspect of your {config.displayName.toLowerCase()} site.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-3 w-full max-w-sm">
          <MenuCard
            title="Headline"
            desc="Title, date, location."
            icon={<Type size={18} />}
            onClick={() => setActiveView("headline")}
          />
          <MenuCard title="Design" icon={<Type size={18} />} desc="Choose your design and theme." onClick={() => setActiveView("design")} />
          <EventEditorPageSettings />

          <MenuCard
            title="Details"
            desc="Description and category specifics."
            icon={<Edit2 size={18} />}
            onClick={() => setActiveView("details")}
          />
          <MenuCard
            title={rsvpCopy.menuTitle}
            desc={rsvpCopy.menuDesc}
            icon={<CheckSquare size={18} />}
            onClick={() => setActiveView("rsvp")}
          />
          {config.advancedSections?.map((section) => (
            <MenuCard
              key={section.id}
              title={section.menuTitle}
              desc={section.menuDesc}
              icon={<Edit2 size={18} />}
              onClick={() => setActiveView(section.id)}
            />
          ))}
        </div>
      </div>
    );

    const handleBackToMain = useCallback(() => {
      setActiveView("main");
    }, []);

    const renderHeadlineEditor = useMemo(
      () => (
        <EditorLayout title="Headline" onBack={handleBackToMain} showBack>
          <div className="space-y-6">
            <InputGroup
              key="title"
              label="Headline"
              value={data.title}
              onChange={(v) => updateData("title", v)}
              placeholder={`${config.displayName} title`}
            />

            <div className="grid grid-cols-2 gap-4">
              <InputGroup
                key="date"
                label="Date"
                type="date"
                value={data.date}
                onChange={(v) => updateData("date", v)}
              />
              <InputGroup
                key="time"
                label="Time"
                type="time"
                value={data.time}
                onChange={(v) => updateData("time", v)}
              />
            </div>

            <InputGroup
              key="venue"
              label="Venue"
              value={data.venue}
              onChange={(v) => updateData("venue", v)}
              placeholder="Venue name (optional)"
            />
          </div>
        </EditorLayout>
      ),
      [
        data.title,
        data.date,
        data.time,
        data.venue,
        data.city,
        data.state,
        updateData,
        handleBackToMain,
        config.displayName,
      ],
    );

    const renderDesignEditor = () => (
      <EditorLayout title="Design" onBack={() => setActiveView("main")} showBack>
        <EventEditorFontStyle />
        <div className="space-y-3">
          <ImportedThemeControls eventId={editEventId || templateEditor?.eventId || editor.eventId} value={data.importedTheme} context={{ title: data.title, sport: sportPreset.key, city: data.city, seed: editEventId || data.title }} onChange={(importedTheme) => setData(prev => ({ ...prev, importedTheme }))} />
          <button
            onClick={() => setThemesExpanded(!themesExpanded)}
            className="w-full flex items-center justify-between text-xs font-bold text-slate-500 uppercase tracking-wider mb-2 hover:text-slate-700 transition-colors"
          >
            <div className="flex items-center gap-2">
              <Palette size={16} /> Theme ({config.themes.length})
            </div>
            {themesExpanded ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
          </button>
          {themesExpanded && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-h-none overflow-visible pr-1">
              {readImportedEventTheme(data.importedTheme) && <button type="button" aria-pressed={Boolean(importedTheme)}
                onClick={() => setData(previous => ({ ...previous, importedTheme: previous.importedTheme ? {
                  ...previous.importedTheme, enabled: true, preserveTemplateStyle: undefined,
                } : null }))}
                className={`flex min-h-11 items-center gap-3 rounded-lg border p-3 text-left ${importedTheme ? "border-indigo-600 bg-indigo-50" : "border-slate-200 hover:border-indigo-300"}`}>
                <span>Custom</span>
              </button>}
              {config.themes.map((theme) => (
                <ThemeSwatch
                  key={theme.id}
                  theme={theme}
                  active={!importedTheme && themeId === theme.id}
                  onClick={() => { setThemeId(theme.id); setData(prev => ({ ...prev, theme, importedTheme: prev.importedTheme ? {
                    ...prev.importedTheme, enabled: true, preserveTemplateStyle: true, templateColorCombination: undefined,
                  } : null })); }}
                />
              ))}
            </div>
          )}
          {!themesExpanded && (
            <div className="flex items-center gap-2 text-sm text-slate-600">
              <div
                className={`w-3 h-3 rounded-full border shadow-sm ${
                  currentTheme.preview?.split(" ")[0] || "bg-slate-200"
                }`}
              ></div>
              <span>Current theme: {importedTheme ? "Custom" : currentTheme.name}</span>
            </div>
          )}

          <div className="pt-4 space-y-2">
            <div className="flex items-center justify-between">
              <p className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Typography
              </p>
            </div>
            <div
              ref={fontListRef}
              className="grid grid-cols-2 gap-3 max-h-none overflow-visible pr-1"
            >
              {SPORT_FONTS.map((f) => (
                <button
                  key={f.id}
                  onClick={() => {
                    setFontScrollTop(fontListRef.current?.scrollTop || 0);
                    setData((p) => ({ ...p, fontId: f.id, fontFamily: f.css, themeFontOverride: true }));
                  }}
                  className={`border rounded-lg p-3 text-left transition-colors ${
                    data.fontId === f.id
                      ? "border-indigo-600 bg-indigo-50"
                      : "border-slate-200 hover:border-indigo-300"
                  }`}
                >
                  <div className="text-base font-semibold" style={{ fontFamily: f.css }}>
                    {f.name}
                  </div>
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="text-xs font-bold text-slate-400 uppercase tracking-wider mb-3 block">
              Text Size
            </label>
            <div className="grid grid-cols-3 gap-2 bg-slate-100 p-1 rounded-lg">
              {["small", "medium", "large"].map((size) => (
                <button
                  key={size}
                  onClick={() => setData((p) => ({ ...p, fontSize: size }))}
                  className={`py-2 text-sm font-medium rounded-md transition-all capitalize ${
                    data.fontSize === size
                      ? "bg-white text-indigo-600 shadow-sm"
                      : "text-slate-500 hover:text-slate-700"
                  }`}
                >
                  {size}
                </button>
              ))}
            </div>
          </div>
        </div>
      </EditorLayout>
    );

    const renderDetailsEditor = () => (
      <EditorLayout title="Details" onBack={() => setActiveView("main")} showBack>
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <label className="block text-sm font-medium text-slate-700">
              End time (optional)
              <input type="time" value={data.endTime} onChange={(event) => setData((prev) => ({ ...prev, endTime: event.target.value }))} className="mt-1 w-full rounded-lg border border-slate-300 bg-white p-2 text-slate-900" />
            </label>
            <label className="block text-sm font-medium text-slate-700">
              End date (if different)
              <input type="date" min={data.date || undefined} value={data.endDate} onChange={(event) => setData((prev) => ({ ...prev, endDate: event.target.value }))} className="mt-1 w-full rounded-lg border border-slate-300 bg-white p-2 text-slate-900" />
            </label>
          </div>
          {data.endTime && !getEventEndLocal(data.date, data.time || "14:00", data.endTime, data.endDate) ? (
            <p role="alert" className="text-sm text-red-700">End time must be after the start. For an overnight event, choose the next end date.</p>
          ) : null}
          <EventGuestPlanningEditor category="sport-events" value={data.guestPlanning} onChange={(guestPlanning) => setData((prev) => ({ ...prev, guestPlanning }))} />

          <InputGroup
            label="Description"
            type="textarea"
            value={data.details}
            onChange={(v) => updateData("details", v)}
            placeholder="Tell guests what to expect."
          />

          <InputGroup
            label="Category"
            value={config.categoryLabel || config.displayName}
            onChange={() => {}}
            readOnly
          />

          <div className="grid grid-cols-1 gap-4">
            {config.detailFields.map((field) => (
              <InputGroup
                key={field.key}
                label={field.label}
                type={field.type === "textarea" ? "textarea" : "text"}
                value={data.extra[field.key] || ""}
                onChange={(v) => updateExtra(field.key, v)}
                placeholder={field.placeholder}
              />
            ))}
          </div>
        </div>
      </EditorLayout>
    );

    const renderRsvpEditor = () => (
      <EventEditorRsvpSection title={rsvpCopy.editorTitle} toggleLabel={rsvpCopy.toggleLabel} enabled={data.rsvpEnabled} onEnabledChange={enabled => setData(previous => ({ ...previous, rsvpEnabled: enabled }))} onBack={() => setActiveView("main")}>
        <div className="space-y-6">



          <InputGroup
            label={rsvpCopy.deadlineLabel}
            type="date"
            value={data.rsvpDeadline}
            onChange={(v) => updateData("rsvpDeadline", v)}
            placeholder="Set a deadline"
          />

          <EventRsvpContactEditor value={data} onChange={(patch) => setData(previous => ({ ...previous, ...patch }))} />

          <div className="bg-blue-50 p-4 rounded-md text-blue-800 text-sm">
            <strong>Preview:</strong> {rsvpCopy.helperText}
          </div>
        </div>
      </EventEditorRsvpSection>
    );

    const renderAdvancedEditor = (section: AdvancedSectionSpec) => (
      <EditorLayout title={section.menuTitle} onBack={() => setActiveView("main")} showBack>
        {section.renderEditor({
          state: advancedState?.[section.id],
          setState: (updater: any) => setAdvancedSectionState(section.id, updater),
          setActiveView,
          inputClass: baseInputClass,
          textareaClass: baseTextareaClass,
        })}
      </EditorLayout>
    );

    const infoLine = (
      <div
        className={`flex flex-col md:flex-row md:items-center gap-2 md:gap-4 text-base font-medium opacity-90 ${textClass}`}
        style={bodyShadow}
      >
        <span>
          {new Date(data.date).toLocaleDateString("en-US", {
            month: "long",
            day: "numeric",
            year: "numeric",
          })}
        </span>
        <span className="hidden md:inline-block w-1 h-1 rounded-full bg-current opacity-50"></span>
        <span>{data.time}</span>
        {locationParts && (
          <>
            <span className="hidden md:inline-block w-1 h-1 rounded-full bg-current opacity-50"></span>
            <span className="md:truncate">{locationParts}</span>
          </>
        )}
      </div>
    );

    return (
      <EventEditorWorkspace onBackWithinControls={() => {
        if (activeView === "main" || activeView === "images") return false;
        setActiveView("main");
        return true;
      }} sectionEditors={{ "headline": () => renderHeadlineEditor, "design": renderDesignEditor, "details": renderDetailsEditor, "rsvp": renderRsvpEditor, ...Object.fromEntries((config.advancedSections || []).map((section) => [section.id, () => renderAdvancedEditor(section)])) }} artwork={importedArtworkSrc(data.importedTheme, data.hero, config.defaultHero)} editor={editor} templatesHref={"/event/sport-events"} drawer={{ mobileMenuOpen, openMobileMenu, dismissMobileMenu, previewTouchHandlers, drawerTouchHandlers }}
 preview={<EventCanvas
          className="flex-1 min-w-0 min-h-0 relative overflow-y-auto scrollbar-hide bg-[#f0f2f5] flex justify-center"
          style={{
            WebkitOverflowScrolling: "touch",
            overscrollBehavior: "contain",
          }}
        >
          <div className="w-full min-w-0 mb-12 md:mb-16 transition-all duration-500 ease-in-out">
            <div
              data-imported-theme={importedTheme?.id}
              style={importedThemeStyle(data.importedTheme) || currentTheme.bgStyle}
              className={`min-h-[780px] w-full shadow-2xl md:rounded-xl overflow-hidden flex flex-col ${currentTheme.bg} ${textClass} transition-all duration-500 relative z-0`}
            >
              <div className="relative z-10">
                <ThemedEventHeader design={themedDesign} fontFamily={headingFontStyle.fontFamily}>
                <TemplateImageTone enabled={data.heroImageFilterEnabled !== false} color={currentTheme.accent || currentTheme.bg}>
<div className="relative w-full aspect-video">
                  {importedArtworkSrc(data.importedTheme, data.hero, config.defaultHero) ? <img src={importedArtworkSrc(data.importedTheme, data.hero, config.defaultHero)} alt="Event artwork" className="template-hero-image w-full h-full object-cover" /> : data.hero ? (
                    <img src={data.hero} alt="Hero" className="template-hero-image w-full h-full object-cover" />
                  ) : (
                    <Image
                      src={config.defaultHero}
                      alt="Hero"
                      fill
                      className="template-hero-image object-cover"
                      sizes="100vw"
                    />
                  )}
                <HeroImageEditor value={data.hero} onChange={(hero) => setData((prev) => ({ ...prev, hero }))} className="absolute inset-x-4 bottom-4 z-10 flex justify-center" />
</div>
</TemplateImageTone>

                <div className={`p-6 md:p-8 border-b border-white/10 ${textClass}`}>
                  <div>
                    <h1
                      className={`${headingSizeClass} font-serif mb-2 leading-tight ${textClass}`}
                      style={headingFontStyle}
                    >
                      {data.title || config.displayName}
                    </h1>
                    {infoLine}
                    {addressLine && (
                      <div
                        className={`mt-2 text-sm opacity-80 flex items-center gap-2 ${textClass}`}
                        style={bodyShadow}
                      >
                        <MapPin size={14} />
                        <span className="truncate">{addressLine}</span>
                      </div>
                    )}
                    {navItems.length > 1 && (
                      <ResponsiveEventNavigation
                        items={navItems.map(item => ({ ...item, href: `#${item.id}` }))}
                        activeId={activeSection}
                        onSelect={setActiveSection}
                      >
                        <div className="mt-4 flex flex-wrap gap-2">
                          {navItems.map((item) => {
                            const isActive = activeSection === item.id;
                            return (
                              <a
                                key={item.id}
                                href={`#${item.id}`}
                                onClick={(e) => {
                                  e.preventDefault();
                                  const el = document.getElementById(item.id);
                                  if (el) {
                                    el.scrollIntoView({
                                      behavior: "smooth",
                                      block: "start",
                                    });
                                    setActiveSection(item.id);
                                    window.history.replaceState(null, "", `#${item.id}`);
                                  }
                                }}
                                className={`inline-flex items-center rounded-full px-3 py-1 text-sm font-semibold transition border ${
                                  isActive
                                    ? "bg-white/85 text-slate-900 border-white shadow"
                                    : "bg-white/10 text-inherit border-white/20 hover:bg-white/20"
                                }`}
                              >
                                {item.label}
                              </a>
                            );
                          })}
                        </div>
                      </ResponsiveEventNavigation>
                    )}
                  </div>
                </div>

                </ThemedEventHeader>
                <TemplateBodyLayout presentation={getTemplateBodyPresentation("sport-events", activeTemplateId)}>
                <section id="details" className="py-10 border-t border-white/10 px-6 md:px-10">
                  <h2 className={`text-2xl mb-3 ${accentClass}`} style={headingFontStyle}>
                    Details
                  </h2>

                  <EventGuestActions
                    visibility={data.guestActions}
                    onVisibilityChange={(guestActions) => setData((prev) => ({ ...prev, guestActions }))}
                    title={data.title}
                    start={data.date ? `${data.date}T${data.time || "14:00"}` : undefined}
                    end={getEventEndLocal(data.date, data.time || "14:00", data.endTime, data.endDate)}
                    description={data.details}
                    location={[data.venue, data.city, data.state].filter(Boolean).join(", ")}
                    preview
                  />
                  <EventGuestPlanningNotes value={data.guestPlanning} />
                  {data.details ? (
                    <p
                      className={`text-base leading-relaxed opacity-90 whitespace-pre-wrap ${textClass}`}
                      style={bodyShadow}
                    >
                      {data.details}
                    </p>
                  ) : (
                    <p className={`text-sm opacity-70 ${textClass}`} style={bodyShadow}>
                      Add a short description so guests know what to expect.
                    </p>
                  )}
                  <div className="mt-6 grid grid-cols-1 md:grid-cols-2 gap-4">
                    {config.detailFields.map((field) => {
                      const val = data.extra[field.key];
                      if (typeof val !== "string" || !val.trim()) return null;
                      return (
                        <div
                          key={field.key}
                          className="bg-white/5 border border-white/10 rounded-lg p-4"
                        >
                          <div
                            className={`text-xs uppercase tracking-wide opacity-80 ${textClass}`}
                            style={bodyShadow}
                          >
                            {field.label}
                          </div>
                          <div
                            className={`mt-2 text-base font-semibold opacity-90 ${textClass}`}
                            style={bodyShadow}
                          >
                            {val || "—"}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </section>

                {config.advancedSections?.map((section) =>
                  section.renderPreview ? (
                    <section
                      key={section.id}
                      id={section.id}
                      className="py-8 border-t border-white/10 px-6 md:px-10"
                    >
                      {section.renderPreview({
                        state: advancedState?.[section.id],
                        textClass,
                        accentClass,
                        headingShadow,
                        bodyShadow,
                        titleColor,
                        headingFontStyle,
                      })}
                    </section>
                  ) : null,
                )}

                {data.rsvpEnabled && (
                  <section id="rsvp" className="max-w-2xl mx-auto text-center p-6 md:p-10">
                    <h2 className={`text-2xl mb-6 ${accentClass}`} style={headingFontStyle}>
                      {rsvpCopy.editorTitle}
                    </h2>
                    <div className="bg-white/5 border border-white/10 p-8 md:p-10 rounded-xl text-left">
                      {!rsvpSubmitted ? (
                        <div className="space-y-6">
                          <div className="text-center mb-4">
                            <p className="opacity-80">
                              {data.rsvpDeadline
                                ? `Kindly respond by ${new Date(
                                    data.rsvpDeadline,
                                  ).toLocaleDateString()}`
                                : "Please RSVP"}
                            </p>
                          </div>
                          <div>
                            <label className="block text-xs font-bold uppercase tracking-wider opacity-70 mb-2">
                              Full Name
                            </label>
                            <input
                              className="w-full p-4 rounded-lg bg-white/10 border border-white/20 focus:border-white/50 outline-none transition-colors text-inherit placeholder:text-inherit/30"
                              placeholder="Guest Name"
                            />
                          </div>
                          <div>
                            <label className="block text-xs font-bold uppercase tracking-wider opacity-70 mb-3">
                              Attending?
                            </label>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                              <label className="group relative cursor-pointer">
                                <input
                                  type="radio"
                                  name="attending"
                                  className="peer sr-only"
                                  checked={rsvpAttending === "yes"}
                                  onChange={(e) => {
                                    e.stopPropagation();
                                    setRsvpAttending("yes");
                                  }}
                                />
                                <div className="p-5 rounded-xl border-2 border-white/20 bg-white/10 hover:bg-white/20 transition-all flex items-start gap-3 peer-checked:border-current peer-checked:bg-white/25">
                                  <div className="mt-0.5">
                                    <div className="w-5 h-5 rounded-full border-2 border-current flex items-center justify-center">
                                      <div className="w-3 h-3 rounded-full bg-current opacity-0 peer-checked:opacity-100 transition-opacity" />
                                    </div>
                                  </div>
                                  <div className="text-left">
                                    <div className="font-semibold">Joyfully Accept</div>
                                    <p className="text-sm opacity-70">We’ll be there.</p>
                                  </div>
                                </div>
                              </label>
                              <label className="group relative cursor-pointer">
                                <input
                                  type="radio"
                                  name="attending"
                                  className="peer sr-only"
                                  checked={rsvpAttending === "no"}
                                  onChange={(e) => {
                                    e.stopPropagation();
                                    setRsvpAttending("no");
                                  }}
                                />
                                <div className="p-5 rounded-xl border-2 border-white/20 bg-white/10 hover:bg-white/20 transition-all flex items-start gap-3 peer-checked:border-current peer-checked:bg-white/25">
                                  <div className="mt-0.5">
                                    <div className="w-5 h-5 rounded-full border-2 border-current flex items-center justify-center">
                                      <div className="w-3 h-3 rounded-full bg-current opacity-0 peer-checked:opacity-100 transition-opacity" />
                                    </div>
                                  </div>
                                  <div className="text-left">
                                    <div className="font-semibold">Regretfully Decline</div>
                                    <p className="text-sm opacity-70">Sending warm wishes.</p>
                                  </div>
                                </div>
                              </label>
                            </div>
                          </div>

                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              setRsvpSubmitted(true);
                            }}
                            className="w-full py-4 mt-2 bg-white text-slate-900 font-bold uppercase tracking-widest text-sm rounded-lg hover:bg-slate-200 transition-colors shadow-lg"
                          >
                            Send RSVP
                          </button>
                        </div>
                      ) : (
                        <div className="text-center py-12">
                          <div className="text-4xl mb-4">🎉</div>
                          <h3 className="text-2xl font-serif mb-2">RSVP preview</h3>
                          <p className="opacity-70">This is a preview. Publish your event to collect guest responses.</p>
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              setRsvpSubmitted(false);
                              setRsvpAttending("yes");
                            }}
                            className="text-sm underline mt-6 opacity-50 hover:opacity-100"
                          >
                            Send another response
                          </button>
                        </div>
                      )}
                    </div>

                  </section>
                )}

                </TemplateBodyLayout>
                <footer className={`text-center py-8 border-t border-white/10 mt-1 ${textClass}`}>
                  <EnvitefyEventBranding category="Sports" inverse={isDarkBackground} />
                </footer>
              </div>
            </div>
          </div>
        </EventCanvas>}
 controls={<><ImportedThemeArtwork syncOnly eventId={editEventId || templateEditor?.eventId || editor.eventId} value={data.importedTheme} onChange={(importedTheme) => setData(prev => ({ ...prev, importedTheme }))} /><ScrollHandoffContainer className="min-h-full">


            <div data-event-editor-fields className="p-6 pt-4 md:pt-6">
              {(activeView === "main" || activeView === "images") && renderMainMenu()}
              {activeView === "headline" && renderHeadlineEditor}

              {activeView === "design" && renderDesignEditor()}
              {activeView === "details" && renderDetailsEditor()}
              {activeView === "rsvp" && renderRsvpEditor()}
              {config.advancedSections?.map((section) =>
                activeView === section.id ? (
                  <React.Fragment key={section.id}>{renderAdvancedEditor(section)}</React.Fragment>
                ) : null,
              )}
            </div>
          </ScrollHandoffContainer></>}
></EventEditorWorkspace>
    );
  };
}

import { config } from "@/components/event-templates/SportEventsTemplate";
import { getSportEventPreset, getSportStyleThemeIds } from "@/lib/sport-event-presets";

const Page = createSimpleCustomizePage(config);
export default Page;
