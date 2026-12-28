# BS 6297 Drainage Studio

[![DOI](https://zenodo.org/badge/DOI/10.5281/zenodo.25694706.svg)](https://doi.org/10.5281/zenodo.25694706)



A zero-backend, single-file parametric web and desktop studio for **preliminary** septic tank and soakaway / drainage field design, drawing generation, BOQ estimating, and AutoCAD `.DXF` export.

> **Important engineering notice:** This tool is strictly for **preliminary design, sizing exploration, and estimating**. It is **not** certified for construction. Independent checks against licensed editions of **BS 6297:2007+A1:2008**, **Approved Document H2**, **IS 2470 Part 2**, site-specific survey/geotechnical data, and qualified structural/environmental sign-off are required before any construction use.

## Live Demo

Open in any browser (no install required):\
`https://anas-umar.github.io/bs6297-drainage-studio/`

## Key Features

* **Parametric Sizing Engine (1–250 PE):** Canonical SI engine (`m`, `m²`, `m³`, `L`, `kg`, `L/day`, `s/mm`) supporting BS 6297 / Approved Document H2, IS 2470 tank basis (with drainage field flagged `REVIEW` / unvalidated), and custom rules.
* **Interactive Drawings:** Live SVG Plan View (adaptive non-overlapping layout for 2–30+ trench legs), Section A–A (tank), Section B–B (trench), and 3D cutaway.
* **Editable AutoCAD `.DXF` Export (R12 `AC1009`):** 1:1 metres (SI), sheet border, North arrow, scale bar, CAD dimension ticks, chamber labels, invert levels (`IL`), and gravel bed hatching.
* **Dual Display Units:** Instant **Metric ↔ US (ft/gal)** toggle across the dashboard, SVG drawings, 3D cutaway, Calculation Sheet, Client Guide, BOQ, and `.CSV` export (exact total-cost invariance; DXF stays 1:1 SI metres).
* **BOQ & Multi-Currency FX:** Editable unit rates, live FX conversion (`GBP`, `NGN`, `USD`, `EUR`, `INR`, `GHS`, `KES`, `ZAR`) with offline fallback, and UTF-8 BOM `.CSV` export for Excel.
* **Project Workflow:** New / Open / Save `.json` (`Ctrl+S`), `localStorage` autosave, schema validation (`schemaVersion: 2`), Print / Save as PDF, optional domestic/commercial grease trap, preliminary RCC quantities/BBS, and empty-tank flotation check (`FoS ≥ 1.15`).

## Automated Verification

The test suite extracts and executes the **live inline `<script>`** directly from `index.html` inside Node's `vm` module (no copied functions):

```bash
node test_validation_suite.js
```

Current status: **37/37 passed, 0 failed**.

## Desktop `.exe` Build (Optional)

Using the included `package.json`, `main.js`, and `.github/workflows/build-exe.yml`:

1. Locally on Windows:

   ```bash
   npm install
   npm run build:win
   ```
2. Or in the cloud via GitHub Actions: push a tag such as `v2.3.0` (or trigger **Build Windows EXE** manually in the Actions tab) to download the compiled installer and portable `.exe`.

## License

MIT License — see [LICENSE](https://www.google.com/search?q=.%2FLICENSE).\
Built by **Anas Umar Aliyu** ([LinkedIn](https://www.linkedin.com/in/anas-umar-aliyu/) · [GitHub](https://github.com/Anas-Umar)).
