const assert = require("node:assert/strict");
const test = require("node:test");
const load = require("../../scripts/lib/event-messages-test-loader.cjs");
const { applyEventLocationTimezone, eventTimezoneLocation } = load("src/lib/event-location-timezone.ts");
const { buildTemplateDraftPayload } = load("src/lib/template-draft-payload.ts");

test("event calendar instants use the location zone while retaining local fields and media", () => {
  const payload = { title: "Meet", data: { allDay: false, heroImage: "/saved.webp", numberOfGuests: 12 } };
  const result = applyEventLocationTimezone(payload, { date: "2027-01-15", time: "08:00", endDate: "2027-01-17", endTime: "17:00", timezone: "America/New_York", timezoneSource: "location", timezoneLocation: "palmetto, fl" });
  assert.equal(result.data.startISO, "2027-01-15T13:00:00.000Z");
  assert.equal(result.data.endISO, "2027-01-17T22:00:00.000Z");
  assert.equal(result.data.timezone, "America/New_York");
  assert.equal(result.data.heroImage, "/saved.webp");
  assert.equal(result.data.numberOfGuests, 12);
  assert.equal(payload.data.startISO, undefined);
  const allDay = applyEventLocationTimezone({ data: { allDay: true, startISO: "2027-01-15", endISO: "2027-01-18" } }, { date: "2027-01-15", timezone: "America/New_York" });
  assert.equal(allDay.data.endISO, "2027-01-18");
  assert.throws(() => applyEventLocationTimezone(payload, { date: "2026-03-08", time: "02:30", timezone: "America/New_York" }), /does not exist/);
  assert.throws(() => applyEventLocationTimezone(payload, { timezone: "Invalid/Zone" }), /event city or full address/);
});

test("only event geography participates in timezone lookup", () => {
  assert.deepEqual(eventTimezoneLocation({ venue: "Chicago Classic", address: "One Haben Blvd., Palmetto, FL 34221", timezone: "America/Chicago" }), { venue: "Chicago Classic", query: "One Haben Blvd., Palmetto, FL 34221", key: "one haben blvd., palmetto, fl 34221" });
  assert.equal(eventTimezoneLocation({ venue: "Chicago Classic" }).query, "");
});

const { createEventTimezoneLookup } = load("src/lib/event-location-timezone-client.ts");
function mockGeolocation(t, getCurrentPosition) {
  const original = Object.getOwnPropertyDescriptor(navigator, "geolocation");
  Object.defineProperty(navigator, "geolocation", { configurable: true, value: { getCurrentPosition } });
  t.after(() => {
    if (original) Object.defineProperty(navigator, "geolocation", original);
    else delete navigator.geolocation;
  });
}

test("Publish waits for the editor's address lookup and uses the event clock before requesting device location", async t => {
  let finish;
  const fetchMock = t.mock.method(global, "fetch", () => new Promise(resolve => { finish = resolve; }));
  const phone = t.mock.fn();
  mockGeolocation(t, phone);
  const lookup = createEventTimezoneLookup();
  const fields = { location: "Lagos, Nigeria" };
  const background = lookup.lookupAddress(eventTimezoneLocation(fields));
  const publish = lookup.resolveForSave(fields, true, () => true);
  assert.equal(fetchMock.mock.callCount(), 1);
  finish(Response.json({ timezone: "Africa/Lagos" }));
  assert.equal(await background, "Africa/Lagos");
  assert.deepEqual(await publish, { timezone: "Africa/Lagos", timezoneSource: "location", timezoneLocation: "lagos, nigeria" });
  assert.equal(phone.mock.callCount(), 0);
});

test("published events retain legacy zones while their unchanged address is being verified", async t => {
  let finish;
  const fetchMock = t.mock.method(global, "fetch", () => new Promise(resolve => { finish = resolve; }));
  const lookup = createEventTimezoneLookup();
  const fields = { location: "Tampa, FL", timezone: "America/New_York" };
  const background = lookup.lookupAddress(eventTimezoneLocation(fields));
  const saved = await lookup.resolveForSave(fields, false, () => true);
  assert.equal(saved.timezone, "America/New_York");
  assert.equal(fetchMock.mock.callCount(), 1);
  finish(Response.json({ timezone: "America/New_York" }));
  await background;
});

test("device permission on first publication supplies only the zone for a venue-only event and survives reopening", async t => {
  const requests = [];
  t.mock.method(global, "fetch", async (_, init) => {
    requests.push(JSON.parse(init.body));
    return Response.json({ timezone: "Africa/Lagos" });
  });
  const phone = t.mock.fn(success => success({ coords: { latitude: 9.1, longitude: 7.4 } }));
  mockGeolocation(t, phone);
  const lookup = createEventTimezoneLookup();
  const fields = { venue: "Community hall", time: "05:30", date: "2026-12-25" };
  assert.equal(await lookup.resolveForSave(fields, false, () => true), null);
  assert.equal(phone.mock.callCount(), 0);
  const result = await lookup.resolveForSave(fields, true, () => true);
  assert.deepEqual(result, { timezone: "Africa/Lagos", timezoneSource: "creation-location", timezoneLocation: "" });
  assert.deepEqual(requests, [{ latitude: 9.1, longitude: 7.4 }]);
  assert.deepEqual(await createEventTimezoneLookup().resolveForSave({ ...fields, ...result }, false, () => true), result);
  assert.equal(phone.mock.callCount(), 1);
  const saved = applyEventLocationTimezone({ data: {} }, { ...fields, ...result });
  assert.equal(saved.data.startISO, "2026-12-25T04:30:00.000Z");
});

test("denying permission leaves the time unresolved and a corrected address replaces an old creation zone", async t => {
  const phone = t.mock.fn((_, deny) => deny());
  mockGeolocation(t, phone);
  t.mock.method(global, "fetch", async (_, init) => Response.json({
    timezone: JSON.parse(init.body).query === "Tokyo, Japan" ? "Asia/Tokyo" : null,
  }));
  const lookup = createEventTimezoneLookup();
  assert.equal(await lookup.resolveForSave({ location: "Community hall" }, true, () => true), null);
  assert.equal(phone.mock.callCount(), 1);
  const result = await lookup.resolveForSave({
    location: "Tokyo, Japan", timezone: "Africa/Lagos", timezoneSource: "creation-location", timezoneLocation: "",
  }, false, () => true);
  assert.deepEqual(result, { timezone: "Asia/Tokyo", timezoneSource: "location", timezoneLocation: "tokyo, japan" });
  const savedDraft = { location: "Tokyo, Japan", timezone: "Africa/Lagos", timezoneSource: "creation-location", timezoneLocation: "tokyo, japan" };
  assert.deepEqual(await lookup.resolveForSave(savedDraft, true, () => true), result);
  assert.equal(phone.mock.callCount(), 1);
});

test("a new timed draft can capture its creation zone before the host travels, without opening a permission prompt", async t => {
  const lookup = createEventTimezoneLookup();
  let permission = "prompt";
  const original = Object.getOwnPropertyDescriptor(navigator, "permissions");
  Object.defineProperty(navigator, "permissions", {
    configurable: true, value: { query: async () => ({ state: permission }) },
  });
  t.after(() => {
    if (original) Object.defineProperty(navigator, "permissions", original);
    else delete navigator.permissions;
  });
  const phone = t.mock.fn(success => success({ coords: { latitude: 35.68, longitude: 139.76 } }));
  mockGeolocation(t, phone);
  t.mock.method(global, "fetch", async () => Response.json({ timezone: "Asia/Tokyo" }));
  const fields = { venue: "Community hall", date: "2026-12-25", time: "05:30" };
  assert.equal(await lookup.resolveForSave(fields, "if-granted", () => true), null);
  assert.equal(phone.mock.callCount(), 0);
  permission = "granted";
  const draft = await lookup.resolveForSave(fields, "if-granted", () => true);
  assert.equal(draft.timezone, "Asia/Tokyo");
  assert.deepEqual(await createEventTimezoneLookup().resolveForSave({ ...fields, ...draft }, true, () => true), draft);
  assert.equal(phone.mock.callCount(), 1);
});

test("changing the event address while looking up the old one discards its response without requesting device permission", async t => {
  let finish;
  t.mock.method(global, "fetch", () => new Promise(resolve => { finish = resolve; }));
  const phone = t.mock.fn();
  mockGeolocation(t, phone);
  let current = true;
  const lookup = createEventTimezoneLookup();
  const publish = lookup.resolveForSave({ location: "Old venue" }, true, () => current);
  current = false;
  finish(Response.json({ timezone: null }));
  assert.equal(await publish, null);
  assert.equal(phone.mock.callCount(), 0);
});

test("new Event Page drafts never borrow the host's device time zone", () => {
  const snapshot = { data: { title: "Palmetto meet", date: "2027-01-15", time: "08:00", venue: "Convention center", address: "One Haben Blvd., Palmetto, FL 34221" } };
  const unresolved = buildTemplateDraftPayload(snapshot, "birthdays", "America/Chicago");
  assert.equal(unresolved.data.timezone, "");
  assert.equal(unresolved.data.startISO, null);
  const changedAddress = buildTemplateDraftPayload({ data: { ...snapshot.data, timezone: "", tz: "America/Chicago" } }, "birthdays", "America/Chicago");
  assert.equal(changedAddress.data.startISO, null);
  const resolved = buildTemplateDraftPayload({ data: { ...snapshot.data, timezone: "America/New_York" } }, "birthdays", "America/Chicago");
  assert.equal(resolved.data.startISO, "2027-01-15T13:00:00.000Z");
});

test("preview calendar actions use the same location clock and ignore stale prepared links", () => {
  const React = require("react");
  const { renderToStaticMarkup } = require("react-dom/server");
  const cache = new Map(), captured = [];
  const mocks = {
    "lucide-react": new Proxy({}, { get: (_, key) => key === "__esModule" ? true : () => null }),
    "@/components/templates/TemplateEditorContext": { useTemplateEditor: () => null },
    "@/components/CalendarAction": { __esModule: true, default: props => { captured.push(props.links); return React.createElement("button", null, "Calendar"); } },
  };
  const { EventEditorCalendarContext } = load("src/components/events/EventEditorCalendarContext.tsx", mocks, cache);
  const Actions = load("src/components/event-templates/EventGuestActions.tsx", mocks, cache).default;
  const render = fields => renderToStaticMarkup(React.createElement(EventEditorCalendarContext.Provider, { value: fields }, React.createElement(Actions, { start: "2027-01-15T14:00:00.000Z", calendarLinks: { appleInline: "stale", google: "stale", outlook: "stale" } })));
  render({ date: "2027-01-15", time: "08:00", timezone: "America/New_York" });
  assert.ok(captured[0].google.includes("20270115T130000Z"));
  captured.length = 0;
  render({ date: "2027-01-15", time: "08:00", timezone: "" });
  assert.equal(captured.length, 0, "an unresolved location cannot offer a device-time calendar link");
});

test("verified geography handles split-zone states and rejects ambiguous or mismatched towns", async t => {
  const original = process.env.MAPBOX_ACCESS_TOKEN;
  process.env.MAPBOX_ACCESS_TOKEN = "offline-test";
  t.after(() => original === undefined ? delete process.env.MAPBOX_ACCESS_TOKEN : process.env.MAPBOX_ACCESS_TOKEN = original);
  let features = [];
  t.mock.method(global, "fetch", async url => {
    const requestedTypes = url.searchParams.get("types").split(",");
    return Response.json({ features: features.filter(item => requestedTypes.includes(item.properties.feature_type)) });
  });
  const addressQueries = [];
  const { resolveEventLocationTimezone } = load("src/lib/event-location-timezone-server.ts", {
    "./livecard-address-server": { searchBuilderAddress: async input => { addressQueries.push(input.query); return { location: { resolution: "verified", timezone: "America/New_York" } }; } },
  });
  const city = (name, lng, lat) => ({ properties: { name, feature_type: "place", place_formatted: "Florida, United States", context: { region: { region_code: "FL" } } }, geometry: { coordinates: [lng, lat] } });
  features = [city("Palmetto", -82.5723, 27.5214)];
  assert.equal(await resolveEventLocationTimezone("Palmetto, FL"), "America/New_York");
  features = [city("Pensacola", -87.2169, 30.4213)];
  assert.equal(await resolveEventLocationTimezone("Pensacola, FL"), "America/Chicago");
  assert.equal(await resolveEventLocationTimezone("Palmetto, FL"), null, "a nearby town is not a match");
  features = [city("Palmetto", -82.5723, 27.5214), city("Palmetto", -82.57, 27.52)];
  assert.equal(await resolveEventLocationTimezone("Palmetto, FL"), null);
  features = [{ properties: { name: "Florida", feature_type: "region" }, geometry: { coordinates: [-82, 28] } }];
  assert.equal(await resolveEventLocationTimezone("Florida"), null, "never guess a zone from a state");
  const context = { place: { name: "Ikeja" }, region: { name: "Lagos" }, country: { name: "Nigeria", country_code: "NG" } };
  features = [{ properties: { name: "Ikeja", feature_type: "place", place_formatted: "Lagos, Nigeria", context }, geometry: { coordinates: [3.35, 6.6] } }];
  assert.equal(await resolveEventLocationTimezone("Ikeja, Lagos State, NG"), "Africa/Lagos");
  assert.equal(await resolveEventLocationTimezone("Lagos State, NG"), null, "a region cannot identify a city just because it appears in the returned hierarchy");
  features[0].properties.name = "Lagos";
  assert.equal(await resolveEventLocationTimezone("Lagos state"), null, "explicitly naming only the state cannot select its namesake city");
  assert.equal(await resolveEventLocationTimezone("Lagos, Lagos State, NG"), "Africa/Lagos");
  features = [{ properties: { name: "Maiduguri", feature_type: "place", place_formatted: "Borno, Nigeria" }, geometry: { coordinates: [13.15, 11.83] } }];
  assert.equal(await resolveEventLocationTimezone("Maiduguri"), "Africa/Lagos");
  features = [{ properties: { name: "Allen Avenue", feature_type: "street", place_formatted: "Ikeja, Lagos, Nigeria", context }, geometry: { coordinates: [3.35, 6.6] } }];
  assert.equal(await resolveEventLocationTimezone("Allen Avenue, Ikeja, Lagos State, NG"), "Africa/Lagos");
  assert.equal(await resolveEventLocationTimezone("Allen Avenue"), null, "never guess the city for a street without a street number");
  assert.equal(await resolveEventLocationTimezone("Allen Avenue, Abuja, NG"), null, "never substitute another city");
  assert.equal(await resolveEventLocationTimezone("One Haben Blvd., Palmetto, FL 34221"), "America/New_York");
  assert.equal(addressQueries[0], "1 Haben Blvd., Palmetto, FL 34221");
});

test("timezone endpoint authenticates address and coordinate requests and keeps coordinate lookups local", async () => {
  let authenticated = false, calls = 0;
  const { POST } = load("src/app/api/events/timezone/route.ts", {
    "@/lib/auth": { getAuthenticatedRequestUser: async () => ({ ok: authenticated, userId: "owner" }) },
    "@/lib/event-location-timezone-server": { resolveEventLocationTimezone: async () => { calls++; return "America/New_York"; } },
    "next/server": { NextResponse: { json: (body, init) => Response.json(body, init) } },
  });
  const request = body => new Request("http://localhost/api/events/timezone", { method: "POST", body: JSON.stringify(body) });
  const phone = { latitude: 6.5244, longitude: 3.3792 };
  assert.equal((await POST(request({ query: "Palmetto, FL" }))).status, 401);
  assert.equal((await POST(request(phone))).status, 401);
  assert.equal(calls, 0);
  authenticated = true;
  assert.equal((await POST(request({ query: "x".repeat(501) }))).status, 400);
  for (const coordinates of [{}, { latitude: 0 }, { latitude: "6", longitude: 3 }, { latitude: 91, longitude: 3 }, { latitude: 6, longitude: -181 }]) {
    assert.equal((await POST(request(coordinates))).status, 400);
  }
  assert.deepEqual(await (await POST(request(phone))).json(), { timezone: "Africa/Lagos" });
  assert.equal(calls, 0);
  assert.deepEqual(await (await POST(request({ ...phone, query: "Palmetto, FL" }))).json(), { timezone: "America/New_York" });
  assert.equal(calls, 1);
});
