import { eventTimezoneLocation, validEventTimeZone } from "./event-location-timezone";

export type EventTimezoneResolution = {
  timezone: string;
  timezoneSource?: "location" | "creation-location" | "manual";
  timezoneLocation?: string;
};
export type CreationLocationPermission = boolean | "if-granted";

type TimezoneRequest = { query: string } | { latitude: number; longitude: number };

async function requestTimezone(body: TimezoneRequest): Promise<string> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10_000);
  try {
    const response = await fetch("/api/events/timezone", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    return response.ok ? validEventTimeZone((await response.json())?.timezone) : "";
  } catch {
    return "";
  } finally {
    clearTimeout(timeout);
  }
}

async function timezoneAtCreation(allowDevice: CreationLocationPermission, isCurrent: () => boolean): Promise<string> {
  try {
    if (!allowDevice || !navigator.geolocation) return "";
    if (allowDevice === "if-granted") {
      // Save draft may reuse an existing grant without interrupting the save to ask for one.
      const permission = await navigator.permissions?.query({ name: "geolocation" });
      if (permission?.state !== "granted" || !isCurrent()) return "";
    }
    const { coords } = await new Promise<GeolocationPosition>((resolve, reject) => {
      navigator.geolocation.getCurrentPosition(resolve, reject, {
        enableHighAccuracy: false,
        maximumAge: 0,
        timeout: 10_000,
      });
    });
    return isCurrent() ? requestTimezone({ latitude: coords.latitude, longitude: coords.longitude }) : "";
  } catch {
    return "";
  }
}

/** Share the editor's pending address request with Publish, including an immediate first click. */
export function createEventTimezoneLookup() {
  const addresses = new Map<string, Promise<string>>();
  function lookupAddress({ key, query }: { key: string; query: string }): Promise<string> {
    if (!key) return Promise.resolve("");
    const existing = addresses.get(key);
    if (existing) return existing;
    const request = requestTimezone({ query }).then(timezone => {
      if (!timezone) addresses.delete(key);
      return timezone;
    });
    addresses.set(key, request);
    return request;
  }

  async function resolveForSave(
    fields: Record<string, any>,
    allowDevice: CreationLocationPermission,
    isCurrent: () => boolean,
  ): Promise<EventTimezoneResolution | null> {
    const location = eventTimezoneLocation(fields);
    const saved = validEventTimeZone(fields.timezone);
    const source = fields.timezoneSource;
    if (!isCurrent()) return null;
    const matchesAddress = fields.timezoneLocation == null || fields.timezoneLocation === location.key;
    const savedZone = saved && matchesAddress
      ? { timezone: saved, timezoneSource: source, timezoneLocation: location.key }
      : null;
    // A saved draft may have used the creation location while its address was unconfirmed.
    const recheckDraftAddress = source === "creation-location" && allowDevice === true && Boolean(location.key);
    if (savedZone && (allowDevice === false || (source && !recheckDraftAddress))) return savedZone;
    const addressZone = await lookupAddress(location);
    if (!isCurrent()) return null;
    if (addressZone) return { timezone: addressZone, timezoneSource: "location", timezoneLocation: location.key };
    if (savedZone) return savedZone;
    const deviceZone = await timezoneAtCreation(allowDevice, isCurrent);
    if (!deviceZone || !isCurrent()) return null;
    return { timezone: deviceZone, timezoneSource: "creation-location", timezoneLocation: location.key };
  }
  return { lookupAddress, resolveForSave };
}
