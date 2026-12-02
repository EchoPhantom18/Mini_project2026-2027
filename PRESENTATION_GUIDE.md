# Jaldhrishti — Panel Presentation Guide

**Duration:** 5–6 minutes  
**Stack:** FastAPI (`backend/`), React + Tailwind + Leaflet (`frontend/`), Random Forest + SHAP (`ml/`), SQLite (`data/jaldhrishti.db`)

---

## 1. Opening Pitch (30 seconds)

> *"Jaldhrishti is a **dual-view flood susceptibility and evacuation decision-support platform** built for Assam and demonstrated on Kamrup Metropolitan (Guwahati). Rather than claiming live flood forecasting, it pairs a **spatial Random Forest susceptibility model** with **OpenStreetMap risk-weighted evacuation routing**, **district reliability disclosures**, and **guardrailed authority triage tools**."*

**Why lead with this:** Academic review panels test whether teams exaggerate model accuracy or pretend seeded inputs are live telemetry. Stating upfront what is dynamically computed vs. assumed/seeded demonstrates engineering honesty and scientific rigor.

---

## 2. Live Demo Walkthrough (4 minutes)

### Part A — Citizen View (3-Step Flow, ~2 min)

1. **Step 1 (`Where are you?`) — Real Data Before Any Click**
   - Point to the **district overview strip** populated from SQLite queries: `8 shelters | 0 verified | 904 zones scored`.
   - Point to the **landmark cards** scored live by the ML model at baseline monsoon rainfall:
     - **Paltan Bazaar:** High (`51`)
     - **Jalukbari:** Moderate (`27`)
     - **Dispur:** High (`57`)
   - Point to the **map layer**: `904` 1 km Kamrup Metropolitan zones rendered in a colour-blind-safe `ColorBrewer YlOrBr` ramp over a desaturated basemap, with a `Susceptibility layer` toggle (on by default), `Modelled susceptibility` 4-step legend, and dashed outlines indicating `Unverified` shelter status.

2. **Step 2 (`Flood risk score`) — Click `Paltan Bazaar`**
   - Show the **score card** (`51 / 100`, `High`), **main SHAP drivers**, **rainfall basis** (`65 / 145 / 280 mm (assumed)`), and **district reliability disclosure** (`Fold 4 AUC 0.61`).
   - Highlight the explicit framing line: *"Susceptibility, not flood probability."*

3. **Step 3 (Shelters & Evacuation Routing) — Click `Find shelters`**
   - Compare **`Lower-risk route`** vs **`Shortest`** rendered over the real Guwahati OpenStreetMap road network (`guwahati_roads.graphml`).
   - Explain why the UI avoids calling it a `"Safe route"` — no model can guarantee safety on a flood corridor. Travel time notes `* estimate at 15 km/h` and occupancy notes `† demo data`, with `Emergency: 112` pinned.

### Part B — Authority View (~2 min)

4. **Switch to the `Authority` tab:**
   - **1 km Grid Inspector:** Click a Kamrup Metropolitan grid cell to show measured DEM elevation, distance to river, percentile rank, verification state, and the urban-drainage limitation notice.
   - **What-If Rainfall Simulation:** Run a heavier rainfall preset to demonstrate dynamic ML re-scoring (`newly High/Critical zones`) and `Before / After` map comparison.
   - **SOS Triage & Multi-Agent AI Assistant:** Show urgency-ranked SOS dispatch updates persisting to `data/jaldhrishti.db`, and run an AI Assistant query to show structured telemetry output + map highlights constrained by backend guardrails.

---

## 3. Technical Highlights (1 minute)

- **Spatial Cross-Validation (No Spatial Leakage):** Evaluated using **5-fold spatial `GroupKFold`** across Assam districts (`Nagaon`, `Dhubri`, `Dima Hasao`, `Barpeta + Kamrup Metropolitan`, `Morigaon + Dhemaji`) rather than random train/test splits.
  - **Random Forest (Selected):** ROC-AUC `0.7641`, F1 `0.4453`, Precision `0.3994`, Recall `0.5033`, Brier `0.1834`
  - **XGBoost (Baseline Comparison):** ROC-AUC `0.7359`, F1 `0.4320`, Precision `0.3928`, Recall `0.4800`, Brier `0.1952`
- **Client Map Rendering Performance:** Canvas-backed Leaflet `GeoJSON` layer renders all `904` Kamrup Metropolitan polygons in **7.8–26.7 ms** (`< 2 s` target).
- **Automated Verification:** `25` backend `pytest` tests passing (`backend/tests`) and clean production Vite build (`vite build` exit code `0`).

---

## 4. Data Provenance Cheat Sheet (Real vs. Demo/Assumed)

| Layer | Status | Details |
| :--- | :--- | :--- |
| **Zone Terrain & Geometry** | Real dataset | `20,464` Assam 1 km zones (`904` in Kamrup Metropolitan) with SRTM DEM elevation, slope, and river proximity |
| **Zone Risk Scores & SHAP Drivers** | Dynamic ML inference | Computed at runtime by `ml/flood_risk_model.joblib` |
| **Evacuation Road Graph** | Real network + dynamic routing | Guwahati OpenStreetMap road geometries (`guwahati_roads.graphml`), flood-penalized edge weights |
| **Rainfall Inputs** | Assumed baseline / simulated | Defaults to historical Assam monsoon averages (`7d 65 / 15d 145 / 30d 280 mm`); no live weather API |
| **Shelter Beds & Sample SOS** | Seeded demo rows in SQLite | Real Guwahati shelter coordinates (`8` shelters, `0` verified); occupancies and sample SOS calls are seeded |
| **Travel Time Estimate** | Derived estimate | Computed from routed distance assuming `15 km/h` (no live traffic API) |

---

## 5. Anticipated Panel Q&A

**Q1. "Is the data real-time or hardcoded?"**  
> *"Neither hardcoded numbers nor live telemetry: terrain geometry, road routing, ML susceptibility scoring, and SHAP factors execute dynamically in Python, while rainfall defaults to assumed CHIRPS monsoon baselines (`65/145/280 mm`) and shelter/SOS rows are seeded in SQLite for reproducible demonstration. Every assumed or unverified value is labelled in the UI, and the API already accepts live overrides (`/zones`, `/simulate`, `/api/verify/...`)."*

**Q2. "Why is Fold 4 AUC (`0.61` in Barpeta / Kamrup Metropolitan) lower than the overall AUC (`0.76`)?"**  
> *"Guwahati often faces urban pluvial waterlogging driven by blocked street drains, whereas our satellite/DEM dataset models physical riverine and topographic susceptibility (`elevation`, `slope`, `river distance`). Instead of hiding that weakness, the app surfaces `Fold 4 AUC 0.61` directly to users and warns authorities about unmonitored urban drainage."*

**Q3. "How is Jaldhrishti routing different from standard shortest-path navigation?"**  
> *"Shortest-path navigation minimizes distance or travel time alone. Jaldhrishti projects the Guwahati OpenStreetMap road network onto the 1 km ML susceptibility grid so each road edge carries flood-risk penalties, allowing citizens to inspect both the **Lower-risk route** and the **Shortest** path side by side."*

---

## 6. Pre-Demo Checklist

1. Confirm local servers are running:
   - Backend: `http://127.0.0.1:8000/health`
   - Frontend: `http://127.0.0.1:5173`
2. Open Citizen View Step 1 at `100%` browser zoom before screen sharing.
3. Have What-If rainfall preset ready on Authority View so switching tabs immediately demonstrates dynamic re-scoring.
