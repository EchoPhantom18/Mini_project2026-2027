# JALDHRISHTI (जलदृष्टि)

> **AI/ML-Powered Flood Prediction and Safe Evacuation Routing Platform**  
> *Smart India Hackathon (SIH) Prototype — Team Enigma*

[![FastAPI](https://img.shields.io/badge/FastAPI-0.115+-009688.svg?logo=fastapi)](https://fastapi.tiangolo.com)
[![Python](https://img.shields.io/badge/Python-3.11+-3776AB.svg?logo=python)](https://python.org)
[![scikit-learn](https://img.shields.io/badge/scikit--learn-F7931E.svg?logo=scikitlearn)](https://scikit-learn.org)
[![PostGIS](https://img.shields.io/badge/PostGIS-15--3.3-336791.svg?logo=postgresql)](https://postgis.net)
[![Tests](https://img.shields.io/badge/Tests-52%2F52%20Passing-brightgreen.svg)]()

---

## 📌 Executive Summary

**JALDHRISHTI** is an end-to-end disaster management platform designed for the flood-prone floodplains of Assam, India. It combines calibrated machine learning, satellite remote sensing, hydrological analysis, and risk-weighted graph routing to provide:

1. **Hyperlocal Flood Risk Forecasting**: 0–100 empirical susceptibility index per 1 km × 1 km grid zone (20,464 zones across 7 Assam study districts) based on topography, river proximity, drainage density, and multi-day antecedent rainfall. (Never interpreted as flood probability). Includes per-district reliability badges (High/Moderate/Low) and percentile ranks.
2. **Safe Evacuation Routing**: Dynamic Dijkstra/A* routing where road costs penalize flood susceptibility: follows mapped OSM roads; passability not verified on ground.
3. **Emergency Shelter Recommendation & Verification**: Multi-criteria ranking prioritizing shelters by proximity, demo enclosing zone flood susceptibility, SRTM DEM elevation, and demo bed capacity. Includes an append-only verification workflow confirming physical existence/location.
4. **Citizen SOS Distress Management & Triage**: Authority triage queue with hand-authored demo urgency scores (water depth, elderly, infants, medical emergencies, zone flood susceptibility) with rescue team dispatch management.
5. **Multi-Agent Decision Support**: Emergency Coordinator orchestrating Flood Risk Analyst (with on-demand SHAP attribution) and Evacuation & Shelter Planner. Includes scientific guardrails and the Kamrup urban drainage limitation.

---

## 🛰️ Datasets & Methodology (Strictly Real Data)

All machine learning models are trained exclusively on authentic Earth observation and spatial datasets:
- **NASA SRTM 30m Digital Elevation Model (DEM)**: Terrain elevation, slope, and catchment profiles.
- **HydroSHEDS HydroRIVERS**: River centerline geometries, Euclidean distance to river, and drainage density per grid cell.
- **CHIRPS Daily 0.05° Rainfall**: 7-day, 15-day, and 30-day antecedent cumulative monsoon precipitation.
- **Global Flood Database v1 (MODIS)**: 27 historical flood events (2000–2018) intersecting Assam.
- **Validation**: 5-Fold District-wise `GroupKFold` ensuring models are evaluated on unseen geographic districts.

---

## 🏗️ Architecture & Modules

```
mini_project/
├── backend/
│   ├── main.py              # FastAPI application & REST endpoints
│   ├── model_service.py     # Sub-50ms ML inference engine
│   ├── schemas.py           # Pydantic request/response schemas
│   ├── db/                  # PostgreSQL / PostGIS & SQLite ORM models and seeders
│   ├── routing/             # NetworkX A*/Dijkstra risk-weighted routing engine
│   ├── shelters/            # Multi-criteria shelter ranking engine
│   ├── sos/                 # Urgency scoring, prioritization & dispatch triage
│   ├── simulation/          # What-if scenario modeling & cascade impact engine
│   └── test_*.py            # 52 automated pytest unit & integration tests
├── ml/
│   ├── config.py            # Coordinate reference systems (EPSG:32646), physical features
│   ├── build_features.py    # Spatial feature engineering pipeline
│   ├── train.py             # Random Forest vs XGBoost GroupKFold training & calibration
│   └── flood_risk_model.joblib # Calibrated Random Forest model
├── data/                    # Processed grids, SQLite database, GEE scripts
└── docker-compose.yml       # PostGIS 15 container specification
```

---

## 🚀 Quick Start Guide

### 1. Environment Setup

```bash
# Clone the repository
git clone https://github.com/EchoPhantom18/Mini_project2026-2027.git
cd Mini_project2026-2027

# Install dependencies
pip install fastapi uvicorn pydantic scikit-learn networkx geopandas shapely sqlalchemy pytest
```

### 2. Run the Backend API

```bash
python -m uvicorn backend.main:app --host 127.0.0.1 --port 8000 --reload
```
Interactive Swagger API documentation will be available at:  
👉 **`http://127.0.0.1:8000/docs`**

### 3. Run Automated Tests

```bash
python -m pytest backend/ -v
```
All **52/52 tests** execute in under 10 seconds.

---

## 📡 Key API Endpoints

| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/health` | System health check and model status |
| `POST` | `/predict` | Predicts 0–100 calibrated flood risk susceptibility for physical features (not a probability) |
| `GET` | `/zones` | Returns GeoJSON FeatureCollection with demo zone risk scores, reliability badges & percentile ranks |
| `POST` | `/route` | Computes shortest path vs flood-safe evacuation route (follows mapped OSM roads; passability not verified) |
| `GET` | `/shelters` | Lists designated relief shelters with verification status & demo capacity |
| `GET` | `/shelters/recommend` | Multi-criteria ranking of nearest & safest emergency shelters |
| `POST` | `/api/verify/{type}/{id}` | Authority verification workflow logging physical facility confirmation |
| `POST` | `/api/unverify/{type}/{id}` | Authority revocation workflow resetting facility to unverified |
| `GET` | `/api/verification/summary` | Real-time counts of verified, stale, and unverified facilities |
| `POST` | `/sos` | Submits emergency rescue request with hand-authored demo urgency scoring |
| `GET` | `/sos/triage` | Priority rescue queue for emergency responders with hand-authored demo values |
| `PATCH` | `/sos/{id}/status` | Dispatches rescue unit, sets ETA, and updates operational lifecycle |
| `POST` | `/agents/query` | Multi-Agent AI system with on-demand SHAP and decision-support report |
| `GET` | `/simulate/presets` | Predefined disaster drill simulation presets |
| `POST` | `/simulate` | Executes what-if flood scenario modeling and cascade impact analysis |
| `GET` | `/model/metrics` | Returns measured GroupKFold validation metrics and per-district metrics |

---


