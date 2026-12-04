# JALDHRISHTI (जलदृष्टि)

> **Empirical Flood Susceptibility, Lower-Risk Evacuation Routing, and Authority Triage Platform**  
> *Built for Assam floodplains — demonstrated in Kamrup Metropolitan (Guwahati)*

[![FastAPI](https://img.shields.io/badge/FastAPI-Backend-009688.svg?logo=fastapi)](https://fastapi.tiangolo.com)
[![Python](https://img.shields.io/badge/Python-3.11+-3776AB.svg?logo=python)](https://python.org)
[![React](https://img.shields.io/badge/React-18.3-61DAFB.svg?logo=react)](https://react.dev)
[![scikit-learn](https://img.shields.io/badge/scikit--learn-Random%20Forest-F7931E.svg?logo=scikitlearn)](https://scikit-learn.org)
[![Tests](https://img.shields.io/badge/Backend%20Tests-79%20Passing-brightgreen.svg)]()

---

## Executive Summary

**JALDHRISHTI** is a dual-view disaster decision-support platform combining spatial machine learning, OpenStreetMap evacuation routing, shelter verification tracking, SOS dispatch triage, and guardrailed multi-agent AI analysis:

1. **Hyperlocal Flood Susceptibility (`0–100`)**: Scores `20,464` 1 km × 1 km zones across Assam (`904` active demo zones in Kamrup Metropolitan) using physical topography, river proximity, and multi-day antecedent rainfall, paired with district reliability disclosures and percentile ranks. *(Treated strictly as an empirical susceptibility index, never calibrated flood probability.)*
2. **Citizen 3-Step Decision Flow**:
   - **Step 1 (`Where are you?`)**: Real DB-backed landmark susceptibility cards (`Paltan Bazaar`, `Jalukbari`, `Dispur`), district overview strip (`shelters | verified | zones scored`), colour-blind-safe `YlOrBr` susceptibility map overlay with toggle and 4-step legend, and `Unverified` shelter boundary cues.
   - **Step 2 (`Flood risk score`)**: Displays location score, risk band, top SHAP model drivers, rainfall basis, district reliability, and model limitations.
   - **Step 3 (Shelters & Routing)**: Compares **Lower-risk route** vs. **Shortest** path over real Guwahati OpenStreetMap road geometries (`guwahati_roads.graphml`), with assumed `15 km/h` time estimates, verification badges, and `112` emergency links.
3. **Authority Operations View**: Full 1 km grid inspection, SOS dispatch queue with urgency scoring, What-If rainfall simulation with before/after comparison, facility verification workflows (`/api/verify/...`), and an **Authority AI Assistant** with structured telemetry cards and map highlights.

---

## Datasets, Spatial Validation & Model Metrics

Models are trained on Earth observation and spatial features (`ml/build_features.py`, `ml/train.py`):
- **NASA SRTM 30m DEM**: Elevation, slope, and topographic profile.
- **HydroSHEDS HydroRIVERS**: River centerlines, distance to rivers, and drainage density.
- **CHIRPS Daily `0.05°` Rainfall**: 7-day, 15-day, and 30-day antecedent cumulative precipitation.
- **Global Flood Database v1 (MODIS)**: `27` historical flood events (2000–2018) intersecting Assam.

### Measured 5-Fold Spatial `GroupKFold` Results (`ml/model_evaluation_metrics.json`)

| Model | ROC-AUC | F1 | Precision | Recall | Brier Score |
|---|---:|---:|---:|---:|---:|
| **Random Forest (Selected)** | **0.7641** | **0.4453** | **0.3994** | **0.5033** | **0.1834** |
| XGBoost | 0.7359 | 0.4320 | 0.3928 | 0.4800 | 0.1952 |

> **Kamrup Metropolitan Caveat (Fold 4):** Held-out validation on `Barpeta` + `Kamrup Metropolitan` recorded **ROC-AUC `0.6054`**. Because physical terrain models do not monitor Guwahati street drainage blockages, this limitation is surfaced directly in both Citizen and Authority views.

---

## Data Provenance (Dynamic vs. Demo/Assumed)

| Component | Basis | Notes |
|---|---|---|
| **Zone Geometry & Terrain Features** | Real spatial dataset | `20,464` Assam 1 km zones (`904` in Kamrup Metropolitan) stored in SQLite |
| **Risk Scores & SHAP Factors** | Live ML inference | Computed dynamically via `ml/flood_risk_model.joblib` |
| **Evacuation Road Routing** | Real OSM graph + dynamic pathing | Computed dynamically over `data/processed/guwahati_roads.graphml` |
| **Baseline Rainfall** | Assumed monsoon defaults | Defaults to historical CHIRPS averages (`7d: 65 mm`, `15d: 145 mm`, `30d: 280 mm`); overridable via What-If simulation |
| **Shelters & SOS Records** | Seeded SQLite demo rows | Real Guwahati landmark coordinates (`8` shelters, currently `0 verified`); initial capacities and sample SOS queue are demo-seeded |
| **Route ETA** | Derived estimate | Computed from routed distance assuming `15 km/h` (no live traffic feed) |

---

## Repository Structure

```text
mini_project/
├── backend/
│   ├── main.py                      # FastAPI application & REST API endpoints
│   ├── model_service.py             # Random Forest inference + on-demand SHAP explanations
│   ├── schemas.py                   # Pydantic request/response schemas
│   ├── agents/                      # Multi-agent coordinator, risk, evacuation, scenario, alert & guardrails
│   ├── db/                          # SQLAlchemy ORM models, schema.sql, seeders & verification migration
│   ├── routing/                     # OSM GraphML loader & risk-weighted Dijkstra/A* router
│   ├── shelters/                    # Multi-criteria shelter recommender
│   ├── simulation/                  # What-if rainfall rescoring & cascade impact analyzer
│   ├── sos/                         # Urgency scoring & dispatch queue logic
│   ├── tests/ & test_*.py           # Automated backend pytest suite (79 tests)
├── frontend/
│   ├── src/
│   │   ├── App.jsx                  # Dual Citizen / Authority workspace shell
│   │   ├── api.js                   # Typed API client for all backend endpoints
│   │   ├── tokens/statusTokens.js   # Semantic tokens + ColorBrewer YlOrBr susceptibility ramp
│   │   └── components/              # CitizenPanel, CitizenStep1Overview, AuthorityPanel,
│   │                                # AIAssistantPanel, MapViewer, SOSModal, ZoneInspectorModal, etc.
│   └── package.json                 # React 18, Vite 6, Tailwind CSS 3, Leaflet / React-Leaflet
├── ml/
│   ├── config.py                    # CRS (EPSG:32646) & physical feature definitions
│   ├── build_features.py            # Spatial feature engineering pipeline
│   ├── train.py                     # GroupKFold training & evaluation
│   ├── evaluate_district_metrics.py # Per-district reliability metrics generator
│   ├── flood_risk_model.joblib      # Trained Random Forest model
│   └── *_evaluation_metrics.json    # Saved GroupKFold & per-district metrics
├── data/
│   ├── jaldhrishti.db               # Pre-seeded SQLite database
│   └── processed/                   # Processed grids & guwahati_roads.graphml
├── docker-compose.yml               # Optional PostGIS 15 service definition
├── .env.example                     # Optional STALE_AFTER_DAYS and AUTHORITY_API_KEY config
└── PRESENTATION_GUIDE.md            # Panel demo walkthrough & Q&A notes
```

---

## Quick Start

### 1. Backend Setup & Run
```bash
git clone https://github.com/EchoPhantom18/Mini_project2026-2027.git
cd Mini_project2026-2027

# Activate Python 3.11+ environment with FastAPI, Uvicorn, scikit-learn, shap,
# NetworkX, GeoPandas, Shapely, Rasterio, SQLAlchemy, Pydantic, and pytest installed.
python -m uvicorn backend.main:app --host 127.0.0.1 --port 8000 --reload
```
- Swagger UI: **`http://127.0.0.1:8000/docs`**
- Optional environment variables (`.env.example`):
  - `STALE_AFTER_DAYS` (verification staleness threshold in days, default `7`)
  - `AUTHORITY_API_KEY` (optional shared-secret header `X-Authority-Key` for verification endpoints)
- Optional PostGIS database: `docker compose up -d`

### 2. Frontend Setup & Run
```bash
cd frontend
npm install
npm run dev -- --host 127.0.0.1 --port 5173
```
- App URL: **`http://127.0.0.1:5173`**
- Production build check: `npm run build` (`vite build`)

### 3. Run Backend Tests
```bash
python -m pytest backend/ -q
```
Verified test suite status: **`79 passed`**.

---

## Key API Endpoints

| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/health` | System health check and loaded ML model metadata |
| `GET` | `/districts` | Available study districts |
| `POST` | `/predict`, `/predict/batch` | On-demand 0–100 susceptibility inference for physical + rainfall features |
| `GET` | `/zones`, `/zones/{zone_id}` | GeoJSON FeatureCollection / zone detail with scores, reliability & percentiles |
| `GET` | `/shelters` | Listed emergency shelters with coordinates, verification status & demo capacity |
| `GET` / `POST` | `/shelters/recommend` | Proximity- and susceptibility-aware emergency shelter ranking |
| `POST` | `/api/verify/{entity_type}/{entity_id}` | Authority workflow recording facility verification |
| `POST` | `/api/unverify/{entity_type}/{entity_id}` | Revokes facility verification state |
| `GET` | `/api/verification/summary` | Live DB counts of total, verified, stale, and unverified facilities |
| `GET` | `/api/verification/history/{entity_type}/{entity_id}` | Append-only audit log of verification actions |
| `GET` / `POST` | `/sos` | List or submit SOS emergency requests with demo urgency scoring |
| `GET` | `/sos/triage` | Urgency-sorted responder triage queue |
| `PATCH` | `/sos/{sos_id}/status` | Update SOS status (`Pending` / `Dispatched` / `Rescued`), team & ETA |
| `GET` / `POST` | `/route` | Compare **Lower-risk** vs. **Shortest** OSM evacuation routes |
| `GET` | `/simulate/presets` | Predefined rainfall simulation drill scenarios |
| `POST` | `/simulate` | Re-score zones under hypothetical rainfall and compute cascade impact |
| `GET` | `/model/metrics` | Global GroupKFold and per-district evaluation metrics |
| `POST` | `/agents/query` | Multi-agent Authority decision support with structured evidence & highlights |
| `GET` | `/agents/status` | Active multi-agent capabilities and guardrail overview |
| `POST` | `/api/alerts/review` | Copy-only Citizen alert draft validation against scientific guardrails |
