const assert = require("node:assert/strict");
const test = require("node:test");
const React = require("react");
const { renderToStaticMarkup } = require("react-dom/server");
const loadTs = require("../../../scripts/lib/event-messages-test-loader.cjs");

function editorHarness({ published = false, fields = {}, resolveForSave } = {}) {
  const refs = [];
  const states = [];
  const effects = [];
  let refIndex = 0;
  let stateIndex = 0;
  let effectIndex = 0;
  let authenticated = false;
  let title = "Guest's event";
  let failure = "";
  let publisher;
  let builds = 0;
  let savedContent;
  const requests = [];
  const publications = [];
  const destinations = [];
  const registerPublisher = (publish) => { publisher = publish; return () => { if (publisher === publish) publisher = null; }; };
  const historyClient = { read: () => null };
  const hooks = {
    useRef(value) { const index = refIndex++; refs[index] ||= { current: value }; return refs[index]; },
    useState(value) { const index = stateIndex++; if (!(index in states)) states[index] = typeof value === "function" ? value() : value; return [states[index], (next) => { states[index] = typeof next === "function" ? next(states[index]) : next; }]; },
    useEffect(effect, dependencies) { const index = effectIndex++; const previous = effects[index]; if (!previous || dependencies.some((value, entry) => value !== previous[entry])) { effects[index] = dependencies; effect(); } },
  };
  const template = () => ({
    authenticated, initial: {}, category: "birthdays", published,
    ...(published ? { eventId: "published-event" } : {}),
    record() {}, registerPublisher,
    requestSave: async () => { requests.push("save"); },
    requestPublish: async (mode) => { requests.push(mode); },
    persist: async (payload, status, options) => { publications.push({ payload, status, options }); return "published-event"; },
  });
  const { useEventPageEditor } = loadTs("src/components/events/useEventPageEditor.ts", {
    react: hooks,
    "next/navigation": { useRouter: () => ({ push: (href) => destinations.push(href) }), useSearchParams: () => new URLSearchParams() },
    "next-auth/react": { getSession: async () => ({ user: { id: "host" } }) },
    "@/components/templates/TemplateEditorContext": { useTemplateEditor: template },
    "@/components/UnsavedProgressProvider": { useEventProgress: ({ snapshot }) => ({
      dirty: savedContent !== JSON.stringify(snapshot),
      markSaved(content) { savedContent = JSON.stringify(content); },
      allowNavigation: (run) => run(), requestLeave() {},
    }) },
    "@/lib/event-page-composition": { normalizeEventPageComposition: () => undefined },
    "@/lib/create/editor-handoff": { creationNativePayload: (payload) => payload },
    "@/lib/template-draft-handoff": { saveTemplateDraftToAccount: () => { throw new Error("Native publishing must not use the generic draft builder."); } },
  });
  function render(ready = true) {
    refIndex = stateIndex = effectIndex = 0;
    // biome-ignore lint/correctness/useHookAtTopLevel: This harness injects synchronous hook state for a native lifecycle test.
    return useEventPageEditor({ snapshot: { data: { title, ...fields } }, category: "Birthdays", ready, historyClient, resolveForSave,
      buildPayload: async () => { builds++; if (failure) throw new Error(failure); return { title, data: { title, nativeValidation: true } }; },
    });
  }
  return { render, requests, publications, destinations, builds: () => builds, publish: () => publisher(), resumeDraft: () => publisher(false), registered: () => Boolean(publisher),
    authenticate(nextTitle) { authenticated = true; if (nextTitle) title = nextTitle; },
    fail(message) { failure = message; },
  };
}

test("guest publish choices preserve native publishing until authentication and use the latest native builder", async (t) => {
  const previousWindow = globalThis.window;
  globalThis.window = { dispatchEvent() {} };
  t.after(() => { if (previousWindow === undefined) delete globalThis.window; else globalThis.window = previousWindow; });
  const fixture = editorHarness();
  const guest = fixture.render();
  await guest.publishWithAccount("login");
  assert.deepEqual(fixture.requests, ["login"]);
  assert.equal(fixture.builds(), 0, "native builders can upload media and must never run before authentication");
  assert.deepEqual(fixture.publications, []);
  fixture.authenticate("Latest retained wording");
  fixture.render();
  await fixture.publish();
  assert.equal(fixture.builds(), 1);
  assert.equal(fixture.publications.length, 1);
  assert.equal(fixture.publications[0].status, "published");
  assert.equal(fixture.publications[0].payload.title, "Latest retained wording");
  assert.equal(fixture.publications[0].payload.data.nativeValidation, true);
  assert.equal(fixture.publications[0].options.snapshot.data.title, "Latest retained wording");
  assert.equal(fixture.destinations.length, 1);
});

test("native validation failure after authentication retains editing and performs no publication", async () => {
  const fixture = editorHarness();
  const guest = fixture.render();
  await guest.saveChanges();
  assert.deepEqual(fixture.requests, ["signup"]);
  fixture.authenticate();
  fixture.fail("Choose a valid end time before publishing.");
  fixture.render();
  await assert.rejects(fixture.publish(), /Choose a valid end time/);
  assert.deepEqual(fixture.publications, []);
  assert.deepEqual(fixture.destinations, []);
  const retained = fixture.render();
  assert.match(retained.error, /Choose a valid end time/);
});

test("first native template publication waits for location and saves the resolved local time in the snapshot and payload", async t => {
  const previousWindow = globalThis.window;
  globalThis.window = { dispatchEvent() {} };
  t.after(() => { if (previousWindow === undefined) delete globalThis.window; else globalThis.window = previousWindow; });
  const fields = { date: "2026-12-25", time: "05:30", endTime: "13:00", venue: "Living Faith" };
  let resolveLookup;
  const lookup = new Promise(resolve => { resolveLookup = resolve; });
  const fixture = editorHarness({ fields, resolveForSave: (captured, allowDevice) => {
    assert.equal(captured.venue, fields.venue);
    assert.equal(allowDevice, true);
    return lookup;
  } });
  fixture.authenticate();
  fixture.render();
  const saving = fixture.publish();
  assert.equal(fixture.builds(), 0, "media preparation and persistence wait for the lookup");
  resolveLookup({ timezone: "Africa/Lagos", timezoneSource: "creation-location", timezoneLocation: "" });
  await saving;
  const [{ payload, options }] = fixture.publications;
  assert.equal(payload.data.timezoneSource, "creation-location");
  assert.equal(payload.data.startISO, "2026-12-25T04:30:00.000Z");
  assert.equal(payload.data.endISO, "2026-12-25T12:00:00.000Z");
  assert.equal(options.snapshot.data.time, fields.time);
  assert.equal(options.snapshot.data.timezone, "Africa/Lagos");
});

test("published native edits cannot borrow the editor's location and unresolved times never reach the writer", async () => {
  const fields = { date: "2026-12-25", time: "05:30" };
  const fixture = editorHarness({ published: true, fields, resolveForSave: async (_captured, allowDevice) => {
    assert.equal(allowDevice, false);
    return null;
  } });
  fixture.authenticate();
  await assert.rejects(fixture.render().saveChanges(), /city or full address/);
  assert.equal(fixture.builds(), 0);
  assert.equal(fixture.publications.length, 0);
});

test("draft saves retain their draft-only authentication intent", async () => {
  const fixture = editorHarness();
  await fixture.render().saveDraft();
  assert.deepEqual(fixture.requests, ["save"]);
  assert.equal(fixture.builds(), 0);
});

test("a first native draft can capture permitted location after sign-in and keep its creation zone after travel", async t => {
  const previousWindow = globalThis.window;
  globalThis.window = { dispatchEvent() {}, history: { replaceState() {} }, location: { pathname: "/birthdays/templates/editor" } };
  t.after(() => { if (previousWindow === undefined) delete globalThis.window; else globalThis.window = previousWindow; });
  const fields = { date: "2026-12-25", time: "05:30", venue: "Living Faith" };
  for (const permittedZone of ["Africa/Lagos", ""]) {
    const draft = editorHarness({ fields, resolveForSave: async (_captured, allowDevice) => {
      assert.equal(allowDevice, "if-granted");
      return permittedZone ? { timezone: permittedZone, timezoneSource: "creation-location", timezoneLocation: "" } : null;
    } });
    await draft.render().saveDraft();
    assert.deepEqual(draft.requests, ["save"]);
    draft.authenticate();
    draft.render();
    await draft.resumeDraft();
    assert.equal(draft.builds(), 0, "draft saving skips the publication builder");
    const [saved] = draft.publications;
    assert.equal(saved.status, "draft");
    assert.equal(saved.payload.data.timezone, permittedZone);
    assert.equal(saved.payload.data.startISO, permittedZone ? "2026-12-25T04:30:00.000Z" : null);
    if (permittedZone) {
      const { createEventTimezoneLookup } = loadTs("src/lib/event-location-timezone-client.ts");
      const lookup = createEventTimezoneLookup();
      const reopened = editorHarness({ fields: saved.options.snapshot.data, resolveForSave: (data, allowDevice) => lookup.resolveForSave(data, allowDevice, () => true) });
      reopened.authenticate();
      await reopened.render().saveChanges();
      assert.equal(reopened.publications[0].payload.data.startISO, saved.payload.data.startISO);
      assert.equal(reopened.publications[0].payload.data.timezoneSource, "creation-location");
    }
  }
});

test("published saves stay in the mounted editor and clear only the saved changes", async (t) => {
  const previousWindow = globalThis.window;
  globalThis.window = { dispatchEvent() {} };
  t.after(() => { if (previousWindow === undefined) delete globalThis.window; else globalThis.window = previousWindow; });
  const fixture = editorHarness({ published: true });
  fixture.authenticate("First saved title");
  await fixture.render().saveChanges();
  assert.deepEqual(fixture.destinations, [], "Save never routes away from a published editor");
  assert.equal(fixture.render().dirty, false);
  fixture.authenticate("Another edit");
  assert.equal(fixture.render().dirty, true);
  await fixture.render().saveChanges();
  assert.equal(fixture.render().dirty, false);
  assert.equal(fixture.publications.length, 2);
  assert.equal(fixture.publications[1].payload.title, "Another edit");
  assert.deepEqual(fixture.destinations, []);
});

test("authentication return waits for the native editor's own readiness before registering publication", () => {
  const fixture = editorHarness();
  fixture.authenticate();
  const opening = fixture.render(false);
  assert.equal(opening.ready, false);
  assert.equal(fixture.registered(), false, "the provider must retain its pending intent while the native editor hydrates");
  fixture.render(true);
  assert.equal(fixture.registered(), true);
  assert.deepEqual(fixture.publications, []);
});

test("the shared action area retains signed-in controls and keeps the same guest controls and account-gated handlers", () => {
  const { EventEditorActions } = loadTs("src/components/events/EventEditorWorkspace.tsx", {
    "lucide-react": new Proxy({}, { get: () => () => null }),
  });
  const editor = { ready: true, busy: false, dirty: true, published: false, authenticated: true,
    saveDraft: async () => {}, saveChanges: async () => {}, publishWithAccount: async () => {}, cancel() {} };
  const signedIn = renderToStaticMarkup(React.createElement(EventEditorActions, { editor }));
  assert.match(signedIn, />Save draft</);
  assert.match(signedIn, />Publish</);
  assert.doesNotMatch(signedIn, /Create an account|Sign in &amp; publish/);
  const guest = renderToStaticMarkup(React.createElement(EventEditorActions, { editor: { ...editor, authenticated: false } }));
  assert.match(guest, />Save draft</);
  assert.match(guest, />Publish</);
  assert.doesNotMatch(guest, /Create an account|Sign in &amp; publish|Save and continue/);
  const clean = renderToStaticMarkup(React.createElement(EventEditorActions, { editor: { ...editor, published: true, dirty: false } }));
  assert.doesNotMatch(clean, /Save changes<\/button>/);
  const changed = renderToStaticMarkup(React.createElement(EventEditorActions, { editor: { ...editor, published: true } }));
  assert.match(changed, /<button[^>]*>Save changes<\/button>/);
  assert.doesNotMatch(changed, /<button[^>]*disabled=""[^>]*>Save changes<\/button>/);
});
