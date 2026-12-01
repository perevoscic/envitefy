import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import test from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import sharp from "sharp";

const nativeRequire = createRequire(import.meta.url);
const sharedLoad = nativeRequire("../../scripts/lib/event-messages-test-loader.cjs");
function loader(mocks = {}) {
  const cache = new Map();
  const stubs = { "lucide-react": new Proxy({}, { get: () => () => null }), ...mocks };
  return relative => sharedLoad(relative, stubs, cache);
}

const load = loader();
const custom = load("src/lib/event-custom-design.ts");

test("current memo editors and guests discard legacy instructional locations without changing source notes", () => {
  const routine = "Binders are taken home and returned to school daily.";
  const memo = { ...custom.emptyCustomEventDetails(), title: "Weekly Memo", venue: routine, location: routine, description: routine, scanSchedule: { kind: "school-memo", items: [] } };
  const details = custom.normalizeCustomEventDetails(memo);
  assert.equal(details.venue, "");
  assert.equal(details.location, "");
  assert.equal(details.description, routine);
  assert.equal(memo.location, routine, "normalizing a saved record never mutates it");
  const printed = custom.normalizeCustomEventDetails({ ...memo, venue: "Oak Academy", location: "123 Main St, Chicago" });
  assert.equal(printed.venue, "Oak Academy");
  assert.equal(printed.location, "123 Main St, Chicago");
});
const profiles = load("src/lib/category-custom-design-profiles.ts");
const design = {
  version: 1,
  name: "Garden gathering",
  description: "Sage leaves and warm paper",
  layout: "split",
  font: "editorial",
  colors: { page: "#f3f5ee", surface: "#ffffff", ink: "#20332c", accent: "#345641" },
};
const example = (category = "general") => ({
  version: 1,
  category,
  design,
  artwork: "/templates/signup/photographic/clubs-and-groups/gardening-group.webp",
  details: {
    ...custom.emptyCustomEventDetails(),
    title: "Family garden day",
    date: "2026-10-10",
    time: "14:00",
    timezone: "America/Chicago",
    venue: "Our garden",
    description: "Bring a picnic. No peanuts.",
    sections: [{ title: "Schedule", body: "2:00 PM: Meet in the garden." }],
    registryLinks: [{ label: "Registry", url: "https://example.test/gifts" }],
  },
});

test("every custom category saves six accent recipes without rewriting its palette, fonts or artwork", () => {
  for (const category of Object.keys(custom.CUSTOM_EVENT_CATEGORIES)) {
    for (let accentCombination = 0; accentCombination < 6; accentCombination++) {
      const original = example(category);
      const page = custom.normalizeCustomEventPage(JSON.parse(JSON.stringify({ ...original,
        design: { ...original.design, accentCombination },
      })));
      assert.equal(page.design.accentCombination, accentCombination);
      assert.deepEqual(page.design.colors, original.design.colors);
      assert.equal(page.design.font, original.design.font);
      assert.equal(page.artwork, original.artwork);
      assert.equal(custom.customEventPageData(page).customEventPage.design.accentCombination, accentCombination);
    }
  }
  for (const accentCombination of [-1, 6, "1", 1.5, null])
    assert.equal(custom.normalizeEventCustomDesign({ ...design, accentCombination }).accentCombination, undefined);
});

test("General Events and custom page editors use the signed-in category access path", () => {
  const { isEnabledTemplateEditorPath } = load("src/lib/template-categories.ts");
  for (const route of ["/event/general", "/event/general/customize", "/event/design/customize"]) {
    assert.equal(isEnabledTemplateEditorPath(route), true, route);
  }
  assert.equal(isEnabledTemplateEditorPath("/event/new"), false);
  assert.equal(isEnabledTemplateEditorPath("/event/unknown/customize"), false);
});

test("custom designs hand off once in memory, retain their category, and expire without a save", (t) => {
  const page = example("weddings"),
    now = Date.now();
  t.mock.method(Date, "now", () => now);
  const token = custom.stageCustomEventPage(page);
  page.details.title = "Later mutation";
  assert.equal(custom.takeCustomEventPage(token, "general"), null);
  assert.equal(custom.takeCustomEventPage(token, "weddings").details.title, "Family garden day");
  assert.equal(custom.takeCustomEventPage(token, "weddings"), null);
  const expired = custom.stageCustomEventPage(example());
  Date.now.mock.mockImplementation(() => now + 11 * 60 * 1000);
  assert.equal(custom.takeCustomEventPage(expired, "general"), null);
});

test("every category preserves the design and canonical event-local times through serialization", () => {
  const { resolveEditHref } = load("src/utils/event-edit-route.ts");
  for (const category of Object.keys(custom.CUSTOM_EVENT_CATEGORIES)) {
    const page = custom.normalizeCustomEventPage(JSON.parse(JSON.stringify(example(category))));
    assert.ok(page, category);
    const data = custom.customEventPageData(page);
    assert.equal(data.startAt, "2026-10-10T19:00:00.000Z");
    assert.equal(data.endAt, null);
    assert.equal(data.category, custom.CUSTOM_EVENT_CATEGORIES[category]);
    assert.equal(
      resolveEditHref("event-1", data, data.title),
      "/event/design/customize?edit=event-1",
    );
    assert.equal(
      resolveEditHref("event-1", { createdVia: data.createdVia }, data.title),
      "/event/design/customize?edit=event-1",
      "light dashboard rows reopen the right editor",
    );
  }
  const blank = custom.customEventPageData({
    ...example(),
    details: custom.emptyCustomEventDetails(),
  });
  assert.equal(blank.start, null);
  assert.equal(blank.end, null);
  assert.equal(blank.location, "");
  const unresolved = example();
  unresolved.details.timezone = "";
  const draft = custom.customEventPageData(unresolved);
  assert.equal(draft.timezone, "");
  assert.equal(draft.tz, "");
  assert.equal(draft.startISO, null);
});

test("custom templates retain removable guest actions through save and guest rendering", () => {
  const Empty = () => null;
  const renderLoad = loader({
    "next/link": ({ children, ...props }) => React.createElement("a", props, children),
    "@/components/GuestRsvpModal": Empty,
    "@/components/branding/EnvitefyEventBranding": Empty,
    "@/components/CalendarAction": ({ children, ...props }) => React.createElement("button", { "aria-label": "Add to calendar" }, "Add to calendar"),
    "@/components/templates/TemplateEditorContext": { useTemplateEditor: () => null },
  });
  const Content = renderLoad("src/components/events/custom/CustomEventPageContent.tsx").default;
  for (const category of Object.keys(custom.CUSTOM_EVENT_CATEGORIES)) {
    const input = example(category);
    input.details.guestActions = { calendar: true, directions: false, share: false, ignored: false };
    const data = custom.customEventPageData(input);
    const saved = custom.normalizeCustomEventPage(JSON.parse(JSON.stringify(data.customEventPage)));
    assert.deepEqual(saved.details.guestActions, { calendar: true, directions: false, share: false });
    assert.equal(saved.details.venue, "Our garden");
    const html = renderToStaticMarkup(React.createElement(Content, { page: saved, eventId: "test-event" }));
    assert.match(html, /Add to calendar/);
    assert.doesNotMatch(html, /Get directions|Share event|Remove Add|Restore Directions/);
    const editor = renderToStaticMarkup(React.createElement(Content, { page: saved, showGuestActions: true, onGuestActionsChange() {} }));
    assert.match(editor, /Remove Add to calendar/);
    assert.match(editor, /Restore Directions/);
    assert.match(editor, /Restore Share/);
  }
});

test("design boundaries reject executable content, unsupported media, impossible dates, and invalid zones", () => {
  for (const patch of [
    { artwork: "javascript:alert(1)" },
    { artwork: "data:image/svg+xml;base64,YQ==" },
    { category: "unknown" },
    { design: { ...design, font: "url(evil)" } },
    { design: { ...design, colors: { ...design.colors, page: "url(evil)" } } },
    { details: { ...example().details, date: "2026-02-30" } },
    { details: { ...example().details, timezone: "Invalid/Zone" } },
    {
      details: {
        ...example().details,
        registryLinks: [{ label: "Gift", url: "javascript:alert(1)" }],
      },
    },
  ]) {
    assert.equal(custom.normalizeCustomEventPage({ ...example(), ...patch }), null);
  }
  const { colorContrast } = load("src/lib/color-contrast.ts");
  const fixed = custom.normalizeEventCustomDesign({
    ...design,
    colors: { page: "#111111", surface: "#222222", ink: "#111111", accent: "#ffffff" },
  });
  assert.ok(colorContrast(fixed.colors.ink, fixed.colors.page) >= 4.5);
  assert.ok(colorContrast(fixed.colors.accent, "#ffffff") >= 4.5);
});

test("font pairings survive event serialization and reach both guest text roles", () => {
  const { GALLERY_FONT_PAIRS, LIBRARY_FONT_PAIRS } = load("src/lib/font-library.ts");
  const Empty = () => null;
  const renderLoad = loader({
    "next/link": ({ children, ...props }) => React.createElement("a", props, children),
    "@/components/GuestRsvpModal": Empty,
    "@/components/event-templates/EventGuestActions": Empty,
    "@/components/branding/EnvitefyEventBranding": Empty,
  });
  const Content = renderLoad("src/components/events/custom/CustomEventPageContent.tsx").default;
  for (const pair of [...GALLERY_FONT_PAIRS, ...LIBRARY_FONT_PAIRS]) {
    const input = example();
    input.design.font = pair.id;
    const restored = custom.normalizeCustomEventPage(JSON.parse(JSON.stringify(input)));
    assert.equal(restored.design.font, pair.id);
    const markup = renderToStaticMarkup(React.createElement(Content, { page: restored }));
    assert.ok(markup.includes("--event-body-font:"), pair.id);
    assert.ok(markup.includes(pair.heading.split(",")[0].replace(/["']/g, "")), pair.id);
    assert.ok(markup.includes(pair.body.split(",")[0].replace(/["']/g, "")), pair.id);
  }
});

test("shared gallery callout is available in every supported category without a chat link", () => {
  const Empty = () => null;
  let status = "authenticated";
  const renderLoad = loader({
    "next/navigation": { useSearchParams: () => new URLSearchParams(), useRouter: () => ({}) },
    "next/dynamic": () => Empty,
    "next-auth/react": { useSession: () => ({ status }) },
  });
  const Launcher = renderLoad("src/components/events/EventCustomThemeLauncher.tsx").default;
  const Callout = renderLoad("src/components/events/CreateWithEnvitefyCallout.tsx").default;
  for (status of ["authenticated", "unauthenticated", "loading"]) {
    const entries = [
      ...Object.keys(custom.CUSTOM_EVENT_CATEGORIES).map((category) =>
        React.createElement(Launcher, { category }),
      ),
      React.createElement(Callout, { category: "signup-forms", onClick: () => {} }),
    ];
    for (const entry of entries) {
      const markup = renderToStaticMarkup(entry);
      assert.match(markup, /Create with Envitefy/);
      assert.doesNotMatch(markup, /\/chat/);
      assert.equal(/<button[^>]*disabled=""/.test(markup), status !== "authenticated");
      assert.equal(markup.includes("Sign in to generate"), status === "unauthenticated");
      const profile = profiles.getCategoryCustomDesignProfile(entry.props.category);
      assert.ok(markup.includes(profile.headline));
      assert.ok(markup.includes(profile.tokens.accent));
      assert.doesNotMatch(markup, /Have something unique in mind/);
    }
  }
});

test("every creation category has distinct copy, icons and accessible gallery colors", () => {
  const { colorContrast } = load("src/lib/color-contrast.ts");
  const categories = [...Object.keys(custom.CUSTOM_EVENT_CATEGORIES), "signup-forms"];
  const entries = categories.map(profiles.getCategoryCustomDesignProfile);
  for (const key of ["headline", "description", "placeholder", "icon", "guidance"]) {
    assert.equal(new Set(entries.map((profile) => profile[key])).size, categories.length, key);
  }
  for (const category of categories) {
    const { tokens, placeholder, headline } = profiles.getCategoryCustomDesignProfile(category);
    for (const background of [tokens.background, tokens.soft, "#ffffff"]) {
      for (const foreground of [tokens.ink, tokens.muted, tokens.accent]) {
        assert.ok(colorContrast(foreground, background) >= 4.5, `${category}: ${foreground} on ${background}`);
      }
    }
    assert.ok(colorContrast(tokens.hover, "#ffffff") >= 4.5, category);
    const guidance = profiles.categoryCustomDesignGuidance(category);
    assert.ok(guidance.includes(`CATEGORY DESIGN DEFAULTS (${category})`));
    assert.ok(!guidance.includes(placeholder));
    assert.ok(!guidance.includes(headline));
    assert.match(guidance, /reference image take priority/);
    assert.match(guidance, /preserve the current design/);
  }
});

test("section order survives normalization, proofreading, removal, new sections and guest rendering", () => {
  const page = example();
  page.details.sections.push({ title: "What to bring", body: "A picnic blanket." });
  page.details.sectionOrder = ["section:1", "registry", "overview", "section:0"];
  const restored = custom.normalizeCustomEventPage(JSON.parse(JSON.stringify(page)));
  assert.deepEqual(custom.customEventSectionOrder(restored.details), page.details.sectionOrder);
  assert.deepEqual(custom.applyCustomEventWording(restored.details, custom.customEventWording(restored.details)).sectionOrder, page.details.sectionOrder);
  const removed = custom.removeCustomEventSection(restored.details, 0);
  assert.equal(removed.sections[0].title, "What to bring");
  assert.deepEqual(removed.sectionOrder, ["section:0", "registry", "overview"]);
  removed.sections.push({ title: "Getting here", body: "Use the main entrance." });
  assert.deepEqual(custom.customEventSectionOrder(removed), ["section:0", "registry", "overview", "section:1"]);
  for (const sectionOrder of [["section:99"], ["overview", "overview"], [0], "overview"])
    assert.equal(custom.normalizeCustomEventDetails({ ...page.details, sectionOrder }), null);
  assert.equal(custom.normalizeCustomEventDetails({ ...page.details, sectionOrder: ["overview", "section:0", "section:1", "registry"] }).sectionOrder, undefined, "Default ordering preserves legacy serialization");
  const legacyDetails = example().details;
  const undone = custom.removeCustomEventSection({ ...legacyDetails, sections: [...legacyDetails.sections, { title: "Extra section", body: "" }] }, 1);
  assert.equal(JSON.stringify(undone), JSON.stringify(legacyDetails), "Adding and removing a section restores clean legacy content");
  const Empty = () => null;
  const Page = loader({
    "next/link": ({ children, ...props }) => React.createElement("a", props, children),
    "@/components/GuestRsvpModal": Empty,
    "@/components/event-templates/EventGuestActions": Empty,
    "@/components/branding/EnvitefyEventBranding": Empty,
  })("src/components/events/custom/CustomEventPageContent.tsx").default;
  const markup = renderToStaticMarkup(React.createElement(Page, { page: restored }));
  assert.deepEqual([...markup.matchAll(/data-event-section="([^"]+)"/g)].map((match) => match[1]), page.details.sectionOrder);
});

test("the shared guest renderer keeps every layout, facts, artwork, and safe links", () => {
  const Empty = () => null;
  const renderLoad = loader({
    "next/link": ({ children, ...props }) => React.createElement("a", props, children),
    "@/components/GuestRsvpModal": Empty,
    "@/components/event-templates/EventGuestActions": Empty,
    "@/components/branding/EnvitefyEventBranding": Empty,
  });
  const Page = renderLoad("src/components/events/custom/CustomEventPageContent.tsx").default;
  for (const layout of custom.EVENT_DESIGN_LAYOUTS) {
    const page = { ...example(), design: { ...design, layout } };
    assert.equal(custom.normalizeCustomEventPage(page).design.layout, layout);
    const markup = renderToStaticMarkup(React.createElement(Page, { page }));
    assert.match(markup, new RegExp(`data-layout="${layout}"`));
    assert.ok(markup.includes(page.artwork));
    assert.match(markup, /Family garden day|No peanuts/);
    assert.match(markup, /2:00 PM/);
    assert.doesNotMatch(markup, /Host dashboard|Edit event page/);
  }
});

test("custom guests see ordered photos and safe resource links while hidden and legacy sections retain their content", () => {
  const Empty = () => null;
  const Page = loader({
    "next/link": ({ children, ...props }) => React.createElement("a", props, children),
    "@/components/GuestRsvpModal": Empty,
    "@/components/event-templates/EventGuestActions": Empty,
    "@/components/branding/EnvitefyEventBranding": Empty,
  })("src/components/events/custom/CustomEventPageContent.tsx").default;
  const input = example();
  input.details.sections = [
    { title: "Event photos", body: "Two memories.", kind: "photos", photos: [
      { url: "/api/blob/event-media/first.webp", caption: "Arrival <script>untrusted</script>" },
      { url: "//outside.test/unsafe.webp", caption: "Unsafe image" },
      { url: "https://example.com/second.webp", caption: "Friends & family" },
    ] },
    { title: "Useful resources", body: "Plan your visit.", kind: "links", links: [
      { label: "Venue & directions", url: "https://example.com/venue" },
      { label: "<em>Program</em>", url: "http://example.com/program" },
      { label: "Finish this draft later", url: "" },
      { label: "Unsafe link", url: "data:text/html,example" },
    ] },
    { title: "Original information", body: "Keep the original body." },
    { title: "Hidden gallery", body: "Hidden information.", kind: "photos", photos: [
      { url: "/api/blob/event-media/hidden.webp", caption: "Hidden photo" },
    ] },
  ];
  input.details.sectionLayout = { version: 1, order: ["section:1", "section:0", "section:2", "section:3", "overview", "registry"], hidden: ["section:3"], added: [] };
  const before = structuredClone(input);
  const restored = custom.normalizeCustomEventPage(JSON.parse(JSON.stringify(input)));
  assert.deepEqual(restored.details.sections[2], input.details.sections[2], "legacy heading/body has no new media fields");
  assert.equal(restored.details.sections[3].photos[0].caption, "Hidden photo", "hidden gallery data is retained");
  for (const layout of custom.EVENT_DESIGN_LAYOUTS) {
    // The guest component also filters unsafe fields if it receives an unnormalized object.
    for (const source of [input, restored]) {
      const html = renderToStaticMarkup(React.createElement(Page, { page: { ...source, design: { ...source.design, layout } } }));
      const photos = [...html.matchAll(/<figure\b[^>]*>[\s\S]*?<\/figure>/g)].map(([figure]) => figure);
      assert.equal(photos.length, 2, layout);
      assert.match(photos[0], /src="\/api\/blob\/event-media\/first.webp"/);
      assert.match(photos[0], /<figcaption>Arrival &lt;script&gt;untrusted&lt;\/script&gt;<\/figcaption>/);
      assert.match(photos[1], /src="https:\/\/example.com\/second.webp"/);
      assert.match(photos[1], /<figcaption>Friends &amp; family<\/figcaption>/);
      assert.match(html, /<a href="https:\/\/example.com\/venue" target="_blank" rel="noopener noreferrer">Venue &amp; directions<\/a>/);
      assert.match(html, /<a href="http:\/\/example.com\/program" target="_blank" rel="noopener noreferrer">&lt;em&gt;Program&lt;\/em&gt;<\/a>/);
      assert.ok(html.indexOf("Useful resources") < html.indexOf("Event photos"), layout);
      assert.ok(html.indexOf("Event photos") < html.indexOf("Original information"), layout);
      assert.match(html, /<h2>Original information<\/h2><p>Keep the original body\.<\/p>/);
      assert.doesNotMatch(html, /Hidden gallery|Hidden information|hidden\.webp|Hidden photo|Finish this draft later|Unsafe image|Unsafe link|outside\.test|data:text\/html|<script>|<em>/);
    }
  }
  assert.deepEqual(input, before, "guest rendering leaves pending content and retained sections untouched");
});

const generationLoad = loader({
  "@/lib/studio/openai": {
    generateInvitationImageWithOpenAi: async () => {
      throw new Error("Unexpected real image generation");
    },
  },
});
const generation = generationLoad("src/lib/event-theme-generation.ts");
test("automatic proofreading preserves logistics and rejects changed facts without generating artwork", async () => {
  const details = {
    ...example().details,
    title: "amc movie night",
    description: "join us at 2:00 PM. Email host@example.test for 4 seats.",
  };
  const before = structuredClone(details);
  const wording = custom.customEventWording(details);
  wording[0] = "AMC Movie Night";
  wording[1] = "Join us at 2:00 PM. Email host@example.test for 4 seats.";
  const polished = custom.applyCustomEventWording(details, wording);
  assert.equal(polished.title, "AMC Movie Night");
  for (const field of [
    "date",
    "time",
    "timezone",
    "venue",
    "location",
    "host",
    "rsvpEmail",
    "rsvpPhone",
    "registryLinks",
  ]) {
    assert.deepEqual(polished[field], before[field]);
  }
  for (const altered of [
    wording.slice(1),
    [wording[0], wording[1].replace("4 seats", "5 seats"), ...wording.slice(2)],
    [wording[0], wording[1].replace("PM", "AM"), ...wording.slice(2)],
    [
      wording[0],
      wording[1].replace("host@example.test", "other@example.test"),
      ...wording.slice(2),
    ],
  ])
    assert.throws(() => custom.applyCustomEventWording(details, altered));
  generation.eventThemeGenerationDeps.client = () => ({
    chat: {
      completions: {
        create: async () => ({
          choices: [{ finish_reason: "stop", message: { content: JSON.stringify({ wording }) } }],
        }),
      },
    },
  });
  generation.eventThemeGenerationDeps.render = async () => {
    throw new Error("Proofreading must not regenerate artwork");
  };
  const result = await generation.prepareEventThemeWording(
    {
      category: "general",
      mode: "wording",
      prompt: "Prepare current wording.",
      currentDesign: design,
      currentDetails: details,
      referenceImageMode: "use",
    },
    new AbortController().signal,
  );
  assert.deepEqual(result.details, polished);
  assert.deepEqual(details, before);
});
test("generation validates category, reference mode, and bounded requests before provider work", () => {
  const valid = { category: "general", prompt: "A garden gathering" };
  for (const patch of [
    { category: "unknown" },
    { prompt: "" },
    { prompt: "x".repeat(12001) },
    { referenceImage: "http://localhost/private" },
    { referenceImageMode: "invalid" },
    { informationImages: "invalid" },
    { informationImages: ["https://example.com/document.jpg"] },
    { informationImages: Array(6).fill("data:image/jpeg;base64,YQ==") },
    { currentDesign: design },
    { currentDetails: {} },
  ]) {
    assert.throws(
      () => generation.parseEventThemeRequest({ ...valid, ...patch }),
      generation.EventThemeRequestError,
    );
  }
  assert.equal(generation.parseEventThemeRequest(valid).category, "general");
  assert.deepEqual(generation.parseEventThemeRequest({ ...valid, informationImages: ["data:image/jpeg;base64,YQ=="] }).informationImages, ["data:image/jpeg;base64,YQ=="]);
});

test("information uploads accept five images and reject a sixth", () => {
  const images = Array(5).fill("data:image/jpeg;base64,YQ==");
  assert.equal(generation.parseEventThemeRequest({ category: "general", prompt: "Read event details", informationImages: images }).informationImages.length, 5);
  assert.throws(() => generation.parseEventThemeRequest({ category: "general", prompt: "Read event details", informationImages: [...images, images[0]] }), generation.EventThemeRequestError);
});

test("optional Weather settings survive saves and proofreading while old pages stay unchanged", async (t) => {
  const oldPage = example();
  assert.equal(custom.normalizeCustomEventPage(oldPage).details.weather, undefined);
  const page = { ...oldPage, details: { ...oldPage.details, weather: { enabled: true, units: "c" } } };
  assert.deepEqual(custom.normalizeCustomEventPage(page).details.weather, page.details.weather);
  assert.deepEqual(custom.applyCustomEventWording(page.details, custom.customEventWording(page.details)).weather, page.details.weather);
  const previousWindow = globalThis.window;
  globalThis.window = { dispatchEvent() {} };
  t.after(() => { if (previousWindow === undefined) delete globalThis.window; else globalThis.window = previousWindow; });
  const { saveCustomEventPage } = loader({ "@/utils/media-upload-client": { persistImageMediaValue: async ({ value }) => value } })("src/lib/event-custom-save.ts");
  const result = await saveCustomEventPage({ page, eventId: "weather-page", clientDraftId: "weather-draft", status: "draft", existing: { ...custom.customEventPageData(oldPage), status: "published" }, historyFetch: async (_url, options) => Response.json({ id: "weather-page", data: JSON.parse(options.body).data }) });
  assert.equal(result.data.customEventPage.details.weather, undefined, "The live page keeps its prior weather settings");
  assert.deepEqual(result.data.customEventPageDraft.details.weather, page.details.weather);
  for (const weather of [{ enabled: "yes", units: "f" }, { enabled: true, units: "kelvin" }]) assert.equal(custom.normalizeCustomEventPage({ ...page, details: { ...page.details, weather } }), null);
});

test("information upload extracts event fields without generating artwork", async () => {
  const source = await sharp({ create: { width: 12, height: 8, channels: 3, background: "white" } }).png().toBuffer();
  const details = { ...example().details, endTime: "16:30", sections: [{ title: "Schedule", body: "Approximately 4:30 PM — Return departure" }] };
  let request;
  generation.eventThemeGenerationDeps.client = () => ({ chat: { completions: { create: async (input) => {
    request = input;
    return { choices: [{ finish_reason: "stop", message: { content: JSON.stringify({ design, details, artworkPrompt: "Unused" }) } }] };
  } } } });
  generation.eventThemeGenerationDeps.render = async () => { throw new Error("Information upload must not generate artwork"); };
  const input = generation.parseEventThemeRequest({ mode: "information", category: "general", prompt: "Read the event information", informationImages: [`data:image/png;base64,${source.toString("base64")}`] });
  const page = await generation.generateEventTheme(input, new AbortController().signal);
  assert.deepEqual(page.details, details);
  assert.deepEqual(page.design, design, "the source-derived design survives the information handoff");
  assert.match(request.messages[0].content, /SOURCE-INSPIRED EVENT PAGE/);
  assert.match(request.messages[0].content, /Never copy or return the source HTML/);
  assert.ok(request.messages[1].content.some((part) => part.type === "text" && part.text.includes("bounded design evidence")));
  assert.ok(custom.normalizeCustomEventInformation(page));
  assert.equal(page.artwork, undefined);
  assert.equal(custom.normalizeCustomEventPage(page), null, "Extraction cannot open as a finished page with unrelated stock artwork");
  await assert.rejects(generation.generateEventTheme({ ...input, informationImages: [] }, new AbortController().signal), /Choose an event information image/);
});

test("information imports prepare a provider screenshot with locations while retaining their source", async () => {
  const source = await sharp({ create: { width: 100, height: 100, channels: 3, background: "white" } }).png().toBuffer();
  const details = { ...example().details, location: "23937 Panama City Beach Parkway", sections: [{ title: "Parking", body: "Keep reserved spaces clear." }] };
  const descriptor = { sectionIndex: 0, imageIndex: 0, crop: { left: 0, top: 0, right: 1, bottom: 1 }, markers: [{ label: "Parking", kind: "parking", note: "Keep reserved spaces clear." }] };
  const map = { version: 1, sourceImage: "data:image/webp;base64,YQ==", mapImage: "data:image/webp;base64,Yg==", status: "ready",
    view: { latitude: 30.27481, longitude: -85.99046, zoom: 16, width: 960, height: 640 },
    markers: [{ ...descriptor.markers[0], point: { x: 0.55, y: 0.44 }, confirmed: false }] };
  let preparations = 0;
  const reader = loader({ "./event-arrival-map-server": { prepareArrivalMap: async (value, images, address, signal) => {
    preparations++;
    assert.deepEqual(value, descriptor);
    assert.match(images[0], /^data:image\/png;base64,/);
    assert.equal(address, details.location);
    assert.equal(signal.aborted, false);
    return map;
  } } })("src/lib/event-theme-generation.ts");
  reader.eventThemeGenerationDeps.client = () => ({ chat: { completions: { create: async () => ({ choices: [{ finish_reason: "stop", message: {
    content: JSON.stringify({ design, details, artworkPrompt: "Unused", mapSources: [descriptor] }),
  } }] }) } } });
  const input = reader.parseEventThemeRequest({ mode: "information", category: "general", prompt: "Read the event information", informationImages: [`data:image/png;base64,${source.toString("base64")}`] });
  const page = await reader.generateEventTheme(input, new AbortController().signal);
  assert.equal(preparations, 1);
  assert.deepEqual(page.details.sections[0].map, map);
  assert.equal(page.details.sections[0].body, details.sections[0].body);
  assert.ok(custom.normalizeCustomEventInformation(page));
});

test("every event category turns uploaded information into a themed page without losing facts or sections", async () => {
  const image = await sharp({ create: { width: 12, height: 8, channels: 3, background: "green" } }).webp().toBuffer();
  const details = { ...example().details, sections: [
    { title: "Arrival", body: "Arrive at 1:45 PM. Use the north entrance." },
    { title: "Food restrictions", body: "No peanuts. Bring one water bottle per guest." },
  ] };
  let planning = false;
  let renderCount = 0;
  let requested;
  generation.eventThemeGenerationDeps.client = () => ({ chat: { completions: { create: async (request) => {
    requested = request;
    return { choices: [{ finish_reason: "stop", message: { content: JSON.stringify({
      design,
      details: planning ? { ...details, title: "Unwanted replacement", sections: [] } : details,
      artworkPrompt: "Garden gathering with layered botanical artwork",
    }) } }] };
  } } } });
  generation.eventThemeGenerationDeps.render = async (_prompt, references) => {
    assert.ok(_prompt.includes(JSON.stringify(details.title)), "Renderer receives the extracted event subject");
    assert.ok(_prompt.includes("No peanuts"), "Renderer receives the extracted sections");
    assert.ok(_prompt.includes("source event subject takes priority"), "All categories prioritize event facts over model artwork drift");
    assert.equal(planning, true, "Reading event information must not generate artwork");
    assert.equal(references, undefined, "Information sheets must not become the artwork");
    renderCount++;
    return { ok: true, imageDataUrl: `data:image/webp;base64,${image.toString("base64")}` };
  };
  for (const category of Object.keys(custom.CUSTOM_EVENT_CATEGORIES)) {
    planning = false;
    const extracted = await generation.generateEventTheme(generation.parseEventThemeRequest({
      mode: "information", category, prompt: "Read every event detail and instruction",
      informationImages: [`data:image/webp;base64,${image.toString("base64")}`],
    }), new AbortController().signal);
    planning = true;
    const generated = await generation.generateEventTheme(generation.parseEventThemeRequest({
      mode: "design", category, prompt: "Create the complete event page and matching theme automatically",
      currentDesign: extracted.design, currentDetails: extracted.details,
    }), new AbortController().signal);
    assert.equal(generated.category, category);
    assert.deepEqual(generated.details, details, `${category}: generated design must preserve all uploaded facts`);
    assert.match(generated.artwork, /^data:image\/webp;base64,/);
    assert.ok(custom.normalizeCustomEventPage(generated), category);
    assert.ok(requested.messages[0].content.includes(profiles.categoryCustomDesignGuidance(category)), category);
    const token = custom.stageCustomEventPage(generated);
    assert.deepEqual(custom.takeCustomEventPage(token, category).details, details, `${category}: editor handoff`);
  }
  assert.equal(renderCount, Object.keys(custom.CUSTOM_EVENT_CATEGORIES).length);
});

test("OpenAI design generation preserves category and supplied facts during visual refinement", async () => {
  let requested,
    artworkRequest,
    renderCount = 0;
  const webp = await sharp({ create: { width: 12, height: 8, channels: 3, background: "green" } })
    .webp()
    .toBuffer();
  generation.eventThemeGenerationDeps.client = () => ({
    chat: {
      completions: {
        create: async (input) => {
          requested = input;
          return {
            choices: [
              {
                finish_reason: "stop",
                message: {
                  content: JSON.stringify({
                    design,
                    details: {
                      ...example().details,
                      title: "Incorrect replacement",
                      date: "2029-01-01",
                    },
                    artworkPrompt: "Garden watercolor",
                  }),
                },
              },
            ],
          };
        },
      },
    },
  });
  generation.eventThemeGenerationDeps.render = async (prompt, references) => {
    artworkRequest = prompt;
    assert.equal(references, undefined, "Information documents must not become artwork references");
    renderCount++;
    return { ok: true, imageDataUrl: `data:image/webp;base64,${webp.toString("base64")}` };
  };
  for (const category of Object.keys(custom.CUSTOM_EVENT_CATEGORIES)) {
    const page = await generation.generateEventTheme(
      {
        category,
        prompt: "Change to a watercolor design",
        informationImages: [`data:image/webp;base64,${webp.toString("base64")}`],
        currentDesign: design,
        currentDetails: example().details,
        referenceImageMode: "inspire",
      },
      new AbortController().signal,
    );
    assert.equal(page.category, category);
    assert.deepEqual(page.details, example().details);
    assert.match(page.artwork, /^data:image\/webp/);
    const guidance = profiles.categoryCustomDesignGuidance(category);
    assert.ok(requested.messages[0].content.includes(guidance), category);
    assert.ok(artworkRequest.includes(guidance), category);
    assert.ok(artworkRequest.includes(JSON.stringify(design.colors)), "approved colors reach artwork");
    assert.ok(!JSON.stringify(requested).includes(profiles.getCategoryCustomDesignProfile(category).placeholder));
    const brief = JSON.parse(requested.messages[1].content[0].text);
    assert.equal(brief.request, "Change to a watercolor design");
    assert.deepEqual(brief.currentDesign, design, "category defaults do not overwrite the current design");
    assert.ok(requested.messages[1].content.some((part) => part.type === "image_url"));
    assert.ok(requested.messages[1].content.some((part) => part.type === "text" && part.text.includes("Event information document")));
  }
  assert.equal(renderCount, Object.keys(custom.CUSTOM_EVENT_CATEGORIES).length);
  assert.equal(requested.response_format.json_schema.strict, true);
  assert.match(
    requested.messages[0].content,
    /On a design refinement keep currentDetails exactly unchanged/,
  );
});

test("Use this image keeps its full dimensions and transparency and returns only verified WebP", async () => {
  const png = await sharp({
    create: { width: 16, height: 10, channels: 4, background: { r: 20, g: 60, b: 30, alpha: 0.5 } },
  })
    .png()
    .toBuffer();
  generation.eventThemeGenerationDeps.render = async () => {
    throw new Error("Reference reuse must not generate artwork");
  };
  const page = await generation.generateEventTheme(
    {
      category: "general",
      prompt: "Use this garden picture",
      currentDesign: null,
      referenceImage: `data:image/png;base64,${png.toString("base64")}`,
      referenceImageMode: "use",
    },
    new AbortController().signal,
  );
  const bytes = Buffer.from(page.artwork.split(",")[1], "base64");
  const meta = await sharp(bytes).metadata();
  assert.equal(meta.format, "webp");
  assert.equal(meta.width, 16);
  assert.equal(meta.height, 10);
  assert.equal(meta.hasAlpha, true);
  await sharp(bytes).raw().toBuffer();
});

test("saving is explicit, uploads verified artwork, and published-page drafts remain private", async (t) => {
  const calls = [],
    uploads = [];
  t.mock.method(globalThis, "fetch", async (url, init) => {
    const body = JSON.parse(init.body);
    calls.push({ url, body });
    return { ok: true, json: async () => ({ id: "event-1", data: body.data }) };
  });
  const previousWindow = globalThis.window;
  globalThis.window = { dispatchEvent() {} };
  t.after(() => {
    if (previousWindow === undefined) delete globalThis.window;
    else globalThis.window = previousWindow;
  });
  const { saveCustomEventPage } = loader({
    "@/utils/media-upload-client": {
      persistImageMediaValue: async (options) => {
        uploads.push(options);
        return "https://example.test/artwork.webp";
      },
    },
  })("src/lib/event-custom-save.ts");
  const first = await saveCustomEventPage({
    page: example(),
    status: "draft",
    clientDraftId: "draft-id",
  });
  assert.equal(calls[0].url, "/api/history");
  assert.equal(first.data.status, "draft");
  assert.equal(first.page.artwork, "https://example.test/artwork.webp");
  assert.equal(uploads[0].fileName, "event-page-artwork.webp");
  const published = await saveCustomEventPage({
    page: first.page,
    eventId: first.id,
    status: "published",
    clientDraftId: "draft-id",
    existing: first.data,
  });
  const changed = {
    ...published.page,
    details: { ...published.page.details, title: "Private new title" },
  };
  const draft = await saveCustomEventPage({
    page: changed,
    eventId: first.id,
    status: "draft",
    clientDraftId: "draft-id",
    existing: published.data,
  });
  assert.equal(draft.data.status, "published");
  assert.equal(draft.data.customEventPage.details.title, "Family garden day");
  assert.equal(draft.data.customEventPageDraft.details.title, "Private new title");
  const final = await saveCustomEventPage({
    page: draft.page,
    eventId: first.id,
    status: "published",
    clientDraftId: "draft-id",
    existing: draft.data,
  });
  assert.equal(final.data.customEventPage.details.title, "Private new title");
  assert.equal(final.data.customEventPageDraft, null);
  assert.ok(calls.slice(1).every((call) => call.url === "/api/history/event-1"));
  assert.match(readFileSync("src/lib/db.ts", "utf8"), /- 'customEventPageDraft'/);
});

test("save failures keep the editor state and incomplete publication never uploads", async (t) => {
  let uploads = 0;
  const { saveCustomEventPage } = loader({
    "@/utils/media-upload-client": {
      persistImageMediaValue: async () => {
        uploads++;
        return "https://example.test/art.webp";
      },
    },
  })("src/lib/event-custom-save.ts");
  await assert.rejects(
    saveCustomEventPage({
      page: { ...example(), details: custom.emptyCustomEventDetails() },
      status: "published",
      clientDraftId: "id",
    }),
    /Add an event title\. Add an event date\. Add a venue or location\./,
  );
  assert.equal(uploads, 0);
  t.mock.method(globalThis, "fetch", async () => ({
    ok: false,
    json: async () => ({ error: "Please retry" }),
  }));
  const page = example(),
    before = structuredClone(page);
  await assert.rejects(
    saveCustomEventPage({ page, status: "draft", clientDraftId: "id" }),
    /Please retry/,
  );
  assert.deepEqual(page, before);
});

test("custom field validation identifies dates, times, links and missing publication fields", () => {
  const { customEventFieldErrors } = loader({
    "@/utils/media-upload-client": {},
  })("src/lib/event-custom-save.ts");
  const page = example();
  assert.deepEqual(customEventFieldErrors(page, true), {});
  page.details.date = "2026-02-30";
  page.details.time = "25:00";
  page.details.registryLinks = [{ label: "Gifts", url: "javascript:alert(1)" }];
  const errors = customEventFieldErrors(page, true);
  assert.equal(errors.date, "Enter a valid date.");
  assert.equal(errors.time, "Enter a valid time.");
  assert.ok(errors["registry-0-url"]);
  const missing = { ...example(), details: custom.emptyCustomEventDetails() };
  assert.deepEqual(customEventFieldErrors(missing, false), {});
  assert.deepEqual(Object.keys(customEventFieldErrors(missing, true)), ["title", "date", "venue"]);
  const reversed = example();
  reversed.details.endTime = "13:00";
  assert.equal(customEventFieldErrors(reversed, true).endTime, "End time must be after the start.");
  reversed.details.timezone = "";
  assert.equal(customEventFieldErrors(reversed, true, { requireTimezone: false }).endTime, "End time must be after the start.");
  reversed.details.endTime = "15:00";
  assert.deepEqual(customEventFieldErrors(reversed, true, { requireTimezone: false }), {});
  assert.match(customEventFieldErrors(reversed, true).location, /city or full address/);
});

test("the generation endpoint requires auth, bounds media, throttles work, and never writes a draft", async (t) => {
  const previousKey = process.env.OPENAI_API_KEY;
  process.env.OPENAI_API_KEY = "test-only";
  t.after(() => {
    if (previousKey === undefined) delete process.env.OPENAI_API_KEY;
    else process.env.OPENAI_API_KEY = previousKey;
  });
  let userId = null,
    calls = 0;
  let session = null;
  const route = loader({
    "next/server": { NextResponse: { json: (body, options) => ({ body, ...options }) } },
    "next-auth": { getServerSession: async () => session },
    "@/lib/auth": { authOptions: {}, resolveSessionUserId: async () => userId },
    "@/lib/creation-access-server": { checkCreationAccess: async () => null },
    "@/lib/event-theme-generation": {
      ...generation,
      generateEventTheme: async (input) => {
        calls++;
        return example(input.category);
      },
    },
  })("src/app/api/event-themes/generate/route.ts");
  const request = (body = { category: "general", prompt: "Garden celebration" }, headers = {}) =>
    new Request("http://localhost/api/event-themes/generate", {
      method: "POST",
      headers: { "Content-Type": "application/json", ...headers },
      body: JSON.stringify(body),
    });
  assert.equal((await route.POST(request())).status, 401);
  session = { user: { email: "host@example.com" } };
  assert.equal((await route.POST(request())).status, 503);
  assert.equal(calls, 0);
  userId = "test-host";
  assert.equal((await route.POST(request({}, { "sec-fetch-site": "cross-site" }))).status, 403);
  assert.equal(
    (await route.POST(request({ category: "unsupported", prompt: "Garden" }))).status,
    400,
  );
  assert.equal(
    (await route.POST(request({ category: "general", prompt: "x".repeat(18_000_001) }))).status,
    413,
  );
  assert.equal(calls, 0);
  for (let i = 0; i < 6; i++) {
    const response = await route.POST(request());
    assert.equal(response.status, 200);
    assert.equal(response.headers["Cache-Control"], "no-store");
  }
  assert.equal((await route.POST(request())).status, 429);
  assert.equal(calls, 6);
  const source = readFileSync("src/app/api/event-themes/generate/route.ts", "utf8");
  assert.doesNotMatch(source, /insertEventHistory|writeTemplateDraft|\/api\/history/);
});


test("stored same-origin hero paths remain valid when saving or publishing again", async (t) => {
  const proxy = "/api/blob/event-media/test-event/display.webp";
  const page = {...example(), artwork: proxy};
  assert.ok(custom.normalizeCustomEventPage(page));
  for (const artwork of ["/api/blob/../../outside.webp", "/api/blob/", "//external.test/hero.webp"])
    assert.equal(custom.normalizeCustomEventPage({...page, artwork}), null);
  const writes = [];
  t.mock.method(globalThis, "fetch", async (_url, init) => {
    writes.push(JSON.parse(init.body));
    return {ok: true, json: async () => ({id: "saved-event"})};
  });
  const previousWindow = globalThis.window;
  globalThis.window = {dispatchEvent() {}};
  t.after(() => {if (previousWindow === undefined) delete globalThis.window; else globalThis.window = previousWindow;});
  const {saveCustomEventPage} = loader({"@/utils/media-upload-client": {persistImageMediaValue: async ({value}) => value}})("src/lib/event-custom-save.ts");
  for (const status of ["draft", "published"]) {
    const result = await saveCustomEventPage({page, status, eventId: "saved-event", clientDraftId: "local-id"});
    assert.equal(result.page.artwork, proxy);
    assert.deepEqual(result.page.details, page.details);
  }
  assert.equal(writes.length, 2);
});

test("save failures identify design and artwork validation without uploading", async () => {
  const {saveCustomEventPage} = loader({"@/utils/media-upload-client": {persistImageMediaValue: async () => {throw new Error("Must not upload");}}})("src/lib/event-custom-save.ts");
  for (const [patch, message] of [
    [{design: {...design, font: "unsupported"}}, /page design could not be read/],
    [{artwork: "data:image/jpeg;base64,YQ=="}, /hero image is not in a supported save format/],
  ]) await assert.rejects(saveCustomEventPage({page: {...example(), ...patch}, status: "draft", clientDraftId: "local-id"}), message);
});
