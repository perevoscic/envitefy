import { NextResponse } from "next/server";
import { getAuthenticatedRequestUser } from "@/lib/auth";
import { resolveEventLocationTimezone } from "@/lib/event-location-timezone-server";
import { locationTimezone } from "@/lib/livecard-location-timezone";

export const runtime = "nodejs";

/** Address verification and geographic boundaries are shared with the location picker. */
export async function POST(request: Request) {
  const user = await getAuthenticatedRequestUser(request);
  if (!user.ok)
    return NextResponse.json({ error: "Sign in to find the event time zone." }, { status: 401 });
  const body = await request.json().catch(() => null);
  const query = typeof body?.query === "string" ? body.query.trim() : "";
  try {
    if (query && query.length <= 500) {
      return NextResponse.json({ timezone: await resolveEventLocationTimezone(query) });
    }
    const latitude = body?.latitude;
    const longitude = body?.longitude;
    if (
      !query &&
      Number.isFinite(latitude) && Math.abs(latitude) <= 90 &&
      Number.isFinite(longitude) && Math.abs(longitude) <= 180
    ) {
      return NextResponse.json({ timezone: locationTimezone(latitude, longitude) || null });
    }
    return NextResponse.json({ timezone: null }, { status: 400 });
  } catch {
    return NextResponse.json({ timezone: null }, { status: 503 });
  }
}
