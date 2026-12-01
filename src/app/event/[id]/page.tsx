import { isDatabaseUnavailableError } from "@/lib/database-errors";
import { isPastEvent } from "@/lib/event-edit-lock";
import { readableSchoolMemoData } from "@/lib/school-memo-typography.server";
import { projectSignupForm } from "@/lib/signup-projection";
import { isEventDraft } from "@/lib/event-draft-access";
import { manualEventEditHref } from "@/lib/manual-event-progress";
import type { Metadata } from "next";
import nextDynamic from "next/dynamic";
import { cookies } from "next/headers";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import Script from "next/script";
import { getServerSession } from "next-auth";
import type { ReactNode } from "react";
import { cache, cloneElement, isValidElement } from "react";
import { generatedScanHero, resolveScanMediaPolicy } from "@/lib/ocr/scan-media";
import AccessCodeGate from "@/components/AccessCodeGate";
import BabyShowerSkin from "@/components/BabyShowerSkin";
import BasketballSkin from "@/components/BasketballSkin";
import BirthdaySkin from "@/components/BirthdaySkin";
import { BIRTHDAY_THEMES } from "@/components/birthdays/birthdayThemes";
import ConciergeEventWebsite from "@/components/concierge/ConciergeEventWebsite";
import CustomEventPageContent from "@/components/events/custom/CustomEventPageContent";
import { normalizeCustomEventPage } from "@/lib/event-custom-design";
import { composeGuestLocation, formatGuestScheduleFromInstants, publicGuestInstructions } from "@/lib/guest-event-details";
import { parseGenderRevealConfig } from "@/lib/gender-reveal";
import EventActions from "@/components/EventActions";
import EventCelebrationOverlay from "@/components/EventCelebrationOverlay";
import EventDeleteModal from "@/components/EventDeleteModal";
import RemoveUnavailableEventFromLists from "@/components/RemoveUnavailableEventFromLists";
import EventViewTracker from "@/components/EventViewTracker";
import FirstScanCalendarPrompt from "@/components/FirstScanCalendarPrompt";
import FootballSkin from "@/components/FootballSkin";
import GenericEventSkin from "@/components/GenericEventSkin";
import { ScannedScheduleProvider } from "@/components/ScannedSchedule";
import { normalizeScanSchedule } from "@/lib/scan-schedule";
import ScanArtworkProvider from "@/components/ScanArtworkProvider";
import { normalizeScanArtwork } from "@/lib/ocr/scan-artwork-state";
import { personalizedScanTitle, resolveSavedScanPersonalization, resolveSavedScanPresentation } from "@/lib/ocr/personalization";
import GraduationSkin from "@/components/GraduationSkin";
import { isGymMeetTemplateId } from "@/components/football-season-templates/registry";
import OpenHouseSkin from "@/components/OpenHouseSkin";
import OwnerPreviewMobileTopbarSuppressor from "@/components/OwnerPreviewMobileTopbarSuppressor";
import EventPreviewViewport from "@/components/EventPreviewViewport";
import EventCanvas from "@/components/EventCanvas";
import EventOwnerView from "@/components/EventOwnerView";
import { buildEmbeddedEventPreviewHref } from "@/lib/event-preview-viewport";
import { GYM_EVENT_EDITOR_VIEWS } from "@/lib/event-page-workspace";
import PickleballSkin from "@/components/PickleballSkin";
import { absoluteUrl, sanitizePersistedMediaUrl } from "@/lib/absolute-url";
import { authOptions } from "@/lib/auth";
import { sanitizeGuestCopy, sanitizeGuestTitle } from "@/lib/concierge/public-copy";
import { extractEventWebsiteSchedule } from "@/lib/event-website-schedule";
import { invalidateUserDashboard } from "@/lib/dashboard-cache";
import { isScannedInviteCreatedVia, normalizeDashboardEventOwnership } from "@/lib/dashboard-data";
import {
  getEventHistoryPublicRenderBySlugOrId,
  resolveEventHistoryIdentityBySlugOrId,
  getUserIdByEmail,
  isEventSharedWithUser,
  isEventSharePendingForUser,
} from "@/lib/db";
import { isGymDiscoveryV2EventData } from "@/lib/discovery/event-data";
import { redactDiscoverySourceForPublicView } from "@/lib/discovery-public-redact";
import { getEventAccessCookieName, verifyEventAccessCookieValue } from "@/lib/event-access";
import { invalidateUserHistory } from "@/lib/history-cache";
import { combineVenueAndLocation } from "@/lib/mappers";
import { buildOcrFacts, mergeOcrFacts, normalizeOcrFacts } from "@/lib/ocr/facts";
import {
  flyerHasPrintedStreetAddress,
  normalizeOcrLocationFields,
  normalizeOcrRsvpFields,
} from "@/lib/ocr/field-normalization";
import { enrichOcrVenueAddress } from "@/lib/ocr/place-enrichment";
import {
  isBasketballOcrSkinCandidate,
  isFootballOcrSkinCandidate,
  isOcrInviteCategory,
  isPickleballOcrSkinCandidate,
  normalizeOcrSkinSelection,
} from "@/lib/ocr/skin";
import { cleanGraduationVenueName } from "@/lib/ocr/text";
import {
  canShowOwnerRsvpDashboard,
  getRsvpDashboardGuestCount,
  isScannedOrUploadedEventData,
} from "@/lib/owner-rsvp-dashboard";
import { createServerTimingTracker } from "@/lib/server-timing";
import { resolveEventShareImage, type EventShareImage, type EventShareImageContext } from "@/lib/share-image";
import { resolveEventPageBackgroundColor, resolveEventThemeColor } from "@/lib/theme-color";
import EventPageTypography from "@/components/events/EventPageTypography";
import { EventPageCompositionProvider } from "@/components/events/EventPageCompositionContext";
import { normalizeEventPageComposition } from "@/lib/event-page-composition";
import { resolveAttachmentPreviewUrl } from "@/lib/upload-config";
import {
  buildWeddingScanFlyerColorsFromImageColors,
  buildWeddingScanSchedule,
  normalizeWeddingFlyerColors,
} from "@/lib/wedding-scan";
import type { SignupForm } from "@/types/signup";
import { buildCalendarLinks } from "@/utils/calendar-links";
import { findFirstEmail, findFirstUrl, normalizeUrlValue } from "@/utils/contact";
import { resolveEventCelebrationKind } from "@/utils/event-celebration";
import { resolveEditHref, resolveOwnerEditHref } from "@/utils/event-edit-route";
import { buildOwnerEventEditHref } from "@/lib/event-preview-viewport";
import {
  buildEventProductPath,
  getPrimaryEventProductOutput,
  isCardFirstEventProduct,
} from "@/utils/event-product-route";
import { buildEventPath, buildEventSlugSegment, buildStudioCardPath } from "@/utils/event-url";
import type { ImageColors } from "@/utils/image-colors";
import { extractFirstPhoneNumber } from "@/utils/phone";
import {
  getRegistryAction,
  getRegistryBrandByUrl,
  getRegistrySectionCopyForCategory,
  normalizeRegistryLinks,
} from "@/utils/registry-links";
import { cleanRsvpContactLabel } from "@/utils/rsvp";
import { isRsvpExplicitlyDisabled } from "@/lib/event-rsvp-settings";
import { sanitizeSignupForm } from "@/utils/signup";
import { resolveFootballSeasonTemplateChrome } from "../football-season/customize/footballSeasonTemplateTheme";
const WeddingTemplateView = nextDynamic(() => import("@/components/WeddingTemplateView"), {
  loading: () => null,
});
const SimpleTemplateView = nextDynamic(() => import("@/components/SimpleTemplateView"), {
  loading: () => null,
});
const FootballDiscoveryContent = nextDynamic(
  () => import("@/components/football-discovery/FootballDiscoveryContent"),
  { loading: () => null },
);
const BabyShowerTemplateView = nextDynamic(() => import("@/components/BabyShowerTemplateView"), {
  loading: () => null,
});
const GenderRevealTemplateView = nextDynamic(
  () => import("@/components/GenderRevealTemplateView"),
  { loading: () => null },
);
const BirthdayRenderer = nextDynamic(() => import("@/components/birthdays/BirthdayRenderer"), {
  loading: () => null,
});
const ScannedWeddingInviteView = nextDynamic(
  () => import("@/components/weddings/ScannedWeddingInviteView"),
  { loading: () => null },
);
const EventOwnerTools = nextDynamic(() => import("@/components/EventOwnerTools"), {
  loading: () => null,
});
const DiscoveryEventEditLayout = nextDynamic(
  () => import("@/components/DiscoveryEventEditLayout"),
  { loading: () => null },
);

function EventPageBackgroundStyle({ color, children }: { color: string; children: ReactNode }) {
  return (
    <EventCanvas initialColor={color} className="min-h-full">
      <style>{`:root{--event-page-background-color:${color};}`}</style>
      {children}
    </EventCanvas>
  );
}

function readRouteSearchParam(value: string | string[] | undefined): string {
  if (Array.isArray(value)) return String(value[0] || "").trim();
  return String(value || "").trim();
}

function sanitizeInternalReturnHref(value: string): string {
  if (!value.startsWith("/") || value.startsWith("//")) return "";
  try {
    const parsed = new URL(value, "https://envitefy.local");
    if (parsed.origin !== "https://envitefy.local") return "";
    return `${parsed.pathname}${parsed.search}${parsed.hash}`;
  } catch {
    return "";
  }
}

function DeletedEventNotice({ missingEventKey }: { missingEventKey?: string }) {
  return (
    <main className="flex min-h-screen items-center justify-center px-5 py-16 text-[#2f2741]">
      {missingEventKey ? <RemoveUnavailableEventFromLists eventKey={missingEventKey} /> : null}
      <section className="w-full max-w-xl text-center">
        <p className="font-[var(--font-josefin-sans)] text-xs font-black uppercase tracking-[0.28em] text-[#7b70d8]">
          Event unavailable
        </p>
        <h1 className="mt-4 font-serif text-4xl font-black tracking-tight text-[#32263c] sm:text-5xl">
          This event was deleted
        </h1>
        <p className="mx-auto mt-4 max-w-md text-base leading-7 text-[#756b82]">
          The link you opened no longer points to an active Envitefy event. It may have been removed
          by the organizer.
        </p>
        <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
          <Link
            href="/"
            className="inline-flex h-11 items-center justify-center rounded-full border border-[#e5def5] bg-white px-5 text-sm font-bold text-[#5f55bb] shadow-[0_14px_34px_rgba(103,88,160,0.12)] transition hover:bg-[#fbf9ff]"
          >
            Go to my events
          </Link>
          <Link
            href="/landing"
            className="inline-flex h-11 items-center justify-center rounded-full px-5 text-sm font-bold text-[#857a9a] transition hover:bg-white/60 hover:text-[#5f55bb]"
          >
            Home
          </Link>
        </div>
      </section>
    </main>
  );
}

export const dynamic = "force-dynamic";
import { getEventPermissions } from "@/lib/event-collaboration";
import { supportsEventCollaboration } from "@/lib/event-collaboration-types";
const EVENT_PAGE_TIMING_ENV = process.env.EVENT_PAGE_TIMING === "1";

const getCachedEventHistoryBySlugOrId = cache(async (value: string, userId?: string | null) =>
  getEventHistoryPublicRenderBySlugOrId({
    value,
    userId: userId || undefined,
  }),
);

// Metadata must remain renderable while the page shows a temporary outage notice.
async function getEventMetadataRow(value: string) {
  try {
    return await getCachedEventHistoryBySlugOrId(value, null);
  } catch (error) {
    if (!isDatabaseUnavailableError(error)) throw error;
    return null;
  }
}

async function resolveAbsoluteEventShareImage(
  data: Record<string, unknown>,
  context: EventShareImageContext = {},
): Promise<EventShareImage | null> {
  const image = resolveEventShareImage(data, context);
  return image ? { ...image, url: await absoluteUrl(image.url) } : null;
}

const FLOATING_ISO_REGEX = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,3}))?)?$/;

const parseDatePreserveFloating = (input: string): { date: Date; floating: boolean } => {
  const floatingMatch = FLOATING_ISO_REGEX.exec(input);
  if (floatingMatch) {
    const [, y, m, d, hh, mm, ss] = floatingMatch;
    const date = new Date(
      Date.UTC(Number(y), Number(m) - 1, Number(d), Number(hh), Number(mm), Number(ss || "0")),
    );
    return { date, floating: true };
  }
  const parsed = new Date(input);
  if (Number.isNaN(parsed.getTime())) {
    throw new Error("invalid date");
  }
  return { date: parsed, floating: false };
};

function titleSegmentLooksLikeOcrVenueNarrative(value: string): boolean {
  return (
    /\b(?:will|is|are|be|visit|visits|coming|come)\b.+\b(?:at|to)\b/i.test(value) ||
    /\b(?:on|from)\s+(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday|mon|tues?|wed|thu|thur|fri|sat|sun|jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)\b/i.test(
      value,
    )
  );
}

function sanitizeScannedOcrDisplayTitle(value: string, data: Record<string, unknown>): string {
  const createdVia = typeof data.createdVia === "string" ? data.createdVia : "";
  const isOcr = createdVia.startsWith("ocr") || Boolean(data.ocrFacts) || Boolean(data.scan);
  if (!isOcr) return value;
  const personal = resolveSavedScanPersonalization(data, value);
  if (personal?.medical && personal.personFirstName && !value.toLowerCase().includes(personal.personFirstName.toLowerCase())) {
    return personalizedScanTitle(value, personal);
  }
  const parts = value
    .split(/\s+[—–-]\s+/)
    .map((part) => part.trim())
    .filter(Boolean);
  if (parts.length < 3) return value;
  const kept = parts.filter(
    (part, index) => index < 2 || !titleSegmentLooksLikeOcrVenueNarrative(part),
  );
  return kept.join(" — ") || value;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === "object" && !Array.isArray(value));
}

function readPublicEventText(
  data: Record<string, unknown>,
  keys: string[],
  maxLength = 220,
): string | null {
  for (const key of keys) {
    const value = data[key];
    if (typeof value !== "string") continue;
    const trimmed = value.trim().replace(/\s+/g, " ");
    if (!trimmed || trimmed.startsWith("data:")) continue;
    return trimmed.length > maxLength ? trimmed.slice(0, maxLength).trim() : trimmed;
  }
  return null;
}

function readPublicEventDate(data: Record<string, unknown>, keys: string[]): string | null {
  for (const key of keys) {
    const value = data[key];
    if (typeof value !== "string") continue;
    const trimmed = value.trim();
    if (!trimmed) continue;
    const parsed = new Date(trimmed);
    if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed) || !Number.isNaN(parsed.getTime())) {
      return trimmed;
    }
  }
  return null;
}

function publicEventRequiresPasscode(data: Record<string, unknown>): boolean {
  const accessControl = isRecord(data.accessControl) ? data.accessControl : null;
  return Boolean(
    accessControl?.requirePasscode &&
      typeof accessControl.passcodeHash === "string" &&
      accessControl.passcodeHash.trim(),
  );
}

function isPublicEventIndexable(data: Record<string, unknown>): boolean {
  const visibility = readPublicEventText(data, ["visibility", "privacy", "publicVisibility"], 80)
    ?.toLowerCase()
    .replace(/[\s_]+/g, "-");
  if (publicEventRequiresPasscode(data)) return false;
  if (data.noindex === true || data.indexable === false || data.publicIndex === false) return false;
  if (data.searchIndex === false || data.publicSearch === false) return false;
  if (visibility === "private" || visibility === "restricted" || visibility === "invite-only") {
    return false;
  }
  return true;
}

function buildPublicEventMetaDescription(
  title: string,
  data: Record<string, unknown>,
  indexable: boolean,
): string {
  if (!indexable) return "View this private Envitefy event page.";
  const category = readPublicEventText(data, ["category", "eventType", "type"], 80);
  const venue = readPublicEventText(data, ["venue", "venueName"], 100);
  const location = readPublicEventText(data, ["location", "address"], 120);
  const place = combineVenueAndLocation(venue, location) || venue || location;
  const context = [category, place].filter(Boolean).join(" at ");
  return context
    ? `View ${title}, ${context}, on Envitefy with event details, schedule, RSVP, calendar saves, and guest links.`
    : `View ${title} on Envitefy with event details, schedule, RSVP, calendar saves, and guest links.`;
}

function compactJsonLd(record: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(record).filter(([, value]) => {
      if (value === null || typeof value === "undefined") return false;
      if (Array.isArray(value)) return value.length > 0;
      return true;
    }),
  );
}

function resolvePublicEventSchemaStatus(data: Record<string, unknown>): string {
  const status = readPublicEventText(data, ["status"], 80)?.toLowerCase() || "";
  if (status.includes("cancel")) return "https://schema.org/EventCancelled";
  if (status.includes("postpone")) return "https://schema.org/EventPostponed";
  if (status.includes("resched")) return "https://schema.org/EventRescheduled";
  return "https://schema.org/EventScheduled";
}

function buildPublicEventJsonLd(params: {
  title: string;
  data: Record<string, unknown>;
  url: string;
  imageUrl?: string;
  createdAt?: string | null;
}): Record<string, unknown> | null {
  if (!isPublicEventIndexable(params.data)) return null;

  const startDate = readPublicEventDate(params.data, ["startAt", "startISO", "start", "date"]);
  const endDate = readPublicEventDate(params.data, ["endAt", "endISO", "end"]);
  const category = readPublicEventText(params.data, ["category", "eventType", "type"], 80);
  const venue = readPublicEventText(params.data, ["venue", "venueName"], 100);
  const location = readPublicEventText(params.data, ["location", "address"], 140);
  const description = buildPublicEventMetaDescription(params.title, params.data, true);
  const place =
    venue || location
      ? compactJsonLd({
          "@type": "Place",
          name: venue || location,
          address: location,
        })
      : null;

  return {
    "@context": "https://schema.org",
    "@graph": [
      compactJsonLd({
        "@type": "WebPage",
        "@id": `${params.url}#webpage`,
        url: params.url,
        name: `${params.title} — Envitefy`,
        description,
        datePublished: params.createdAt || undefined,
        isPartOf: {
          "@type": "WebSite",
          name: "Envitefy",
          url: "https://envitefy.com",
        },
        mainEntity: { "@id": `${params.url}#event` },
      }),
      compactJsonLd({
        "@type": "Event",
        "@id": `${params.url}#event`,
        name: params.title,
        url: params.url,
        description,
        image: params.imageUrl ? [params.imageUrl] : undefined,
        startDate,
        endDate,
        eventStatus: resolvePublicEventSchemaStatus(params.data),
        eventAttendanceMode: "https://schema.org/OfflineEventAttendanceMode",
        location: place || undefined,
        keywords: category
          ? [category, "event page", "RSVP", "Envitefy"]
          : ["event page", "RSVP", "Envitefy"],
        organizer: {
          "@type": "Organization",
          name: "Envitefy",
          url: "https://envitefy.com",
        },
      }),
    ],
  };
}

export async function generateMetadata(props: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const timing = createServerTimingTracker(EVENT_PAGE_TIMING_ENV);
  const awaitedParams = await props.params;
  const row = await timing.time("metadata_event_lookup", () =>
    getEventMetadataRow(awaitedParams.id),
  );
  const data: any = row?.data || {};
  const rawTitle = (typeof data?.title === "string" && data.title) || row?.title || "Event";
  const title = sanitizeScannedOcrDisplayTitle(rawTitle, data);
  const publicSlug =
    (typeof row?.public_slug === "string" && row.public_slug) ||
    (typeof data?.publicSlug === "string" && data.publicSlug) ||
    null;
  const indexable = Boolean(row && isPublicEventIndexable(data));
  const description = buildPublicEventMetaDescription(title, data, indexable);

  // Share the optimized, uncropped flyer/invite through a crawler-accessible public media route.
  const shareImage = row ? await resolveAbsoluteEventShareImage(data, { eventId: row.id, media: row.media }) : null;
  const img = shareImage?.url;
  const openGraphImage = img ? {
    url: img,
    alt: title,
    ...(shareImage?.width ? { width: shareImage.width } : {}),
    ...(shareImage?.height ? { height: shareImage.height } : {}),
    ...(shareImage?.type ? { type: shareImage.type } : {}),
  } : null;

  // Generate canonical URL
  const canonicalPath = row
    ? buildEventProductPath({ eventId: row.id, title, data, publicSlug })
    : `/event/${encodeURIComponent(awaitedParams.id)}`;
  const url = await absoluteUrl(canonicalPath);

  if (timing.enabled) {
    console.info("[event-page][metadata]", {
      id: awaitedParams.id,
      timings: timing.toObject(),
    });
  }

  return {
    title: `${title} — Envitefy`,
    description,
    ...(!indexable ? { robots: { index: false, follow: false } } : {}),
    openGraph: {
      title: `${title} — Envitefy`,
      description,
      url,
      siteName: "Envitefy",
      images: openGraphImage ? [openGraphImage] : [],
      type: "article",
    },
    twitter: {
      card: "summary_large_image",
      title: `${title} — Envitefy`,
      description,
      images: img ? [{ url: img, alt: title }] : [],
    },
    alternates: {
      canonical: url,
    },
  };
}

export async function generateViewport(props: { params: Promise<{ id: string }> }) {
  const awaitedParams = await props.params;
  const row = await getEventMetadataRow(awaitedParams.id);

  return {
    themeColor: resolveEventThemeColor(row?.data || null),
  };
}

const TIME_TOKEN_GLOBAL_REGEX =
  /\b(\d{1,2})(?::(\d{2}))?\s*(?:a\.?m\.?|p\.?m\.?)\b|\b([01]?\d|2[0-3]):([0-5]\d)\b/gi;

const extractTimeTokens = (value?: string | null): string[] => {
  if (!value) return [];
  const tokens: string[] = [];
  TIME_TOKEN_GLOBAL_REGEX.lastIndex = 0;
  let match = TIME_TOKEN_GLOBAL_REGEX.exec(value);
  while (match) {
    tokens.push(match[0]);
    match = TIME_TOKEN_GLOBAL_REGEX.exec(value);
  }
  return tokens;
};

const normalizeTimeToken = (token: string | null | undefined): number | null => {
  if (!token) return null;
  const trimmed = token.trim().toLowerCase().replace(/\s+/g, " ");
  const ampmMatch = trimmed.match(/^(\d{1,2})(?::(\d{2}))?\s*(a\.?m\.?|p\.?m\.?)$/i) || null;
  if (ampmMatch) {
    let hour = Number.parseInt(ampmMatch[1], 10);
    if (Number.isNaN(hour)) return null;
    const minute = Number.parseInt(ampmMatch[2] ?? "0", 10);
    if (Number.isNaN(minute)) return null;
    const suffix = (ampmMatch[3] || "").toLowerCase();
    hour %= 12;
    if (suffix.startsWith("p")) hour += 12;
    return hour * 60 + minute;
  }
  const militaryMatch = trimmed.match(/^([01]?\d|2[0-3]):([0-5]\d)$/) || null;
  if (militaryMatch) {
    const hour = Number.parseInt(militaryMatch[1], 10);
    const minute = Number.parseInt(militaryMatch[2], 10);
    if (Number.isNaN(hour) || Number.isNaN(minute)) return null;
    return hour * 60 + minute;
  }
  return null;
};

const timeTokensEquivalent = (
  a: string | null | undefined,
  b: string | null | undefined,
): boolean => {
  if (!a || !b) return false;
  const m1 = normalizeTimeToken(a);
  const m2 = normalizeTimeToken(b);
  if (m1 !== null && m2 !== null) {
    return Math.abs(m1 - m2) <= 1;
  }
  const normalize = (s: string) => s.trim().toLowerCase().replace(/\./g, "").replace(/\s+/g, " ");
  return normalize(a) === normalize(b);
};

const buildFallbackRangeLabel = (
  startLabel?: string | null,
  endLabel?: string | null,
): string | null => {
  if (!startLabel) return null;
  const trimmedStart = startLabel.trim();
  if (!trimmedStart) return null;
  if (!endLabel) return trimmedStart;
  const trimmedEnd = endLabel.trim();
  if (!trimmedEnd) return trimmedStart;

  const startTokens = extractTimeTokens(trimmedStart);
  const endTokens = extractTimeTokens(trimmedEnd);
  const startTime = startTokens[0] || null;
  const endTime = endTokens[0] || null;

  if (startTime && endTime) {
    const startParts = trimmedStart
      .split(",")
      .map((part) => part.trim())
      .filter(Boolean);
    if (startParts.length && extractTimeTokens(startParts[startParts.length - 1]).length > 0) {
      startParts.pop();
    }
    const datePart = startParts.join(", ");
    const endRemainder = trimmedEnd.replace(endTime, "").replace(/,\s*$/, "").trim();
    if (endRemainder && endRemainder !== datePart) {
      const prefix = datePart ? `${datePart}, ${startTime}` : startTime;
      return `${prefix} – ${trimmedEnd}`;
    }
    const prefix = datePart ? `${datePart}, ` : "";
    return `${prefix}${startTime} – ${endTime}`;
  }

  if (startTime && !endTime) {
    const startParts = trimmedStart
      .split(",")
      .map((part) => part.trim())
      .filter(Boolean);
    if (startParts.length && extractTimeTokens(startParts[startParts.length - 1]).length > 0) {
      startParts.pop();
    }
    const datePart = startParts.join(", ");
    const prefix = datePart ? `${datePart}, ` : "";
    return `${prefix}${startTime}`;
  }

  return `${trimmedStart} – ${trimmedEnd}`;
};

const isIsoDateTimeLabel = (value?: string | null): boolean =>
  Boolean(value && /^\d{4}-\d{2}-\d{2}T/.test(value.trim()));

const collapseDuplicateRangeLabel = (label: string | null | undefined): string | null => {
  const trimmed = String(label || "").trim();
  if (!trimmed) return null;
  const parts = trimmed.split(/\s+[–-]\s+/);
  if (parts.length !== 2) return trimmed;
  const normalize = (value: string) =>
    value.trim().toLowerCase().replace(/[.,]/g, "").replace(/\s+/g, " ");
  return normalize(parts[0]) === normalize(parts[1]) ? parts[0].trim() : trimmed;
};

const EXPLICIT_TIME_RANGE_REGEX =
  /\b\d{1,2}(?::\d{2})?\s*(?:a\.?m\.?|p\.?m\.?)\s*(?:-|–|to)\s*\d{1,2}(?::\d{2})?\s*(?:a\.?m\.?|p\.?m\.?)\b/i;
const EXPLICIT_TIME_TEXT_REGEX =
  /\b(?:[01]?\d|2[0-3]):[0-5]\d\s*(?:a\.?m\.?|p\.?m\.?)?\b|\b\d{1,2}\s*(?:a\.?m\.?|p\.?m\.?)\b|\b(?:noon|midnight)\b/i;

const shouldHideInferredOcrEndTime = (
  payload: Record<string, unknown> | null | undefined,
  startInput: string | null | undefined,
  endInput: string | null | undefined,
): boolean => {
  if (!payload || !startInput || !endInput || payload.allDay) return false;
  const createdVia =
    typeof payload.createdVia === "string" ? payload.createdVia.trim().toLowerCase() : "";
  if (!createdVia.startsWith("ocr")) return false;
  const hints = [
    payload.time,
    payload.timeLabel,
    payload.when,
    payload.whenLabel,
    payload.scheduleLine,
    payload.description,
  ]
    .map((value) => (typeof value === "string" ? value.trim() : ""))
    .filter(Boolean);
  if (hints.some((value) => EXPLICIT_TIME_RANGE_REGEX.test(value))) return false;
  try {
    const start = parseDatePreserveFloating(startInput).date;
    const end = parseDatePreserveFloating(endInput).date;
    const diffMinutes = Math.round((end.getTime() - start.getTime()) / 60000);
    return diffMinutes >= 89 && diffMinutes <= 91;
  } catch {
    return false;
  }
};

const isMidnightDateTime = (
  input: string | null | undefined,
  timeZone?: string | null,
): boolean => {
  if (!input) return false;
  try {
    const parsed = parseDatePreserveFloating(input);
    if (!parsed.floating && timeZone) {
      const parts = new Intl.DateTimeFormat("en-US", {
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
        hourCycle: "h23",
        timeZone,
      }).formatToParts(parsed.date);
      const valueFor = (type: string) => Number(parts.find((part) => part.type === type)?.value);
      return valueFor("hour") === 0 && valueFor("minute") === 0 && valueFor("second") === 0;
    }
    return (
      parsed.date.getUTCHours() === 0 &&
      parsed.date.getUTCMinutes() === 0 &&
      parsed.date.getUTCSeconds() === 0
    );
  } catch {
    return false;
  }
};

const hasExplicitOcrTimeHint = (payload: Record<string, unknown> | null | undefined): boolean => {
  if (!payload) return false;
  const hints = [
    payload.time,
    payload.timeLabel,
    payload.when,
    payload.whenLabel,
    payload.scheduleLine,
    payload.description,
  ];
  return hints.some((value) => typeof value === "string" && EXPLICIT_TIME_TEXT_REGEX.test(value));
};

const shouldHideMissingOcrStartTime = (
  payload: Record<string, unknown> | null | undefined,
  startInput: string | null | undefined,
): boolean => {
  if (!payload || !startInput || payload.allDay) return false;
  const createdVia =
    typeof payload.createdVia === "string" ? payload.createdVia.trim().toLowerCase() : "";
  if (!createdVia.startsWith("ocr")) return false;
  if (payload.timeFound === true) return false;
  if (payload.timeFound === false) return true;
  const timeZone = typeof payload.timezone === "string" ? payload.timezone.trim() : "";
  return isMidnightDateTime(startInput, timeZone || null) && !hasExplicitOcrTimeHint(payload);
};

function formatTimeAndDate(
  startInput: string | null | undefined,
  endInput: string | null | undefined,
  options?: { timeZone?: string | null; allDay?: boolean; hideTime?: boolean },
): { time: string | null; date: string | null } {
  const { timeZone, allDay, hideTime } = options || {};
  if (!startInput) return { time: null, date: null };

  try {
    const startParsed = parseDatePreserveFloating(startInput);
    const start = startParsed.date;
    const startFloating = startParsed.floating;
    if (Number.isNaN(start.getTime())) throw new Error("invalid start");

    const endParsed = endInput ? parseDatePreserveFloating(endInput) : null;
    const end = endParsed ? endParsed.date : null;
    const endFloating = endParsed ? endParsed.floating : false;
    const sameDay =
      !!end &&
      start.getFullYear() === end.getFullYear() &&
      start.getMonth() === end.getMonth() &&
      start.getDate() === end.getDate();
    const useFloatingTz = startFloating || endFloating;
    const tz = useFloatingTz ? "UTC" : timeZone || undefined;

    if (allDay) {
      const dateFmt = new Intl.DateTimeFormat("en-US", {
        weekday: "short",
        month: "short",
        day: "numeric",
        year: "numeric",
        timeZone: tz,
      });
      const dateLabel =
        end && !sameDay
          ? `${dateFmt.format(start)} – ${dateFmt.format(end)}`
          : dateFmt.format(start);
      return { time: null, date: `${dateLabel} (all day)` };
    }

    const dateFmt = new Intl.DateTimeFormat("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
      timeZone: tz,
    });
    const timeFmt = new Intl.DateTimeFormat("en-US", {
      hour: "numeric",
      minute: "2-digit",
      hour12: true,
      timeZone: tz,
    });

    let time: string | null = null;
    let date: string | null = null;

    if (hideTime) {
      date =
        end && !sameDay
          ? `${dateFmt.format(start)} – ${dateFmt.format(end)}`
          : dateFmt.format(start);
    } else if (end) {
      if (sameDay) {
        time = `${timeFmt.format(start)} – ${timeFmt.format(end)}`;
        date = dateFmt.format(start);
      } else {
        time = `${timeFmt.format(start)} – ${timeFmt.format(end)}`;
        date = `${dateFmt.format(start)} – ${dateFmt.format(end)}`;
      }
    } else {
      time = timeFmt.format(start);
      date = dateFmt.format(start);
    }

    return { time, date };
  } catch {
    return { time: null, date: null };
  }
}

function formatInviteWeekdayDateLabel(
  startInput: string | null | undefined,
  options?: { timeZone?: string | null },
): string | null {
  if (!startInput) return null;
  try {
    const parsed = parseDatePreserveFloating(startInput);
    const tz = parsed.floating ? "UTC" : options?.timeZone || undefined;
    const formatter = new Intl.DateTimeFormat("en-US", {
      weekday: "long",
      month: "long",
      day: "numeric",
      timeZone: tz,
    });
    const parts = formatter.formatToParts(parsed.date);
    const weekday = parts.find((part) => part.type === "weekday")?.value?.trim() || "";
    const month = parts.find((part) => part.type === "month")?.value?.trim() || "";
    const day = parts.find((part) => part.type === "day")?.value?.trim() || "";
    if (!weekday || !month || !day) return null;
    return `${weekday}, ${month} ${day}`;
  } catch {
    return null;
  }
}

function splitAddress(address: string | null | undefined): {
  street: string;
  cityStateZip: string;
} {
  if (!address) return { street: "", cityStateZip: "" };

  // Try to split by comma - usually address is "street, city, state zip"
  const parts = address.split(",").map((p) => p.trim());

  if (parts.length >= 3) {
    // Likely "street, city, state zip"
    const lastPart = parts[parts.length - 1];
    // Check if last part has a zip code (5 digits)
    const zipMatch = lastPart.match(/\b\d{5}(?:-\d{4})?\b/);

    if (zipMatch) {
      // Format: "street, city, state zip"
      const street = parts[0]; // First part is street
      const cityStateZip = parts.slice(1).join(", "); // Rest is city, state zip
      return { street, cityStateZip };
    }
  }

  if (parts.length >= 2) {
    // Last part is usually "state zip" or just "city"
    const lastPart = parts[parts.length - 1];
    // Check if last part has a zip code (5 digits)
    const zipMatch = lastPart.match(/\b\d{5}(?:-\d{4})?\b/);

    if (zipMatch) {
      // Format: "street, state zip" (no city, or city is in street)
      const street = parts[0];
      const cityStateZip = parts[parts.length - 1];
      return { street, cityStateZip };
    }
  }

  // Fallback: return as-is if we can't parse
  return { street: address, cityStateZip: "" };
}

function asPlainRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function cleanDisplayString(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.replace(/\s+/g, " ").trim();
  return trimmed || null;
}

function firstDisplayString(...values: unknown[]): string | null {
  for (const value of values) {
    const cleaned = cleanDisplayString(value);
    if (cleaned) return cleaned;
  }
  return null;
}

function firstGuestTitleString(...values: unknown[]): string | null {
  for (const value of values) {
    const cleaned = sanitizeGuestTitle(value);
    if (cleaned) return cleaned;
  }
  return null;
}

function firstGuestCopyString(...values: unknown[]): string | null {
  for (const value of values) {
    const cleaned = sanitizeGuestCopy(value);
    if (cleaned) return cleaned;
  }
  return null;
}

function uniqueDisplayLine(...values: unknown[]): string | null {
  const seen = new Set<string>();
  const parts: string[] = [];
  for (const value of values) {
    const cleaned = cleanDisplayString(value);
    if (!cleaned) continue;
    const key = cleaned.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    parts.push(cleaned);
  }
  return parts.length ? parts.join(", ") : null;
}

function formatEventRangeDisplay(
  startInput: string | null | undefined,
  endInput: string | null | undefined,
  options?: { timeZone?: string | null; allDay?: boolean; hideTime?: boolean },
): string | null {
  const { timeZone, allDay, hideTime } = options || {};
  if (!startInput) return null;
  try {
    const startParsed = parseDatePreserveFloating(startInput);
    const start = startParsed.date;
    const startFloating = startParsed.floating;
    if (Number.isNaN(start.getTime())) throw new Error("invalid start");
    const endParsed = endInput ? parseDatePreserveFloating(endInput) : null;
    const end = endParsed ? endParsed.date : null;
    const endFloating = endParsed ? endParsed.floating : false;
    const sameDay =
      !!end &&
      start.getFullYear() === end.getFullYear() &&
      start.getMonth() === end.getMonth() &&
      start.getDate() === end.getDate();
    const useFloatingTz = startFloating || endFloating;
    const tz = useFloatingTz ? "UTC" : timeZone || undefined;
    if (allDay) {
      const dateFmt = new Intl.DateTimeFormat(undefined, {
        weekday: "short",
        month: "short",
        day: "numeric",
        year: "numeric",
        timeZone: tz,
      });
      const label =
        end && !sameDay
          ? `${dateFmt.format(start)} – ${dateFmt.format(end)}`
          : dateFmt.format(start);
      return `${label} (all day)`;
    }
    const dateFmt = new Intl.DateTimeFormat(undefined, {
      month: "short",
      day: "numeric",
      year: "numeric",
      timeZone: tz,
    });
    if (hideTime) {
      return end && !sameDay
        ? `${dateFmt.format(start)} – ${dateFmt.format(end)}`
        : dateFmt.format(start);
    }
    const timeFmt = new Intl.DateTimeFormat(undefined, {
      hour: "numeric",
      minute: "2-digit",
      hour12: true,
      timeZone: tz,
    });
    if (end) {
      if (sameDay) {
        return `${dateFmt.format(start)}, ${timeFmt.format(start)} – ${timeFmt.format(end)}`;
      }
      const dateTimeFmt = new Intl.DateTimeFormat(undefined, {
        month: "short",
        day: "numeric",
        year: "numeric",
        hour: "numeric",
        minute: "2-digit",
        hour12: true,
        timeZone: tz,
      });
      return `${dateTimeFmt.format(start)} – ${dateTimeFmt.format(end)}`;
    }
    const dateTimeFmt = new Intl.DateTimeFormat(undefined, {
      month: "short",
      day: "numeric",
      year: "numeric",
      hour: "numeric",
      minute: "2-digit",
      hour12: true,
      timeZone: tz,
    });
    return dateTimeFmt.format(start);
  } catch {
    const startStr = (startInput || "").toString();
    if (!endInput) return startStr || null;
    const startPrefix = startStr.split(",")[0]?.trim?.() ?? startStr;
    const endStr = (endInput || "").toString();
    if (startPrefix && endStr.startsWith(startPrefix)) {
      const suffix = endStr.slice(startPrefix.length).replace(/^\s*,\s*/g, "");
      return suffix ? `${startStr} – ${suffix}` : startStr;
    }
    return endStr ? `${startStr} – ${endStr}` : startStr;
  }
}

async function RenderEventPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}) {
  const baseTiming = createServerTimingTracker(EVENT_PAGE_TIMING_ENV);
  const awaitedParams = await params;
  const awaitedSearchParams = await searchParams;
  const timingRequestedRaw = String(((awaitedSearchParams as any)?.timing ?? "") as string)
    .trim()
    .toLowerCase();
  const timingRequested = timingRequestedRaw === "1" || timingRequestedRaw === "true";
  const timing =
    timingRequested && !baseTiming.enabled ? createServerTimingTracker(true) : baseTiming;
  const acceptRaw = String(((awaitedSearchParams as any)?.accept ?? "") as string)
    .trim()
    .toLowerCase();
  const createdFlag = String(((awaitedSearchParams as any)?.created ?? "") as string)
    .trim()
    .toLowerCase();
  const createdParam = createdFlag === "1" || createdFlag === "true";
  const calendarSyncStatus = readRouteSearchParam(
    (awaitedSearchParams as any)?.calendarSync,
  ).toLowerCase();
  const calendarSyncProvider = readRouteSearchParam(
    (awaitedSearchParams as any)?.calendarProvider,
  ).toLowerCase();
  const calendarSyncNeedsAttention =
    calendarSyncStatus === "needs_connection" ||
    calendarSyncStatus === "needs_reconnect" ||
    calendarSyncStatus === "failed";
  const calendarSyncNoticeStatus:
    | "needs_connection"
    | "needs_reconnect"
    | "failed"
    | undefined = calendarSyncNeedsAttention
    ? (calendarSyncStatus as "needs_connection" | "needs_reconnect" | "failed")
    : undefined;
  const calendarSetupParam = readRouteSearchParam(
    (awaitedSearchParams as any)?.calendarSetup,
  ).toLowerCase();
  const calendarSetupProvider: "google" | "microsoft" | null =
    calendarSetupParam === "google" || calendarSetupParam === "microsoft"
      ? calendarSetupParam
      : null;
  const googleAuthStatus = readRouteSearchParam(
    (awaitedSearchParams as any)?.googleAuth,
  ).toLowerCase();
  const outlookAuthStatus = readRouteSearchParam(
    (awaitedSearchParams as any)?.outlookAuth,
  ).toLowerCase();
  const calendarSetupStatus: "stored" | "not-stored" | null =
    calendarSetupProvider === "google" &&
    (googleAuthStatus === "stored" || googleAuthStatus === "not-stored")
      ? googleAuthStatus
      : calendarSetupProvider === "microsoft" &&
          (outlookAuthStatus === "stored" || outlookAuthStatus === "not-stored")
        ? outlookAuthStatus
        : null;
  const calendarSetupFailureReason =
    calendarSetupProvider === "google"
      ? readRouteSearchParam((awaitedSearchParams as any)?.googleAuthReason)
      : calendarSetupProvider === "microsoft"
        ? readRouteSearchParam((awaitedSearchParams as any)?.outlookAuthReason)
        : null;
  const autoAccept = acceptRaw === "1" || acceptRaw === "true";
  // Try to resolve by slug, slug-id, or id; prefer user context for slug-only matches
  const session: any = await timing.time("session", () => getServerSession(authOptions as any));
  const sessionEmail = (session?.user?.email as string | undefined) || null;
  const userId = sessionEmail
    ? await timing.time("user_lookup", () => getUserIdByEmail(sessionEmail))
    : null;
  const row = await timing.time("event_lookup", () =>
    getCachedEventHistoryBySlugOrId(awaitedParams.id, userId),
  );
  if (!row) {
    // An unreadable private draft can also return null; only prune confirmed missing records.
    const identity = await resolveEventHistoryIdentityBySlugOrId({ value: awaitedParams.id, userId });
    if (!identity && userId) {
      invalidateUserHistory(userId);
      invalidateUserDashboard(userId);
    }
    return <DeletedEventNotice missingEventKey={identity ? undefined : awaitedParams.id} />;
  }
  const isOwner = Boolean(userId && row.user_id && userId === row.user_id);
  const collaborationPermissions = await getEventPermissions(row, userId);
  if (
    isOwner &&
    isEventDraft(row.data) &&
    (row.data?.templateEditor || row.data?.customEventPage || manualEventEditHref(row.id, row.data))
  ) redirect(resolveEditHref(row.id, row.data, row.title));
  let recipientAccepted = collaborationPermissions.role === "cohost";
  let isReadOnly = false;
  if (!isOwner && !collaborationPermissions.canEdit) {
    if (!userId) {
      // Allow viewing in read-only mode for non-authenticated users
      isReadOnly = true;
    } else {
      const access = await timing.time("share_access_lookup", () =>
        isEventSharedWithUser(row.id, userId),
      );
      if (access === true) {
        // ok
        recipientAccepted = true;
      } else if (access === false) {
        const pending = await timing.time("share_pending_lookup", () =>
          isEventSharePendingForUser(row.id, userId),
        );
        if (pending) {
          if (autoAccept) {
            try {
              await fetch(`/api/events/share/accept`, {
                method: "POST",
                headers: { "content-type": "application/json" },
                body: JSON.stringify({ eventId: row.id }),
                cache: "no-store",
              });
            } catch {}
          }
        } else {
          // Not shared with this user, allow read-only access
          isReadOnly = true;
        }
      } else if (access === null) {
        // No shares table → allow read-only access
        isReadOnly = true;
      }
    }
  }
  const _createdAt = row.created_at as string | undefined;
  let data = (() => {
    if (!row.data) return {};
    if (typeof row.data === "string") {
      try {
        const parsed = JSON.parse(row.data);
        return parsed && typeof parsed === "object" ? parsed : {};
      } catch {
        return {};
      }
    }
    return typeof row.data === "object" ? (row.data as any) : {};
  })();
  const title = sanitizeScannedOcrDisplayTitle(row.title as string, data);
  const scanMediaPolicy = resolveScanMediaPolicy(data, title);
  const scanOriginal = scanMediaPolicy && data.attachment && (!scanMediaPolicy.medical || isOwner)
    ? { name: String(data.attachment.name || "Original document"), viewUrl: `/api/events/${row.id}/original`, displayUrl: `/api/events/${row.id}/original?display=1`, downloadUrl: `/api/events/${row.id}/original?download=1`, ownerOnly: scanMediaPolicy.medical }
    : null;
  const media = row.media;
  const buildMediaUrl = (
    variant?: "thumbnail" | "attachment" | "profile" | "hero" | "signup-header",
  ) => {
    const params = new URLSearchParams();
    if (variant) params.set("variant", variant);
    const sig =
      variant === "attachment"
        ? media.attachmentSig
        : variant === "profile"
          ? media.profileImageSig
          : variant === "hero"
            ? media.customHeroImageSig || media.heroImageSig
            : variant === "signup-header"
              ? media.signupHeaderSig
              : media.thumbnailSig || media.attachmentSig;
    if (sig) params.set("v", sig);
    const qs = params.toString();
    return `/api/events/${row.id}/thumbnail${qs ? `?${qs}` : ""}`;
  };

  if (media.thumbnailInline) {
    (data as any).thumbnail = buildMediaUrl("thumbnail");
  }
  if (media.attachmentInline && data?.attachment && typeof data.attachment === "object") {
    data.attachment = {
      ...data.attachment,
      dataUrl: buildMediaUrl("attachment"),
    };
  }
  if (media.profileImageInline && data?.profileImage && typeof data.profileImage === "object") {
    data.profileImage = {
      ...data.profileImage,
      dataUrl: buildMediaUrl("profile"),
    };
  }
  if (media.heroImageInline) {
    (data as any).heroImage = buildMediaUrl("hero");
  } else if (typeof (data as any)?.heroImage === "string") {
    (data as any).heroImage = sanitizePersistedMediaUrl((data as any).heroImage);
  }
  if (media.customHeroImageInline) {
    (data as any).customHeroImage = buildMediaUrl("hero");
  } else if (typeof (data as any)?.customHeroImage === "string") {
    (data as any).customHeroImage = sanitizePersistedMediaUrl((data as any).customHeroImage);
  }
  const requestedTab = String(((awaitedSearchParams as any)?.tab ?? "") as string)
    .trim()
    .toLowerCase();
  const ownerToolsTab =
    requestedTab === "guests"
      ? "rsvps"
      : requestedTab === "communications"
        ? "messages"
        : requestedTab === "dashboard" ||
            requestedTab === "rsvps" ||
            requestedTab === "messages" ||
            requestedTab === "design"
          ? (requestedTab as "dashboard" | "rsvps" | "messages" | "design")
          : null;
  const publicSlug =
    row.public_slug ||
    (typeof (data as any)?.publicSlug === "string" ? (data as any).publicSlug : null);
  const ownerPreviewMode = readRouteSearchParam((awaitedSearchParams as any)?.preview) === "owner";
  const showEventOwnerActions = isOwner && !ownerPreviewMode;
  const ownerPreviewEmbedded =
    ownerPreviewMode &&
    readRouteSearchParam((awaitedSearchParams as any)?.embed) === "dashboard-preview";
  const ownerPreviewReturnHref =
    ownerPreviewMode && !ownerPreviewEmbedded
      ? sanitizeInternalReturnHref(readRouteSearchParam((awaitedSearchParams as any)?.returnTo)) ||
        `${buildEventPath(row.id, title, undefined, publicSlug)}?tab=dashboard`
      : "";
  const eventPageBackgroundColor = resolveEventPageBackgroundColor(data);
  const savedScanSchedule = normalizeScanSchedule(data.scanSchedule);
  const celebrationKind = resolveEventCelebrationKind(data as any, title);
  const guestCelebrationKind = sessionEmail ? null : celebrationKind;
  let publicEventStructuredData: Record<string, unknown> | null = null;
  let calendarConnectionNotice: ReactNode = null;
  const renderWithEventPageBackground = (
    children: ReactNode,
    options?: { suppressCelebration?: boolean },
  ) => (
    <EventPageBackgroundStyle color={eventPageBackgroundColor}>
      {publicEventStructuredData ? (
        <Script id="ld-public-event" type="application/ld+json">
          {JSON.stringify(publicEventStructuredData)}
        </Script>
      ) : null}
      {!options?.suppressCelebration && guestCelebrationKind ? (
        <EventCelebrationOverlay kind={guestCelebrationKind} />
      ) : null}
      {ownerPreviewEmbedded ? <OwnerPreviewMobileTopbarSuppressor /> : null}
      {calendarConnectionNotice}
      {!isOwner ? (
        <EventViewTracker
          eventId={row.id}
          category={typeof (data as any)?.category === "string" ? (data as any).category : null}
        />
      ) : null}
      <ScannedScheduleProvider schedule={savedScanSchedule} eventId={row.id} canManage={isOwner} published={data.status === "published" && data.draftStatus !== "draft"}>
      <ScanArtworkProvider
        eventId={row.id}
        initialArtwork={normalizeScanArtwork(data.scanArtwork)}
        canManage={isOwner}
        available={Boolean(resolveSavedScanPersonalization(data, title))}
        policy={scanMediaPolicy}
        original={scanOriginal}
        originalInHero={scanMediaPolicy?.heroMode === "original" &&
          isValidElement<{ imageUrl?: string | null }>(children) && Boolean(children.props.imageUrl) && (
            children.type === GenericEventSkin || children.type === BirthdaySkin ||
            children.type === ScannedWeddingInviteView || children.type === OpenHouseSkin ||
            children.type === BabyShowerSkin || children.type === GraduationSkin ||
            children.type === BasketballSkin || children.type === FootballSkin ||
            children.type === PickleballSkin
          )}
        originalPlacement={isValidElement(children) && (
          children.type === GenericEventSkin || children.type === BirthdaySkin ||
          children.type === ScannedWeddingInviteView || children.type === OpenHouseSkin ||
          children.type === BabyShowerSkin || children.type === GraduationSkin ||
          children.type === BasketballSkin || children.type === FootballSkin ||
          children.type === PickleballSkin
        ) ? "before-footer" : "after-content"}
      >
        <EventPageCompositionProvider value={normalizeEventPageComposition(data.eventPageComposition)}>
          <EventPageTypography>{scanMediaPolicy && isValidElement<{ imageUrl?: string | null }>(children) && "imageUrl" in children.props && (scanMediaPolicy.heroMode === "generated" || scanMediaPolicy.medical)
            ? cloneElement(children, { imageUrl: generatedScanHero(data) }) : children}</EventPageTypography>
        </EventPageCompositionProvider>
      </ScanArtworkProvider>
      </ScannedScheduleProvider>
    </EventPageBackgroundStyle>
  );

  // Handle edit redirect - if edit param is present and user is owner, redirect to customize
  // (except for discovery gymnastics events: they stay on the event URL and get an inline edit sidebar)
  const editParam = String(((awaitedSearchParams as any)?.edit ?? "") as string).trim();
  const discoveryCreatedVia = String((data as any)?.createdVia || "").toLowerCase();
  const isDiscoveryV2 = isGymDiscoveryV2EventData(data);
  const isScannedInviteEvent =
    normalizeDashboardEventOwnership(
      (data as any)?.ownership,
      discoveryCreatedVia,
      (data as any)?.invitedFromScan,
    ) === "invited";
  const canManageCreatedEvent = collaborationPermissions.canEdit && !isScannedInviteEvent;
  const editLocked = isPastEvent(data);
  const canEditCreatedEvent = canManageCreatedEvent && !isScannedOrUploadedEventData(data) && !editLocked;
  const numberOfGuests = getRsvpDashboardGuestCount(data);
  const ownerRsvpDashboardEnabled = canShowOwnerRsvpDashboard(data);
  const ownerEventHref = buildEventPath(row.id, title, undefined, publicSlug);
  const primaryProductOutput = getPrimaryEventProductOutput(data, title);
  const cardFirstCanonical = isCardFirstEventProduct(primaryProductOutput)
    ? buildStudioCardPath(row.id, title, undefined, publicSlug)
    : null;
  const publicEventHref = buildEventProductPath({
    eventId: row.id,
    title,
    data,
    output: primaryProductOutput,
    publicSlug,
  });
  const showOwnerEventView =
    collaborationPermissions.canEdit &&
    savedScanSchedule?.kind !== "school-memo" &&
    !ownerPreviewMode &&
    (requestedTab === "event" ||
      (!requestedTab &&
        canManageCreatedEvent &&
        !cardFirstCanonical &&
        !autoAccept &&
        !isScannedOrUploadedEventData(data)));
  if (cardFirstCanonical && !ownerToolsTab && !showOwnerEventView) {
    const cardPreviewSearch = new URLSearchParams();
    if (ownerPreviewMode) {
      cardPreviewSearch.set("preview", "owner");
      if (ownerPreviewEmbedded) cardPreviewSearch.set("embed", "dashboard-preview");
      if (ownerPreviewReturnHref) cardPreviewSearch.set("returnTo", ownerPreviewReturnHref);
    }
    redirect(`${cardFirstCanonical}${cardPreviewSearch.size ? `?${cardPreviewSearch}` : ""}`);
  }
  const discoveryWorkflow = isDiscoveryV2
    ? "gymnastics"
    : String((data as any)?.discoverySource?.workflow || "").toLowerCase();
  const discoveryCategory = String((data as any)?.category || "").toLowerCase();
  const discoveryTemplateId = String((data as any)?.templateId || "").toLowerCase();
  const hasDiscoveryInput = isDiscoveryV2 || Boolean((data as any)?.discoverySource?.input);
  const isOcrEvent = isScannedInviteCreatedVia(discoveryCreatedVia);
  const isGymnasticsTemplate =
    discoveryCategory === "sport_gymnastics_schedule" ||
    discoveryCategory === "sport_gymnastics" ||
    discoveryCategory === "gymnastics" ||
    discoveryTemplateId === "gymnastics-schedule" ||
    discoveryTemplateId === "gymnastics";
  const isGymnasticsDiscoveryTemplate =
    (discoveryCreatedVia === "meet-discovery" ||
      discoveryWorkflow === "gymnastics" ||
      hasDiscoveryInput) &&
    isGymnasticsTemplate;
  const isFootballDiscoveryTemplate =
    (discoveryCreatedVia === "football-discovery" ||
      discoveryCreatedVia === "football-discovery-v2" ||
      discoveryWorkflow === "football" ||
      hasDiscoveryInput) &&
    (discoveryCategory === "sport_football_season" ||
      discoveryTemplateId === "football-season" ||
      discoveryTemplateId === "football");
  const isFootballSeasonTemplate =
    discoveryCategory === "sport_football_season" ||
    discoveryTemplateId === "football-season" ||
    discoveryTemplateId === "football";
  const isSportsDiscoveryTemplate =
    (discoveryCreatedVia === "sports-discovery" ||
      discoveryCreatedVia === "sports-discovery-v1" ||
      discoveryWorkflow === "sports") &&
    (discoveryCategory === "sport_event" || discoveryTemplateId.startsWith("sport-event-"));
  const rawFootballPageTemplateId = (data as any)?.pageTemplateId;
  const footballPageTemplateId = isGymMeetTemplateId(rawFootballPageTemplateId)
    ? rawFootballPageTemplateId
    : null;
  const footballPublicChrome = footballPageTemplateId
    ? resolveFootballSeasonTemplateChrome(footballPageTemplateId)
    : null;
  const hideHostDashboard =
    isScannedInviteEvent ||
    isOcrEvent ||
    hasDiscoveryInput ||
    discoveryCreatedVia === "meet-discovery" ||
    discoveryCreatedVia === "meet-discovery-v2" ||
    discoveryCreatedVia === "football-discovery" ||
    discoveryCreatedVia === "football-discovery-v2" ||
    discoveryCreatedVia === "sports-discovery" ||
    discoveryCreatedVia === "sports-discovery-v1";
  const showHostDashboard =
    canManageCreatedEvent && !hideHostDashboard && ownerRsvpDashboardEnabled;
  const showOwnerWorkspace = canManageCreatedEvent && !isScannedOrUploadedEventData(data);
  const requestedEditorView = GYM_EVENT_EDITOR_VIEWS.find(
    (view) => view === readRouteSearchParam((awaitedSearchParams as any)?.view),
  );
  const discoveryEditConfig: { customizeUrl: string; workflow: "gymnastics" } | null =
    editParam && canEditCreatedEvent
      ? (() => {
          if (isGymnasticsDiscoveryTemplate) {
            return {
              customizeUrl: `/event/gymnastics/customize?edit=${encodeURIComponent(
                row.id,
              )}&embed=1${requestedEditorView ? `&view=${requestedEditorView}` : ""}`,
              workflow: "gymnastics",
            } as const;
          }

          return null;
        })()
      : null;
  if (editParam && canEditCreatedEvent && (isGymnasticsDiscoveryTemplate || isFootballDiscoveryTemplate)) {
    const category = isFootballDiscoveryTemplate ? "football" : "gymnastics";
    const editorUrl = `/event/${category}/customize?edit=${encodeURIComponent(row.id)}${requestedEditorView ? `&view=${requestedEditorView}` : ""}`;
    redirect(buildOwnerEventEditHref(editorUrl, ownerEventHref, readRouteSearchParam((awaitedSearchParams as any)?.eventColor)));
  }
  if (editParam && canEditCreatedEvent && readRouteSearchParam((awaitedSearchParams as any)?.editor) === "menu") {
    const editUrl = new URL(
      discoveryEditConfig?.customizeUrl || resolveOwnerEditHref(row.id, data, title, ownerEventHref),
      "https://envitefy.local",
    );
    editUrl.searchParams.delete("embed");
    redirect(buildOwnerEventEditHref(`${editUrl.pathname}${editUrl.search}`, ownerEventHref, readRouteSearchParam((awaitedSearchParams as any)?.eventColor)));
  }
  if (editParam && canEditCreatedEvent && !discoveryEditConfig) {
    const editUrl = resolveOwnerEditHref(row.id, data, title, ownerEventHref);
    redirect(editUrl);
  }

  const showOwnerAccessControls = isOwner && supportsEventCollaboration(data) &&
    (data.createdVia !== "livecard-builder" || data.status === "published");

  // Old invitation links must not introduce guest/message tools on an event page
  // without RSVP. Owners and co-hosts enter the same event canvas.
  if (
    showOwnerWorkspace && !ownerPreviewMode && !cardFirstCanonical &&
    primaryProductOutput !== "signup_form" && !ownerRsvpDashboardEnabled && ownerToolsTab && !editParam
  ) {
    redirect(`${ownerEventHref}?tab=event`);
  }

  if (showOwnerEventView && !editParam) {
    if (cardFirstCanonical) {
      redirect(`${ownerEventHref}?tab=design`);
    }
    return (
      <EventOwnerView
        editLocked={editLocked}
        eventId={row.id}
        canDelete={isOwner}
        canManageAccess={showOwnerAccessControls}
        isCoHost={collaborationPermissions.role === "cohost"}
        title={title}
        publicHref={publicEventHref}
        editHref={resolveOwnerEditHref(row.id, data, title, ownerEventHref)}
        mobileEditInEvent={isOwner && isGymnasticsTemplate && canEditCreatedEvent}
        backgroundColor={eventPageBackgroundColor}
        entryContext={createdParam ? {
          created: "1",
          calendarSync: calendarSyncStatus,
          calendarProvider: calendarSyncProvider,
          calendarSetup: calendarSetupProvider || "",
          googleAuth: googleAuthStatus,
          outlookAuth: outlookAuthStatus,
          googleAuthReason: calendarSetupProvider === "google" ? calendarSetupFailureReason || "" : "",
          outlookAuthReason: calendarSetupProvider === "microsoft" ? calendarSetupFailureReason || "" : "",
        } : undefined}
      />
    );
  }

  const resolvedOwnerToolsTab: typeof ownerToolsTab = ownerToolsTab;

  if (showOwnerWorkspace && ownerToolsTab && resolvedOwnerToolsTab !== ownerToolsTab) {
    redirect(`${ownerEventHref}?tab=${resolvedOwnerToolsTab}`);
  }

  if (showOwnerWorkspace && resolvedOwnerToolsTab) {
    return (
      <>
      {calendarConnectionNotice}
      <EventOwnerTools
        eventId={row.id}
        isOwner={isOwner}
        canManageAccess={showOwnerAccessControls}
        eventTitle={title}
        eventData={data}
        eventHref={publicEventHref}
        eventOwnerHref={ownerEventHref}
        initialTab={resolvedOwnerToolsTab}
        numberOfGuests={numberOfGuests}
      />
      </>
    );
  }

  // Standalone signup forms use their own public renderer. Keep legacy event links
  // working, including the embedded preview in the owner's event workspace.
  if (primaryProductOutput === "signup_form") {
    const signupSearch = new URLSearchParams();
    if (ownerPreviewMode) {
      signupSearch.set("preview", "owner");
      if (ownerPreviewEmbedded) signupSearch.set("embed", "dashboard-preview");
      if (ownerPreviewReturnHref) signupSearch.set("returnTo", ownerPreviewReturnHref);
    }
    redirect(`${publicEventHref}${signupSearch.size ? `?${signupSearch}` : ""}`);
  }

  // Sanitize persisted media URLs: loopback absolute URLs (e.g. `http://localhost:3000/...`)
  // are rewritten to site-relative paths so the browser resolves them against whatever
  // origin is serving the page. Inline `data:` values pass through unchanged.
  const rawThumbnailValue = sanitizePersistedMediaUrl(
    typeof (data as any)?.thumbnail === "string" ? ((data as any).thumbnail as string) : null,
  );
  const thumbnailIsInline =
    typeof rawThumbnailValue === "string" && rawThumbnailValue.trim().startsWith("data:");
  const rawAttachment = (() => {
    const source = data && typeof data.attachment === "object" ? data.attachment : null;
    if (!source) return null;
    const healed: Record<string, unknown> = { ...source };
    for (const key of ["dataUrl", "previewImageUrl", "thumbnailUrl"] as const) {
      const current = (source as any)[key];
      if (typeof current === "string") {
        const next = sanitizePersistedMediaUrl(current);
        if (next !== current) healed[key] = next;
      }
    }
    data.attachment = healed;
    return healed;
  })();
  const attachmentDataUrl =
    rawAttachment && typeof rawAttachment.dataUrl === "string"
      ? (rawAttachment.dataUrl as string)
      : null;
  const attachmentIsInline =
    typeof attachmentDataUrl === "string" && attachmentDataUrl.trim().startsWith("data:");
  if (thumbnailIsInline) {
    (data as any).thumbnail = undefined;
  }
  if (attachmentIsInline && rawAttachment) {
    data.attachment = {
      ...rawAttachment,
      dataUrl: undefined,
    };
  }
  const accessControlRaw =
    data && typeof data.accessControl === "object" ? { ...data.accessControl } : null;
  const requiresPasscode = Boolean(
    accessControlRaw?.requirePasscode && accessControlRaw?.passcodeHash,
  );
  let hasPasscodeAccess = false;
  if (!requiresPasscode) {
    hasPasscodeAccess = true;
  } else if (isOwner || recipientAccepted) {
    hasPasscodeAccess = true;
  } else if (typeof accessControlRaw?.passcodeHash === "string") {
    const cookieStore = await cookies();
    const accessCookieName = getEventAccessCookieName(row.id);
    const accessCookieValue = cookieStore.get(accessCookieName)?.value;
    hasPasscodeAccess = verifyEventAccessCookieValue(
      accessCookieValue,
      row.id,
      accessControlRaw.passcodeHash,
    );
  }

  const passcodeLocked = requiresPasscode && !hasPasscodeAccess && !isOwner && !recipientAccepted;

  if (passcodeLocked) {
    return renderWithEventPageBackground(
      <main className="mx-auto w-full max-w-3xl px-4 py-10">
        <section className="rounded-2xl border border-border bg-surface p-6 md:p-8 shadow-sm">
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-foreground/60">
            Private Event
          </p>
          <h1 className="mt-2 text-2xl md:text-3xl font-semibold text-foreground">{title}</h1>
          <p className="mt-3 text-sm text-foreground/75 leading-relaxed">
            This event requires an access code. Enter the code shared by the organizer to continue.
          </p>
          <div className="mt-6">
            <AccessCodeGate
              eventId={row.id}
              hint={
                typeof accessControlRaw?.passcodeHint === "string"
                  ? accessControlRaw.passcodeHint
                  : null
              }
            />
          </div>
        </section>
      </main>,
      { suppressCelebration: true },
    );
  }

  if (data?.accessControl) {
    data.accessControl = {
      ...accessControlRaw,
      passcodeHash: undefined,
      passcodePlain: undefined,
    };
  }
  const attachmentInfo = (() => {
    const raw = data?.attachment;
    if (!raw || typeof raw !== "object") return null;
    const type =
      typeof raw.type === "string" && raw.type.trim()
        ? (raw.type as string)
        : "application/octet-stream";
    const name =
      typeof raw.name === "string" && raw.name.trim() ? (raw.name as string) : "Attachment";
    const previewUrl = attachmentIsInline
      ? buildMediaUrl("attachment")
      : resolveAttachmentPreviewUrl(
          raw as Record<string, unknown>,
          thumbnailIsInline ? buildMediaUrl("thumbnail") : rawThumbnailValue,
        );
    return { name, type, dataUrl: previewUrl };
  })();
  const categoryRaw = resolveSavedScanPresentation(data, title).category || "";
  const categoryNormalized = categoryRaw.toLowerCase();
  const isBabyShowerCategory =
    categoryNormalized === "baby showers" || categoryNormalized === "baby shower";
  const isGenderRevealCategory =
    categoryNormalized === "gender reveal" || categoryNormalized === "gender reveals";
  const isGraduationCategory =
    categoryNormalized === "graduations" || categoryNormalized === "graduation";
  const normalizedPublicLocation = normalizeOcrLocationFields({
    venue: typeof data?.venue === "string" ? data.venue : "",
    location: typeof data?.location === "string" ? data.location : "",
    hostName: typeof data?.hostName === "string" ? data.hostName : "",
    context: [data?.ocrText, data?.description, data?.title, title].filter(Boolean).join("\n"),
  });
  let locationText = normalizedPublicLocation.location || "";
  const rawVenueText = normalizedPublicLocation.venue || "";
  const venueText = isGraduationCategory ? cleanGraduationVenueName(rawVenueText) : rawVenueText;
  // Fill Where from Places only when the flyer does not already print a street address.
  if (
    venueText &&
    !locationText &&
    !flyerHasPrintedStreetAddress({
      location: typeof data?.location === "string" ? data.location : "",
      address:
        typeof (data as { address?: unknown })?.address === "string"
          ? (data as { address?: string }).address
          : "",
      ocrText: typeof data?.ocrText === "string" ? data.ocrText : "",
    })
  ) {
    const locationEnrichment = await enrichOcrVenueAddress({
      venue: venueText,
      location: typeof data?.location === "string" ? data.location : "",
      hostName: typeof data?.hostName === "string" ? data.hostName : "",
      context: [data?.ocrText, data?.description, data?.title, title, venueText]
        .filter(Boolean)
        .join("\n"),
    });
    if (locationEnrichment?.address) {
      locationText = locationEnrichment.address;
    }
  }
  const registryCopy = getRegistrySectionCopyForCategory(categoryRaw);
  const registriesAllowed = registryCopy.allowsLinks;
  const registryLinksRaw = Array.isArray(data?.registries) ? (data.registries as any[]) : [];
  const locationCityState = locationText.match(/\b([^,\n]+),\s*([A-Z]{2})\b/i);
  const registryCity =
    (typeof (data as any)?.city === "string" && (data as any).city.trim()) ||
    locationCityState?.[1]?.trim() ||
    null;
  const registryState =
    (typeof (data as any)?.state === "string" && (data as any).state.trim()) ||
    locationCityState?.[2]?.trim() ||
    null;
  const normalizedRegistryState = registryState ? registryState.toUpperCase() : null;
  const registryContext = {
    category: categoryRaw || null,
    city: registryCity,
    eventType: categoryRaw || null,
    registryName:
      typeof (data as any)?.registryName === "string" ? (data as any).registryName : null,
    registryProvider:
      typeof (data as any)?.registryProvider === "string" ? (data as any).registryProvider : null,
    state: normalizedRegistryState,
    title: title || null,
    description: [
      typeof data?.description === "string" ? data.description : "",
      typeof data?.goodToKnow === "string" ? data.goodToKnow : "",
      typeof data?.thingsToDo === "string" ? data.thingsToDo : "",
    ]
      .map((value) => value.trim())
      .filter(Boolean)
      .join("\n"),
    ocrText: typeof data?.ocrText === "string" ? data.ocrText : null,
  };
  const legacyRegistryUrlRaw =
    typeof data?.registryUrl === "string" && data.registryUrl.trim()
      ? data.registryUrl.trim()
      : null;
  const registryLinksWithLegacy =
    legacyRegistryUrlRaw &&
    !registryLinksRaw.some(
      (item: any) => typeof item?.url === "string" && item.url.trim() === legacyRegistryUrlRaw,
    )
      ? [{ label: "", url: legacyRegistryUrlRaw }, ...registryLinksRaw]
      : registryLinksRaw;
  const registryLinks = registriesAllowed
    ? normalizeRegistryLinks(
        registryLinksWithLegacy.map((item: any) => ({
          label: typeof item?.label === "string" ? item.label : "",
          url: typeof item?.url === "string" ? item.url : "",
        })),
        registryContext,
      )
    : [];
  const rawFallbackRegistryUrl =
    registryLinksWithLegacy
      .map((item: any) =>
        typeof item?.url === "string" && item.url.trim() ? item.url.trim() : null,
      )
      .find(Boolean) || null;
  const rawRegistryProvider =
    registryContext.registryProvider ||
    registryLinksWithLegacy
      .map((item: any) =>
        typeof item?.registryProvider === "string"
          ? item.registryProvider
          : typeof item?.provider === "string"
            ? item.provider
            : typeof item?.label === "string" && item.label.trim()
              ? item.label
              : typeof item?.url === "string" && item.url.trim()
                ? item.url
                : null,
      )
      .find(Boolean) ||
    null;
  const rawRegistryName =
    registryContext.registryName ||
    registryLinksWithLegacy
      .map((item: any) =>
        typeof item?.registryName === "string"
          ? item.registryName
          : typeof item?.name === "string"
            ? item.name
            : null,
      )
      .find(Boolean) ||
    null;
  const directRegistryAction = registryLinks[0]
    ? getRegistryAction({
        registryProvider: rawRegistryProvider || registryLinks[0].label,
        registryUrl: registryLinks[0].url,
        registryName: rawRegistryName,
        eventType: registryContext.eventType,
        city: registryContext.city,
        state: registryContext.state,
      })
    : null;
  const fallbackRegistryAction =
    directRegistryAction?.url && directRegistryAction.label
      ? null
      : getRegistryAction({
          registryProvider: rawRegistryProvider,
          registryUrl: rawFallbackRegistryUrl,
          registryName: rawRegistryName,
          eventType: registryContext.eventType,
          city: registryContext.city,
          state: registryContext.state,
        });
  const primaryRegistryAction =
    directRegistryAction?.url && directRegistryAction.label
      ? directRegistryAction
      : fallbackRegistryAction?.url && fallbackRegistryAction.label
        ? fallbackRegistryAction
        : null;
  const registryActionLinks = primaryRegistryAction
    ? [
        {
          label: primaryRegistryAction.label || "Open Registry",
          url: primaryRegistryAction.url || "",
          helperText: primaryRegistryAction.helperText,
        },
      ]
    : [];
  const primaryRegistryUrl = primaryRegistryAction?.url || null;
  const primaryRegistryActionLabel = primaryRegistryAction?.label || null;
  const primaryRegistryHelperText = primaryRegistryAction?.helperText || null;
  const registryCards = registryActionLinks.map((link) => {
    const brand = getRegistryBrandByUrl(link.url);
    let host = "";
    try {
      host = new URL(link.url).hostname.replace(/^www\./, "");
    } catch {
      host = link.url;
    }
    const badgeText = (brand?.defaultLabel || link.label || host || "R")
      .trim()
      .slice(0, 1)
      .toUpperCase();
    return {
      ...link,
      host,
      badgeText,
      accentColor: brand?.accentColor || "#334155",
      textColor: brand?.foregroundColor || "#FFFFFF",
      brandLabel: brand?.defaultLabel || null,
    };
  });
  // Smart sign-up content may exist, but the event header no longer reads or renders signup header styles/images
  // For the Event page, we still allow rendering the sign-up board if present.
  const signupForm: SignupForm | null = (() => {
    const raw = data?.signupForm;
    if (raw && typeof raw === "object") {
      try {
        const sanitized = sanitizeSignupForm({
          ...(raw as SignupForm),
          enabled: (raw as SignupForm).enabled !== false,
        });
        if (sanitized.sections.length > 0) {
          return sanitized;
        }
      } catch {}
    }
    return null;
  })();
  const startForDisplay =
    (typeof data?.startISO === "string" && data.startISO) ||
    (typeof data?.start === "string" && data.start) ||
    null;
  const endForDisplay =
    (typeof data?.endISO === "string" && data.endISO) ||
    (typeof data?.end === "string" && data.end) ||
    null;
  const hideInferredOcrEndTime = shouldHideInferredOcrEndTime(
    data as Record<string, unknown>,
    startForDisplay,
    endForDisplay,
  );
  const hideMissingOcrStartTime = shouldHideMissingOcrStartTime(
    data as Record<string, unknown>,
    startForDisplay,
  );
  const endForDisplayLabel =
    hideInferredOcrEndTime || hideMissingOcrStartTime ? null : endForDisplay;
  const formattedTimeAndDateBase = formatTimeAndDate(startForDisplay, endForDisplayLabel, {
    timeZone: (typeof data?.timezone === "string" && data.timezone) || undefined,
    allDay: Boolean(data?.allDay),
    hideTime: hideMissingOcrStartTime,
  });
  const formattedTimeAndDate = {
    ...formattedTimeAndDateBase,
    date: collapseDuplicateRangeLabel(formattedTimeAndDateBase.date),
  };
  const scannedInviteDateLabel = savedScanSchedule?.kind === "school-memo"
    ? `${savedScanSchedule.items.length} school ${savedScanSchedule.items.length === 1 ? "date" : "dates"}`
    : formatInviteWeekdayDateLabel(startForDisplay, {
      timeZone: (typeof data?.timezone === "string" && data.timezone) || undefined,
    }) ||
    formattedTimeAndDate.date ||
    null;
  let whenLabel = formatEventRangeDisplay(startForDisplay, endForDisplayLabel, {
    timeZone: (typeof data?.timezone === "string" && data.timezone) || undefined,
    allDay: Boolean(data?.allDay),
    hideTime: hideMissingOcrStartTime,
  });
  whenLabel = collapseDuplicateRangeLabel(whenLabel);
  const rawStartLabel = typeof data?.start === "string" ? (data.start as string) : null;
  const rawEndLabel = typeof data?.end === "string" ? (data.end as string) : null;
  const fallbackRangeLabel =
    isIsoDateTimeLabel(rawStartLabel) || isIsoDateTimeLabel(rawEndLabel)
      ? null
      : buildFallbackRangeLabel(rawStartLabel, rawEndLabel);
  if (fallbackRangeLabel) {
    if (!whenLabel) {
      whenLabel = fallbackRangeLabel;
    } else {
      const computedTokens = extractTimeTokens(whenLabel);
      const computedStartToken = computedTokens[0] || null;
      const computedEndToken =
        computedTokens.length > 1
          ? computedTokens[computedTokens.length - 1]
          : computedTokens[0] || null;
      const rawStartToken = extractTimeTokens(rawStartLabel)[0] || null;
      const rawEndToken = hideInferredOcrEndTime ? null : extractTimeTokens(rawEndLabel)[0] || null;
      const mismatch =
        (rawStartToken &&
          (!computedStartToken || !timeTokensEquivalent(rawStartToken, computedStartToken))) ||
        (rawEndToken &&
          (!computedEndToken || !timeTokensEquivalent(rawEndToken, computedEndToken)));
      if (mismatch) {
        whenLabel = fallbackRangeLabel;
      }
    }
  }
  const canonicalSegment = buildEventSlugSegment(row.id, title, publicSlug);
  const canonical = buildEventPath(row.id, title, undefined, publicSlug);
  const shareUrl = await absoluteUrl(canonical);

  if (timing.enabled) {
    console.info("[event-page][render]", {
      id: awaitedParams.id,
      tab: requestedTab || null,
      timings: timing.toObject(),
    });
  }
  const editHref = resolveOwnerEditHref(row.id, data, title, ownerEventHref);

  // Redirect legacy id/slug-id/alias URLs to the canonical public slug.
  if (awaitedParams.id !== canonicalSegment || autoAccept) {
    const next = buildEventPath(
      row.id,
      title,
      {
        ...(discoveryEditConfig
          ? { edit: row.id, view: requestedEditorView }
          : {}),
        ...(createdParam
          ? {
              created: true,
              calendarSync: calendarSyncNeedsAttention ? calendarSyncStatus : undefined,
              calendarProvider: calendarSyncProvider || undefined,
            }
          : {}),
        ...(ownerPreviewMode
          ? {
              preview: "owner",
              embed: ownerPreviewEmbedded ? "dashboard-preview" : undefined,
              returnTo: ownerPreviewReturnHref || undefined,
            }
          : {}),
      },
      publicSlug,
    );
    redirect(next);
  }
  if (ownerPreviewMode && !ownerPreviewEmbedded) {
    return (
      <EventPreviewViewport
        title={title}
        src={buildEmbeddedEventPreviewHref(canonical)}
        returnHref={ownerPreviewReturnHref}
        fullscreen
      />
    );
  }
  const publicEventOgImageUrl =
    (await resolveAbsoluteEventShareImage(data, { eventId: row.id, media: row.media }))?.url;
  publicEventStructuredData = buildPublicEventJsonLd({
    title,
    data,
    url: shareUrl,
    imageUrl: publicEventOgImageUrl,
    createdAt: row.created_at,
  });

  // Detect RSVP phone and build SMS/Call links
  // Prefer structured wedding RSVP data, then fall back to the legacy flat string field.
  const rsvpRecord =
    data?.rsvp && typeof data.rsvp === "object" && !Array.isArray(data.rsvp)
      ? (data.rsvp as Record<string, unknown>)
      : null;
  const structuredRsvpContact =
    typeof rsvpRecord?.contact === "string" ? rsvpRecord.contact.trim() : "";
  const structuredRsvpUrl =
    typeof rsvpRecord?.url === "string" && rsvpRecord.url.trim()
      ? normalizeUrlValue(rsvpRecord.url.trim()) || ""
      : typeof rsvpRecord?.link === "string" && rsvpRecord.link.trim()
        ? normalizeUrlValue(rsvpRecord.link.trim()) || ""
        : "";
  const rsvpField = typeof data?.rsvp === "string" ? data.rsvp : structuredRsvpContact || "";
  const aggregateContactText = `${rsvpField} ${structuredRsvpUrl}`.trim();
  const rawRsvpPhone = extractFirstPhoneNumber(aggregateContactText);
  const explicitRsvpEmail =
    (typeof data?.rsvpEmail === "string" && data.rsvpEmail.trim()) ||
    (typeof rsvpRecord?.email === "string" && rsvpRecord.email.trim()) ||
    "";
  const rawRsvpEmail =
    findFirstEmail(rsvpField) ??
    findFirstEmail(aggregateContactText) ??
    findFirstEmail(explicitRsvpEmail);
  const rawRsvpUrl =
    structuredRsvpUrl ||
    normalizeUrlValue(findFirstUrl(rsvpField)) ||
    normalizeUrlValue(findFirstUrl(aggregateContactText)) ||
    normalizeUrlValue(findFirstUrl(data?.rsvp));
  const rsvpDeadline =
    (typeof rsvpRecord?.deadline === "string" && rsvpRecord.deadline.trim()) ||
    (typeof data?.rsvpDeadline === "string" && data.rsvpDeadline.trim()) ||
    "";
  const liveCardRecord = asPlainRecord(data?.liveCard);
  const liveCardCopyRecord = asPlainRecord(liveCardRecord.copy);
  const publicEventRecord = asPlainRecord(data?.publicEvent);
  const requestedOutputValues = [
    ...(Array.isArray(data?.requestedOutputs) ? data.requestedOutputs : []),
    ...(Array.isArray(data?.outputs) ? data.outputs : []),
  ].map((value) => String(value || "").toLowerCase());
  const hasLiveCardOutput = requestedOutputValues.includes("live_card");
  const hasEventPageOutput = requestedOutputValues.includes("event_page");
  const hasRsvpOutput = requestedOutputValues.includes("rsvp_page");
  const publicEventPrimaryOutput = cleanDisplayString(publicEventRecord.primaryOutput)
    ?.toLowerCase()
    .replace(/\s+/g, "_");
  const publicEventRenderer = cleanDisplayString(publicEventRecord.renderer)
    ?.toLowerCase()
    .replace(/\s+/g, "_");
  const isConciergeLiveCardEvent =
    discoveryCreatedVia === "concierge" &&
    (publicEventPrimaryOutput === "live_card" ||
      publicEventRenderer === "live_card" ||
      (hasLiveCardOutput && !publicEventPrimaryOutput));
  const isConciergeEventPageProduct =
    discoveryCreatedVia === "concierge" &&
    (publicEventPrimaryOutput === "event_page" ||
      publicEventRenderer === "event_page" ||
      (hasEventPageOutput && !publicEventPrimaryOutput));
  const isConciergeVisualProduct = isConciergeLiveCardEvent || isConciergeEventPageProduct;
  const publicStudioDetails = asPlainRecord(asPlainRecord(asPlainRecord(data?.studioCard).invitationData).eventDetails);
  const publicDetails = { ...publicStudioDetails, ...asPlainRecord(data?.eventDetails), ...publicEventRecord };
  const publicLines = publicGuestInstructions({
    guestInstructions: [data?.guestInstructions, publicDetails.guestInstructions].flatMap((value) => Array.isArray(value) ? value.filter((line): line is string => typeof line === "string") : []),
    requiredArtworkLines: [data?.requiredArtworkLines, publicDetails.requiredArtworkLines].flatMap((value) => Array.isArray(value) ? value.filter((line): line is string => typeof line === "string") : []),
    giftNote: firstDisplayString(data?.giftNote, publicDetails.giftNote),
    giftPreferenceNote: firstDisplayString(data?.giftPreferenceNote, publicDetails.giftPreferenceNote),
  });
  const publicTypography = asPlainRecord(publicDetails.pageTypography);
  const publicEventTitle = isConciergeVisualProduct
    ? firstGuestTitleString(
        liveCardRecord.headline,
        liveCardCopyRecord.headline,
        publicEventRecord.headline,
        data?.headlineTitle,
        data?.title,
        title,
      ) || title
    : title;
  const publicEventSubheadline = isConciergeVisualProduct
    ? firstGuestCopyString(
        liveCardRecord.subheadline,
        liveCardCopyRecord.subheadline,
        publicEventRecord.subheadline,
      )
    : null;
  const publicDescription = isConciergeVisualProduct
    ? firstGuestCopyString(
        liveCardRecord.body,
        liveCardCopyRecord.body,
        publicEventRecord.body,
        data?.description,
      )
    : cleanDisplayString(data?.description);
  const publicDateText = firstDisplayString(data?.dateText, data?.date);
  const publicTimeText = firstDisplayString(data?.timeText, data?.time);
  const publicDateTimeLine =
    publicDateText && publicTimeText
      ? `${publicDateText} at ${publicTimeText}`
      : publicDateText || publicTimeText;
  const publicWhenLine =
    (isConciergeVisualProduct
      ? firstDisplayString(
          liveCardRecord.scheduleLine,
          liveCardCopyRecord.scheduleLine,
          publicEventRecord.scheduleLine,
          data?.whenLabel,
          data?.scheduleLine,
          publicDateTimeLine,
          whenLabel,
        )
      : firstDisplayString(
          whenLabel,
          liveCardRecord.scheduleLine,
          liveCardCopyRecord.scheduleLine,
          publicEventRecord.scheduleLine,
          data?.whenLabel,
          data?.scheduleLine,
          publicDateTimeLine,
        )) || null;
  const publicLocationLine =
    firstDisplayString(
      liveCardRecord.locationLine,
      liveCardCopyRecord.locationLine,
      publicEventRecord.locationLine,
      data?.locationLabel,
      uniqueDisplayLine(venueText, locationText),
      data?.placeName,
      data?.location,
      data?.venue,
    ) || null;
  const publicAdditionalLocations = [
    liveCardRecord.additionalLocations,
    publicEventRecord.additionalLocations,
    data?.additionalLocations,
  ].find((value) => Array.isArray(value)) as unknown[] | undefined;
  const additionalLocations = (publicAdditionalLocations || [])
    .map((item) => {
      const record = asPlainRecord(item);
      const venue = firstDisplayString(record.venue, record.venueName, record.placeName);
      const location = firstDisplayString(record.location, record.address);
      return {
        label: firstDisplayString(record.label, record.title, record.name),
        venue,
        location,
        address: firstDisplayString(record.address),
        timeText: firstDisplayString(record.timeText, record.time),
        description: firstDisplayString(record.description, record.note),
      };
    })
    .filter((item) => item.venue || item.location || item.address);
  const eventWebsiteSchedule = extractEventWebsiteSchedule(data);
  const publicSourceSections = Array.isArray(publicEventRecord.sourceSections)
    ? publicEventRecord.sourceSections
        .map((item) => {
          const record = asPlainRecord(item);
          const title = firstDisplayString(record.title, record.label);
          const items = Array.isArray(record.items)
            ? record.items.map((value) => firstDisplayString(value)).filter(Boolean)
            : [];
          return title && items.length ? { title, items } : null;
        })
        .filter((item): item is { title: string; items: string[] } => Boolean(item))
    : [];
  const explicitRsvpDisabled = isRsvpExplicitlyDisabled(data);
  const directRsvpEnabled =
    !explicitRsvpDisabled &&
    (Boolean(data?.rsvpEnabled) ||
      Boolean(rsvpRecord?.isEnabled) ||
      Boolean(rsvpRecord?.enabled) ||
      Boolean(rsvpRecord?.direct) ||
      Boolean((isConciergeLiveCardEvent || isConciergeEventPageProduct) && hasRsvpOutput));
  const rsvpPhone = explicitRsvpDisabled ? "" : typeof data?.rsvpPhone === "string" ? data.rsvpPhone.trim() : rawRsvpPhone;
  const rsvpEmail = explicitRsvpDisabled ? "" : typeof data?.rsvpEmail === "string" ? data.rsvpEmail.trim() : rawRsvpEmail;
  const rsvpUrl = explicitRsvpDisabled ? "" : rawRsvpUrl;

  const hostName =
    typeof data?.hostName === "string" && data.hostName.trim()
      ? cleanRsvpContactLabel(data.hostName.trim())
      : "";
  const storedRsvpNameRaw =
    typeof data?.rsvpName === "string" && data.rsvpName.trim() ? data.rsvpName.trim() : "";
  const storedRsvpName = storedRsvpNameRaw ? cleanRsvpContactLabel(storedRsvpNameRaw) : "";
  const normalizedPublicRsvp = normalizeOcrRsvpFields({
    rsvp: rsvpField,
    rsvpUrl,
    extractedContact: structuredRsvpContact,
    sourceText: data?.ocrText,
  });
  const publicRsvpField = explicitRsvpDisabled ? "" : normalizedPublicRsvp.rsvp || "";
  const publicRsvpUrl = explicitRsvpDisabled ? "" : normalizedPublicRsvp.rsvpUrl || "";
  const hasPublicRsvpAction = Boolean(
    !explicitRsvpDisabled &&
      (rsvpPhone || rsvpEmail || publicRsvpUrl || directRsvpEnabled || publicRsvpField),
  );
  const rsvpContactSource =
    storedRsvpName || publicRsvpField || rsvpEmail || (hasPublicRsvpAction ? hostName : "");
  // Extract just the name from RSVP field (remove "RSVP:" prefix, phone number, and option text)
  const rsvpNameRaw = rsvpContactSource
    ? rsvpContactSource
        .replace(/^RSVP:?\s*/i, "") // Remove "RSVP:" or "RSVP" prefix
        .replace(
          /\b(?:rsvp|respond|reply)\s+by\s+[A-Z][a-z]+\.?\s+\d{1,2}(?:st|nd|rd|th)?(?:,\s*\d{4})?(?:\s+at)?/gi,
          "",
        )
        .replace(/\bhttps?:\/\/\S+\b/gi, "")
        .replace(/\bwww\.\S+\b/gi, "")
        .replace(/\b[a-z0-9-]+\.(?:com|net|org|io|co|us|info|wedding|events)(?:\/\S*)?\b/gi, "")
        .replace(/\d{3}[-.\s]?\d{3}[-.\s]?\d{4}/g, "") // Remove phone number
        .replace(/\(\d{3}\)\s*\d{3}[-.\s]?\d{4}/g, "") // Remove (555) 123-4567 format
        .trim()
    : "";
  const rsvpName = typeof data?.rsvpName === "string" ? storedRsvpName :
    storedRsvpName ||
    (hasPublicRsvpAction ? hostName : "") ||
    (rsvpNameRaw ? cleanRsvpContactLabel(rsvpNameRaw) : "");
  const showPublicRsvp = !explicitRsvpDisabled && hasPublicRsvpAction;
  const userName = ((session as any)?.user?.name as string | undefined) || "";
  const _smsIntroParts = [
    "Hi, there,",
    userName ? ` this is ${userName},` : "",
    " RSVP-ing for ",
    title || "the event",
  ];
  const _isSignedIn = Boolean(sessionEmail);

  // Check if image colors are available (from uploaded image)
  const imageColors = (() => {
    const raw = data?.imageColors;
    if (
      raw &&
      typeof raw === "object" &&
      typeof raw.headerLight === "string" &&
      typeof raw.headerDark === "string"
    ) {
      return raw as ImageColors;
    }
    return null;
  })();
  const flyerColors = (() => {
    const ocrSkinPalette = normalizeOcrSkinSelection((data as any)?.ocrSkin)?.palette;
    if (ocrSkinPalette) {
      return normalizeWeddingFlyerColors(ocrSkinPalette);
    }
    const raw = data?.flyerColors;
    if (raw && typeof raw === "object") {
      return normalizeWeddingFlyerColors(raw);
    }
    if (imageColors) {
      return buildWeddingScanFlyerColorsFromImageColors(imageColors);
    }
    return null;
  })();
  const scannedWeddingSchedule = buildWeddingScanSchedule({
    title,
    description: typeof data?.description === "string" ? data.description : "",
    ocrText: typeof data?.ocrText === "string" ? data.ocrText : "",
    location: locationText,
    venue: venueText,
    schedule: Array.isArray(data?.schedule) ? data.schedule : [],
    timeLabel: formattedTimeAndDate.time || null,
  });

  // Now finalize header style: prefer explicit header image (thumbnail) over flyer
  const headerImageUrl: string | null = thumbnailIsInline
    ? buildMediaUrl("thumbnail")
    : rawThumbnailValue;

  // Determine whether the event is in the future for conditional rendering
  const _isFutureEvent = (() => {
    try {
      const startIso = (data?.startISO as string | undefined) || null;
      const rawStart = (data?.start as string | undefined) || null;
      const parsed = startIso ? new Date(startIso) : rawStart ? new Date(rawStart) : null;
      return parsed ? parsed.getTime() > Date.now() : false;
    } catch {
      return false;
    }
  })();

  // Compute a right padding to avoid text flowing under the thumbnail overlay
  const _detailsExtraPaddingRight = headerImageUrl ? " pr-40 sm:pr-48" : "";

  const calendarStartIso = normalizeIso(
    (data?.startISO as string | undefined) || (typeof data?.start === "string" ? data.start : null),
  );
  const rawEndIso =
    (data?.endISO as string | undefined) || (typeof data?.end === "string" ? data.end : null);
  const calendarAllDay = Boolean(data?.allDay) || hideMissingOcrStartTime;
  const calendarEndIso = hideMissingOcrStartTime ? null : normalizeIso(rawEndIso);
  const calendarLinks =
    calendarStartIso
      ? buildCalendarLinks({
          title: title || (data?.title as string) || "Event",
          details: data,
          eventUrl: shareUrl,
          description: [...new Set([(data?.description as string | undefined) || "", ...publicLines].filter(Boolean))].join("\n\n"),
          location: composeGuestLocation(venueText, locationText || (data?.location as string | undefined)),
          startIso: calendarStartIso,
          endIso: calendarEndIso,
          timezone: (data?.timezone as string | undefined) || "",
          allDay: calendarAllDay,
          reminders: Array.isArray((data as any)?.reminders)
            ? ((data as any).reminders as { minutes?: number }[])
                .map((r) => (typeof r?.minutes === "number" ? r.minutes : null))
                .filter((n): n is number => typeof n === "number" && n > 0)
            : null,
          recurrence:
            typeof (data as any)?.recurrence === "string"
              ? ((data as any)?.recurrence as string)
              : null,
        })
      : null;

  if (
    isOwner &&
    normalizeScanSchedule(data.scanSchedule)?.kind !== "school-memo" &&
    (createdParam || /^ocr(?:-|$)/.test(String(data.createdVia || ""))) &&
    (calendarSetupProvider || /^ocr(?:-|$)/.test(String(data.createdVia || "")) ||
      calendarSyncNoticeStatus === "needs_reconnect" ||
      calendarSyncNoticeStatus === "failed" ||
      (calendarSyncNoticeStatus === "needs_connection" && calendarLinks))
  ) {
    calendarConnectionNotice = (
      <FirstScanCalendarPrompt
        key={row.id}
        userId={userId || "signed-in-owner"}
        eventId={row.id}
        returnPath={ownerEventHref}
        syncStatus={calendarSyncNoticeStatus}
        backgroundSync={!calendarSetupProvider && /^ocr(?:-|$)/.test(String(data.createdVia || ""))}
        announceSyncCompletion={createdParam}
        syncProvider={
          calendarSyncProvider === "google" || calendarSyncProvider === "microsoft"
            ? calendarSyncProvider
            : null
        }
        calendarSetupProvider={calendarSetupProvider}
        calendarSetupStatus={calendarSetupStatus}
        calendarSetupFailureReason={calendarSetupFailureReason}
        appleCalendarHref={calendarLinks?.appleInline || null}
      />
    );
  }

  const viewerKind: "owner" | "guest" | "readonly" = canManageCreatedEvent
    ? "owner"
    : isReadOnly
      ? "readonly"
      : "guest";

  data = await readableSchoolMemoData(data);
  const projectedSignupForm = signupForm ? projectSignupForm(signupForm, { isOwner: viewerKind === "owner", userId: viewerKind === "guest" ? userId : null }) : null;
  const clientSafeEventData = canManageCreatedEvent
    ? data
    : redactDiscoverySourceForPublicView(data);
  if (!canManageCreatedEvent && clientSafeEventData.signupForm) {
    clientSafeEventData.signupForm = projectedSignupForm;
    delete clientSafeEventData.responses;
    delete clientSafeEventData.templateEditor;
  }
  const clientSafeEventDataWithRegistryLinks =
    registriesAllowed && registryLinks.length > 0
      ? {
          ...clientSafeEventData,
          registries: registryLinks,
        }
      : clientSafeEventData;

  const _heroDateLine = formattedTimeAndDate.date || whenLabel || null;
  const _heroTimeLine =
    formattedTimeAndDate.time && (formattedTimeAndDate.date || !whenLabel)
      ? formattedTimeAndDate.time
      : null;
  const locationForHero = typeof data?.location === "string" ? (data.location as string) : "";
  const { street: heroLocationStreet, cityStateZip: heroLocationCity } =
    splitAddress(locationForHero);
  const heroLocationSegments: string[] = [];
  const pushLocationSegment = (value?: string | null) => {
    if (typeof value !== "string") return;
    const trimmed = value.trim();
    if (!trimmed) return;
    const lower = trimmed.toLowerCase();
    if (heroLocationSegments.some((segment) => segment.toLowerCase() === lower)) {
      return;
    }
    heroLocationSegments.push(trimmed);
  };
  if (typeof data?.venue === "string") {
    pushLocationSegment(data.venue as string);
  }
  pushLocationSegment(heroLocationStreet);
  pushLocationSegment(heroLocationCity);
  if (!heroLocationStreet && !heroLocationCity) {
    pushLocationSegment(locationForHero);
  }

  const templateId =
    typeof (data as any)?.templateId === "string" ? (data as any).templateId : null;
  const variationId =
    typeof (data as any)?.variationId === "string" ? (data as any).variationId : null;
  const createdVia =
    typeof (data as any)?.createdVia === "string" ? (data as any).createdVia : null;
  const birthdayOcrSkin = normalizeOcrSkinSelection((data as any)?.ocrSkin, "birthday", undefined, {
    title,
  });
  const weddingOcrSkin = normalizeOcrSkinSelection((data as any)?.ocrSkin, "wedding", undefined, {
    title,
  });
  const pickleballOcrSkin = normalizeOcrSkinSelection(
    (data as any)?.ocrSkin,
    "general",
    undefined,
    { title, sportKind: "pickleball" },
  );
  const footballOcrSkin = normalizeOcrSkinSelection((data as any)?.ocrSkin, "football", undefined, {
    title,
  });
  const basketballOcrSkin = normalizeOcrSkinSelection(
    (data as any)?.ocrSkin,
    "basketball",
    undefined,
    { title },
  );
  const openHouseOcrSkin = normalizeOcrSkinSelection(
    (data as any)?.ocrSkin,
    "open-house",
    undefined,
    { title },
  );
  const genericOcrSkin = normalizeOcrSkinSelection((data as any)?.ocrSkin, categoryRaw, undefined, {
    title,
  });
  const isBirthdaySkinEvent =
    categoryNormalized === "birthdays" && isOcrEvent && Boolean(birthdayOcrSkin);
  const isBirthdayTemplate =
    templateId &&
    variationId &&
    (categoryNormalized === "birthdays" || categoryNormalized === "anniversaries") &&
    createdVia !== "simple-template" &&
    !isBirthdaySkinEvent;
  const isBirthdayRendererEvent =
    (categoryNormalized === "birthdays" || categoryNormalized === "anniversaries") &&
    createdVia === "birthday-renderer";
  const isWeddingTemplate = templateId && variationId && categoryNormalized === "weddings";
  const isScannedWeddingInviteEvent =
    categoryNormalized === "weddings" &&
    isScannedInviteEvent &&
    isOcrEvent &&
    Boolean(weddingOcrSkin);
  const isScannedPickleballInviteEvent =
    categoryNormalized !== "birthdays" &&
    categoryNormalized !== "weddings" &&
    isScannedInviteEvent &&
    isOcrEvent &&
    Boolean(pickleballOcrSkin) &&
    (String((data as any)?.ocrSkin?.sportKind || "").toLowerCase() === "pickleball" ||
      createdVia === "ocr-pickleball-skin" ||
      ((categoryNormalized === "sport events" ||
        categoryNormalized === "sport event" ||
        categoryNormalized === "general events" ||
        categoryNormalized === "general event" ||
        categoryNormalized === "pickleball") &&
        isPickleballOcrSkinCandidate({
          category: categoryRaw,
          title,
          description: [
            (data as any)?.description,
            (data as any)?.goodToKnow,
            (data as any)?.thingsToDo,
          ]
            .filter(Boolean)
            .join(" "),
          activities: (data as any)?.activities,
        })));
  const isScannedFootballInviteEvent =
    categoryNormalized !== "birthdays" &&
    categoryNormalized !== "weddings" &&
    isScannedInviteEvent &&
    isOcrEvent &&
    Boolean(footballOcrSkin) &&
    (String((data as any)?.ocrSkin?.category || "").toLowerCase() === "football" ||
      ((categoryNormalized === "sport events" ||
        categoryNormalized === "sport event" ||
        categoryNormalized === "general events" ||
        categoryNormalized === "general event" ||
        categoryNormalized === "football") &&
        isFootballOcrSkinCandidate({
          category: categoryRaw,
          title,
          description: (data as any)?.description,
          activities: (data as any)?.activities,
        })));
  const isScannedBasketballInviteEvent =
    categoryNormalized !== "birthdays" &&
    categoryNormalized !== "weddings" &&
    isScannedInviteEvent &&
    isOcrEvent &&
    Boolean(basketballOcrSkin) &&
    (String((data as any)?.ocrSkin?.category || "").toLowerCase() === "basketball" ||
      ((categoryNormalized === "sport events" ||
        categoryNormalized === "sport event" ||
        categoryNormalized === "basketball") &&
        isBasketballOcrSkinCandidate({
          category: categoryRaw,
          title,
          description: (data as any)?.description,
          activities: (data as any)?.activities,
        })));
  const isScannedOpenHouseInviteEvent =
    isScannedInviteEvent &&
    Boolean(openHouseOcrSkin) &&
    (createdVia === "ocr-open-house-skin" ||
      categoryNormalized === "open house" ||
      Boolean((data as any)?.openHouse));
  const isGenericScannedInviteEvent =
    categoryNormalized !== "birthdays" &&
    categoryNormalized !== "weddings" &&
    isOcrEvent &&
    isOcrInviteCategory(categoryRaw) &&
    Boolean(genericOcrSkin);
  const isDiscoverySimpleTemplate =
    isGymnasticsDiscoveryTemplate || isFootballDiscoveryTemplate || isSportsDiscoveryTemplate;
  const isSimpleTemplate =
    (createdVia === "simple-template" || createdVia === "template" || isDiscoverySimpleTemplate) &&
    templateId &&
    !isBirthdayTemplate &&
    !isWeddingTemplate &&
    !isGenderRevealCategory;
  const scannedInviteOcrFacts = mergeOcrFacts(
    normalizeOcrFacts((data as any)?.ocrFacts),
    buildOcrFacts([
      { label: "Good to Know", value: (data as any)?.goodToKnow },
      { label: "Details", value: (data as any)?.thingsToDo },
      { label: "Dress Code", value: (data as any)?.attire },
      { label: "Host", value: (data as any)?.hostName },
    ]),
  );

  const shouldRenderFootballPage =
    Boolean(isFootballDiscoveryTemplate) || Boolean(isFootballSeasonTemplate);

  const customPage = normalizeCustomEventPage(clientSafeEventDataWithRegistryLinks.customEventPage);
  if (customPage) {
    return renderWithEventPageBackground(
      <CustomEventPageContent page={customPage} eventId={row.id} shareUrl={shareUrl} isOwner={showEventOwnerActions && !ownerPreviewMode} />,
    );
  }

  if (isConciergeEventPageProduct) {
    return renderWithEventPageBackground(
      <ConciergeEventWebsite
        eventId={row.id}
        title={publicEventTitle}
        category={categoryRaw || "Event"}
        subheadline={publicEventSubheadline}
        description={publicDescription}
        whenLabel={formatGuestScheduleFromInstants(calendarStartIso, normalizeIso(rawEndIso), typeof data?.timezone === "string" ? data.timezone : "UTC") || publicWhenLine || whenLabel || null}
        dateLabel={formattedTimeAndDate.date || null}
        timeLabel={formattedTimeAndDate.time || null}
        venueName={venueText || null}
        location={locationText || venueText || publicLocationLine || null}
        additionalLocations={additionalLocations}
        sourceSections={publicSourceSections}
        imageUrl={headerImageUrl}
        shareUrl={shareUrl}
        calendarLinks={calendarLinks}
        showRsvp={showPublicRsvp}
        directRsvpEnabled={directRsvpEnabled}
        rsvpName={rsvpName}
        rsvpPhone={rsvpPhone}
        rsvpEmail={rsvpEmail}
        rsvpUrl={publicRsvpUrl}
        registryLinks={registryCards}
        scheduleItems={eventWebsiteSchedule}
        guestInstructions={publicLines}
        pageTypography={{ scale: typeof publicTypography.scale === "number" ? publicTypography.scale : 1, contrast: publicTypography.contrast === "high" ? "high" : undefined, foreground: publicTypography.foreground === "dark" ? "dark" : "light" }}
        genderRevealConfig={parseGenderRevealConfig(data)}
        rsvpDeadline={firstDisplayString(data?.rsvpDeadline, asPlainRecord(data?.rsvp).deadline)}
      />,
    );
  }

  if (isBirthdaySkinEvent) {
    const ocrSkin = birthdayOcrSkin;
    const scannedBirthdayImageUrl =
      attachmentInfo?.type?.startsWith?.("image/") && attachmentInfo?.dataUrl
        ? attachmentInfo.dataUrl
        : headerImageUrl;
    const birthdayPlanCopy =
      (typeof data?.goodToKnow === "string" && data.goodToKnow.trim()) ||
      (typeof data?.thingsToDo === "string" && data.thingsToDo.trim()) ||
      (typeof data?.description === "string" && data.description.trim()) ||
      null;
    const birthdayActivities = Array.isArray((data as any)?.activities)
      ? ((data as any).activities as unknown[])
          .map((item) => (typeof item === "string" ? item.trim() : ""))
          .filter(Boolean)
      : [];
    const birthdayAttire =
      typeof (data as any)?.attire === "string" && (data as any).attire.trim()
        ? ((data as any).attire as string).trim()
        : null;
    const birthdayRegistryUrl = primaryRegistryUrl;

    return renderWithEventPageBackground(
      <BirthdaySkin
        eventId={row.id}
        title={title}
        honoreeName={
          (typeof data?.birthdayName === "string" && data.birthdayName.trim()) ||
          (typeof data?.childName === "string" && data.childName.trim()) ||
          null
        }
        dateLabel={scannedInviteDateLabel || whenLabel || null}
        timeLabel={formattedTimeAndDate.time || null}
        venueName={venueText || null}
        location={locationText || null}
        imageUrl={scannedBirthdayImageUrl}
        shareUrl={shareUrl}
        calendarLinks={calendarLinks}
        skinId={ocrSkin?.skinId || null}
        palette={ocrSkin?.palette || null}
        background={ocrSkin?.background || null}
        rsvpName={rsvpName}
        rsvpPhone={rsvpPhone}
        rsvpEmail={rsvpEmail}
        rsvpUrl={publicRsvpUrl}
        rsvpSenderName={userName || null}
        rsvpSenderEmail={sessionEmail}
        planCopy={birthdayPlanCopy}
        activities={birthdayActivities}
        attire={birthdayAttire}
        registryActionLabel={primaryRegistryActionLabel}
        registryHelperText={primaryRegistryHelperText}
        registryName={rawRegistryName}
        registryUrl={birthdayRegistryUrl}
        ocrFacts={scannedInviteOcrFacts}
        actions={
          !isReadOnly &&
          showEventOwnerActions && (
            <div className="flex items-center gap-2 sm:gap-3 text-sm font-medium">
              {canEditCreatedEvent && (
                <Link
                  href={editHref}
                  className="inline-flex items-center gap-1 px-3 py-1.5 text-sm text-neutral-800/80 hover:text-neutral-900 hover:bg-black/5 transition-colors rounded-md"
                  title="Edit event"
                >
                  <svg
                    xmlns="http://www.w3.org/2000/svg"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    className="h-4 w-4"
                  >
                    <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" />
                    <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" />
                  </svg>
                  <span className="hidden sm:inline">Edit</span>
                </Link>
              )}
              <EventDeleteModal eventId={row.id} eventTitle={title} />
              <EventActions
                shareUrl={shareUrl}
                event={data as any}
                calendarTitle={title}
                historyId={row.id}
                className=""
                variant="compact"
                tone={"default" as any}
                showCalendar={false}
                showEmail={false}
              />
            </div>
          )
        }
      />,
    );
  }

  // Birthday template events use the current birthday renderer. OCR birthday scans are handled by BirthdaySkin above.
  if (isBirthdayTemplate || isBirthdayRendererEvent) {
    const birthdayThemeId = variationId || BIRTHDAY_THEMES[0]?.id;
    const birthdayThemeBase = data.theme?.layout
      ? data.theme
      : BIRTHDAY_THEMES.find((t) => t.id === birthdayThemeId) || BIRTHDAY_THEMES[0];
    const birthdayTheme = birthdayThemeBase;

    return renderWithEventPageBackground(
      <BirthdayRenderer heroImageFilterEnabled={data.heroImageFilterEnabled !== false}
        template={birthdayTheme}
        eventId={row.id}
        heroImageUrl={data.customHeroImage || data.images?.hero || data.heroImage || null}
        event={{
          headlineTitle: title || data.headlineTitle,
          date: data.startISO || (data.date && data.time ? `${data.date}T${data.time}` : data.date),
          end: (() => {
            const endIso = typeof data?.endISO === "string" ? data.endISO.trim() : "";
            if (endIso) return endIso;
            const end = typeof data?.end === "string" ? data.end.trim() : "";
            return end || undefined;
          })(),
          location:
            data.location ||
            [data.venue, data.address, data.city, data.state].filter(Boolean).join(", "),
          story: data.story || data.description || data.partyDetails?.notes,
          schedule: data.schedule,
          registries: registryLinks,
          rsvpEnabled: directRsvpEnabled,
          rsvpLink: "#rsvp",
          rsvpName,
          rsvpPhone: rsvpPhone || undefined,
          rsvpEmail: rsvpEmail || undefined,
          shareUrl,
          birthdayName: data.birthdayName || data.childName ||
            (categoryNormalized === "anniversaries" || birthdayThemeId?.endsWith("-anniversary") ? undefined : "Birthday Star"),
          age: data.age,
          party: { ...data.party, ...data.partyDetails },
          goodToKnow: typeof data.goodToKnow === "string" ? data.goodToKnow.trim() : undefined,
          thingsToDo: data.thingsToDo || data.partyDetails?.activities,
          hosts: data.hosts,
          gallery: Array.isArray(data.gallery)
            ? data.gallery.map((item: any) => (typeof item === "string" ? item : item.url))
            : [],
          rsvpDeadline: rsvpDeadline || undefined,
          numberOfGuests: data.numberOfGuests || 0,
        }}
        isOwner={showEventOwnerActions}
        showHostDashboard={showHostDashboard}
        calendarLinks={calendarLinks}
        coordinates={data?.coordinates || null}
        venueText={typeof data?.venue === "string" ? data.venue : null}
        locationText={typeof data?.location === "string" ? data.location : null}
        actions={
          !isReadOnly &&
          showEventOwnerActions && (
            <div className="flex items-center gap-2 sm:gap-3 text-sm font-medium">
              {canEditCreatedEvent && (
                <Link
                  href={editHref}
                  className="inline-flex items-center gap-1 px-3 py-1.5 text-sm text-neutral-800/80 hover:text-neutral-900 hover:bg-black/5 transition-colors rounded-md"
                  title="Edit event"
                >
                  <svg
                    xmlns="http://www.w3.org/2000/svg"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    className="h-4 w-4"
                  >
                    <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" />
                    <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" />
                  </svg>
                  <span className="hidden sm:inline">Edit</span>
                </Link>
              )}
              <EventDeleteModal eventId={row.id} eventTitle={title} />
              <EventActions
                shareUrl={shareUrl}
                event={data as any}
                calendarTitle={title}
                historyId={row.id}
                className=""
                variant="compact"
                tone={"default" as any}
                showCalendar={false}
                showEmail={false}
              />
            </div>
          )
        }
      />,
    );
  }

  // If it's a wedding template, render the template view
  if (isWeddingTemplate) {
    return renderWithEventPageBackground(
      <WeddingTemplateView
        eventId={row.id}
        eventData={clientSafeEventDataWithRegistryLinks}
        eventTitle={title}
        templateId={templateId}
        variationId={variationId}
        isOwner={showEventOwnerActions}
        canEdit={canEditCreatedEvent && !ownerPreviewMode}
        isReadOnly={isReadOnly}
        viewerKind={viewerKind}
        shareUrl={shareUrl}
        sessionEmail={sessionEmail}
      />,
    );
  }

  if (isScannedWeddingInviteEvent) {
    const ocrSkin = weddingOcrSkin;
    const scannedWeddingImageUrl =
      attachmentInfo?.type?.startsWith?.("image/") && attachmentInfo?.dataUrl
        ? attachmentInfo.dataUrl
        : headerImageUrl;
    const scannedWeddingActions = !isReadOnly && showEventOwnerActions && (
      <div className="flex items-center gap-2 text-sm font-medium sm:gap-3">
        <EventDeleteModal eventId={row.id} eventTitle={title} />
        <EventActions
          shareUrl={shareUrl}
          event={data as any}
          calendarTitle={title}
          historyId={row.id}
          className=""
          variant="compact"
          tone={"default" as any}
          showCalendar={false}
          showEmail={false}
        />
      </div>
    );

    return renderWithEventPageBackground(
      <ScannedWeddingInviteView
        eventId={row.id}
        title={title}
        venueName={venueText || null}
        location={locationText || venueText || null}
        dateLabel={scannedInviteDateLabel || whenLabel || null}
        timeLabel={formattedTimeAndDate.time || null}
        imageUrl={scannedWeddingImageUrl}
        shareUrl={shareUrl}
        calendarLinks={calendarLinks}
        flyerColors={ocrSkin?.palette || flyerColors}
        skinId={ocrSkin?.skinId || null}
        background={ocrSkin?.background || null}
        scheduleRows={scannedWeddingSchedule}
        rsvpName={rsvpName}
        rsvpPhone={rsvpPhone}
        rsvpEmail={rsvpEmail}
        rsvpUrl={publicRsvpUrl}
        rsvpDeadline={rsvpDeadline || null}
        registryCards={registryCards}
        ocrFacts={scannedInviteOcrFacts}
        showPublicShareAction={!isReadOnly && canManageCreatedEvent}
        actions={scannedWeddingActions}
      />,
    );
  }

  if (isScannedPickleballInviteEvent) {
    const ocrSkin = pickleballOcrSkin;
    const scannedInviteImageUrl =
      attachmentInfo?.type?.startsWith?.("image/") && attachmentInfo?.dataUrl
        ? attachmentInfo.dataUrl
        : headerImageUrl;
    const scannedInviteDetailCopy =
      (typeof data?.goodToKnow === "string" && data.goodToKnow.trim()) ||
      (typeof data?.thingsToDo === "string" && data.thingsToDo.trim()) ||
      (typeof data?.description === "string" && data.description.trim()) ||
      null;
    const scannedInviteActivities = Array.isArray((data as any)?.activities)
      ? ((data as any).activities as unknown[])
          .map((item) => (typeof item === "string" ? item.trim() : ""))
          .filter(Boolean)
      : [];
    const scannedInviteAttire =
      typeof (data as any)?.attire === "string" && (data as any).attire.trim()
        ? ((data as any).attire as string).trim()
        : null;
    const scannedInviteRegistryUrl = primaryRegistryUrl;
    const scannedInviteActions = !isReadOnly && showEventOwnerActions && (
      <div className="flex items-center gap-2 sm:gap-3 text-sm font-medium">
        {canEditCreatedEvent && (
          <Link
            href={editHref}
            className="inline-flex items-center gap-1 rounded-md px-3 py-1.5 text-sm text-neutral-800/80 transition-colors hover:bg-black/5 hover:text-neutral-900"
            title="Edit event"
          >
            <svg
              xmlns="http://www.w3.org/2000/svg"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="h-4 w-4"
            >
              <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" />
              <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" />
            </svg>
            <span className="hidden sm:inline">Edit</span>
          </Link>
        )}
        <EventDeleteModal eventId={row.id} eventTitle={title} />
        <EventActions
          shareUrl={shareUrl}
          event={data as any}
          calendarTitle={title}
          historyId={row.id}
          className=""
          variant="compact"
          tone={"default" as any}
          showCalendar={false}
          showEmail={false}
        />
      </div>
    );

    return renderWithEventPageBackground(
      <PickleballSkin
        eventId={row.id}
        title={title}
        dateLabel={scannedInviteDateLabel || whenLabel || null}
        timeLabel={formattedTimeAndDate.time || null}
        venueName={venueText || null}
        location={locationText || venueText || null}
        imageUrl={scannedInviteImageUrl}
        shareUrl={shareUrl}
        calendarLinks={calendarLinks}
        categoryLabel={categoryRaw || null}
        skinId={ocrSkin?.skinId || null}
        palette={ocrSkin?.palette || null}
        background={ocrSkin?.background || null}
        rsvpName={rsvpName}
        rsvpPhone={rsvpPhone}
        rsvpEmail={rsvpEmail}
        rsvpUrl={publicRsvpUrl}
        rsvpSenderName={userName || null}
        rsvpSenderEmail={sessionEmail}
        detailCopy={scannedInviteDetailCopy}
        activities={scannedInviteActivities}
        attire={scannedInviteAttire}
        registryActionLabel={primaryRegistryActionLabel}
        registryHelperText={primaryRegistryHelperText}
        registryName={rawRegistryName}
        registryUrl={scannedInviteRegistryUrl}
        ocrFacts={scannedInviteOcrFacts}
        actions={scannedInviteActions}
      />,
    );
  }

  if (isScannedFootballInviteEvent) {
    const ocrSkin = footballOcrSkin;
    const scannedInviteImageUrl =
      attachmentInfo?.type?.startsWith?.("image/") && attachmentInfo?.dataUrl
        ? attachmentInfo.dataUrl
        : headerImageUrl;
    const scannedInviteDetailCopy =
      (typeof data?.goodToKnow === "string" && data.goodToKnow.trim()) ||
      (typeof data?.thingsToDo === "string" && data.thingsToDo.trim()) ||
      (typeof data?.description === "string" && data.description.trim()) ||
      null;
    const scannedInviteActivities = Array.isArray((data as any)?.activities)
      ? ((data as any).activities as unknown[])
          .map((item) => (typeof item === "string" ? item.trim() : ""))
          .filter(Boolean)
      : [];
    const scannedInviteAttire =
      typeof (data as any)?.attire === "string" && (data as any).attire.trim()
        ? ((data as any).attire as string).trim()
        : null;
    const scannedInviteRegistryUrl = primaryRegistryUrl;
    const scannedInviteActions = !isReadOnly && showEventOwnerActions && (
      <div className="flex items-center gap-2 sm:gap-3 text-sm font-medium">
        {canEditCreatedEvent && (
          <Link
            href={editHref}
            className="inline-flex items-center gap-1 rounded-md px-3 py-1.5 text-sm text-neutral-800/80 transition-colors hover:bg-black/5 hover:text-neutral-900"
            title="Edit event"
          >
            <svg
              xmlns="http://www.w3.org/2000/svg"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="h-4 w-4"
            >
              <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" />
              <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" />
            </svg>
            <span className="hidden sm:inline">Edit</span>
          </Link>
        )}
        <EventDeleteModal eventId={row.id} eventTitle={title} />
        <EventActions
          shareUrl={shareUrl}
          event={data as any}
          calendarTitle={title}
          historyId={row.id}
          className=""
          variant="compact"
          tone={"default" as any}
          showCalendar={false}
          showEmail={false}
        />
      </div>
    );

    return renderWithEventPageBackground(
      <FootballSkin
        eventId={row.id}
        title={title}
        dateLabel={scannedInviteDateLabel || whenLabel || null}
        timeLabel={formattedTimeAndDate.time || null}
        venueName={venueText || null}
        location={locationText || venueText || null}
        imageUrl={scannedInviteImageUrl}
        shareUrl={shareUrl}
        calendarLinks={calendarLinks}
        categoryLabel={categoryRaw || null}
        skinId={ocrSkin?.skinId || null}
        palette={ocrSkin?.palette || null}
        background={ocrSkin?.background || null}
        rsvpName={rsvpName}
        rsvpPhone={rsvpPhone}
        rsvpEmail={rsvpEmail}
        rsvpUrl={publicRsvpUrl}
        rsvpSenderName={userName || null}
        rsvpSenderEmail={sessionEmail}
        detailCopy={scannedInviteDetailCopy}
        activities={scannedInviteActivities}
        attire={scannedInviteAttire}
        registryActionLabel={primaryRegistryActionLabel}
        registryHelperText={primaryRegistryHelperText}
        registryName={rawRegistryName}
        registryUrl={scannedInviteRegistryUrl}
        ocrFacts={scannedInviteOcrFacts}
        actions={scannedInviteActions}
      />,
    );
  }

  if (isScannedBasketballInviteEvent) {
    const ocrSkin = basketballOcrSkin;
    const scannedInviteImageUrl =
      attachmentInfo?.type?.startsWith?.("image/") && attachmentInfo?.dataUrl
        ? attachmentInfo.dataUrl
        : headerImageUrl;
    const scannedInviteDetailCopy =
      (typeof data?.goodToKnow === "string" && data.goodToKnow.trim()) ||
      (typeof data?.thingsToDo === "string" && data.thingsToDo.trim()) ||
      (typeof data?.description === "string" && data.description.trim()) ||
      null;
    const scannedInviteActivities = Array.isArray((data as any)?.activities)
      ? ((data as any).activities as unknown[])
          .map((item) => (typeof item === "string" ? item.trim() : ""))
          .filter(Boolean)
      : [];
    const scannedInviteAttire =
      typeof (data as any)?.attire === "string" && (data as any).attire.trim()
        ? ((data as any).attire as string).trim()
        : null;
    const scannedInviteRegistryUrl = primaryRegistryUrl;
    const scannedInviteActions = !isReadOnly && showEventOwnerActions && (
      <div className="flex items-center gap-2 sm:gap-3 text-sm font-medium">
        {canEditCreatedEvent && (
          <Link
            href={editHref}
            className="inline-flex items-center gap-1 rounded-md px-3 py-1.5 text-sm text-neutral-800/80 transition-colors hover:bg-black/5 hover:text-neutral-900"
            title="Edit event"
          >
            <svg
              xmlns="http://www.w3.org/2000/svg"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="h-4 w-4"
            >
              <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" />
              <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" />
            </svg>
            <span className="hidden sm:inline">Edit</span>
          </Link>
        )}
        <EventDeleteModal eventId={row.id} eventTitle={title} />
        <EventActions
          shareUrl={shareUrl}
          event={data as any}
          calendarTitle={title}
          historyId={row.id}
          className=""
          variant="compact"
          tone={"default" as any}
          showCalendar={false}
          showEmail={false}
        />
      </div>
    );

    return renderWithEventPageBackground(
      <BasketballSkin
        eventId={row.id}
        title={title}
        dateLabel={scannedInviteDateLabel || whenLabel || null}
        timeLabel={formattedTimeAndDate.time || null}
        venueName={venueText || null}
        location={locationText || venueText || null}
        imageUrl={scannedInviteImageUrl}
        shareUrl={shareUrl}
        calendarLinks={calendarLinks}
        categoryLabel={categoryRaw || null}
        skinId={ocrSkin?.skinId || null}
        palette={ocrSkin?.palette || null}
        background={ocrSkin?.background || null}
        rsvpName={rsvpName}
        rsvpPhone={rsvpPhone}
        rsvpEmail={rsvpEmail}
        rsvpUrl={publicRsvpUrl}
        rsvpSenderName={userName || null}
        rsvpSenderEmail={sessionEmail}
        detailCopy={scannedInviteDetailCopy}
        activities={scannedInviteActivities}
        attire={scannedInviteAttire}
        registryActionLabel={primaryRegistryActionLabel}
        registryHelperText={primaryRegistryHelperText}
        registryName={rawRegistryName}
        registryUrl={scannedInviteRegistryUrl}
        ocrFacts={scannedInviteOcrFacts}
        actions={scannedInviteActions}
      />,
    );
  }

  if (isScannedOpenHouseInviteEvent) {
    const ocrSkin = openHouseOcrSkin;
    const scannedInviteImageUrl =
      attachmentInfo?.type?.startsWith?.("image/") && attachmentInfo?.dataUrl
        ? attachmentInfo.dataUrl
        : headerImageUrl;
    const scannedInviteDetailCopy =
      (typeof data?.goodToKnow === "string" && data.goodToKnow.trim()) ||
      (typeof data?.thingsToDo === "string" && data.thingsToDo.trim()) ||
      (typeof data?.description === "string" && data.description.trim()) ||
      null;
    const scannedInviteActions = !isReadOnly && showEventOwnerActions && (
      <div className="flex items-center gap-2 sm:gap-3 text-sm font-medium">
        <EventDeleteModal eventId={row.id} eventTitle={title} />
        <EventActions
          shareUrl={shareUrl}
          event={data as any}
          calendarTitle={title}
          historyId={row.id}
          className=""
          variant="compact"
          tone={"default" as any}
          showCalendar={false}
          showEmail={false}
        />
      </div>
    );

    return renderWithEventPageBackground(
      <OpenHouseSkin
        title={title}
        dateLabel={scannedInviteDateLabel || whenLabel || null}
        timeLabel={formattedTimeAndDate.time || null}
        venueName={venueText || null}
        location={locationText || venueText || null}
        imageUrl={scannedInviteImageUrl}
        shareUrl={shareUrl}
        calendarLinks={calendarLinks}
        skinId={ocrSkin?.skinId || null}
        palette={ocrSkin?.palette || null}
        background={ocrSkin?.background || null}
        rsvpName={rsvpName}
        rsvpPhone={rsvpPhone}
        rsvpEmail={rsvpEmail}
        rsvpUrl={publicRsvpUrl}
        detailCopy={scannedInviteDetailCopy}
        ocrFacts={scannedInviteOcrFacts}
        openHouse={((data as any)?.openHouse as any) || null}
        actions={scannedInviteActions}
      />,
    );
  }

  if (isGenericScannedInviteEvent) {
    const ocrSkin = genericOcrSkin;
    const scannedInviteImageUrl =
      attachmentInfo?.type?.startsWith?.("image/") && attachmentInfo?.dataUrl
        ? attachmentInfo.dataUrl
        : headerImageUrl;
    const scannedInviteDetailCopy =
      (typeof data?.goodToKnow === "string" && data.goodToKnow.trim()) ||
      (typeof data?.thingsToDo === "string" && data.thingsToDo.trim()) ||
      (typeof data?.description === "string" && data.description.trim()) ||
      null;
    const scannedInviteActivities = Array.isArray((data as any)?.activities)
      ? ((data as any).activities as unknown[])
          .map((item) => (typeof item === "string" ? item.trim() : ""))
          .filter(Boolean)
      : [];
    const scannedInviteAttire =
      typeof (data as any)?.attire === "string" && (data as any).attire.trim()
        ? ((data as any).attire as string).trim()
        : null;
    const scannedInviteRegistryUrl = primaryRegistryUrl;
    const basketballContextText = [
      String(categoryRaw || ""),
      String((data as any)?.category || ""),
      String((data as any)?.title || ""),
      String((data as any)?.description || ""),
      ...scannedInviteActivities,
    ]
      .join(" ")
      .toLowerCase();
    const isBasketballInvite = /\bbasketball\b|\bopen run\b|\bpickup\b|\b3v3\b|\b5v5\b/.test(
      basketballContextText,
    );
    const scannedInviteActions = !isReadOnly && showEventOwnerActions && (
      <div className="flex items-center gap-2 sm:gap-3 text-sm font-medium">
        {canEditCreatedEvent && (
          <Link
            href={editHref}
            className="inline-flex items-center gap-1 rounded-md px-3 py-1.5 text-sm text-neutral-800/80 transition-colors hover:bg-black/5 hover:text-neutral-900"
            title="Edit event"
          >
            <svg
              xmlns="http://www.w3.org/2000/svg"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="h-4 w-4"
            >
              <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" />
              <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" />
            </svg>
            <span className="hidden sm:inline">Edit</span>
          </Link>
        )}
        <EventDeleteModal eventId={row.id} eventTitle={title} />
        <EventActions
          shareUrl={shareUrl}
          event={data as any}
          calendarTitle={title}
          historyId={row.id}
          className=""
          variant="compact"
          tone={"default" as any}
          showCalendar={false}
          showEmail={false}
        />
      </div>
    );

    if (isBabyShowerCategory) {
      return renderWithEventPageBackground(
        <BabyShowerSkin
          eventId={row.id}
          title={title}
          dateLabel={scannedInviteDateLabel || whenLabel || null}
          timeLabel={formattedTimeAndDate.time || null}
          venueName={venueText || null}
          location={locationText || venueText || null}
          imageUrl={scannedInviteImageUrl}
          shareUrl={shareUrl}
          calendarLinks={calendarLinks}
          skinId={ocrSkin?.skinId || null}
          palette={ocrSkin?.palette || null}
          background={ocrSkin?.background || null}
          rsvpName={rsvpName}
          rsvpPhone={rsvpPhone}
          rsvpEmail={rsvpEmail}
          rsvpUrl={publicRsvpUrl}
          rsvpSenderName={userName || null}
          rsvpSenderEmail={sessionEmail}
          detailCopy={scannedInviteDetailCopy}
          activities={scannedInviteActivities}
          attire={scannedInviteAttire}
          registryActionLabel={primaryRegistryActionLabel}
          registryHelperText={primaryRegistryHelperText}
          registryName={rawRegistryName}
          registryUrl={scannedInviteRegistryUrl}
          ocrFacts={scannedInviteOcrFacts}
          actions={scannedInviteActions}
        />,
      );
    }

    if (isGraduationCategory) {
      return renderWithEventPageBackground(
        <GraduationSkin
          eventId={row.id}
          title={title}
          dateLabel={scannedInviteDateLabel || whenLabel || null}
          timeLabel={formattedTimeAndDate.time || null}
          venueName={venueText || null}
          location={locationText || venueText || null}
          imageUrl={scannedInviteImageUrl}
          shareUrl={shareUrl}
          calendarLinks={calendarLinks}
          skinId={ocrSkin?.skinId || null}
          palette={ocrSkin?.palette || null}
          background={ocrSkin?.background || null}
          rsvpName={rsvpName}
          rsvpPhone={rsvpPhone}
          rsvpEmail={rsvpEmail}
          rsvpUrl={publicRsvpUrl}
          rsvpSenderName={userName || null}
          rsvpSenderEmail={sessionEmail}
          detailCopy={scannedInviteDetailCopy}
          activities={scannedInviteActivities}
          attire={scannedInviteAttire}
          registryActionLabel={primaryRegistryActionLabel}
          registryHelperText={primaryRegistryHelperText}
          registryName={rawRegistryName}
          registryUrl={scannedInviteRegistryUrl}
          ocrFacts={scannedInviteOcrFacts}
          actions={scannedInviteActions}
        />,
      );
    }

    if (isBasketballInvite) {
      return renderWithEventPageBackground(
        <BasketballSkin
          eventId={row.id}
          title={title}
          dateLabel={scannedInviteDateLabel || whenLabel || null}
          timeLabel={formattedTimeAndDate.time || null}
          venueName={venueText || null}
          location={locationText || venueText || null}
          imageUrl={scannedInviteImageUrl}
          shareUrl={shareUrl}
          calendarLinks={calendarLinks}
          categoryLabel={categoryRaw || null}
          skinId={ocrSkin?.skinId || null}
          palette={ocrSkin?.palette || null}
          background={ocrSkin?.background || null}
          rsvpName={rsvpName}
          rsvpPhone={rsvpPhone}
          rsvpEmail={rsvpEmail}
          rsvpUrl={publicRsvpUrl}
          rsvpSenderName={userName || null}
          rsvpSenderEmail={sessionEmail}
          detailCopy={scannedInviteDetailCopy}
          activities={scannedInviteActivities}
          attire={scannedInviteAttire}
          registryActionLabel={primaryRegistryActionLabel}
          registryHelperText={primaryRegistryHelperText}
          registryName={rawRegistryName}
          registryUrl={scannedInviteRegistryUrl}
          ocrFacts={scannedInviteOcrFacts}
          actions={scannedInviteActions}
        />,
      );
    }

    return renderWithEventPageBackground(
      <GenericEventSkin
        eventId={row.id}
        schoolMemo={savedScanSchedule?.kind === "school-memo"}
        title={title}
        categoryLabel={categoryRaw || "General Event"}
        dateLabel={scannedInviteDateLabel || whenLabel || null}
        timeLabel={formattedTimeAndDate.time || null}
        venueName={venueText || null}
        location={locationText || venueText || null}
        imageUrl={scannedInviteImageUrl}
        shareUrl={shareUrl}
        calendarLinks={calendarLinks}
        skinId={ocrSkin?.skinId || null}
        palette={ocrSkin?.palette || null}
        background={ocrSkin?.background || null}
        rsvpName={rsvpName}
        rsvpPhone={rsvpPhone}
        rsvpEmail={rsvpEmail}
        rsvpUrl={publicRsvpUrl}
        rsvpSenderName={userName || null}
        rsvpSenderEmail={sessionEmail}
        detailCopy={scannedInviteDetailCopy}
        activities={scannedInviteActivities}
        attire={scannedInviteAttire}
        registryActionLabel={primaryRegistryActionLabel}
        registryHelperText={primaryRegistryHelperText}
        registryName={rawRegistryName}
        registryUrl={scannedInviteRegistryUrl}
        ocrFacts={scannedInviteOcrFacts}
        actions={scannedInviteActions}
      />,
    );
  }

  if (isOcrEvent) {
    const ocrSkin = normalizeOcrSkinSelection((data as any)?.ocrSkin, categoryRaw, undefined, {
      title,
    });
    const savedScanDetailCopy = [data.goodToKnow, data.thingsToDo, data.description]
      .find((value): value is string => typeof value === "string" && Boolean(value.trim()))
      ?.replaceAll(row.title, title) || null;
    return renderWithEventPageBackground(
      <GenericEventSkin
        eventId={row.id}
        schoolMemo={savedScanSchedule?.kind === "school-memo"}
        title={title}
        categoryLabel={categoryRaw || "General Event"}
        dateLabel={scannedInviteDateLabel || whenLabel || null}
        timeLabel={formattedTimeAndDate.time || null}
        venueName={venueText || null}
        location={locationText || venueText || null}
        imageUrl={headerImageUrl}
        shareUrl={shareUrl}
        calendarLinks={calendarLinks}
        skinId={ocrSkin?.skinId || null}
        palette={ocrSkin?.palette || null}
        background={ocrSkin?.background || null}
        rsvpName={rsvpName}
        rsvpPhone={rsvpPhone}
        rsvpEmail={rsvpEmail}
        rsvpUrl={publicRsvpUrl}
        rsvpSenderName={userName || null}
        rsvpSenderEmail={sessionEmail}
        detailCopy={savedScanDetailCopy}
        activities={
          Array.isArray((data as any)?.activities)
            ? ((data as any).activities as unknown[])
                .map((item) => (typeof item === "string" ? item.trim() : ""))
                .filter(Boolean)
            : []
        }
        attire={
          typeof (data as any)?.attire === "string" && (data as any).attire.trim()
            ? ((data as any).attire as string).trim()
            : null
        }
        registryActionLabel={primaryRegistryActionLabel}
        registryHelperText={primaryRegistryHelperText}
        registryName={rawRegistryName}
        registryUrl={primaryRegistryUrl}
        ocrFacts={scannedInviteOcrFacts}
        actions={
          !isReadOnly &&
          showEventOwnerActions && (
            <div
              className="flex min-h-11 items-center gap-2 text-sm font-medium sm:gap-3"
              role="group"
              aria-label="Event actions"
            >
              <EventActions
                shareUrl={shareUrl}
                event={data as any}
                calendarTitle={title}
                historyId={row.id}
                variant="compact"
                showCalendar={false}
                showEmail={false}
              />
              <EventDeleteModal
                eventId={row.id}
                eventTitle={title}
                buttonClassName="inline-flex min-h-11 min-w-11 items-center justify-center gap-2 rounded-lg border border-red-200 bg-white/90 px-3 py-2 text-sm font-medium text-red-600 shadow-sm transition hover:border-red-300 hover:bg-red-50 hover:text-red-700"
                labelClassName="hidden sm:inline"
                ariaLabel={`Delete ${title}`}
              />
            </div>
          )
        }
      />,
    );
  }

  const isBabyShowerTemplate =
    (categoryNormalized === "baby showers" || categoryNormalized === "bridal showers") && templateId && createdVia === "template";
  const isGenderRevealTemplate =
    isGenderRevealCategory &&
    (createdVia === "template" ||
      createdVia === "simple-template" ||
      createdVia === "manual" ||
      Boolean(templateId) ||
      Boolean((data as { createdManually?: unknown })?.createdManually));

  if (isBabyShowerTemplate) {
    return renderWithEventPageBackground(
      <BabyShowerTemplateView
        eventId={row.id}
        eventTitle={title}
        eventData={clientSafeEventDataWithRegistryLinks}
        shareUrl={shareUrl}
        isOwner={showEventOwnerActions}
        canEdit={canEditCreatedEvent && !ownerPreviewMode}
        isReadOnly={isReadOnly}
        editHref={editHref}
      />,
    );
  }

  if (isGenderRevealTemplate) {
    return renderWithEventPageBackground(
      <GenderRevealTemplateView
        eventId={row.id}
        eventTitle={title}
        eventData={clientSafeEventDataWithRegistryLinks}
        shareUrl={shareUrl}
        isOwner={showEventOwnerActions}
        canEdit={canEditCreatedEvent && !ownerPreviewMode}
        isReadOnly={isReadOnly}
        editHref={editHref}
        calendarLinks={calendarLinks}
      />,
    );
  }

  if (shouldRenderFootballPage) {
    const footballEventView = (
      <FootballDiscoveryContent
        eventData={clientSafeEventDataWithRegistryLinks}
        eventTitle={title}
        eventId={row.id}
        pageTemplateId={footballPageTemplateId}
        shareUrl={shareUrl}
        sessionEmail={sessionEmail}
        isOwner={showEventOwnerActions}
        isReadOnly={isReadOnly}
        editHref={editHref}
        hideOwnerActions={ownerPreviewMode || Boolean(discoveryEditConfig)}
        chrome={footballPublicChrome}
      />
    );
    if (discoveryEditConfig) {
      return renderWithEventPageBackground(
        <DiscoveryEventEditLayout eventId={row.id} customizeUrl={discoveryEditConfig.customizeUrl}>
          {footballEventView}
        </DiscoveryEventEditLayout>,
      );
    }
    return renderWithEventPageBackground(footballEventView);
  }

  // If it's a simple template (gymnastics, football practice, etc.), render with SimpleTemplateView
  if (isSimpleTemplate) {
    const eventView = (
      <SimpleTemplateView
        eventId={row.id}
        eventData={clientSafeEventDataWithRegistryLinks}
        eventTitle={title}
        isOwner={showEventOwnerActions}
        isReadOnly={isReadOnly}
        viewerKind={viewerKind}
        shareUrl={shareUrl}
        sessionEmail={sessionEmail}
        hideOwnerActions={ownerPreviewMode || Boolean(discoveryEditConfig)}
        disableThemeBackground={Boolean(discoveryEditConfig)}
        mobileEditHref={
          isGymnasticsTemplate && canEditCreatedEvent && ownerPreviewEmbedded
            ? buildOwnerEventEditHref(
                resolveOwnerEditHref(row.id, data, title, ownerEventHref),
                ownerEventHref,
                eventPageBackgroundColor,
              )
            : undefined
        }
      />
    );
    if (discoveryEditConfig) {
      return renderWithEventPageBackground(
        <DiscoveryEventEditLayout eventId={row.id} customizeUrl={discoveryEditConfig.customizeUrl}>
          {eventView}
        </DiscoveryEventEditLayout>,
      );
    }
    return renderWithEventPageBackground(eventView);
  }

  notFound();
}
function normalizeIso(input: unknown): string | null {
  if (!input || typeof input !== "string") return null;
  const trimmed = input.trim();
  if (!trimmed) return null;
  try {
    const d = new Date(trimmed);
    if (Number.isNaN(d.getTime())) return null;
    return d.toISOString();
  } catch {
    return null;
  }
}

export default async function EventPage(props: Parameters<typeof RenderEventPage>[0]) {
  try {
    return await RenderEventPage(props);
  } catch (error) {
    if (!isDatabaseUnavailableError(error)) throw error;
    console.warn("[event-page] Database temporarily unavailable");
    const { id } = await props.params;
    const searchParams = await props.searchParams;
    const query = new URLSearchParams();
    for (const [key, value] of Object.entries(searchParams || {})) {
      for (const item of Array.isArray(value) ? value : value === undefined ? [] : [value]) {
        query.append(key, item);
      }
    }
    const retryHref = `/event/${encodeURIComponent(id)}${query.size ? `?${query}` : ""}`;
    return (
      <main className="flex min-h-[60vh] items-center justify-center px-6 py-16">
        <section className="max-w-md text-center" aria-labelledby="event-unavailable-title">
          <h1 id="event-unavailable-title" className="text-2xl font-semibold">This event is temporarily unavailable</h1>
          <p className="mt-3 text-sm opacity-80">We couldn’t load the event right now. Please try again in a moment.</p>
          <a href={retryHref} className="mt-6 inline-flex rounded-full border border-current px-6 py-3 font-semibold">Try again</a>
        </section>
      </main>
    );
  }
}
