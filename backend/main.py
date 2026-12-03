"""
backend/main.py - FastAPI Application for JALDHRISHTI.
Smart India Hackathon (Team Enigma)

Serves:
- /health: System health and model status
- /predict: Single zone real-time flood risk prediction
- /predict/batch: Batch prediction
- /zones: Scored 1km grid zones in GeoJSON format (Kamrup Metropolitan demo district by default)
- /zones/{zone_id}: Detailed zone evaluation
- /shelters: Verified relief shelters with capacity and DEM elevation
- /sos: Citizen distress calls query and submission
- /model/metrics: Real measured ML validation metrics (GroupKFold)
"""

from contextlib import asynccontextmanager
from datetime import datetime, timedelta
from typing import Optional, List, Dict, Any
import os
from fastapi import FastAPI, HTTPException, Query, Depends, Header
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles
from sqlalchemy.orm import Session

from backend.schemas import (
    ZonePredictionRequest,
    ZonePredictionResponse,
    BatchPredictionRequest,
    BatchPredictionResponse,
    HealthResponse,
    ShelterResponse,
    ShelterOccupancyReportRequest,
    VerifyEntityRequest,
    UnverifyEntityRequest,
    VerificationLogItem,
    VerificationSummaryResponse,
    SOSCreateRequest,
    SOSResponse,
    RouteRequest,
    RouteResponse,
    ShelterRecommendationRequest,
    ShelterRecommendationResponse,
    SOSTriageUpdateRequest,
    SOSTriageResponse,
    SOSTrackResponse,
    SimulationRequest,
    SimulationResponse,
    SimulationPreset
)
from backend import model_service
from backend.routing.router import find_safe_route
from backend.routing.graph_service import graph_service
from backend.shelters.recommender import recommend_shelters, MAX_DISTANCE_KM
from backend.shelters.verification import (
    compute_data_status,
    build_shelter_verification_fields,
    build_shelter_occupancy_fields,
)
from backend.sos.triage import (
    calculate_urgency_score,
    generate_sos_reference_code,
    get_triage_queue,
    update_rescue_status,
)
from backend.simulation.simulator import run_flood_simulation, SIMULATION_PRESETS
from backend.db.session import get_db, init_db
from backend.db.models import Shelter, SOSRequest, SOSStatusHistory, Zone, VerificationLog
from ml.config import STUDY_DISTRICTS, FEATURE_COLUMNS


@asynccontextmanager
async def lifespan(app: FastAPI):
    """Pre-load model, cached static features, database, and routing graph on startup."""
    print("[FastAPI] Initializing JALDHRISHTI backend service...")
    try:
        model_service.load_model_and_data()
        init_db()
        graph_service.build_graph(
            model_service._STATIC_FEATURES_DF,
            model_service._GRID_GEOJSON
        )
        print("[FastAPI] Model, database, and routing network initialized successfully.")
    except Exception as e:
        print(f"[FastAPI] Warning: Failed to pre-load services on startup: {e}")
    yield
    print("[FastAPI] Shutting down JALDHRISHTI backend service.")


app = FastAPI(
    title="JALDHRISHTI API",
    description=(
        "AI/ML-Powered Flood Prediction and Safe Evacuation Platform. "
        "SIH Prototype by Team Enigma. Predicts 0-100 flood risk scores per 1 km zone "
        "using calibrated machine learning on real satellite and hydrological data."
    ),
    version="1.0.0",
    lifespan=lifespan
)

# Enable CORS for React/Vite frontend development
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Mount built React frontend at /dashboard if production build exists
FRONTEND_DIST_PATH = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "frontend", "dist")
if os.path.exists(FRONTEND_DIST_PATH):
    app.mount("/dashboard", StaticFiles(directory=FRONTEND_DIST_PATH, html=True), name="dashboard")


@app.get("/", tags=["General"])
def root():
    """Welcome endpoint providing platform overview and API links."""
    return {
        "platform": "JALDHRISHTI",
        "tagline": "AI/ML Flood Prediction & Safe Evacuation Platform",
        "team": "Team Enigma (Smart India Hackathon)",
        "version": "1.0.0",
        "docs_url": "/docs",
        "dashboard_ui": "/dashboard",
        "demo_district": "Kamrup Metropolitan (Guwahati)",
        "endpoints": {
            "dashboard": "/dashboard (Interactive React + Leaflet UI)",
            "health": "/health",
            "predict": "/predict (POST)",
            "zones": "/zones?district=Kamrup%20Metropolitan (GET)",
            "route": "/route (GET/POST)",
            "shelters": "/shelters (GET)",
            "shelter_recommendation": "/shelters/recommend (GET/POST)",
            "sos": "/sos (GET/POST)",
            "sos_triage": "/sos/triage (GET)",
            "simulate": "/simulate (POST)",
            "simulation_presets": "/simulate/presets (GET)",
            "districts": "/districts (GET)",
            "metrics": "/model/metrics (GET)"
        }
    }


@app.get("/health", response_model=HealthResponse, tags=["General"])
def health_check():
    """Health check endpoint reporting model status and available zones."""
    try:
        model_service.ensure_loaded()
        is_loaded = model_service._MODEL_PAYLOAD is not None
        model_name = model_service._MODEL_PAYLOAD.get("base_model_name", "Random Forest")
        total_zones = len(model_service._STATIC_FEATURES_DF)
        status = "healthy"
    except Exception:
        is_loaded = False
        model_name = "Unavailable"
        total_zones = 0
        status = "degraded"

    return HealthResponse(
        status=status,
        platform="JALDHRISHTI",
        team="Team Enigma",
        model_loaded=is_loaded,
        model_name=model_name,
        feature_columns=FEATURE_COLUMNS,
        total_grid_zones=total_zones,
        demo_district="Kamrup Metropolitan"
    )


@app.get("/districts", tags=["Spatial Data"])
def get_available_districts():
    """Returns the list of study districts available in the system."""
    return {
        "count": len(STUDY_DISTRICTS),
        "demo_district": "Kamrup Metropolitan",
        "districts": STUDY_DISTRICTS
    }


@app.post("/predict", response_model=ZonePredictionResponse, tags=["Inference"])
def predict_zone_risk(request: ZonePredictionRequest):
    """
    Predicts calibrated flood risk score (0-100) for a given set of physical features.
    Strictly uses region-neutral physical variables (elevation, slope, river proximity, rainfall).
    """
    try:
        features_dict = request.model_dump()
        score, level, confidence = model_service.predict_single(features_dict)
        model_name = model_service._MODEL_PAYLOAD.get("base_model_name", "Random Forest")

        return ZonePredictionResponse(
            risk_score=score,
            risk_level=level,
            confidence=confidence,
            input_summary=features_dict,
            model_name=model_name
        )
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Inference error: {str(e)}")


@app.post("/predict/batch", response_model=BatchPredictionResponse, tags=["Inference"])
def predict_batch_risk(request: BatchPredictionRequest):
    """Batch prediction endpoint for multiple zones simultaneously."""
    try:
        results = []
        for zone_req in request.zones:
            f_dict = zone_req.model_dump()
            score, level, confidence = model_service.predict_single(f_dict)
            results.append(ZonePredictionResponse(
                risk_score=score,
                risk_level=level,
                confidence=confidence,
                input_summary=f_dict,
                model_name=model_service._MODEL_PAYLOAD.get("base_model_name", "Random Forest")
            ))
        return BatchPredictionResponse(count=len(results), predictions=results)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Batch inference error: {str(e)}")


@app.get("/zones", tags=["Spatial Data"])
def get_risk_zones(
    district: Optional[str] = Query("Kamrup Metropolitan", description="District name or 'all'"),
    rain_7d: Optional[float] = Query(None, description="7-day cumulative rainfall in mm (optional, uses baseline if omitted)"),
    rain_15d: Optional[float] = Query(None, description="15-day cumulative rainfall in mm (optional)"),
    rain_30d: Optional[float] = Query(None, description="30-day cumulative rainfall in mm (optional)"),
    simulated: bool = Query(False, description="Flag indicating if the rainfall scenario is simulated")
):
    """
    Returns a GeoJSON FeatureCollection of 1 km grid zones with real-time ML-predicted risk scores.
    Ideal for direct visualization in Leaflet.js / React map components.
    """
    try:
        geojson = model_service.get_zones_with_risk(
            district=district,
            rain_7d=rain_7d,
            rain_15d=rain_15d,
            rain_30d=rain_30d,
            simulated=simulated
        )
        return JSONResponse(content=geojson)
    except ValueError as ve:
        raise HTTPException(status_code=404, detail=str(ve))
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Error computing zone risk scores: {str(e)}")


@app.get("/zones/{zone_id}", tags=["Spatial Data"])
def get_single_zone_details(
    zone_id: str,
    rain_7d: Optional[float] = Query(None, description="Optional override 7-day rainfall"),
    rain_15d: Optional[float] = Query(None, description="Optional override 15-day rainfall"),
    rain_30d: Optional[float] = Query(None, description="Optional override 30-day rainfall"),
    simulated: bool = Query(False, description="Simulation flag")
):
    """Returns detailed terrain parameters, coordinates, and calculated risk score for a single zone."""
    try:
        zone_info = model_service.get_single_zone_info(
            zone_id=zone_id,
            rain_7d=rain_7d,
            rain_15d=rain_15d,
            rain_30d=rain_30d,
            simulated=simulated
        )
        return zone_info
    except ValueError as ve:
        raise HTTPException(status_code=404, detail=str(ve))
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Error retrieving zone '{zone_id}': {str(e)}")


# ===========================================================================
# Step 3 Endpoints: Shelters, Verification Workflow, and SOS Requests
# ===========================================================================

STALE_AFTER_DAYS = int(os.getenv("STALE_AFTER_DAYS", "7"))
AUTHORITY_API_KEY = os.getenv("AUTHORITY_API_KEY", "jaldhrishti-authority-dev-secret")


def require_authority(x_authority_key: Optional[str] = Header(None, alias="X-Authority-Key")):
    """
    Authority endpoint shared-secret authentication dependency.
    Validates X-Authority-Key against AUTHORITY_API_KEY environment variable.
    NOTE: This shared-secret header is for development/SIH evaluation demonstration and is NOT production-grade auth.
    """
    expected_key = os.getenv("AUTHORITY_API_KEY", "jaldhrishti-authority-dev-secret")
    if not x_authority_key or x_authority_key != expected_key:
        raise HTTPException(
            status_code=401,
            detail="Unauthorized: Missing or invalid X-Authority-Key header. Shared-secret required for emergency authority operations."
        )
    return x_authority_key


@app.get("/shelters", response_model=List[ShelterResponse], tags=["Shelters"])
def get_shelters(
    district: Optional[str] = Query("Kamrup Metropolitan", description="Filter by district"),
    status: Optional[str] = Query(None, description="Filter by status: Active, Full, Inactive"),
    db: Session = Depends(get_db)
):
    """
    Returns emergency relief shelters with real measured elevations, capacities, and occupancies.
    Computes real-time data_status (verified, stale, unverified) at read time.
    NOTE: Shelter verification confirms facility existence and location only; capacity and occupancy are DEMO DATA.
    """
    query = db.query(Shelter)
    if district and district.lower() != "all":
        query = query.filter(Shelter.district.ilike(district.strip()))
    if status:
        query = query.filter(Shelter.status.ilike(status.strip()))

    shelters = query.all()
    results = []
    for s in shelters:
        d = s.to_dict()
        d.update(build_shelter_verification_fields(s))
        d.update(build_shelter_occupancy_fields(s))
        results.append(d)
    return results


@app.post("/api/shelters/{shelter_id}/occupancy", tags=["Shelters"])
def update_shelter_manual_occupancy(
    shelter_id: int,
    payload: ShelterOccupancyReportRequest,
    db: Session = Depends(get_db),
    auth: str = Depends(require_authority)
):
    """
    Records an optional authority-entered manual occupancy report with reporter & timestamp.
    Verification status is never altered by occupancy updates.
    """
    shelter = db.query(Shelter).filter(Shelter.id == shelter_id).first()
    if not shelter:
        raise HTTPException(status_code=404, detail=f"Shelter with id {shelter_id} not found.")

    reporter = (payload.reported_by or "").strip()
    if len(reporter) < 2:
        raise HTTPException(status_code=400, detail="reported_by is required.")

    if payload.reported_occupancy is not None:
        if payload.reported_occupancy < 0 or payload.reported_occupancy > shelter.capacity:
            raise HTTPException(
                status_code=400,
                detail=f"reported_occupancy must be between 0 and capacity ({shelter.capacity})."
            )
        shelter.reported_occupancy = payload.reported_occupancy
        shelter.occupancy_reported_by = reporter
        shelter.occupancy_reported_at = datetime.utcnow()
    else:
        shelter.reported_occupancy = None
        shelter.occupancy_reported_by = None
        shelter.occupancy_reported_at = None

    db.commit()
    db.refresh(shelter)
    d = shelter.to_dict()
    d.update(build_shelter_verification_fields(shelter))
    d.update(build_shelter_occupancy_fields(shelter))
    return {"status": "success", "entity": d}


# ---------------------------------------------------------------------------
# Phase 1: Verification Workflow Endpoints
# ---------------------------------------------------------------------------

@app.post("/api/verify/{entity_type}/{entity_id}", tags=["Verification"])
def verify_entity(
    entity_type: str,
    entity_id: str,
    payload: VerifyEntityRequest,
    db: Session = Depends(get_db),
    auth: str = Depends(require_authority)
):
    """
    Verifies an emergency entity (shelter, road, contact) by an authorized authority.
    Requires who (`verified_by`), `source`, and `verified_date` (YYYY-MM-DD).
    Records `is_demo` when triggered from demo/test actions and NEVER modifies capacity or occupancy.
    """
    etype = entity_type.lower().strip()
    if etype not in ["shelter", "road", "contact"]:
        raise HTTPException(status_code=400, detail=f"Unsupported entity_type '{entity_type}'. Must be shelter, road, or contact.")

    if not payload.verified_by or not payload.verified_by.strip():
        raise HTTPException(status_code=400, detail="verified_by is required.")
    if not payload.source or not payload.source.strip():
        raise HTTPException(status_code=400, detail="source is required.")
    if not payload.verified_date or not payload.verified_date.strip():
        raise HTTPException(status_code=400, detail="verified_date (YYYY-MM-DD) is required.")

    raw_date = payload.verified_date.strip()
    try:
        parsed_date = datetime.strptime(raw_date, "%Y-%m-%d")
    except ValueError:
        raise HTTPException(status_code=400, detail="verified_date must be in YYYY-MM-DD format.")

    now = datetime.utcnow()
    verified_at_dt = now if raw_date == now.strftime("%Y-%m-%d") else parsed_date.replace(hour=12, minute=0, second=0)
    verifier_name = payload.verified_by.strip()
    source_str = payload.source.strip()
    note_str = payload.note.strip() if payload.note else None
    is_demo_flag = bool(payload.is_demo)

    if etype == "shelter":
        try:
            s_id = int(entity_id)
        except ValueError:
            raise HTTPException(status_code=400, detail="Shelter ID must be an integer.")

        shelter = db.query(Shelter).filter(Shelter.id == s_id).first()
        if not shelter:
            raise HTTPException(status_code=404, detail=f"Shelter with id {s_id} not found.")

        shelter.verification_status = "verified"
        shelter.verified_by = verifier_name
        shelter.verified_at = verified_at_dt
        shelter.verified_date = raw_date
        shelter.verification_source = source_str
        shelter.verification_note = note_str
        shelter.verification_is_demo = is_demo_flag

        # Append to append-only audit log
        log_entry = VerificationLog(
            entity_type="shelter",
            entity_id=str(s_id),
            action="verify",
            by=verifier_name,
            at=now,
            verified_date=raw_date,
            source=source_str,
            note=note_str,
            is_demo=is_demo_flag,
        )
        db.add(log_entry)
        db.commit()
        db.refresh(shelter)

        d = shelter.to_dict()
        d.update(build_shelter_verification_fields(shelter))
        d.update(build_shelter_occupancy_fields(shelter))
        d["disclaimer"] = "Shelter verification confirms existence and location only; never alters capacity or occupancy."
        return {
            "status": "success",
            "message": f"Shelter #{s_id} ({shelter.name}) verified successfully.",
            "entity": d
        }
    else:
        log_entry = VerificationLog(
            entity_type=etype,
            entity_id=str(entity_id),
            action="verify",
            by=verifier_name,
            at=now,
            verified_date=raw_date,
            source=source_str,
            note=note_str,
            is_demo=is_demo_flag,
        )
        db.add(log_entry)
        db.commit()
        return {
            "status": "success",
            "message": f"{etype.capitalize()} '{entity_id}' verification logged.",
            "entity_type": etype,
            "entity_id": str(entity_id),
            "data_status": compute_data_status("verified", verified_at_dt)
        }


@app.post("/api/unverify/{entity_type}/{entity_id}", tags=["Verification"])
def unverify_entity(
    entity_type: str,
    entity_id: str,
    payload: UnverifyEntityRequest,
    db: Session = Depends(get_db),
    auth: str = Depends(require_authority)
):
    """
    Revokes verification for an entity and resets status to unverified.
    Appends an 'unverify' action entry to append-only verification_log.
    """
    etype = entity_type.lower().strip()
    if etype not in ["shelter", "road", "contact"]:
        raise HTTPException(status_code=400, detail=f"Unsupported entity_type '{entity_type}'. Must be shelter, road, or contact.")

    if not payload.by or not payload.by.strip():
        raise HTTPException(status_code=400, detail="by is required to record who revoked verification.")

    now = datetime.utcnow()
    revoker_name = payload.by.strip()
    note_str = payload.note.strip() if payload.note else None

    if etype == "shelter":
        try:
            s_id = int(entity_id)
        except ValueError:
            raise HTTPException(status_code=400, detail="Shelter ID must be an integer.")

        shelter = db.query(Shelter).filter(Shelter.id == s_id).first()
        if not shelter:
            raise HTTPException(status_code=404, detail=f"Shelter with id {s_id} not found.")

        shelter.verification_status = "unverified"
        shelter.verified_by = None
        shelter.verified_at = None
        shelter.verified_date = None
        shelter.verification_source = None
        shelter.verification_note = note_str
        shelter.verification_is_demo = False

        # Append to append-only audit log
        log_entry = VerificationLog(
            entity_type="shelter",
            entity_id=str(s_id),
            action="unverify",
            by=revoker_name,
            at=now,
            source=None,
            note=note_str,
            is_demo=False,
        )
        db.add(log_entry)
        db.commit()
        db.refresh(shelter)

        d = shelter.to_dict()
        d.update(build_shelter_verification_fields(shelter))
        d.update(build_shelter_occupancy_fields(shelter))
        return {
            "status": "success",
            "message": f"Verification revoked for shelter #{s_id} ({shelter.name}).",
            "entity": d
        }
    else:
        log_entry = VerificationLog(
            entity_type=etype,
            entity_id=str(entity_id),
            action="unverify",
            by=revoker_name,
            at=now,
            source=None,
            note=note_str
        )
        db.add(log_entry)
        db.commit()
        return {
            "status": "success",
            "message": f"{etype.capitalize()} '{entity_id}' unverified.",
            "entity_type": etype,
            "entity_id": str(entity_id),
            "data_status": "unverified"
        }


@app.get("/api/verification/summary", response_model=VerificationSummaryResponse, tags=["Verification"])
def get_verification_summary(
    entity_type: str = Query("shelter", description="Entity type: shelter, road, contact"),
    district: Optional[str] = Query("Kamrup Metropolitan", description="District context"),
    db: Session = Depends(get_db)
):
    """
    Returns summary statistics for verification workflow.
    Counts verified (fresh), stale, and unverified records using STALE_AFTER_DAYS.
    """
    etype = entity_type.lower().strip()
    stale_days = int(os.getenv("STALE_AFTER_DAYS", "7"))

    if etype == "shelter":
        query = db.query(Shelter)
        if district and district.lower() != "all":
            query = query.filter(Shelter.district.ilike(district.strip()))
        shelters = query.all()

        v_count = 0
        s_count = 0
        u_count = 0

        for s in shelters:
            status = compute_data_status(s.verification_status, s.verified_at, stale_days)
            if status == "verified":
                v_count += 1
            elif status == "stale":
                s_count += 1
            else:
                u_count += 1

        return {
            "entity_type": "shelter",
            "total": len(shelters),
            "verified": v_count,
            "stale": s_count,
            "unverified": u_count,
            "stale_after_days": stale_days,
            "data_note": "Verification confirms facility existence and location only; capacity and occupancy are DEMO DATA."
        }
    else:
        logs = db.query(VerificationLog).filter(VerificationLog.entity_type == etype).all()
        return {
            "entity_type": etype,
            "total": len(logs),
            "verified": len([l for l in logs if l.action == "verify"]),
            "stale": 0,
            "unverified": len([l for l in logs if l.action == "unverify"]),
            "stale_after_days": stale_days,
            "data_note": "Log-based verification summary."
        }


@app.get("/api/verification/history/{entity_type}/{entity_id}", response_model=List[VerificationLogItem], tags=["Verification"])
def get_verification_history(
    entity_type: str,
    entity_id: str,
    db: Session = Depends(get_db)
):
    """
    Returns the append-only audit trail for a specific entity.
    """
    logs = db.query(VerificationLog).filter(
        VerificationLog.entity_type == entity_type.lower().strip(),
        VerificationLog.entity_id == str(entity_id).strip()
    ).order_by(VerificationLog.at.desc()).limit(20).all()

    return [l.to_dict() for l in logs]



@app.get("/shelters/recommend", response_model=ShelterRecommendationResponse, tags=["Shelters"])
def recommend_safe_shelters(
    lat: float = Query(..., ge=20.0, le=30.0, description="Citizen GPS latitude"),
    lon: float = Query(..., ge=88.0, le=97.0, description="Citizen GPS longitude"),
    district: str = Query("Kamrup Metropolitan", description="District context"),
    limit: int = Query(3, ge=1, le=10, description="Number of recommendations"),
    max_distance_km: float = Query(MAX_DISTANCE_KM, ge=1.0, le=100.0, description="Search radius in km"),
    include_route: bool = Query(True, description="Whether to include safe evacuation path to top shelter"),
    rain_7d: Optional[float] = Query(None, description="Optional 7-day rainfall scenario"),
    rain_15d: Optional[float] = Query(None, description="Optional 15-day rainfall scenario"),
    rain_30d: Optional[float] = Query(None, description="Optional 30-day rainfall scenario"),
    simulated: bool = Query(False, description="Whether scenario is simulated"),
    db: Session = Depends(get_db)
):
    """
    Evaluates and ranks emergency relief shelters by multi-criteria suitability:
    proximity, enclosing zone flood risk, SRTM DEM elevation, and available bed capacity.
    """
    try:
        recommendations = recommend_shelters(
            lat=lat,
            lon=lon,
            db=db,
            district=district,
            limit=limit,
            max_distance_km=max_distance_km,
            include_route=include_route,
            rain_7d=rain_7d,
            rain_15d=rain_15d,
            rain_30d=rain_30d,
            simulated=simulated
        )
        return recommendations
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Error recommending shelters: {str(e)}")


@app.post("/shelters/recommend", response_model=ShelterRecommendationResponse, tags=["Shelters"])
def recommend_safe_shelters_post(
    request: ShelterRecommendationRequest,
    db: Session = Depends(get_db)
):
    """
    POST variant for shelter recommendation accepting JSON request payload.
    """
    try:
        recommendations = recommend_shelters(
            lat=request.lat,
            lon=request.lon,
            db=db,
            district=request.district,
            limit=request.limit,
            max_distance_km=request.max_distance_km,
            include_route=request.include_route,
            rain_7d=request.rain_7d,
            rain_15d=request.rain_15d,
            rain_30d=request.rain_30d,
            simulated=request.simulated
        )
        return recommendations
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Error recommending shelters: {str(e)}")



@app.get("/sos", response_model=List[SOSResponse], tags=["SOS Management"])
def get_sos_requests(
    status: Optional[str] = Query(None, description="Filter by status: Pending, Dispatched, Rescued, Cancelled"),
    db: Session = Depends(get_db)
):
    """
    Returns citizen SOS distress requests prioritized by urgency score (descending).
    All demo/test records are labeled is_simulated=True per Rule 3.
    """
    query = db.query(SOSRequest)
    if status:
        query = query.filter(SOSRequest.status.ilike(status.strip()))

    # Order by urgency score descending (most urgent first)
    requests = query.order_by(SOSRequest.urgency_score.desc()).all()
    return [r.to_dict() for r in requests]


@app.post("/sos", response_model=SOSResponse, status_code=201, tags=["SOS Management"])
def submit_sos_request(
    request: SOSCreateRequest,
    db: Session = Depends(get_db)
):
    """
    Allows citizens or field volunteers to submit an emergency rescue request.
    Computes calibrated urgency score based on water depth, medical emergency, infants, elderly,
    group size, and enclosing zone flood risk.
    """
    try:
        # 1. Assign enclosing zone if coordinates match our grid
        assigned_zone = None
        zone_risk = 15.0  # Safe default baseline
        if model_service._GRID_GEOJSON is not None:
            from shapely.geometry import Point, shape
            pt = Point(request.lon, request.lat)
            for feat in model_service._GRID_GEOJSON.get("features", []):
                geom = shape(feat["geometry"])
                if geom.contains(pt) or geom.distance(pt) < 0.005:
                    assigned_zone = feat["properties"]["zone_id"]
                    zone_risk = feat["properties"].get("risk_score", 15.0)
                    break

        # 2. Calculate comprehensive urgency score
        urgency = calculate_urgency_score(
            water_depth_level=request.water_depth_level,
            has_medical_emergency=request.has_medical_emergency,
            has_infants=request.has_infants,
            has_elderly=request.has_elderly,
            people_count=request.people_count,
            zone_risk_score=zone_risk
        )

        ref_code = generate_sos_reference_code(db)
        sos_record = SOSRequest(
            citizen_name=request.citizen_name,
            phone=request.phone,
            lat=request.lat,
            lon=request.lon,
            zone_id=assigned_zone,
            people_count=request.people_count,
            has_elderly=request.has_elderly,
            has_infants=request.has_infants,
            has_medical_emergency=request.has_medical_emergency,
            water_depth_level=request.water_depth_level,
            urgency_score=urgency,
            status="Received",
            reference_code=ref_code,
            updated_by="citizen_submission",
            notes=request.notes,
            is_simulated=request.is_simulated  # Explicitly preserve simulation flag
        )
        db.add(sos_record)
        db.flush()
        db.add(SOSStatusHistory(
            sos_id=sos_record.id,
            from_status=None,
            to_status="Received",
            updated_by="citizen_submission",
            note=request.notes
        ))
        db.commit()
        db.refresh(sos_record)
        return sos_record.to_dict()
    except Exception as e:
        db.rollback()
        raise HTTPException(status_code=500, detail=f"Failed to submit SOS request: {str(e)}")


@app.get("/sos/triage", response_model=SOSTriageResponse, tags=["SOS Management"])
def get_sos_triage_dashboard(
    status: Optional[str] = Query(None, description="Filter by status: Pending, Dispatched, Rescued, Cancelled, or all"),
    priority: Optional[str] = Query(None, description="Filter by priority: Critical, High, Moderate, Low, or all"),
    district: str = Query("Kamrup Metropolitan", description="Target district"),
    db: Session = Depends(get_db)
):
    """
    Emergency Authority Command Dashboard endpoint:
    Returns the real-time rescue triage queue sorted by life-safety urgency score.
    Associates each distress call with nearest active shelter for evacuee transport.
    """
    try:
        triage_data = get_triage_queue(
            db=db,
            status_filter=status,
            priority_filter=priority,
            district=district
        )
        return triage_data
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to fetch triage queue: {str(e)}")


@app.get("/sos/track/{reference_code}", response_model=SOSTrackResponse, tags=["SOS Management"])
def track_citizen_sos_request(
    reference_code: str,
    db: Session = Depends(get_db)
):
    """
    Privacy-scoped citizen SOS tracking endpoint looked up strictly by reference code.
    Returns status timeline without exposing phone numbers, names, or other requests.
    """
    norm_code = (reference_code or "").strip().upper()
    if not norm_code or not norm_code.startswith("JLD-") or len(norm_code) < 8:
        raise HTTPException(
            status_code=404,
            detail="Reference code not found. Check your code or submit a new demo SOS."
        )

    req = db.query(SOSRequest).filter(SOSRequest.reference_code == norm_code).first()
    if not req:
        raise HTTPException(
            status_code=404,
            detail="Reference code not found. Check your code or submit a new demo SOS."
        )

    timeline = [
        {
            "status": h.to_status,
            "changed_at": h.changed_at.isoformat() if h.changed_at else None,
            "updated_by": "Citizen submission" if h.updated_by == "citizen_submission" else h.updated_by,
        }
        for h in (req.history or [])
    ]
    if not timeline:
        timeline = [{
            "status": req.status,
            "changed_at": (req.updated_at or req.created_at).isoformat() if (req.updated_at or req.created_at) else None,
            "updated_by": req.updated_by or "Control room",
        }]

    return {
        "reference_code": req.reference_code,
        "status": req.status,
        "assigned_team": req.assigned_team,
        "estimated_eta_min": req.estimated_eta_min,
        "updated_at": req.updated_at.isoformat() if req.updated_at else None,
        "timeline": timeline,
        "demo_notice": "Demo status. No team is dispatched. In a real emergency, call 112."
    }


@app.get("/sos/{sos_id}", response_model=SOSResponse, tags=["SOS Management"])
def get_single_sos_request(
    sos_id: int,
    db: Session = Depends(get_db)
):
    """Retrieves details of a specific SOS distress call by ID."""
    req = db.query(SOSRequest).filter(SOSRequest.id == sos_id).first()
    if not req:
        raise HTTPException(status_code=404, detail=f"SOS request #{sos_id} not found.")
    return req.to_dict()


@app.patch("/sos/{sos_id}/status", response_model=SOSResponse, tags=["SOS Management"])
def update_sos_dispatch_status(
    sos_id: int,
    update_data: SOSTriageUpdateRequest,
    db: Session = Depends(get_db)
):
    """
    Updates the operational demo lifecycle status, assigns a rescue unit, and sets ETA.
    Enforces allowed state transitions and logs updated_by + timestamp.
    """
    try:
        updated_req = update_rescue_status(
            sos_id=sos_id,
            status=update_data.status,
            db=db,
            updated_by=update_data.updated_by,
            assigned_team=update_data.assigned_team,
            estimated_eta_min=update_data.estimated_eta_min,
            notes=update_data.notes
        )
        return updated_req.to_dict()
    except KeyError as ke:
        raise HTTPException(status_code=404, detail=str(ke))
    except ValueError as ve:
        raise HTTPException(status_code=400, detail=str(ve))
    except Exception as e:
        db.rollback()
        raise HTTPException(status_code=500, detail=f"Failed to update SOS status: {str(e)}")



# ===========================================================================
# Step 4 Endpoints: Safe Evacuation Routing
# ===========================================================================

@app.post("/route", response_model=RouteResponse, tags=["Routing"])
def calculate_evacuation_route(request: RouteRequest):
    """
    Computes both shortest path and flood-safe evacuation path between two GPS coordinates.
    Weight costs penalize roads traversing high-risk flood zones and completely blocks critical zones (risk >= 75).
    """
    try:
        result = find_safe_route(
            start_lat=request.start_lat,
            start_lon=request.start_lon,
            end_lat=request.end_lat,
            end_lon=request.end_lon,
            alpha_penalty=request.alpha_penalty,
            district=request.district,
            rain_7d=request.rain_7d,
            rain_15d=request.rain_15d,
            rain_30d=request.rain_30d,
            simulated=request.simulated
        )
        return result
    except ValueError as ve:
        raise HTTPException(status_code=400, detail=str(ve))
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Routing calculation error: {str(e)}")


@app.get("/route", response_model=RouteResponse, tags=["Routing"])
def get_evacuation_route(
    start_lat: float = Query(..., ge=20.0, le=30.0, description="Start latitude"),
    start_lon: float = Query(..., ge=88.0, le=97.0, description="Start longitude"),
    end_lat: float = Query(..., ge=20.0, le=30.0, description="Destination latitude"),
    end_lon: float = Query(..., ge=88.0, le=97.0, description="Destination longitude"),
    alpha_penalty: float = Query(15.0, ge=1.0, le=100.0, description="Risk penalty factor"),
    district: str = Query("Kamrup Metropolitan", description="Routing district"),
    rain_7d: Optional[float] = Query(None, description="Optional 7d rainfall"),
    rain_15d: Optional[float] = Query(None, description="Optional 15d rainfall"),
    rain_30d: Optional[float] = Query(None, description="Optional 30d rainfall"),
    simulated: bool = Query(False, description="Simulation flag")
):
    """
    Convenience GET endpoint for calculating evacuation routes directly via URL query parameters.
    """
    try:
        result = find_safe_route(
            start_lat=start_lat,
            start_lon=start_lon,
            end_lat=end_lat,
            end_lon=end_lon,
            alpha_penalty=alpha_penalty,
            district=district,
            rain_7d=rain_7d,
            rain_15d=rain_15d,
            rain_30d=rain_30d,
            simulated=simulated
        )
        return result
    except ValueError as ve:
        raise HTTPException(status_code=400, detail=str(ve))
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Routing calculation error: {str(e)}")


# ===========================================================================
# Step 7 Endpoints: What-If Flood Scenario Simulation
# ===========================================================================

@app.get("/simulate/presets", response_model=List[SimulationPreset], tags=["Simulation"])
def get_simulation_presets():
    """
    Returns preconfigured what-if disaster simulation presets for authority drills.
    Includes Monsoon Normal, Heavy Monsoon Surge, Extreme Cloudburst, and 100-Year Century Flood.
    """
    return SIMULATION_PRESETS


@app.post("/simulate", response_model=SimulationResponse, tags=["Simulation"])
def execute_flood_simulation(
    request: SimulationRequest,
    db: Session = Depends(get_db)
):
    """
    Executes a dynamic what-if disaster simulation:
    Re-scores all 1 km grid zones with hypothetical rainfall parameters,
    identifies road corridors severed, compromises to relief shelters, and SOS vulnerability shifts.
    Output is strictly tagged 'simulated': true per Rule 3.
    """
    try:
        result = run_flood_simulation(
            rain_7d_mm=request.rain_7d_mm,
            rain_15d_mm=request.rain_15d_mm,
            rain_30d_mm=request.rain_30d_mm,
            scenario_name=request.scenario_name,
            district=request.district,
            db=db,
            baseline_7d=request.baseline_7d,
            baseline_15d=request.baseline_15d,
            baseline_30d=request.baseline_30d
        )
        return result
    except ValueError as ve:
        raise HTTPException(status_code=400, detail=str(ve))
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Simulation execution error: {str(e)}")




@app.get("/model/metrics", tags=["Machine Learning"])
def get_model_evaluation_metrics():
    """
    Returns the real measured validation metrics from 5-fold District GroupKFold.
    Includes Precision, Recall, F1, ROC-AUC, Brier calibration score, and feature importances.
    """
    try:
        metadata = model_service.get_model_metadata()
        return metadata
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Error loading model metrics: {str(e)}")


# ===========================================================================
# Multi-Agent AI Decision-Support System Endpoints
# ===========================================================================
from backend.agents.schemas import AgentQueryRequest, AgentQueryResponse, AlertReviewRequest
from backend.agents.coordinator import run_emergency_coordinator
from backend.agents.guardrails import sanitize_untrusted_text


@app.post("/api/alerts/review", tags=["Multi-Agent System"])
def log_alert_review(
    request: AlertReviewRequest,
    db: Session = Depends(get_db),
    auth: str = Depends(require_authority),
):
    """
    Logs human reviewer sign-off for a copy-only AI-drafted alert into the append-only audit log.
    No sending or publishing takes place.
    """
    reviewer = sanitize_untrusted_text(request.reviewer_name, max_len=80)
    if len(reviewer) < 2:
        raise HTTPException(status_code=400, detail="Valid reviewer_name is required.")

    now = datetime.utcnow()
    entity_id = request.zone_id or request.district or "unknown"
    excerpt = sanitize_untrusted_text(request.draft_excerpt, max_len=180)
    note_parts = [f"Reviewed {request.channel}/{request.language} draft: {excerpt}"]
    if request.note:
        note_parts.append(f"Note: {sanitize_untrusted_text(request.note, max_len=120)}")

    log_entry = VerificationLog(
        entity_type="alert_draft",
        entity_id=str(entity_id),
        action="reviewed",
        by=reviewer,
        at=now,
        source=f"{request.channel}:{request.language}",
        note=" | ".join(note_parts),
    )
    db.add(log_entry)
    db.commit()
    db.refresh(log_entry)

    return {
        "status": "logged",
        "copy_only": True,
        "audit_id": log_entry.id,
        "entity_type": "alert_draft",
        "entity_id": log_entry.entity_id,
        "reviewed_by": reviewer,
        "reviewed_at": now.isoformat() + "Z",
        "channel": request.channel,
        "language": request.language,
    }


@app.post("/agents/query", response_model=AgentQueryResponse, tags=["Multi-Agent System"])
def query_multi_agent_system(request: AgentQueryRequest):
    """
    Submits a natural language decision-support inquiry to the Multi-Agent System.
    Orchestrated by the Emergency Coordinator Agent using LangGraph, activating:
    - Flood Risk Analyst Agent (Random Forest + SHAP Explainability)
    - Evacuation & Shelter Planner Agent (Road Graph + Shelter Capacity Triage)
    - Conflict Detection, Guardrails, and Actionable Recommendations for Human Review.
    """
    try:
        response = run_emergency_coordinator(request)
        return response
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Multi-Agent execution failed: {str(e)}")


@app.get("/agents/status", tags=["Multi-Agent System"])
def get_agents_status():
    """
    Returns the real-time operational status of all specialist agents and tools.
    """
    return {
        "status": "operational",
        "orchestration_framework": "LangGraph StateGraph",
        "agents": [
            {
                "id": "coordinator",
                "name": "Emergency Coordinator Agent",
                "role": "Intent Routing, Multi-Agent Synthesis & Conflict Validator",
                "status": "ready"
            },
            {
                "id": "risk_analyst",
                "name": "Flood Risk Analyst Agent",
                "role": "Calibrated Random Forest Susceptibility & SHAP Attribution",
                "status": "ready"
            },
            {
                "id": "evacuation_planner",
                "name": "Evacuation & Shelter Planner Agent",
                "role": "NetworkX Risk-Weighted Routing & Shelter Capacity Auditor",
                "status": "ready"
            },
            {
                "id": "scenario_analyst",
                "name": "Scenario / What-If Agent",
                "role": "Hypothetical Rainfall Re-scoring & Preset Comparison (Simulated)",
                "status": "ready"
            },
            {
                "id": "alert_drafter",
                "name": "Citizen Alert Drafting Agent",
                "role": "Copy-Only Multilingual Alert Drafting with Verification & Length Guardrails",
                "status": "ready"
            }
        ],
        "explainability": "SHAP TreeExplainer (Enabled)",
        "guardrails_active": [
            "Risk scores are never interpreted as physical flood probability",
            "Evacuation paths are never extrapolated across unmapped terrain",
            "Scenario outputs carry data_status='simulated' with explicit assumed rainfall",
            "Alert drafting is strictly copy-only; no auto-send or messaging integration exists",
            "All operational actions and drafted alerts require human authority sign-off"
        ]
    }


if __name__ == "__main__":
    import uvicorn
    uvicorn.run("backend.main:app", host="127.0.0.1", port=8000, reload=True)
