const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const { chromium } = require("playwright");
const compiled = require("next/dist/compiled/webpack/webpack");
compiled.init();

test("signup and login stay reachable on short screens and failed sign-in attempts can be retried", { timeout: 120000 }, async () => {
  const output = path.resolve(".qa/auth-modal-browser");
  fs.mkdirSync(output, { recursive: true });
  const mocks = path.join(output, "mocks.tsx");
  fs.writeFileSync(mocks, `
    export function useSidebar() { return { setIsCollapsed() {} }; }
    export default function Link({ children, ...props }) { return <a {...props}>{children}</a>; }
  `);
  await new Promise((resolve, reject) => {
    const compiler = compiled.webpack({
      mode: "development", target: "web", devtool: false,
      entry: path.resolve("scripts/fixtures/auth-modal.tsx"),
      output: { path: output, filename: "fixture.js" },
      plugins: [new compiled.webpack.DefinePlugin({ "process.env": JSON.stringify({ NODE_ENV: "development" }) })],
      resolve: {
        extensions: [".tsx", ".ts", ".js"],
        alias: { "@/app/sidebar-context": mocks, "next/link": mocks, "@": path.resolve("src") },
      },
      module: { rules: [{ test: /\.[jt]sx?$/, exclude: /node_modules/, use: path.resolve("scripts/lib/create-guest-ts-loader.cjs") }, { test: /\.css$/, use: path.resolve("scripts/lib/event-editor-css-loader.cjs") }] },
    });
    compiler.run((error, stats) => compiler.close(() => error || stats?.hasErrors()
      ? reject(error || new Error(stats.toString({ all: false, errors: true }))) : resolve()));
  });
  const source = fs.readFileSync("src/app/globals.css", "utf8").replace(
    '@import "tailwindcss";',
    '@import "tailwindcss" source(none); @source "../components/auth"; @source "../components/branding/EnvitefyWordmark.tsx"; @source "../components/ui/button.tsx";',
  );
  const css = (await require("postcss")([require("@tailwindcss/postcss")()]).process(source, { from: path.resolve("src/app/globals.css") })).css;
  const script = fs.readFileSync(path.join(output, "fixture.js"));
  const browser = await chromium.launch({ headless: true, executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE });
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 568 }, reducedMotion: "reduce" });
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.route("**/*", route => {
      const url = new URL(route.request().url());
      if (url.pathname === "/fixture.js") return route.fulfill({ contentType: "text/javascript; charset=utf-8", body: script });
      if (url.hostname === "auth-modal.test" && url.pathname === "/") return route.fulfill({
        contentType: "text/html",
        body: `<html><head><meta name="viewport" content="width=device-width,initial-scale=1"><style>${css}</style></head><body><main id="root"></main><script src="/fixture.js"></script></body></html>`,
      });
      return route.abort();
    });
    await page.goto("http://auth-modal.test/");
    for (const viewport of [{ width: 390, height: 568 }, { width: 667, height: 375 }, { width: 320, height: 480 }, { width: 1280, height: 900 }]) {
      await page.setViewportSize(viewport);
      for (const publishing of [false, true]) for (const mode of ["signup", "login"]) {
        const openLabel = `Open ${publishing ? "publish " : ""}${mode}`;
        const submitLabel = publishing
          ? mode === "signup" ? "Create an account & publish" : "Sign in & publish"
          : mode === "signup" ? "Create account" : "Sign in";
        const dialogLabel = publishing ? submitLabel : mode === "signup" ? "Create an account" : "Log in";
        await page.getByRole("button", { name: openLabel, exact: true }).click();
        const dialog = page.getByRole("dialog", { name: dialogLabel, exact: true });
        const close = dialog.getByRole("button", { name: "Close", exact: true });
        const bounds = await close.boundingBox();
        assert.ok(bounds.y >= 0 && bounds.y + bounds.height <= viewport.height,
          `${mode} Close must fit ${viewport.width}x${viewport.height}: ${JSON.stringify(bounds)}`);
        assert.ok(bounds.height >= 44, "Close retains its touch target");
        const submit = dialog.getByRole("button", { name: submitLabel, exact: true });
        await submit.scrollIntoViewIfNeeded();
        const actions = await submit.boundingBox();
        assert.ok(actions.y >= -1 && actions.y + actions.height <= viewport.height + 1,
          `${mode} form action must fit ${viewport.width}x${viewport.height} after scrolling: ${JSON.stringify(actions)}`);
        assert.equal(await submit.evaluate(element => element.scrollWidth <= element.clientWidth + 1), true,
          `${submitLabel} fits the existing button at ${viewport.width}px`);
        if (publishing) {
          const switchLabel = mode === "signup" ? "Sign in & publish" : "Create an account & publish";
          await dialog.getByRole("button", { name: switchLabel, exact: true }).click();
          const switched = page.getByRole("dialog", { name: switchLabel, exact: true });
          await switched.getByRole("button", { name: switchLabel, exact: true }).waitFor();
          assert.equal(await switched.getByRole("button", { name: "Continue with Google & publish", exact: true }).count(), 1,
            "switching account mode preserves the explicit publish action");
        }
        await page.keyboard.press("Escape");
        assert.equal(await page.getByRole("dialog").count(), 0, "Escape closes the dialog after scrolling");
        await page.getByRole("button", { name: openLabel, exact: true }).click();
        const reopenedClose = page.getByRole("dialog").getByRole("button", { name: "Close", exact: true });
        await reopenedClose.click();
        assert.equal(await page.getByRole("dialog").count(), 0, "The visible Close action works");
      }
    }
    await page.setViewportSize({ width: 390, height: 568 });
    await page.getByRole("button", { name: "Open signup", exact: true }).click();
    await page.screenshot({ path: path.join(output, "signup-390x568.png") });
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: "Open publish signup", exact: true }).click();
    await page.screenshot({ path: path.join(output, "publish-signup-390x568.png") });
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: "Open login", exact: true }).click();
    const login = page.getByRole("dialog", { name: "Log in" });
    await login.getByPlaceholder("Email").fill("host@example.test");
    const password = login.getByPlaceholder("Password", { exact: true });
    await password.fill("local fixture password");
    const signIn = login.getByRole("button", { name: "Sign in", exact: true });
    const origin = "http://auth-modal.test";
    let response = "offline";
    await page.route("**/api/auth/**", route => {
      const url = new URL(route.request().url());
      if (url.pathname.endsWith("/providers")) return route.fulfill({ json: { credentials: { id: "credentials", type: "credentials" } } });
      if (url.pathname.endsWith("/csrf")) return route.fulfill({ json: { csrfToken: "fixture-token" } });
      if (url.pathname.endsWith("/session")) return route.fulfill({ json: { user: { email: "host@example.test" } } });
      assert.equal(url.pathname, "/api/auth/callback/credentials");
      if (response === "offline") return route.abort("failed");
      if (response === "success") return route.fulfill({ json: { url: origin + "/" } });
      return route.fulfill({ status: 401, json: { url: origin + "/api/auth/error?error=" + response } });
    });
    for (const [outcome, message] of [
      ["offline", "Sign-in is temporarily unavailable. Please try again."],
      ["CredentialsSignin", "Invalid email or password"],
      ["SignInUnavailable", "Sign-in is temporarily unavailable. Please try again."],
    ]) {
      response = outcome;
      await signIn.click();
      await login.getByRole("alert").filter({ hasText: message }).waitFor({ timeout: 3000 });
      assert.equal(await password.inputValue(), "local fixture password");
      assert.equal(await signIn.isEnabled(), true);
    }
    response = "success";
    await Promise.all([page.waitForNavigation(), signIn.click()]);
    await page.getByRole("button", { name: "Open login", exact: true }).waitFor();
    await login.waitFor({ state: "hidden" });
    await page.getByRole("button", { name: "Open signup", exact: true }).click();
    const signup = page.getByRole("dialog", { name: "Create an account", exact: true });
    await signup.getByPlaceholder("First name").fill("Local");
    await signup.getByPlaceholder("Last name").fill("Host");
    await signup.getByPlaceholder("Email", { exact: true }).fill("host@example.test");
    await signup.getByPlaceholder("Password", { exact: true }).fill("local fixture password");
    await signup.getByPlaceholder("Confirm password", { exact: true }).fill("local fixture password");
    await signup.getByRole("checkbox").check();
    await page.route("**/api/auth/legal-acceptance", route => route.fulfill({ json: { ok: true } }));
    await page.route("**/api/auth/signup-source", route => route.fulfill({ json: { ok: true } }));
    let created = false;
    await page.route("**/api/auth/signup", route => created ? route.fulfill({ json: { ok: true } }) : route.abort("failed"));
    const create = signup.getByRole("button", { name: "Create account", exact: true });
    await create.click();
    await signup.getByRole("status").filter({ hasText: "Couldn’t confirm signup." }).waitFor();
    created = true;
    response = "offline";
    await create.click();
    await signup.getByRole("status").filter({ hasText: "Your account was created. Sign in to continue." }).waitFor();
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});
