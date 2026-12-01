"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type Dispatch, type SetStateAction } from "react";
import { eventTimezoneLocation, validEventTimeZone } from "@/lib/event-location-timezone";
import { createEventTimezoneLookup, type CreationLocationPermission } from "@/lib/event-location-timezone-client";

export function useEventLocationTimezone({
  data,
  setData,
  enabled = true,
  saved,
}: {
  data: Record<string, any>;
  setData: Dispatch<SetStateAction<any>>;
  enabled?: boolean;
  saved?: Record<string, any>;
}) {
  const location = eventTimezoneLocation(data);
  const lookup = useMemo(createEventTimezoneLookup, []);
  const active = useRef(false);
  const latestKey = useRef(location.key);
  latestKey.current = location.key;
  useEffect(() => {
    active.current = enabled;
    return () => { active.current = false; };
  }, [enabled]);
  const update = useRef(setData);
  update.current = setData;
  const [status, setStatus] = useState<"finding" | "resolved" | "unconfirmed">("unconfirmed");
  const source = data.timezoneSource;
  const hydrated = useRef(false);
  useEffect(() => {
    if (!enabled || !saved || hydrated.current) return;
    hydrated.current = true;
    const timezone = validEventTimeZone(saved.timezone);
    if (!timezone) return;
    update.current((previous: Record<string, any>) => {
      const key = eventTimezoneLocation(previous).key;
      if (previous.timezoneSource || (saved.timezoneLocation != null && saved.timezoneLocation !== key)) return previous;
      return { ...previous, timezone, timezoneSource: saved.timezoneSource, timezoneLocation: saved.timezoneLocation ?? key };
    });
  }, [enabled, saved]);
  useEffect(() => {
    if (!enabled) return;
    if (data.timezoneLocation != null && data.timezoneLocation !== location.key) {
      update.current((previous: Record<string, any>) => previous.timezoneLocation != null && previous.timezoneLocation !== eventTimezoneLocation(previous).key
        ? { ...previous, timezone: "", timezoneSource: undefined, timezoneLocation: undefined } : previous);
      setStatus("unconfirmed");
      return;
    }
    if (validEventTimeZone(data.timezone) && data.timezoneLocation == null) {
      // Older records can have a zone without an address binding.
      update.current((previous: Record<string, any>) => previous.timezoneLocation == null && eventTimezoneLocation(previous).key === location.key
        ? { ...previous, timezoneLocation: location.key } : previous);
    }
    if (source && data.timezoneLocation === location.key && validEventTimeZone(data.timezone)) {
      setStatus("resolved");
      return;
    }
    if (!location.key) return;
    let cancelled = false;
    setStatus("finding");
    const timer = window.setTimeout(async () => {
      const timezone = await lookup.lookupAddress({ key: location.key, query: location.query });
      if (cancelled) return;
      setStatus(timezone ? "resolved" : "unconfirmed");
      if (timezone) update.current((previous: Record<string, any>) => {
        if (eventTimezoneLocation(previous).key !== location.key || previous.timezoneSource === "manual") return previous;
        return { ...previous, timezone, timezoneSource: "location", timezoneLocation: location.key };
      });
    }, 600);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [lookup, location.key, location.query, enabled, source, data.timezoneLocation, data.timezone]);

  const resolveForSave = useCallback(async (fields: Record<string, any>, allowDevice: CreationLocationPermission) => {
    const key = eventTimezoneLocation(fields).key;
    const result = await lookup.resolveForSave(fields, allowDevice, () => active.current && latestKey.current === key);
    if (result) update.current((previous: Record<string, any>) => {
      if (eventTimezoneLocation(previous).key !== key ||
        (previous.timezone === result.timezone && previous.timezoneSource === result.timezoneSource && previous.timezoneLocation === result.timezoneLocation)) return previous;
      return { ...previous, ...result };
    });
    return result;
  }, [lookup]);
  return { status, resolveForSave };
}
