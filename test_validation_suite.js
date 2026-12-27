/**
 * Live Regression & Validation Suite for BS 6297 Drainage Studio (v2.2.0-preliminary)
 *
 * IMPORTANT: Unlike v2.1.0, this suite reads and executes the ACTUAL <script>
 * directly from bs6297_design_studio.html inside Node's vm module (no copied functions).
 *
 * Run: node test_validation_suite.js
 */
"use strict";

const fs = require("fs");
const path = require("path");
const vm = require("vm");
const assert = require("assert");

const HTML_PATH = fs.existsSync(path.join(__dirname, "index.html"))
  ? path.join(__dirname, "index.html")
  : path.join(__dirname, "bs6297_design_studio.html");
const html = fs.readFileSync(HTML_PATH, "utf8");

// Extract the main inline <script> block (the largest non-src script tag)
const scriptMatches = [...html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/gi)];
const mainScript = scriptMatches
  .map(m => m[1])
  .filter(s => s && s.includes("function computeDesign("))
  .sort((a, b) => b.length - a.length)[0];

if (!mainScript) {
  throw new Error("Could not locate main application <script> containing computeDesign() in HTML.");
}

// Slice from top of mainScript up to just before the DOM event-binding / UI section
// OR execute with a minimal no-op DOM stub so the real live functions are loaded verbatim.
function createNoopEl() {
  return {
    textContent: "",
    innerHTML: "",
    value: "",
    checked: false,
    files: [],
    dataset: {},
    style: { setProperty() {} },
    classList: {
      add() {}, remove() {}, toggle() {}, contains() { return false; }
    },
    addEventListener() {},
    removeEventListener() {},
    setAttribute() {},
    getAttribute() { return ""; },
    appendChild() {},
    querySelector() { return createNoopEl(); },
    querySelectorAll() { return []; },
    click() {},
    focus() {},
    scrollIntoView() {}
  };
}

const sandbox = {
  console,
  Math,
  Number,
  String,
  Boolean,
  Array,
  Object,
  RegExp,
  JSON,
  Date,
  Map,
  Set,
  Error,
  parseFloat,
  parseInt,
  isNaN,
  isFinite,
  encodeURIComponent,
  decodeURIComponent,
  setTimeout: () => 0,
  clearTimeout: () => {},
  fetch: () => Promise.resolve({ ok: false, json: () => Promise.resolve({}) }),
  localStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
  navigator: { clipboard: { writeText: () => Promise.resolve() } },
  URL: { createObjectURL: () => "", revokeObjectURL: () => {} },
  Blob: class Blob {},
  FileReader: class FileReader { readAsText() {} readAsDataURL() {} },
  document: {
    getElementById: () => createNoopEl(),
    querySelector: () => createNoopEl(),
    querySelectorAll: () => [],
    createElement: () => createNoopEl(),
    addEventListener: () => {},
    documentElement: { style: { setProperty() {} } },
    body: createNoopEl()
  },
  window: null
};
sandbox.window = sandbox;

// Expose top-level consts/functions cleanly via vm execution on pure engine + helpers
// Cut right before "INITIALIZATION" / DOM listeners if needed, or run the full script safely.
const engineSource = mainScript;

vm.createContext(sandbox);
// Bind exported names onto globalThis inside sandbox so consts are accessible
vm.runInContext(
  engineSource + `
  ;globalThis.__LIVE__ = {
    APP_VERSION,
    STANDARDS_REGISTRY,
    DEFAULT_STATE_SNAPSHOT,
    sanitizeBrandColor,
    isFinitePos,
    isFiniteNonNeg,
    validateProjectInputs,
    runDesign,
    computeDesign,
    UNIT_FACTORS,
    fmtLen,
    fmtShortLen,
    fmtArea,
    fmtVolL,
    fmtVolM3,
    fmtFlowLpd,
    fmtPerc,
    fmtMassKg,
    getFlowPerPersonLpd,
    buildDXF: typeof buildDXF === "function" ? buildDXF : null
  };`,
  sandbox,
  { filename: "bs6297_design_studio.html::inline-script" }
);

const L = sandbox.__LIVE__;
const clone = (obj) => JSON.parse(JSON.stringify(obj));

function baseState(overrides = {}) {
  return Object.assign(clone(L.DEFAULT_STATE_SNAPSHOT), overrides);
}

const tests = [];
function test(id, name, fn) {
  tests.push({ id, name, fn });
}

// --- AUDIT FIX TESTS (D-01 through D-11) ---

test("APP-01", "Live script reports APP_VERSION 2.3.0-preliminary", () => {
  assert.strictEqual(L.APP_VERSION, "2.3.0-preliminary");
});

test("HTML-01", "D-09: Static initial #status-badge reads NOT ASSESSED (not COMPLIANT)", () => {
  const m = html.match(/id="status-badge"[^>]*>([\s\S]*?)<\/button>/i);
  assert.ok(m, "status-badge button not found in HTML");
  assert.ok(m[1].includes("NOT ASSESSED"), `Expected NOT ASSESSED, got: ${m[1].trim()}`);
  assert.ok(!m[1].includes("COMPLIANT"), "Initial static badge must not claim COMPLIANT");
});

test("VAL-01", "D-01: Missing each required numeric field is rejected by validateProjectInputs", () => {
  const fields = [
    "freeboard", "pipeDia", "gravelBelow", "gravelAbove",
    "tankWidth", "glDatum", "inletRunM", "inletSlopeN", "tankerReachM"
  ];
  for (const f of fields) {
    const s = baseState();
    delete s[f];
    const res = L.validateProjectInputs(s);
    assert.strictEqual(res.valid, false, `Expected missing '${f}' to fail validation`);
    assert.ok(res.errors.some(e => e.toLowerCase().includes(f.toLowerCase()) || e.length > 0));
  }
});

test("VAL-02", "D-01/D-02: runDesign() blocks NaN, Infinity, null, empty string, and negative values", () => {
  const badCases = [
    { vp: NaN },
    { vp: Infinity },
    { vp: -10 },
    { freeboard: null },
    { pipeDia: "" },
    { gravelBelow: -0.1 },
    { gravelAbove: -0.05 },
    { tankWidth: 0 },
    { glDatum: NaN },
    { inletRunM: 0 },
    { inletSlopeN: -60 },
    { tankerReachM: -5 }
  ];
  for (const patch of badCases) {
    const res = L.runDesign(baseState(patch));
    assert.strictEqual(res.valid, false, `Expected runDesign to reject ${JSON.stringify(patch)}`);
    assert.strictEqual(res.status, "FAIL");
    assert.strictEqual(res.design, null);
    assert.ok(res.errors.length >= 1);
  }
});

test("VAL-03", "Population bounds strictly enforce integer 1..250", () => {
  assert.strictEqual(L.validateProjectInputs(baseState({ users: 0 })).valid, false);
  assert.strictEqual(L.validateProjectInputs(baseState({ users: 1 })).valid, true);
  assert.strictEqual(L.validateProjectInputs(baseState({ users: 250 })).valid, true);
  assert.strictEqual(L.validateProjectInputs(baseState({ users: 251 })).valid, false);
  assert.strictEqual(L.validateProjectInputs(baseState({ users: 4.5 })).valid, false);
});

test("VAL-04", "Invalid enum values rejected", () => {
  assert.strictEqual(L.validateProjectInputs(baseState({ standard: "bs9999" })).valid, false);
  assert.strictEqual(L.validateProjectInputs(baseState({ systemType: "lagoon" })).valid, false);
  assert.strictEqual(L.validateProjectInputs(baseState({ wallType: "timber" })).valid, false);
  assert.strictEqual(L.validateProjectInputs(baseState({ currencyCode: "XYZ" })).valid, false);
  assert.strictEqual(L.validateProjectInputs(baseState({ coverDuty: "Z99" })).valid, false);
  assert.strictEqual(L.validateProjectInputs(baseState({ unitSystem: "cubit" })).valid, false);
});

test("SEC-01", "brandColor XSS & SVG logo data URI blocked; valid PNG allowed", () => {
  const badColor = baseState({ brandColor: '#000; background:url(javascript:alert(1))' });
  assert.strictEqual(L.validateProjectInputs(badColor).valid, false);
  assert.strictEqual(L.sanitizeBrandColor(badColor.brandColor), "#1B365D");

  const svgLogo = baseState({ logoDataUrl: "data:image/svg+xml;base64,PHN2Zz4=" });
  assert.strictEqual(L.validateProjectInputs(svgLogo).valid, false);

  const pngLogo = baseState({ logoDataUrl: "data:image/png;base64,iVBORw0KGgo=" });
  assert.strictEqual(L.validateProjectInputs(pngLogo).valid, true);
});

test("STD-02", "D-11: Changing STANDARDS_REGISTRY.bs6297.maxLegLenM dynamically changes numLegs", () => {
  const s = baseState({ users: 12, vp: 40, trenchWidth: 0.6, trenchSpacing: 2.0 });
  const orig = L.STANDARDS_REGISTRY.bs6297.maxLegLenM;
  try {
    L.STANDARDS_REGISTRY.bs6297.maxLegLenM = 30.0;
    const d30 = L.runDesign(s).design;
    L.STANDARDS_REGISTRY.bs6297.maxLegLenM = 15.0;
    const d15 = L.runDesign(s).design;
    assert.ok(d15.numLegs > d30.numLegs, `Expected numLegs with maxLegLenM=15 (${d15.numLegs}) > maxLegLenM=30 (${d30.numLegs})`);
    assert.ok(d15.legLen <= 15.0, `Expected legLen <= 15.0, got ${d15.legLen}`);
  } finally {
    L.STANDARDS_REGISTRY.bs6297.maxLegLenM = orig;
  }
});

test("IS-01", "D-04: IS 2470 uses consistent 135 L/p/d daily flow basis", () => {
  const s = baseState({ standard: "is2470", users: 10, vp: 40 });
  const res = L.runDesign(s);
  assert.strictEqual(res.valid, true);
  assert.strictEqual(res.design.dailyFlowL, 1350, `Expected 10 * 135 = 1350 L/d, got ${res.design.dailyFlowL}`);
  assert.strictEqual(res.design.dailyFlowM3, 1.35);
});

test("IS-02", "D-04: IS 2470 does not leak UK 0.25 field factor, GBR, or EN 12566 checks", () => {
  const s = baseState({ standard: "is2470", users: 60, vp: 40 });
  const res = L.runDesign(s);
  assert.strictEqual(res.valid, true);
  const d = res.design;
  assert.strictEqual(d.factor, null, "IS 2470 field factor must be null (unvalidated)");
  assert.strictEqual(d.reqArea, null, "IS 2470 reqArea must be null");
  assert.strictEqual(d.reqLen, null, "IS 2470 reqLen must be null");
  assert.strictEqual(d.numLegs, 0, "IS 2470 numLegs must be 0 when unvalidated");

  const dfCheck = d.checks.find(c => c.id === "DF-AREA");
  const legCheck = d.checks.find(c => c.id === "TR-LEG");
  assert.strictEqual(dfCheck && dfCheck.status, "REVIEW");
  assert.strictEqual(legCheck && legCheck.status, "REVIEW");

  assert.ok(!d.checks.some(c => c.id === "REG-GBR" || c.id === "REG-EN12566"), "UK GBR/EN12566 advisories must not appear in IS 2470 mode");
});

test("IMP-01", "D-10: Import handler validates format header & schemaVersion (no dead if(false))", () => {
  assert.ok(html.includes('parsed.format !== "bs6297-studio-project"'), "Missing format header guard");
  assert.ok(html.includes("parsed.schemaVersion !== 2"), "Missing schemaVersion === 2 guard");
  assert.ok(!html.includes("if (false) {"), "Dead if (false) block should be removed");
});

test("AF-01", "D-03/D-04: Auto-fit respects rule.minClearSpacingM and guards null field factor", () => {
  assert.ok(html.includes("rule.septicFieldFactor === null"), "Auto-fit must guard unvalidated standards with null factor");
  assert.ok(html.includes("rule.minClearSpacingM"), "Auto-fit must reference rule.minClearSpacingM");
  assert.ok(!html.includes("suggest spacing 1.0 m"), "Auto-fit must not indiscriminately suggest 1.0 m spacing");
});

test("UPD-01", "D-02: updateAll() routes through runDesign(state) validation guard", () => {
  const m = html.match(/function updateAll\([^)]*\)\s*\{([\s\S]{0,1600})/);
  assert.ok(m, "updateAll() not found");
  assert.ok(m[1].includes("runDesign(state)"), "updateAll() must invoke runDesign(state)");
});

// --- CORE ENGINEERING REGRESSION TESTS ---

test("T01", "Default 5 PE BS 6297 septic tank sizing = 2,880 L", () => {
  const d = L.runDesign(baseState({ users: 5, vp: 40 })).design;
  assert.strictEqual(d.reqCapL, 2880);
  assert.strictEqual(d.factor, 0.25);
  assert.strictEqual(d.reqArea, 5 * 40 * 0.25);
});

test("T02", "4 PE minimum BS 6297 tank capacity = 2,700 L", () => {
  const d = L.runDesign(baseState({ users: 4, vp: 40 })).design;
  assert.strictEqual(d.reqCapL, 2700);
});

test("T03", "10 PE BS 6297 tank capacity = 3,780 L", () => {
  const d = L.runDesign(baseState({ users: 10, vp: 35 })).design;
  assert.strictEqual(d.reqCapL, 2700 + 6 * 180);
  assert.strictEqual(d.reqArea, 10 * 35 * 0.25);
});

test("T04", "Package treatment plant uses 0.20 factor", () => {
  const d = L.runDesign(baseState({ systemType: "package_plant", users: 5, vp: 40 })).design;
  assert.strictEqual(d.factor, 0.20);
  assert.strictEqual(d.reqArea, 5 * 40 * 0.20);
});

test("T05", "Vp outside 15..100 s/mm fails percolation check", () => {
  const low = L.runDesign(baseState({ vp: 10 })).design;
  const high = L.runDesign(baseState({ vp: 110 })).design;
  assert.strictEqual(low.checks.find(c => c.id === "PERC-VP").status, "FAIL");
  assert.strictEqual(high.checks.find(c => c.id === "PERC-VP").status, "FAIL");
});

test("T06", "Trench spacing 1.2 m triggers AD H 2.0 m review/fail check", () => {
  const d = L.runDesign(baseState({ trenchSpacing: 1.2 })).design;
  const sp = d.checks.find(c => c.id === "TR-SPACE");
  assert.ok(sp && sp.status !== "PASS", `Expected spacing 1.2m not to unconditionally PASS under 2.0m AD H rule, got ${sp && sp.status}`);
});

test("T07", "SPZ Zone 1 siting fails", () => {
  const d = L.runDesign(baseState({ inSpz1: true })).design;
  const spz = d.checks.find(c => c.id === "SET-SRC");
  assert.strictEqual(spz && spz.status, "FAIL");
});

test("T08", "Tanker hose reach > 30 m fails/warns", () => {
  const d = L.runDesign(baseState({ tankerReachM: 38 })).design;
  const tk = d.checks.find(c => c.id === "TANKER");
  assert.ok(tk && tk.status !== "PASS", "Tanker reach > 30m must not PASS");
});

test("T09", "BS 6297 > 2 m³/d triggers England GBR advisory; > 50 PE triggers EN 12566 advisory (and IS 2470 omits them)", () => {
  const d15 = L.runDesign(baseState({ standard: "bs6297", users: 15 })).design;
  const adv15 = JSON.stringify(d15.advisories || []);
  assert.ok(adv15.includes("2 m³/day") || adv15.includes("GBR"), `Expected GBR advisory for 15 PE, got: ${adv15}`);

  const d60 = L.runDesign(baseState({ standard: "bs6297", users: 60 })).design;
  const adv60 = JSON.stringify(d60.advisories || []);
  assert.ok(adv60.includes("EN 12566") || adv60.includes("50 PE"), `Expected EN 12566 advisory for 60 PE, got: ${adv60}`);

  const is60 = L.runDesign(baseState({ standard: "is2470", users: 60 })).design;
  const advIs = JSON.stringify(is60.advisories || []);
  assert.ok(!advIs.includes("GBR") && !advIs.includes("EN 12566"), `UK advisories leaked into IS 2470: ${advIs}`);
});

test("RCC-01", "Concrete tank generates positive preliminary RCC quantities & flotation FoS", () => {
  const d = L.runDesign(baseState({ wallType: "concrete", users: 10 })).design;
  assert.ok(Number.isFinite(d.rccConcVol) && d.rccConcVol > 0, "Expected positive RCC concrete volume");
  assert.ok(Number.isFinite(d.flotationFoS) && d.flotationFoS > 0, "Expected finite flotation FoS");
});

test("GT-01", "Commercial grease trap calculates positive nominal capacity without TDZ error", () => {
  const d = L.runDesign(baseState({ includeGrease: true, greaseDuty: "commercial", users: 12 })).design;
  assert.ok(d.greaseCapL > 0, `Expected greaseCapL > 0, got ${d.greaseCapL}`);
});

test("DXF-01", "buildDXF executes cleanly for BS 6297 and IS 2470 (numLegs === 0)", () => {
  if (!L.buildDXF) return; // optional if sliced before buildDXF
  const bs = L.runDesign(baseState({ standard: "bs6297", users: 5 })).design;
  const dxfBs = L.buildDXF(bs);
  assert.ok(dxfBs.includes("AC1009") && dxfBs.includes("EOF"));

  const is = L.runDesign(baseState({ standard: "is2470", users: 10 })).design;
  const dxfIs = L.buildDXF(is);
  assert.ok(dxfIs.includes("AC1009") && dxfIs.includes("NOT VALIDATED") && dxfIs.includes("EOF"));
});


// --- UNIT-SYSTEM & FLOW CONSISTENCY TESTS (v2.3.0 P0 Audit) ---

test("UOM-01", "Canonical SI engine outputs are invariant between metric and US Customary display modes", () => {
  const dM = L.runDesign(baseState({ unitSystem: "metric", users: 10, vp: 40 })).design;
  const dU = L.runDesign(baseState({ unitSystem: "imperial", users: 10, vp: 40 })).design;
  assert.strictEqual(dM.provCapL, dU.provCapL);
  assert.strictEqual(dM.reqArea, dU.reqArea);
  assert.strictEqual(dM.dailyFlowL, dU.dailyFlowL);
  assert.strictEqual(dM.outerL, dU.outerL);
});

test("UOM-02", "Length conversion fmtLen & fmtShortLen match canonical factors", () => {
  assert.strictEqual(L.fmtLen(1.0, 2, "metric"), "1.00 m");
  assert.strictEqual(L.fmtLen(1.0, 2, "imperial"), "3.28 ft");
  assert.strictEqual(L.fmtShortLen(0.1, 1, "metric"), "100 mm");
  assert.strictEqual(L.fmtShortLen(0.1, 1, "imperial"), "3.9 in");
});

test("UOM-03", "Area conversion fmtArea matches m² <-> ft²", () => {
  assert.strictEqual(L.fmtArea(10, 1, "metric"), "10.0 m²");
  assert.strictEqual(L.fmtArea(10, 1, "imperial"), "107.6 ft²");
});

test("UOM-04", "Volume conversion fmtVolL explicitly labels US gal (not ambiguous Imperial gal)", () => {
  assert.strictEqual(L.fmtVolL(1000, "metric"), "1,000 L");
  assert.strictEqual(L.fmtVolL(1000, "imperial"), "264 US gal");
  assert.strictEqual(L.fmtVolM3(1.0, 2, "metric"), "1.00 m³");
  assert.strictEqual(L.fmtVolM3(1.0, 2, "imperial"), "35.31 ft³");
});

test("UOM-05", "Flow conversion fmtFlowLpd matches L/d <-> US gal/d", () => {
  assert.strictEqual(L.fmtFlowLpd(1500, "metric"), "1.50 m³/d");
  assert.strictEqual(L.fmtFlowLpd(1500, "imperial"), "396 US gal/d");
  assert.strictEqual(L.fmtFlowLpd(1350, "metric"), "1.35 m³/d");
  assert.strictEqual(L.fmtFlowLpd(1350, "imperial"), "357 US gal/d");
});

test("UOM-06", "Percolation conversion fmtPerc matches s/mm <-> min/in", () => {
  assert.strictEqual(L.fmtPerc(60, 1, "metric"), "60.0 s/mm");
  assert.strictEqual(L.fmtPerc(60, 1, "imperial"), "25.4 min/in");
});

test("UOM-07", "Mass conversion fmtMassKg matches kg <-> lb", () => {
  assert.strictEqual(L.fmtMassKg(100, 1, "metric"), "100.0 kg");
  assert.strictEqual(L.fmtMassKg(100, 1, "imperial"), "220.5 lb");
});

test("UOM-08", "UI names US Customary explicitly instead of ambiguous 'Imperial' label", () => {
  assert.ok(html.includes("US (ft/gal)"), "Unit toggle button must clearly read US (ft/gal)");
  assert.ok(html.includes("US Customary"), "UI/toast must clearly state US Customary");
});

test("UOM-09", "Calc Sheet & Client Guide route displayed dimensions/volumes through shared formatters", () => {
  assert.ok(html.includes("Canonical engine math: SI"), "Calc sheet must declare canonical SI basis");
  assert.ok(html.includes("fmtArea(d.reqArea, 2)"), "Calc sheet must use fmtArea()");
  assert.ok(html.includes("fmtVolM3(d.rccConcVol, 2)"), "Calc sheet must use fmtVolM3()");
  assert.ok(html.includes("fmtVolL(d.provCapL)"), "Client guide must use fmtVolL()");
  assert.ok(html.includes("fmtLen(d.legLen, 1)"), "Client guide must use fmtLen()");
});

test("UOM-13", "DXF header & title block declare canonical 1:1 SI metres and preliminary status", () => {
  const bs = L.runDesign(baseState({ standard: "bs6297", users: 5 })).design;
  const dxf = L.buildDXF(bs);
  assert.ok(dxf.includes("$INSUNITS\n70\n6"), "DXF must declare metres ($INSUNITS = 6)");
  assert.ok(dxf.includes("UNITS: METRES (1:1 SI)"), "DXF title block must declare METRES (1:1 SI)");
  assert.ok(dxf.includes("PRELIMINARY - NOT FOR CONSTRUCTION"), "DXF status must clearly state PRELIMINARY");
});

test("UOM-16", "Single source of truth for standard-specific daily flow (150 BS6297 vs 135 IS2470)", () => {
  assert.strictEqual(L.getFlowPerPersonLpd("bs6297"), 150);
  assert.strictEqual(L.getFlowPerPersonLpd("is2470"), 135);
  assert.ok(html.includes("fmtFlowLpd(d.dailyFlowL)"), "updateAll() must render lbl-flow from validated d.dailyFlowL");
  assert.ok(!html.includes("state.users * 150 * 0.264172"), "updateAll() must not hardcode 150 L/p/d");
});

test("UOM-18", "Formatting helpers safely return 'N/V' for null, undefined, and NaN", () => {
  for (const bad of [null, undefined, NaN, Infinity]) {
    assert.strictEqual(L.fmtLen(bad), "N/V");
    assert.strictEqual(L.fmtShortLen(bad), "N/V");
    assert.strictEqual(L.fmtArea(bad), "N/V");
    assert.strictEqual(L.fmtVolL(bad), "N/V");
    assert.strictEqual(L.fmtVolM3(bad), "N/V");
    assert.strictEqual(L.fmtFlowLpd(bad), "N/V");
    assert.strictEqual(L.fmtPerc(bad), "N/V");
    assert.strictEqual(L.fmtMassKg(bad), "N/V");
  }
});

// --- RUNNER ---
let passed = 0;
let failed = 0;
for (const t of tests) {
  try {
    t.fn();
    console.log(`PASS [${t.id}] ${t.name}`);
    passed++;
  } catch (err) {
    console.error(`FAIL [${t.id}] ${t.name}\n  -> ${err.message}`);
    failed++;
  }
}

console.log(`\nSummary: ${passed}/${tests.length} passed, ${failed} failed (live HTML source executed).`);
process.exit(failed > 0 ? 1 : 0);