// Local harness: renders the packaged bundle (.tmp/drop, produced by `pbiviz package`) in headless Chrome
// with categorical example data. Screenshots are labelled EXAMPLE DATA.
//   PUPPETEER=/path/to/node_modules/puppeteer-core  CHROME=/usr/bin/google-chrome  node test/run-harness.mjs [screenshotDir]
import { createRequire } from "module";
import path from "path";
import fs from "fs";
import { fileURLToPath } from "url";
const require = createRequire(import.meta.url);
const puppeteer = require(process.env.PUPPETEER || "puppeteer-core");
const here = path.dirname(fileURLToPath(import.meta.url));
const shotDir = process.argv[2] || path.join(here, "screenshots");
fs.mkdirSync(shotDir, { recursive: true });

const LABELS = ["In Progress", "Completed", "Testing", "On Hold", "Parking Lot"];
const VALUES = [42, 28, 9, 5, 3]; // total 87
const VP = { width: 440, height: 220 };

const browser = await puppeteer.launch({
  executablePath: process.env.CHROME || "/usr/bin/google-chrome",
  args: ["--no-sandbox", "--font-render-hinting=none"],
  headless: "new"
});
const page = await browser.newPage();
await page.setViewport({ width: 900, height: 500 });
const pageErrors = [];
page.on("pageerror", e => pageErrors.push(String(e)));
page.on("console", m => { if (m.type() === "error") pageErrors.push(m.text()); });
await page.goto("file://" + path.join(here, "harness.html"));
let fail = 0;
const ok = (c, msg) => { console.log((c ? "PASS " : "FAIL ") + msg); if (!c) fail++; };
const render = (spec, viewport, opts) => page.evaluate((s, v, o) => {
  const dv = s === "__NONE__" ? null : window.makeDV(s);
  return window.render(dv, v, o || {});
}, spec === null || spec === undefined ? "__NONE__" : spec, viewport || VP, opts || {});
const inspect = () => page.evaluate(() => window.inspect());
const shot = async (name) => {
  const el = await page.$("#host");
  await el.screenshot({ path: path.join(shotDir, name) });
  console.log("  screenshot " + path.join(shotDir, name));
};

// 1. Default example data
let r = await render({ labels: LABELS, values: VALUES });
ok(!r.blank && r.hasSvg, "default: visual is not blank");
ok(r.slices === 5, "default: 5 slices (got " + r.slices + ")");
ok(r.texts.includes("87") && r.texts.includes("Requests"), "default: center total 87 and label Requests (" + r.texts.join(" | ") + ")");
ok(r.legendRows === 5, "default: 5 legend rows");
ok(r.families.every(f => f === "Calibri"), "default font family Calibri: " + r.families.join(", "));
ok(r.minFont >= 10, "all text >= 10px (min " + r.minFont + ")");
ok(!r.nan && r.errors.length === 0, "no NaN in svg, no errors: " + JSON.stringify(r.errors));
ok(r.tag === "EXAMPLE DATA", "EXAMPLE DATA tag present");
ok(r.fills[0] === "#009A44" && r.fills[1] === "#006341", "named status colours: " + r.fills.join(", "));
await shot("01_default.png");

// 2. Empty / missing fields — must not go blank
r = await render(null);
ok(!r.blank && r.texts.some(t => /Add Request Status/i.test(t)), "no dataView: prompt, not blank (" + r.texts.join(" | ") + ")");
await shot("02_empty_fields.png");

r = await render({ noCategorical: true });
ok(!r.blank && r.texts.length > 0, "no categorical: message, not blank");

r = await render({ labels: LABELS, values: [0, 0, 0, 0, 0] });
ok(!r.blank && r.texts.some(t => /No requests/i.test(t)), "all zeros: 'No requests to display'");
await shot("03_all_zero.png");

r = await render({ labels: ["In Progress", null, "Testing"], values: [10, null, "x"] });
ok(r.legendRows === 1 && r.texts.includes("10") && r.slices >= 1, "null/non-numeric values skipped; remaining slice renders (slices=" + r.slices + ", texts=" + r.texts.join("|") + ")");

// 3. Single 100% slice still draws a ring (two half-arcs)
r = await render({ labels: ["Completed"], values: [25] });
ok(r.slices === 1, "100% slice still draws a full ring (got " + r.slices + ")");
ok(r.texts.includes("25"), "100% slice shows total 25");
ok(!r.nan && r.errors.length === 0, "100% slice has no NaN / errors");
await shot("04_full_ring.png");

// 4. No legend
r = await render({ labels: LABELS, values: VALUES, objects: { legend: { show: false } } });
ok(r.legendRows === 0 && r.slices === 5, "legend hidden, slices still drawn");
await shot("05_no_legend.png");

// 5. Large fonts + clamp below 10
r = await render({
  labels: LABELS, values: VALUES,
  objects: { center: { valueSize: 36, labelSize: 16 }, legend: { fontSize: 16, valueSize: 16 } }
});
ok(r.maxFont >= 16, "large fonts applied (max " + r.maxFont + ")");
await shot("06_large_font.png");

r = await render({
  labels: LABELS, values: VALUES,
  objects: { center: { valueSize: 4, labelSize: 2 }, legend: { fontSize: 3, valueSize: 1, titleSize: 2 }, labels: { fontSize: 1 }, textSizes: { messageSize: 5 } }
});
ok(r.minFont >= 10, "font sizes below 10 are clamped (min " + r.minFont + ")");

// 6. Override global font family on the center total
r = await render({
  labels: LABELS, values: VALUES,
  objects: {
    textSizes: { fontFamily: "Calibri" },
    center: { valueOverrideFont: true, valueFontFamily: "Arial", valueBold: true }
  }
});
const total = r.fonts.find(f => f.text === "87");
ok(total && total.family === "Arial", "center total override font is Arial (got " + (total && total.family) + ")");
ok(r.fonts.filter(f => f.text !== "87").every(f => f.family === "Calibri"), "other text stays on global Calibri");
await shot("07_font_override.png");

// 7. Tooltip and selection (dispatch on the path — a donut arc's bounding-box centre is often the hole)
r = await render({ labels: LABELS, values: VALUES });
await page.evaluate(() => {
  const el = document.querySelector("path.ad-slice");
  if (!el) return;
  const ev = (type) => el.dispatchEvent(new MouseEvent(type, { bubbles: true, clientX: 40, clientY: 40, view: window }));
  ev("mouseover");
  ev("click");
});
await new Promise(res => setTimeout(res, 80));
r = await inspect();
ok(r.log.tooltip.some(t => t[0] === "show"), "hovering a slice shows a tooltip: " + JSON.stringify(r.log.tooltip.map(t => t[0])));
ok(r.log.select.length >= 1, "clicking a slice records a selection: " + JSON.stringify(r.log.select));
ok(r.opacities.some(o => o === "0.35") && r.opacities.some(o => o === "1"), "unselected slices are dimmed: " + r.opacities.join(", "));
await shot("08_selection.png");

// 8. Custom colours, overdue, and unknown category
r = await render({
  labels: ["In Progress", "Overdue", "Unknown Stage"],
  values: [10, 4, 2],
  objects: { colors: { inProgress: { solid: { color: "#00AA00" } }, defaultColor: { solid: { color: "#CCCCCC" } } } }
});
ok(r.fills.includes("#00AA00") && r.fills.includes("#D71920") && r.fills.includes("#CCCCCC"), "custom, overdue and fallback colours: " + r.fills.join(", "));

// 9. Sort by value descending
r = await render({
  labels: ["A", "B", "C"], values: [3, 10, 7],
  objects: { donut: { sortBy: "ValueDesc" } }
});
ok(r.texts.indexOf("B") < r.texts.indexOf("C") && r.texts.indexOf("C") < r.texts.indexOf("A"), "legend sorted by value desc: " + r.texts.join(" | "));

// 10. Legend at the bottom
r = await render({
  labels: LABELS, values: VALUES,
  objects: { legend: { position: "Bottom", showTitle: true, titleText: "Status" } }
});
ok(r.legendRows === 5 && r.texts.includes("Status"), "bottom legend with title");
await shot("09_legend_bottom.png");

// 11. Detail labels
r = await render({
  labels: ["Completed", "Testing"], values: [20, 5],
  objects: { labels: { show: true, contents: "Percent" }, legend: { show: false } }
});
ok(r.texts.some(t => t.includes("%")) && r.texts.includes("25"), "detail percent labels drawn");
await shot("10_detail_labels.png");

if (pageErrors.length) {
  console.log("PAGE ERRORS:\n" + pageErrors.join("\n"));
  fail++;
}

await browser.close();
console.log(fail ? `\n${fail} FAILED` : "\nALL PASSED");
process.exit(fail ? 1 : 0);
