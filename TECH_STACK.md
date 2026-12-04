# Jaldhrishti — Tech Stack

Complete verified technology stack, libraries, models, datasets, and architecture components used across the project.

---

## 1. Frontend (UI & Interactive Mapping)

| Layer | Technology / Library | Version | Purpose |
|---|---|---:|---|
| UI Library | React | `18.3.1` | Dual-view Citizen & Authority workspace (`frontend/src/`) |
| Build Tool & Dev Server | Vite | `6.1.0` | Fast HMR dev server & production bundling |
| Styling | Tailwind CSS | `3.4.17` | Design-token utility styling (`tailwind.config.js`, `statusTokens.js`) |
| CSS Pipeline | PostCSS / Autoprefixer | `8.5.2` / `10.4.20` | Stylesheet compilation |
| Mapping Engine | Leaflet / React-Leaflet | `1.9.4` / `4.2.1` | Canvas-rendered 1 km risk grids, shelter markers, OSM route overlays |
| Icons | Lucide React | `0.475.0` | UI iconography |
| Fonts | Noto Sans, Devanagari, Bengali, JetBrains Mono | — | English + Devanagari/Assamese script & tabular numeric support |
| Map Ramp & Basemap | ColorBrewer `YlOrBr` + OSM Tiles | — | Colour-blind-safe 4-step susceptibility ramp over muted basemap |

---

## 2. Backend, Routing & Multi-Agent System

| Layer | Technology / Library | Version | Purpose |
|---|---|---:|---|
| Runtime | Python | `3.11+` | Core backend & ML execution environment |
| Web Framework | FastAPI | `0.165.0` | REST API (`backend/main.py`) & automatic OpenAPI/Swagger docs |
| ASGI Server | Uvicorn | `0.30.0` | Async API serving |
| Validation & Schemas | Pydantic | `2.13.4` | Request/response schemas (`backend/schemas.py`) |
| Graph Routing | NetworkX | `3.6.1` | Risk-weighted vs. shortest evacuation paths (`backend/routing/`) |
| Spatial Indexing | SciPy (`cKDTree`), Haversine | — | Snapping coordinates to nearest OSM road junctions |
| Geospatial Processing | GeoPandas, Shapely, Rasterio, NumPy | — | Grid/polygon handling & `EPSG:32646` UTM coordinate ops |
| Multi-Agent Layer | Custom Python Agents | — | `coordinator`, `risk_analyst`, `evacuation_planner`, `scenario_agent`, `alert_agent`, `guardrails` (`backend/agents/`) |

---

## 3. Machine Learning & Explainability (`ml/`)

| Component | Library / Method | Version | Details |
|---|---|---:|---|
| Primary Model | scikit-learn (Random Forest) | `1.9.0` | Selected winning model (`ROC-AUC 0.7641`, `F1 0.4453`, `Brier 0.1834`) |
| Comparison Baseline | XGBoost | `3.2.0` | Spatial CV benchmark (`ROC-AUC 0.7359`, `F1 0.4320`) |
| Feature Attribution | SHAP (`TreeExplainer`) | `0.51.0` | Top contributing flood risk drivers per zone |
| Model Serialization | Joblib | — | Loads `ml/flood_risk_model.joblib` for inference |
| Validation Strategy | 5-Fold Spatial `GroupKFold` | — | Held-out district cross-validation to prevent spatial leakage |

---

## 4. Database & Infrastructure

| Component | Technology | Details |
|---|---|---|
| ORM | SQLAlchemy `2.0.48` | Relational & spatial queries (`backend/db/models.py`, `session.py`) |
| Active Local DB | SQLite | `data/jaldhrishti.db` (zones, shelters, verification history, SOS queue) |
| Production Spatial Option | PostgreSQL / PostGIS (`15-3.3`) | Containerized specification in `docker-compose.yml` & `schema.sql` |

---

## 5. Earth Observation & Spatial Data Sources

| Dataset | Role |
|---|---|
| **NASA SRTM 30m DEM** | Terrain elevation and slope features |
| **HydroSHEDS HydroRIVERS** | River centerlines, distance to river, drainage density |
| **CHIRPS Daily `0.05°`** | 7-day, 15-day, and 30-day antecedent cumulative rainfall |
| **Global Flood Database v1 (MODIS / GEE)** | `27` historical Assam flood event labels (`2000–2018`) |
| **OpenStreetMap (`guwahati_roads.graphml`)** | Guwahati road network graph & street geometries |

---

## 6. Testing & Quality Assurance

- **Backend Suite:** `pytest` `9.2.0` (`79 passed` across `backend/`)
- **Frontend Build Verification:** `vite build` (`npm --prefix frontend run build`)
