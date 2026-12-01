import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

const __dirname = dirname(fileURLToPath(import.meta.url));
const manifest = readFileSync(
  join(__dirname, "app", "src", "main", "AndroidManifest.xml"),
  "utf8",
);
const colors = readFileSync(
  join(__dirname, "app", "src", "main", "res", "values", "colors.xml"),
  "utf8",
);
const styles = readFileSync(
  join(__dirname, "app", "src", "main", "res", "values", "styles.xml"),
  "utf8",
);
const stylesV27 = readFileSync(
  join(__dirname, "app", "src", "main", "res", "values-v27", "styles.xml"),
  "utf8",
);
const readme = readFileSync(join(__dirname, "README.md"), "utf8");
const buildGradle = readFileSync(join(__dirname, "app", "build.gradle"), "utf8");
const strings = readFileSync(
  join(__dirname, "app", "src", "main", "res", "values", "strings.xml"),
  "utf8",
);

test("the Android minimum SDK meets Play automatic protection requirements", () => {
  const minimum = buildGradle.match(/^\s*minSdk\s+(\d+)\s*$/m);
  assert.ok(minimum && Number(minimum[1]) >= 24, "Play automatic protection requires API 24 or higher");
});

test("location access does not require background access or location hardware", () => {
  for (const feature of ["location", "location.gps", "location.network"]) {
    assert.ok(manifest.includes(`android:name="android.hardware.${feature}" android:required="false"`),
      "Play must not filter devices without location hardware just because location permission is declared");
  }
  assert.doesNotMatch(manifest, /ACCESS_BACKGROUND_LOCATION|FOREGROUND_SERVICE_LOCATION|READ_MEDIA_|READ_EXTERNAL_STORAGE|MANAGE_EXTERNAL_STORAGE/);
  assert.match(manifest, /ACCESS_COARSE_LOCATION/);
  assert.match(manifest, /ACCESS_FINE_LOCATION/);
});

test("android TWA sets white top status bar and purple bottom navigation bar", () => {
  assert.match(buildGradle, /com\.google\.androidbrowserhelper:androidbrowserhelper:2\.7\.3/);
  assert.match(manifest, /com\.google\.androidbrowserhelper\.trusted\.LauncherActivity/);
  assert.match(manifest, /android:name="asset_statements"/);
  assert.match(strings, /delegate_permission\/common\.handle_all_urls/);
  assert.match(colors, /name="envitefy_status_bar">#FFFFFF</);
  assert.match(colors, /name="envitefy_navigation_bar">#8D7BE9</);
  assert.match(manifest, /android\.support\.customtabs\.trusted\.STATUS_BAR_COLOR/);
  assert.match(manifest, /android\.support\.customtabs\.trusted\.NAVIGATION_BAR_COLOR/);
  assert.match(styles, /android:windowLightStatusBar">true</);
  assert.match(stylesV27, /android:windowLightNavigationBar">false</);
  assert.doesNotMatch(styles, /android:windowLightNavigationBar/);
});

test("android README documents the pure web PWA navigation-bar limitation", () => {
  assert.match(readme, /system navigation bar is outside normal PWA\s+CSS/);
  assert.match(readme, /cannot reliably set the bottom multitasking\/home\/back bar/);
});

test("the launcher can enable its declared site-settings activity", () => {
  const component = "com.google.androidbrowserhelper.trusted.ManageDataLauncherActivity";
  assert.ok(manifest.includes(`android:manageSpaceActivity="${component}"`));
  const activity = manifest.match(
    /<activity\s+android:name="com\.google\.androidbrowserhelper\.trusted\.ManageDataLauncherActivity"[\s\S]*?<\/activity>/,
  )?.[0];
  assert.ok(activity, "Android Browser Helper enables this activity on every launch on API 25+");
  assert.match(activity, /android:exported="false"/);
  assert.match(activity, /android\.support\.customtabs\.trusted\.MANAGE_SPACE_URL/);
  assert.match(activity, /android:value="@string\/launch_url"/);
});
