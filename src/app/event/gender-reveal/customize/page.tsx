// @ts-nocheck
"use client";
import { readEventRsvpSettings } from "@/lib/event-rsvp-settings";
import { EventEditorMenuCard as MenuCard, EventEditorSection as EditorLayout, EventEditorInput as InputGroup } from "@/components/events/EventEditorFields";
import EventEditorFontStyle from "@/components/events/EventEditorFontStyle";
import { useEventLocationTimezone } from "@/components/events/useEventLocationTimezone";
import EventEditorWorkspace, { EventEditorPageSettings } from "@/components/events/EventEditorWorkspace";
import EventEditorRsvpSection from "@/components/events/EventEditorRsvpSection";
import EventRsvpContactEditor from "@/components/events/EventRsvpContactEditor";
import { readEventRsvpContact } from "@/lib/event-rsvp-contact";
import { useEventPageEditor } from "@/components/events/useEventPageEditor";
import { useEventHistoryClient } from "@/lib/event-history-client";
import HeroImageEditor from "@/components/events/HeroImageEditor";
import EventCanvas from "@/components/EventCanvas";

import { useProgressNavigation } from "@/components/UnsavedProgressProvider";
import { useTemplateEditor, useTemplateState, useTemplateSearchParams } from "@/components/templates/TemplateEditorContext";

import GenderRevealTemplateView from "@/components/GenderRevealTemplateView";
import TemplateGalleryBackLink from "@/components/templates/TemplateGalleryBackLink";
import { genderRevealDesigns, getGenderRevealDesign, genderRevealFont } from "@/lib/gender-reveal-designs";
import { familyTemplateDate, getFamilyTemplateDesign } from "@/lib/family-template-designs";
import EventGuestPlanningEditor from "@/components/event-templates/EventGuestPlanningEditor";
import { normalizeEventGuestPlanning, type EventGuestPlanning } from "@/lib/event-guest-planning";
import {
  useRef,
  useState,
  useCallback,
  useMemo,
  useEffect,
} from "react";
import { useRouter } from "next/navigation";
import {
  ChevronDown,
  Users,
  Image as ImageIcon,
  Type,
  CheckSquare,
  Gift,
  Upload,
  Trash2,
  WandSparkles,
} from "lucide-react";
import {
  type GenderRevealTemplateDefinition,
  genderRevealTemplateCatalog,
} from "@/components/event-create/GenderRevealTemplateGallery";
import ScrollHandoffContainer from "@/components/ScrollHandoffContainer";
import { useMobileDrawer } from "@/hooks/useMobileDrawer";
import { persistImageMediaValue as persistExistingImage } from "@/utils/media-upload-client";
import {
  parseGenderRevealConfig,
  serializeGenderRevealConfig,
} from "@/lib/gender-reveal";

function getTemplateById(id?: string | null): GenderRevealTemplateDefinition {
  if (!id) return genderRevealTemplateCatalog[0];
  return (
    genderRevealTemplateCatalog.find((template) => template.id === id) ??
    genderRevealTemplateCatalog[0]
  );
}

const FONTS = {
  ...Object.fromEntries(genderRevealDesigns.map((design) => [design.font, {
    name: design.font.replace(/([a-z])([A-Z])/g, "$1 $2"), preview: genderRevealFont(design),
  }])) ,
  playfair: { name: "Playfair Display", preview: "var(--font-playfair)" },
  montserrat: { name: "Montserrat", preview: "var(--font-montserrat)" },
  poppins: { name: "Poppins", preview: "var(--font-poppins)" },
  dancing: { name: "Dancing Script", preview: "var(--font-dancing)" },
  allura: { name: "Allura", preview: "var(--font-allura)" },
  parisienne: { name: "Parisienne", preview: "var(--font-parisienne)" },
};

const FONT_SIZES = {
  small: {
    h1: "text-2xl md:text-4xl",
    h2: "text-2xl md:text-3xl",
    body: "text-sm",
  },
  medium: {
    h1: "text-3xl md:text-5xl",
    h2: "text-3xl md:text-4xl",
    body: "text-base",
  },
  large: {
    h1: "text-4xl md:text-6xl",
    h2: "text-4xl md:text-5xl",
    body: "text-lg",
  },
};

const DESIGN_THEMES = [
  {
    id: "pink_blue",
    name: "Pink & Blue",
    category: "Classic",
    bg: "bg-gradient-to-br from-pink-50 to-blue-50",
    text: "text-slate-900",
    accent: "text-pink-600",
    previewColor: "bg-gradient-to-br from-pink-100 to-blue-100",
  },
  {
    id: "neutral_gold",
    name: "Neutral Gold",
    category: "Elegant",
    bg: "bg-[#fef9e7]",
    text: "text-slate-900",
    accent: "text-amber-700",
    previewColor: "bg-amber-50",
  },
  {
    id: "lavender_dream",
    name: "Lavender Dream",
    category: "Dreamy",
    bg: "bg-[#fdf4ff]",
    text: "text-[#581c87]",
    accent: "text-[#a855f7]",
    previewColor: "bg-[#f3e8ff]",
  },
  {
    id: "mint_peach",
    name: "Mint & Peach",
    category: "Soft",
    bg: "bg-gradient-to-br from-green-50 to-orange-50",
    text: "text-slate-900",
    accent: "text-green-600",
    previewColor: "bg-gradient-to-br from-green-100 to-orange-100",
  },
  {
    id: "blush_pink",
    name: "Blush Pink",
    category: "Sweet",
    bg: "bg-[#fff1f2]",
    text: "text-[#881337]",
    accent: "text-[#e11d48]",
    previewColor: "bg-[#ffe4e6]",
  },
  {
    id: "ocean_breeze",
    name: "Ocean Breeze",
    category: "Fresh",
    bg: "bg-gradient-to-br from-cyan-50 to-blue-50",
    text: "text-slate-900",
    accent: "text-cyan-600",
    previewColor: "bg-gradient-to-br from-cyan-100 to-blue-100",
  },
  {
    id: "sunset_glow",
    name: "Sunset Glow",
    category: "Warm",
    bg: "bg-gradient-to-br from-orange-50 to-pink-50",
    text: "text-slate-900",
    accent: "text-orange-600",
    previewColor: "bg-gradient-to-br from-orange-100 to-pink-100",
  },
  {
    id: "sage_mist",
    name: "Sage Mist",
    category: "Botanical",
    bg: "bg-[#f0fdf4]",
    text: "text-[#1e293b]",
    accent: "text-[#3f6212]",
    previewColor: "bg-[#dcfce7]",
  },
  {
    id: "rose_quartz",
    name: "Rose Quartz",
    category: "Elegant",
    bg: "bg-[#fdf2f8]",
    text: "text-[#831843]",
    accent: "text-[#ec4899]",
    previewColor: "bg-[#fce7f3]",
  },
  {
    id: "sky_blue",
    name: "Sky Blue",
    category: "Classic",
    bg: "bg-[#eff6ff]",
    text: "text-[#1e3a8a]",
    accent: "text-[#3b82f6]",
    previewColor: "bg-[#dbeafe]",
  },
  {
    id: "peach_cream",
    name: "Peach Cream",
    category: "Soft",
    bg: "bg-[#fff7ed]",
    text: "text-[#7c2d12]",
    accent: "text-[#f97316]",
    previewColor: "bg-[#ffedd5]",
  },
  {
    id: "purple_haze",
    name: "Purple Haze",
    category: "Dreamy",
    bg: "bg-gradient-to-br from-purple-50 to-indigo-50",
    text: "text-[#4c1d95]",
    accent: "text-[#8b5cf6]",
    previewColor: "bg-gradient-to-br from-purple-100 to-indigo-100",
  },
  {
    id: "cotton_candy_sky",
    name: "Cotton Candy Sky",
    category: "Gradient",
    bg: "",
    bgStyle: {
      backgroundImage:
        "linear-gradient(135deg, #ffd6e8 0%, #c7e4ff 50%, #e3ffe8 100%)",
    },
    text: "text-slate-900",
    accent: "text-[#ec4899]",
    previewColor: "",
    previewStyle: {
      backgroundImage: "linear-gradient(135deg, #ffe5f2, #d8edff, #e9fff0)",
    },
  },
  {
    id: "citrus_confetti",
    name: "Citrus Confetti",
    category: "Bright",
    bg: "",
    bgStyle: {
      backgroundImage:
        "linear-gradient(135deg, #fff3c4 0%, #ffd89b 40%, #ff9a9e 100%)",
    },
    text: "text-[#3f2a14]",
    accent: "text-[#f97316]",
    previewColor: "",
    previewStyle: {
      backgroundImage: "linear-gradient(135deg, #fff7d7, #ffe3b8, #ffb3b3)",
    },
  },
];

const INITIAL_DATA = {
  heroImageFilterEnabled: true,
  eventTitle: "Gender Reveal Party",
  parentsName: "Sarah & Michael",
  date: (() => {
    const date = new Date();
    date.setMonth(date.getMonth() + 2);
    return date.toISOString().split("T")[0];
  })(),
  time: "14:00",
  endDate: "",
  endTime: "",
  guestPlanning: {} as EventGuestPlanning,
  city: "Chicago",
  state: "IL",
  address: "123 Main Street",
  eventDetails: {
    expectingDate: (() => {
      const date = new Date();
      date.setMonth(date.getMonth() + 3);
      return date.toISOString().split("T")[0];
    })(),
    notes:
      "We are so excited to reveal the gender of our little one! Join us for an afternoon of games, delicious treats, and the big reveal. We can't wait to share this special moment with our closest family and friends.",
  },
  hosts: [
    { id: 1, name: "Sarah & Michael", role: "Parents-to-be" },
    { id: 2, name: "Grandma Mary", role: "Grandmother" },
    { id: 3, name: "Aunt Jessica", role: "Aunt" },
  ],
  theme: {
    font: "playfair",
    fontSize: "medium",
    themeId: "pink_blue",
  },
  images: {
    hero: null,
    headlineBg: null,
  },
  registries: [
    {
      id: 1,
      label: "Amazon",
      url: "https://www.amazon.com/baby-reg",
    },
    {
      id: 2,
      label: "Target",
      url: "https://www.target.com/baby-registry",
    },
  ],
  rsvp: {
    isEnabled: true,
    deadline: (() => {
      const date = new Date();
      date.setMonth(date.getMonth() + 1);
      return date.toISOString().split("T")[0];
    })(),
    expectedGuests: "",
  },
  genderReveal: {
    guessesEnabled: true,
    tallyVisibility: "live",
    revealed: false,
    revealedResult: null,
    revealedAt: null,
    revealMethod: "",
    dressCode: "Wear pink or blue if you like.",
    parking: "",
    virtualOption: "",
    rainPlan: "",
    spoilersNote: "Please don't spoil the reveal.",
  },
  gallery: [
    {
      id: 1,
      url: "https://images.unsplash.com/photo-1516627145497-ae6968895b74?w=800",
      caption: "Gender reveal setup",
    },
    {
      id: 2,
      url: "https://images.unsplash.com/photo-1511988617509-a57c8a288659?w=800",
      caption: "Decorations",
    },
  ],
};


export default function GenderRevealTemplateCustomizePage() {
  const eventHistoryClient = useEventHistoryClient();
  const templateEditor = useTemplateEditor();
  const persistImageMediaValue = async ({ value, fallbackValue }: Parameters<typeof persistExistingImage>[0]) => value || fallbackValue || null;
  const search = useTemplateSearchParams();
  const router = useRouter();
  const { allowNavigation } = useProgressNavigation();
  const defaultDate = search?.get("d") ?? undefined;
  const editEventId = search?.get("edit") ?? undefined;
  const templateId = search?.get("templateId");

  const template = getTemplateById(templateId);

  const [activeView, setActiveView] = useTemplateState("activeView", "main");
  const [loadedTemplateId, setLoadedTemplateId] = useState<string | null>(null);
  const resolvedTemplateId = loadedTemplateId || template.id;
  const designDefaults = getFamilyTemplateDesign("gender-reveal", template.id);
  const [data, setData] = useTemplateState("data", () => ({
    ...INITIAL_DATA,
    date: familyTemplateDate(defaultDate, INITIAL_DATA.date),
    theme: editEventId ? INITIAL_DATA.theme : { ...INITIAL_DATA.theme, themeId: designDefaults.themeId, font: designDefaults.font },
  }));
  const {
    mobileMenuOpen,
    openMobileMenu,
    closeMobileMenu,
    dismissMobileMenu, previewTouchHandlers,
    drawerTouchHandlers,
  } = useMobileDrawer(true, "event-actions", true);
  const [designOpen, setDesignOpen] = useState(true);
  const previewRef = useRef<HTMLDivElement | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [newHost, setNewHost] = useTemplateState("newHost", { name: "", role: "" });
  const [newRegistry, setNewRegistry] = useTemplateState("newRegistry", { label: "", url: "" });
  const [loadingExisting, setLoadingExisting] = useState(false);
  const hasLoadedRef = useRef(false);

  // Load existing event data when editing so design choices persist
  useEffect(() => {
    const loadExisting = async () => {
      if (!editEventId || loadingExisting || hasLoadedRef.current) return;
      hasLoadedRef.current = true;
      setLoadingExisting(true);
      try {
        const res = await eventHistoryClient.fetch(`/api/history/${editEventId}`, {
          cache: "no-store",
        });
        if (!res.ok) {
          console.error(
            "[Gender Reveal Edit] Failed to load event:",
            res.status
          );
          setLoadingExisting(false);
          return;
        }
        const json = await res.json();
        const existing = json?.data || {};
        if (typeof existing.templateId === "string") setLoadedTemplateId(existing.templateId);

        const startIso =
          existing.startISO || existing.start || existing.startIso || null;
        let loadedDate: string | undefined;
        let loadedTime: string | undefined;
        if (startIso) {
          const d = new Date(startIso);
          if (!Number.isNaN(d.getTime())) {
            loadedDate = d.toISOString().split("T")[0];
            loadedTime = `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
          }
        }

        const resolvedThemeId =
          existing.themeId ||
          existing.theme?.themeId ||
          existing.theme?.id ||
          INITIAL_DATA.theme.themeId;
        const resolvedFont =
          existing.theme?.font || existing.fontId || getGenderRevealDesign(existing.templateId).font;
        const resolvedFontSize =
          existing.theme?.fontSize ||
          existing.fontSize ||
          INITIAL_DATA.theme.fontSize;

        // Restore full theme object from saved data, or fallback to theme from DESIGN_THEMES
        const savedTheme = existing.theme || {};
        const themeFromCatalog =
          DESIGN_THEMES.find((t) => t.id === resolvedThemeId) ||
          DESIGN_THEMES[0];
        // Merge saved theme with catalog theme, preserving saved properties (bg, text, accent, bgStyle, name, etc.)
        const restoredTheme = {
          ...themeFromCatalog,
          ...savedTheme, // Saved theme takes precedence
          // Ensure id and themeId are set
          id: resolvedThemeId,
          themeId: resolvedThemeId,
          // Preserve name from saved theme if available, otherwise use catalog
          name: savedTheme.name || themeFromCatalog.name,
          // Preserve font settings
          font: resolvedFont,
          fontSize: resolvedFontSize,
        };

        const normalizedHosts =
          Array.isArray(existing.hosts) && existing.hosts.length > 0
            ? existing.hosts.map((host: any, idx: number) => ({
                id: host.id || idx + 1,
                name: host.name || "",
                role: host.role || "",
              }))
            : INITIAL_DATA.hosts;

        const normalizedRegistries =
          Array.isArray(existing.registries) && existing.registries.length > 0
            ? existing.registries.map((reg: any, idx: number) => ({
                id: reg.id || idx + 1,
                label: reg.label || "Registry",
                url: reg.url || "",
              }))
            : INITIAL_DATA.registries;

        const storedEnd = existing.endISO || existing.end || existing.endAt;
        const parsedEnd = storedEnd ? new Date(storedEnd) : null;
        const validEnd = parsedEnd && !Number.isNaN(parsedEnd.getTime()) ? parsedEnd : null;
        const restoredEndDate = validEnd ? `${validEnd.getFullYear()}-${String(validEnd.getMonth() + 1).padStart(2, "0")}-${String(validEnd.getDate()).padStart(2, "0")}` : "";
        const restoredEndTime = validEnd ? `${String(validEnd.getHours()).padStart(2, "0")}:${String(validEnd.getMinutes()).padStart(2, "0")}` : "";

        setData((prev) => ({
          ...prev,
          ...readEventRsvpContact(existing),
          eventTitle: existing.eventTitle || prev.eventTitle,
          parentsName: existing.parentsName || prev.parentsName,
          date: existing.date || loadedDate || prev.date,
          time: existing.time || loadedTime || prev.time,
          endDate: existing.endDate ?? restoredEndDate,
          endTime: existing.endTime ?? restoredEndTime,
          guestPlanning: normalizeEventGuestPlanning(existing.guestPlanning),
          city: existing.city || prev.city,
          state: existing.state || prev.state,
          address: existing.address || prev.address,
          venue: existing.venue || existing.location || prev.venue,
          eventDetails: {
            ...prev.eventDetails,
            notes:
              existing.eventDetails?.notes ||
              existing.description ||
              prev.eventDetails.notes,
          },
          hosts: normalizedHosts,
          theme: {
            font: resolvedFont,
            fontSize: resolvedFontSize,
            themeId: resolvedThemeId,
            // Include all theme properties from restoredTheme
            ...restoredTheme,
          },
          heroImageFilterEnabled: existing.heroImageFilterEnabled !== false,
          images: {
            ...prev.images,
            hero:
              existing.customHeroImage ||
              existing.images?.hero ||
              prev.images.hero,
          },
          registries: normalizedRegistries,
          rsvp: {
            ...readEventRsvpSettings(existing, prev.rsvp.isEnabled),
            expectedGuests:
              existing.numberOfGuests ||
              existing.rsvp?.expectedGuests ||
              prev.rsvp.expectedGuests,
          },
          genderReveal: {
            ...prev.genderReveal,
            ...parseGenderRevealConfig(existing),
          },
          gallery:
            Array.isArray(existing.gallery) && existing.gallery.length > 0
              ? existing.gallery
              : prev.gallery,
        }));
      } catch (err) {
        console.error("[Gender Reveal Edit] Error loading event", err);
      } finally {
        setLoadingExisting(false);
      }
    };

    loadExisting();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editEventId]);

  const updateData = (field, value) => {
    setData((prev) => ({ ...prev, [field]: value }));
  };

  const updateTheme = (field, value) => {
    setData((prev) => ({
      ...prev,
      theme: { ...prev.theme, [field]: value },
    }));
  };

  const updateEventDetails = (field, value) => {
    setData((prev) => ({
      ...prev,
      eventDetails: { ...prev.eventDetails, [field]: value },
    }));
  };


const handleGalleryUpload = (e) => {
    const files = Array.from(e.target.files || []);
    if (!files.length) return;
    const newImages = files.map((file) => ({
      id: `${file.name}-${Date.now()}`,
      url: (templateEditor ? templateEditor.previewPhoto(file) : URL.createObjectURL(file)),
    })).filter((image) => image.url);
    setData((prev) => ({
      ...prev,
      gallery: [...prev.gallery, ...newImages],
    }));
  };

  const removeGalleryImage = (id) => {
    setData((prev) => ({
      ...prev,
      gallery: prev.gallery.filter((img) => img.id !== id),
    }));
  };

  // Use the full theme object from data.theme if it has all properties, otherwise look it up
  const currentTheme = useMemo(() => {
    // If data.theme has text and either bg or bgStyle, it's a full theme object - use it directly
    // (gradient themes have bgStyle instead of bg)
    if (data.theme?.text && (data.theme?.bg || data.theme?.bgStyle)) {
      return data.theme;
    }
    const collectionDesign = genderRevealDesigns.find((design) => design.id === data.theme.themeId);
    if (collectionDesign) return {
      id: collectionDesign.id,
      name: collectionDesign.name,
      bg: "",
      text: "",
      accent: "",
      bgStyle: { backgroundColor: collectionDesign.paper, color: collectionDesign.ink },
      previewStyle: { backgroundColor: collectionDesign.paper },
    };
    // Otherwise, look it up by themeId
    return (
      DESIGN_THEMES.find((c) => c.id === data.theme.themeId) || DESIGN_THEMES[0]
    );
  }, [data.theme]);
  const currentFont = FONTS[data.theme.font] || FONTS.playfair;

  const heroImageSrc = getGenderRevealDesign(resolvedTemplateId).heroImage;

  const buildEventPayload = useCallback(async () => {
    let startISO: string | null = null;
    let endISO: string | null = null;
    if (!data.date || !data.time) throw new Error("Enter an event date and start time before publishing.");
    if (data.date) {
      const start = new Date(`${data.date}T${data.time}:00`);
      if (Number.isNaN(start.getTime())) throw new Error("Enter a valid event date and start time.");
      startISO = start.toISOString();
      if (data.endTime) {
        const end = new Date(`${data.endDate || data.date}T${data.endTime}:00`);
        if (Number.isNaN(end.getTime()) || end <= start) throw new Error("End time must be after the start time. Choose an end date for an overnight event.");
        endISO = end.toISOString();
      }
    }
    const location =
      data.city && data.state ? `${data.city}, ${data.state}` : undefined;
    const selectedFont = FONTS[data.theme.font] || FONTS.playfair;
    const selectedSize = FONT_SIZES[data.theme.fontSize] || FONT_SIZES.medium;
    const heroImageToSave = await persistImageMediaValue({
      value: data.images.hero,
      eventId: editEventId || undefined,
      fileName: "gender-reveal-hero.png",
      fallbackValue: heroImageSrc,
    });
    const payload: any = {
      title: data.eventTitle || "Gender Reveal Party",
      data: {
        category: "Gender Reveal",
        createdVia: "template",
        createdManually: true,
        startAt: startISO,
        start: startISO,
        startISO,
        endAt: endISO,
        end: endISO,
        endISO,
        endDate: data.endDate,
        endTime: data.endTime,
        guestPlanning: data.guestPlanning,
        location,
        description: data.eventDetails.notes || undefined,
        rsvp: data.rsvp.isEnabled
          ? {
            isEnabled: true,
            deadline: data.rsvp.deadline || undefined,
          }
          : undefined,
        rsvpEnabled: data.rsvp.isEnabled,
        rsvpDeadline: data.rsvp.deadline,
        numberOfGuests: Number(data.rsvp.expectedGuests) || 0,
        templateId: resolvedTemplateId,
        date: data.date,
        time: data.time,
        address: data.address || undefined,
        city: data.city || undefined,
        state: data.state || undefined,
        venue: data.venue || undefined,
        // Customization data
        eventTitle: data.eventTitle,
        parentsName: data.parentsName,
        eventDetails: data.eventDetails,
        hosts: data.hosts,
        themeId:
          currentTheme.id || currentTheme.themeId || data.theme.themeId,
        theme: {
          // Save the ENTIRE theme object (like gymnastics/baby showers) - includes all properties: bg, text, accent, bgStyle, name, etc.
          ...currentTheme,
          // Ensure id and themeId are set
          id: currentTheme.id || currentTheme.themeId || data.theme.themeId,
          themeId:
            currentTheme.id || currentTheme.themeId || data.theme.themeId,
          // Add font-related properties on top
          font: data.theme.font,
          fontSize: data.theme.fontSize,
          fontFamily: selectedFont.preview,
          fontSizeH1: selectedSize.h1,
          fontSizeH2: selectedSize.h2,
          fontSizeClass: selectedSize.h1,
        },
        fontId: data.theme.font,
        fontSize: data.theme.fontSize,
        fontFamily: selectedFont.preview,
        fontSizeClass: selectedSize.h1,
        registries: data.registries
          .filter((r) => r.url.trim())
          .map((r) => ({
            label: r.label.trim() || "Registry",
            url: r.url.trim(),
          })),
        heroImageFilterEnabled: data.heroImageFilterEnabled !== false,
        customHeroImage: heroImageToSave,
        heroImage: heroImageToSave, // Also save as heroImage for compatibility
        // Also save in images object for compatibility
        images: {
          hero: heroImageToSave,
        },
        gallery: Array.isArray(data.gallery) ? data.gallery : [],
        genderReveal: serializeGenderRevealConfig({
          ...parseGenderRevealConfig({ genderReveal: data.genderReveal }),
          ...data.genderReveal,
          revealMethod: data.genderReveal?.revealMethod || "",
          dressCode: data.genderReveal?.dressCode || "",
          parking: data.genderReveal?.parking || "",
          virtualOption: data.genderReveal?.virtualOption || "",
          rainPlan: data.genderReveal?.rainPlan || "",
          spoilersNote: data.genderReveal?.spoilersNote || "",
        }),
      },
    };
    return payload;
  }, [templateEditor, submitting, data, resolvedTemplateId, editEventId, router, heroImageSrc]);

  const { resolveForSave } = useEventLocationTimezone({ data, setData, enabled: !loadingExisting, saved: editEventId ? eventHistoryClient.read(`/api/history/${encodeURIComponent(editEventId)}`)?.data : undefined });
    const editor = useEventPageEditor({ resolveForSave, snapshot: { data, newHost, newRegistry }, restoreSnapshot: (snapshot) => { setData(snapshot.data); setNewHost(snapshot.newHost); setNewRegistry(snapshot.newRegistry); }, category: "Gender Reveal", templateId: resolvedTemplateId, eventId: editEventId, historyClient: eventHistoryClient, ready: !loadingExisting, busy: false, onBusyChange: setSubmitting, buildPayload: buildEventPayload, templateCategory: "gender-reveal" });

  // Render helpers instead of nested components so inputs keep focus across state updates.
  const renderMainMenu = () => (
    <div className="space-y-4 animate-fade-in pb-8 flex flex-col items-center">
      <div className="mb-6 w-full max-w-sm text-center">
        {!editEventId && (
          <TemplateGalleryBackLink
            href={templateEditor
              ? `/${templateEditor.category}/templates`
              : `/event/gender-reveal${data.date ? `?${new URLSearchParams({ d: data.date })}` : ""}`}
          >
            All gender reveal designs
          </TemplateGalleryBackLink>
        )}
        <EditorLayout title="Edit event page" showBack={false}>{null}</EditorLayout>
        <p className="text-slate-500 text-sm">
          Customize every aspect of your gender reveal website.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-3 w-full max-w-sm">
          <MenuCard
          title="Headline"
          icon={<Type size={18} />}
          desc="Event title, date, location."
          onClick={() => setActiveView("headline")}
        />
        <MenuCard title="Design" icon={<Type size={18} />} desc="Choose your design and theme." onClick={() => setActiveView("design")} />
          <EventEditorPageSettings />

        <MenuCard
          title="Event Details"
          icon={<WandSparkles size={18} />}
          desc="Expecting date, notes about the reveal."
          onClick={() => setActiveView("eventDetails")}
        />
        <MenuCard
          title="Hosts"
          icon={<Users size={18} />}
          desc="Who's hosting the reveal."
          onClick={() => setActiveView("hosts")}
        />
        <MenuCard
          title="Photos"
          icon={<ImageIcon size={18} />}
          desc="Photo gallery."
          onClick={() => setActiveView("photos")}
        />
        <MenuCard
          title="RSVP"
          icon={<CheckSquare size={18} />}
          desc="RSVP, guesses, and the live tally."
          onClick={() => setActiveView("rsvp")}
        />
        <MenuCard
          title="Registry"
          icon={<Gift size={18} />}
          desc="Gift registries."
          onClick={() => setActiveView("registry")}
        />
      </div>
    </div>
  );

  const renderHeadlineEditor = () => (
    <EditorLayout title="Headline" onBack={() => setActiveView("main")}>
      <div className="space-y-6">
        <InputGroup
          label="Event Title"
          value={data.eventTitle}
          onChange={(v) => updateData("eventTitle", v)}
          placeholder="Gender Reveal Party"
        />
        <InputGroup
          label="Parents' Names"
          value={data.parentsName}
          onChange={(v) => updateData("parentsName", v)}
          placeholder="Sarah & Michael"
        />
        <div className="grid grid-cols-2 gap-4">
          <InputGroup
            label="Event Date"
            type="date"
            value={data.date}
            onChange={(v) => updateData("date", v)}
          />
          <InputGroup
            label="Start Time"
            type="time"
            value={data.time}
            onChange={(v) => updateData("time", v)}
          />
        </div>
        <div className="grid grid-cols-2 gap-4">
          <InputGroup label="End Date (optional)" type="date" value={data.endDate} onChange={(v) => updateData("endDate", v)} />
          <InputGroup label="End Time (optional)" type="time" value={data.endTime} onChange={(v) => updateData("endTime", v)} />
        </div>
        <p className="text-xs text-slate-500">Leave the end date blank for the same day. Leave the end time blank if it is not confirmed.</p>
        <EventGuestPlanningEditor category="gender-reveal" value={data.guestPlanning} onChange={(value) => updateData("guestPlanning", value)} />
        <InputGroup
          label="Address"
          value={data.address}
          onChange={(v) => updateData("address", v)}
          placeholder="Street address (optional)"
        />
        <div className="grid grid-cols-2 gap-4">
          <InputGroup
            label="City"
            value={data.city}
            onChange={(v) => updateData("city", v)}
            placeholder="City"
          />
          <InputGroup
            label="State"
            value={data.state}
            onChange={(v) => updateData("state", v)}
            placeholder="IL"
          />
        </div>
      </div>
        </EditorLayout>
  );


const renderDesignEditor = () => (
    <EditorLayout title="Design" onBack={() => setActiveView("main")}>
        <EventEditorFontStyle />
      <div className="space-y-6">
        <div>
          <button
            onClick={() => setDesignOpen(!designOpen)}
            className="flex items-center justify-between w-full text-left group"
          >
            <div>
              <label className="text-xs font-bold text-slate-400 uppercase tracking-wider block cursor-pointer mb-1">
                Themes
              </label>
              <div className="flex items-center gap-2 text-sm font-medium text-slate-800">
                <div
                  className={`w-3 h-3 rounded-full border shadow-sm ${
                    (currentTheme.previewColor || "").split(" ")[0] ||
                    "bg-slate-200"
                  }`}
                  style={currentTheme.previewStyle}
                ></div>
                {currentTheme.name || "Select a theme"}
              </div>
            </div>
            <div
              className={`p-2 rounded-full bg-slate-50 text-slate-500 group-hover:bg-slate-100 transition-all ${
                designOpen ? "rotate-180 text-indigo-600 bg-indigo-50" : ""
              }`}
            >
              <ChevronDown size={16} />
            </div>
          </button>

          <div
            className={`grid grid-cols-2 gap-3 mt-4 overflow-y-auto transition-all duration-300 ease-in-out ${
              designOpen
                ? "max-h-[600px] opacity-100"
                : "max-h-0 opacity-0 hidden"
            }`}
          >
            {DESIGN_THEMES.map((theme) => (
              <button
                key={theme.id}
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  updateTheme("themeId", theme.id);
                }}
                className={`relative overflow-hidden p-3 border rounded-lg text-left transition-all group ${
                  data.theme.themeId === theme.id
                    ? "border-indigo-600 ring-1 ring-indigo-600 shadow-md"
                    : "border-slate-200 hover:border-slate-400 hover:shadow-sm"
                }`}
              >
                <div
                  className={`h-12 w-full rounded-md mb-3 ${
                    theme.previewColor || ""
                  } border border-black/5 shadow-inner flex items-center justify-center relative overflow-hidden`}
                  style={theme.previewStyle}
                ></div>
                <span className="text-sm font-medium text-slate-700 block truncate">
                  {theme.name}
                </span>
                <span className="text-[10px] text-slate-500 uppercase tracking-wide">
                  {theme.category}
                </span>
              </button>
            ))}
          </div>
        </div>

        <div>
          <label className="text-xs font-bold text-slate-400 uppercase tracking-wider mb-3 block">
            Typography
          </label>
          <div className="grid grid-cols-2 gap-3 max-h-none overflow-visible pr-1">
            {Object.entries(FONTS).map(([key, font]) => (
              <button
                key={key}
                onClick={() => updateTheme("font", key)}
                className={`border rounded-lg p-3 text-left transition-colors ${
                  data.theme.font === key
                    ? "border-indigo-600 bg-indigo-50"
                    : "border-slate-200 hover:border-indigo-300"
                }`}
              >
                <div
                  className="text-base font-semibold"
                  style={{ fontFamily: font.preview }}
                >
                  {font.name}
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
                onClick={() => updateTheme("fontSize", size)}
                className={`py-2 text-sm font-medium rounded-md transition-all capitalize ${
                  data.theme.fontSize === size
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

  const renderEventDetailsEditor = () => (
    <EditorLayout title="Event Details" onBack={() => setActiveView("main")}>
      <div className="space-y-4">
        <InputGroup
          label="Expected Due Date"
          type="date"
          value={data.eventDetails.expectingDate}
          onChange={(v) => updateEventDetails("expectingDate", v)}
        />
        <div>
          <label className="block text-xs font-bold text-slate-500 uppercase mb-1.5 tracking-wider">
            About the Reveal
          </label>
          <textarea
            className="w-full p-3 border border-slate-200 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:border-transparent min-h-[200px] text-slate-700 text-sm"
            value={data.eventDetails.notes}
            onChange={(e) => updateEventDetails("notes", e.target.value)}
            placeholder="Share any special details about the gender reveal event..."
          />
        </div>
        <InputGroup
          label="Reveal method"
          value={data.genderReveal.revealMethod}
          onChange={(v) =>
            updateData("genderReveal", { ...data.genderReveal, revealMethod: v })
          }
          placeholder="Balloon pop, cake, smoke, etc."
        />
        <InputGroup
          label="Dress (wear pink or blue)"
          value={data.genderReveal.dressCode}
          onChange={(v) =>
            updateData("genderReveal", { ...data.genderReveal, dressCode: v })
          }
          placeholder="Wear pink or blue if you like"
        />
        <InputGroup
          label="Parking"
          value={data.genderReveal.parking}
          onChange={(v) =>
            updateData("genderReveal", { ...data.genderReveal, parking: v })
          }
          placeholder="Street parking, driveway, etc."
        />
        <InputGroup
          label="Virtual option"
          value={data.genderReveal.virtualOption}
          onChange={(v) =>
            updateData("genderReveal", { ...data.genderReveal, virtualOption: v })
          }
          placeholder="Zoom link or call-in details"
        />
        <InputGroup
          label="Rain plan"
          value={data.genderReveal.rainPlan}
          onChange={(v) =>
            updateData("genderReveal", { ...data.genderReveal, rainPlan: v })
          }
          placeholder="Move inside if it rains"
        />
        <InputGroup
          label="Don't spoil it"
          value={data.genderReveal.spoilersNote}
          onChange={(v) =>
            updateData("genderReveal", { ...data.genderReveal, spoilersNote: v })
          }
          placeholder="Please don't spoil the reveal"
        />
      </div>
    </EditorLayout>
  );

  const renderHostsEditor = () => {
    const addHost = () => {
      if (newHost.name) {
        updateData("hosts", [...data.hosts, { ...newHost, id: Date.now() }]);
        setNewHost({ name: "", role: "" });
      }
    };

    return (
      <EditorLayout title="Hosts" onBack={() => setActiveView("main")}>
        <div className="space-y-6">
          <div className="space-y-3 bg-slate-50 p-4 rounded-lg border border-slate-200">
            <h4 className="text-xs font-bold text-slate-500 uppercase">
              Add Host
            </h4>
            <InputGroup
              label="Name"
              value={newHost.name}
              onChange={(v) => setNewHost({ ...newHost, name: v })}
              placeholder="Host name"
            />
            <InputGroup
              label="Role"
              value={newHost.role}
              onChange={(v) => setNewHost({ ...newHost, role: v })}
              placeholder="e.g. Grandmother, Best Friend"
            />
            <button
              onClick={addHost}
              className="w-full py-2 bg-indigo-600 text-white text-sm rounded-md font-medium hover:bg-indigo-700"
            >
              Add Host
            </button>
          </div>

          <div className="space-y-3">
            {data.hosts.map((host) => (
              <div
                key={host.id}
                className="bg-white p-3 border border-slate-200 rounded-lg flex justify-between items-center"
              >
                <div>
                  <div className="font-bold text-slate-800">{host.name}</div>
                  {host.role && (
                    <div className="text-xs text-slate-500">{host.role}</div>
                  )}
                </div>
                <button
                  onClick={() =>
                    updateData(
                      "hosts",
                      data.hosts.filter((h) => h.id !== host.id)
                    )
                  }
                  className="text-slate-400 hover:text-red-500"
                >
                  <Trash2 size={16} />
                </button>
              </div>
            ))}
          </div>
        </div>
      </EditorLayout>
    );
  };

  const renderPhotosEditor = () => (
    <EditorLayout title="Photos" onBack={() => setActiveView("main")}>
      <div className="space-y-6">
        <div className="border-2 border-dashed border-slate-300 rounded-xl p-8 flex flex-col items-center justify-center text-center bg-slate-50 hover:bg-slate-100 transition-colors cursor-pointer group relative">
          <div className="w-12 h-12 bg-white rounded-full shadow-sm flex items-center justify-center mb-3 group-hover:scale-110 transition-transform">
            <Upload size={20} className="text-indigo-600" />
          </div>
          <h3 className="text-sm font-bold text-slate-800 mb-1">
            Upload Photos
          </h3>
          <p className="text-xs text-slate-500">JPG or PNG up to 5MB</p>
          <input
            type="file"
            accept="image/*"
            multiple
            className="absolute inset-0 opacity-0 cursor-pointer"
            onChange={handleGalleryUpload}
          />
        </div>

        {data.gallery.length > 0 && (
          <div className="grid grid-cols-2 gap-3">
            {data.gallery.map((img) => (
              <div key={img.id} className="relative group">
                <img
                  src={img.url}
                  alt="Gallery"
                  className="w-full h-32 object-cover rounded-lg"
                />
                <button
                  onClick={() => removeGalleryImage(img.id)}
                  className="absolute top-2 right-2 p-1 bg-white rounded-full shadow-md hover:bg-red-50 text-red-500 opacity-0 group-hover:opacity-100 transition-opacity"
                >
                  <Trash2 size={14} />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </EditorLayout>
  );

  const renderRsvpEditor = () => (
    <EventEditorRsvpSection title="RSVP" enabled={data.rsvp.isEnabled} onEnabledChange={enabled => setData(previous => ({ ...previous, rsvp: { ...previous.rsvp, isEnabled: enabled } }))} onBack={() => setActiveView("main")}>
      <div className="space-y-6">



        {data.rsvp.isEnabled && (
          <>
            <InputGroup
              label="RSVP Deadline"
              type="date"
              value={data.rsvp.deadline}
              onChange={(v) => updateData("rsvp", { ...data.rsvp, deadline: v })}
            />
            <InputGroup
              label="Expected guests (for pending count)"
              type="number"
              value={data.rsvp.expectedGuests}
              onChange={(v) =>
                updateData("rsvp", { ...data.rsvp, expectedGuests: v })
              }
              placeholder="70"
            />
            <div className="flex items-center justify-between p-4 bg-slate-50 rounded-lg border border-slate-200">
              <div>
                <span className="font-medium text-slate-700 text-sm">
                  Team Pink / Team Blue guesses
                </span>
                <p className="text-xs text-slate-500 mt-1">
                  Yes requires a guess. Maybe is optional. No skips it.
                </p>
              </div>
              <button
                onClick={() =>
                  updateData("genderReveal", {
                    ...data.genderReveal,
                    guessesEnabled: !data.genderReveal.guessesEnabled,
                  })
                }
                className={`w-11 h-6 rounded-full transition-colors relative ${
                  data.genderReveal.guessesEnabled ? "bg-pink-500" : "bg-slate-300"
                }`}
              >
                <span
                  className={`absolute top-1 left-1 bg-white w-4 h-4 rounded-full transition-transform ${
                    data.genderReveal.guessesEnabled
                      ? "translate-x-5"
                      : "translate-x-0"
                  }`}
                ></span>
              </button>
            </div>
            {data.genderReveal.guessesEnabled && (
              <div>
                <label className="block text-xs font-bold text-slate-500 uppercase mb-2 tracking-wider">
                  Guess tally
                </label>
                <div className="space-y-2">
                  {[
                    {
                      id: "live",
                      label: "Show running tally",
                      desc: "Guests see Team Pink vs Team Blue as votes come in.",
                    },
                    {
                      id: "hidden",
                      label: "Hide until reveal",
                      desc: "Collect guesses now, show the scoreboard after the moment.",
                    },
                    {
                      id: "lock_at_deadline",
                      label: "Lock guesses at the RSVP deadline",
                      desc: "The poll freezes when RSVPs close.",
                    },
                  ].map((option) => (
                    <button
                      key={option.id}
                      type="button"
                      onClick={() =>
                        updateData("genderReveal", {
                          ...data.genderReveal,
                          tallyVisibility: option.id,
                        })
                      }
                      className={`w-full rounded-lg border p-3 text-left ${
                        data.genderReveal.tallyVisibility === option.id
                          ? "border-indigo-400 bg-indigo-50"
                          : "border-slate-200 bg-white"
                      }`}
                    >
                      <div className="text-sm font-semibold text-slate-800">
                        {option.label}
                      </div>
                      <p className="text-xs text-slate-500 mt-0.5">{option.desc}</p>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </>
        )}

        <EventRsvpContactEditor value={data} onChange={(patch) => setData(previous => ({ ...previous, ...patch }))} />

          <div className="bg-blue-50 p-4 rounded-md text-blue-800 text-sm">
          <strong>Preview:</strong> Check the preview pane to see the RSVP form
          that your guests will see.
        </div>
      </div>
    </EventEditorRsvpSection>
  );

  const renderRegistryEditor = () => {
    const addRegistry = () => {
      if (newRegistry.url) {
        updateData("registries", [
          ...data.registries,
          { ...newRegistry, id: Date.now() },
        ]);
        setNewRegistry({ label: "", url: "" });
      }
    };

    return (
      <EditorLayout title="Registry" onBack={() => setActiveView("main")}>
        <div className="space-y-6">
          <div className="space-y-3 bg-slate-50 p-4 rounded-lg border border-slate-200">
            <h4 className="text-xs font-bold text-slate-500 uppercase">
              Add Registry
            </h4>
            <InputGroup
              label="Registry Name"
              value={newRegistry.label}
              onChange={(v) => setNewRegistry({ ...newRegistry, label: v })}
              placeholder="e.g. Amazon, Target, Babylist"
            />
            <InputGroup
              label="Registry URL"
              type="url"
              value={newRegistry.url}
              onChange={(v) => setNewRegistry({ ...newRegistry, url: v })}
              placeholder="https://www.example.com/registry"
            />
            <button
              onClick={addRegistry}
              className="w-full py-2 bg-indigo-600 text-white text-sm rounded-md font-medium hover:bg-indigo-700"
            >
              Add Registry
            </button>
          </div>

          <div className="space-y-3">
            {data.registries.map((registry) => (
              <div
                key={registry.id}
                className="bg-white p-3 border border-slate-200 rounded-lg flex justify-between items-center"
              >
                <div>
                  <div className="font-bold text-slate-800">
                    {registry.label || "Registry"}
                  </div>
                  <div className="text-xs text-slate-500 truncate max-w-xs">
                    {registry.url}
                  </div>
                </div>
                <button
                  onClick={() =>
                    updateData(
                      "registries",
                      data.registries.filter((r) => r.id !== registry.id)
                    )
                  }
                  className="text-slate-400 hover:text-red-500"
                >
                  <Trash2 size={16} />
                </button>
              </div>
            ))}
          </div>
        </div>
      </EditorLayout>
    );
  };

  return (
    <EventEditorWorkspace onBackWithinControls={() => {
      if (activeView === "main" || activeView === "images") return false;
      setActiveView("main");
      return true;
    }} sectionEditors={{ "headline": renderHeadlineEditor, "design": renderDesignEditor, "eventDetails": renderEventDetailsEditor, "hosts": renderHostsEditor, "photos": renderPhotosEditor, "rsvp": renderRsvpEditor, "registry": renderRegistryEditor, details: renderEventDetailsEditor }} artwork={data.images.hero || heroImageSrc} editor={editor} templatesHref={"/event/gender-reveal"} drawer={{ mobileMenuOpen, openMobileMenu, dismissMobileMenu, previewTouchHandlers, drawerTouchHandlers }}
 preview={<EventCanvas
        ref={previewRef}
        className="flex-1 min-w-0 min-h-0 relative overflow-y-auto scrollbar-hide bg-[#f0f2f5] flex justify-center"
        style={{
          WebkitOverflowScrolling: "touch",
          overscrollBehavior: "contain",
        }}
      >
        <div className="relative w-full min-w-0 mb-4 md:mb-8">
          <HeroImageEditor value={data.images.hero} onChange={(hero) => setData((prev) => ({ ...prev, images: { ...prev.images, hero } }))} className="absolute left-4 top-4 z-30" />
          <GenderRevealTemplateView
            eventId=""
            eventTitle={data.eventTitle || "Our little surprise"}
            eventData={{
              ...data,
              templateId: resolvedTemplateId,
              heroImageFilterEnabled: data.heroImageFilterEnabled !== false,
              heroImage: data.images.hero || heroImageSrc,
              fontFamily: currentFont.preview,
              fontSize: data.theme.fontSize,
              theme: { ...currentTheme, fontFamily: currentFont.preview },
              rsvpEnabled: data.rsvp.isEnabled,
              rsvpDeadline: data.rsvp.deadline,
              numberOfGuests: Number(data.rsvp.expectedGuests) || 0,
              endISO: data.endTime && data.date ? `${data.endDate || data.date}T${data.endTime}:00` : undefined,
            }}
            shareUrl=""
            isOwner={false}
            isReadOnly
            editHref=""
            preview
          />
        </div>
      </EventCanvas>}
 controls={<><ScrollHandoffContainer className="min-h-full">

          <div data-event-editor-fields className="p-6 pt-4 md:pt-6">
            {(activeView === "main" || activeView === "images") && renderMainMenu()}
            {activeView === "headline" && renderHeadlineEditor()}

            {activeView === "design" && renderDesignEditor()}
            {activeView === "eventDetails" && renderEventDetailsEditor()}
            {activeView === "hosts" && renderHostsEditor()}
            {activeView === "photos" && renderPhotosEditor()}
            {activeView === "rsvp" && renderRsvpEditor()}
            {activeView === "registry" && renderRegistryEditor()}
          </div>
        </ScrollHandoffContainer></>}
></EventEditorWorkspace>
  );
}
