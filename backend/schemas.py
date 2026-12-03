"""
backend/schemas.py - Pydantic Request & Response schemas for JALDHRISHTI API.
"""
from typing import List, Optional, Dict, Any
from pydantic import BaseModel, Field


class ZonePredictionRequest(BaseModel):
    """
    Physical, region-neutral input features required for flood risk prediction.
    Strictly forbids spatial coordinates/district identifiers to prevent leakage.
    """
    elevation_mean: float = Field(..., description="Mean elevation of the zone in meters (SRTM DEM)")
    elevation_min: float = Field(..., description="Minimum elevation of the zone in meters")
    slope_mean: float = Field(..., description="Mean terrain slope in degrees")
    dist_to_river_m: float = Field(..., description="Shortest distance to nearest river centerline in meters")
    drainage_density: float = Field(..., description="River length inside cell / cell area (km/km^2)")
    rain_7d_mm: float = Field(..., description="7-day cumulative rainfall prior to prediction in mm")
    rain_15d_mm: float = Field(..., description="15-day cumulative rainfall prior to prediction in mm")
    rain_30d_mm: float = Field(..., description="30-day cumulative rainfall prior to prediction in mm")

    model_config = {
        "json_schema_extra": {
            "example": {
                "elevation_mean": 45.5,
                "elevation_min": 42.0,
                "slope_mean": 0.45,
                "dist_to_river_m": 250.0,
                "drainage_density": 1.25,
                "rain_7d_mm": 120.0,
                "rain_15d_mm": 240.0,
                "rain_30d_mm": 450.0
            }
        }
    }


class ZonePredictionResponse(BaseModel):
    """Prediction output containing the calibrated flood risk score and risk classification."""
    risk_score: float = Field(..., description="Calibrated flood risk susceptibility index scaled to 0 - 100. Never interpreted as flood probability.")
    risk_level: str = Field(..., description="Classification category: Safe (<25), Moderate (25-50), High (50-75), Critical (75+)")
    confidence: float = Field(..., description="Model confidence score (0.0 to 1.0)")
    input_summary: Dict[str, float] = Field(..., description="Summary of physical features evaluated")
    model_name: str = Field(..., description="Name of the winning model evaluated with GroupKFold")
    reliability_label: Optional[str] = Field(default=None, description="Reliability tier: High, Moderate, Low, Not available")
    reliability_basis: Optional[str] = Field(default=None, description="Basis for reliability: 'district' or 'fold-level'")
    percentile_rank: Optional[float] = Field(default=None, description="Percentile rank (0-100) within the district")


class BatchPredictionRequest(BaseModel):
    """Batch prediction request for multiple zones."""
    zones: List[ZonePredictionRequest]


class BatchPredictionResponse(BaseModel):
    """Batch prediction response."""
    count: int
    predictions: List[ZonePredictionResponse]


class ZoneFeatureProperties(BaseModel):
    """GeoJSON properties for a 1 km grid zone with dynamic risk evaluation."""
    zone_id: str
    district: str
    elevation_mean: float
    elevation_min: float
    slope_mean: float
    dist_to_river_m: float
    drainage_density: float
    rain_7d_mm: float
    rain_15d_mm: float
    rain_30d_mm: float
    risk_score: float
    risk_level: str
    reliability_label: Optional[str] = Field(default="Not available", description="Reliability tier: High, Moderate, Low, Not available")
    reliability_basis: Optional[str] = Field(default="none", description="Basis for reliability rating")
    percentile_rank: Optional[float] = Field(default=None, description="Percentile rank within district")
    centroid_lat: float
    centroid_lon: float
    simulated: bool = False


class HealthResponse(BaseModel):
    """API health status and model metadata."""
    status: str
    platform: str
    team: str
    model_loaded: bool
    model_name: str
    feature_columns: List[str]
    total_grid_zones: int
    demo_district: str


# ===========================================================================
# Step 3 Schemas: Shelters and SOS Requests
# ===========================================================================

class ShelterResponse(BaseModel):
    """Emergency relief shelter details."""
    id: int
    name: str
    district: str
    lat: float
    lon: float
    capacity: int
    current_occupancy: int
    available_capacity: int
    elevation_m: float
    status: str
    contact_person: Optional[str] = None
    contact_phone: Optional[str] = None
    zone_id: Optional[str] = None
    is_simulated: bool = False
    verification_status: str = "unverified"
    verified_by: Optional[str] = None
    verified_at: Optional[str] = None
    verified_date: Optional[str] = None
    verification_source: Optional[str] = None
    verification_note: Optional[str] = None
    verification_is_demo: bool = False
    verification_reason: Optional[str] = "No verification record yet"
    data_status: Optional[str] = "unverified"
    reported_occupancy: Optional[int] = None
    occupancy_reported_by: Optional[str] = None
    occupancy_reported_at: Optional[str] = None
    occupancy_status: str = "not_tracked"
    occupancy_label: str = "Not tracked"


class ShelterOccupancyReportRequest(BaseModel):
    """Authority manual occupancy report for a shelter."""
    reported_occupancy: Optional[int] = Field(default=None, ge=0, description="Reported headcount, or null to clear")
    reported_by: str = Field(..., min_length=2, description="Authority reporter name or ID")


class VerifyEntityRequest(BaseModel):
    """Request payload to verify a shelter or entity."""
    verified_by: str = Field(..., min_length=2, description="Name or authority ID of verifier")
    source: str = Field(..., min_length=2, description="Verification source (e.g. DC Office, Field Inspection, SDRF)")
    verified_date: Optional[str] = Field(
        default=None,
        description="Verification date (YYYY-MM-DD); required on UI/authority verify"
    )
    note: Optional[str] = Field(default=None, description="Optional verification notes or inspection remarks")
    is_demo: bool = Field(default=False, description="True if record was created from a test/demo click")


class UnverifyEntityRequest(BaseModel):
    """Request payload to revoke verification of a shelter or entity."""
    by: str = Field(..., min_length=2, description="Name or authority ID of person revoking verification")
    note: Optional[str] = Field(default=None, description="Reason for revoking verification")


class VerificationLogItem(BaseModel):
    """Single audit log entry for verification actions."""
    id: int
    entity_type: str
    entity_id: str
    action: str
    by: str
    at: Optional[str] = None
    verified_date: Optional[str] = None
    source: Optional[str] = None
    note: Optional[str] = None
    is_demo: bool = False


class VerificationSummaryResponse(BaseModel):
    """Summary of verification status counts."""
    entity_type: str
    total: int
    verified: int
    stale: int
    unverified: int
    stale_after_days: int
    data_note: str = "Verification confirms facility existence and location only; capacity and occupancy are DEMO DATA."



class SOSCreateRequest(BaseModel):
    """Citizen distress call submission payload."""
    citizen_name: str = Field(..., min_length=2, description="Full name of person requesting assistance")
    phone: str = Field(..., min_length=8, description="Contact phone number")
    lat: float = Field(..., description="GPS Latitude coordinate")
    lon: float = Field(..., description="GPS Longitude coordinate")
    people_count: int = Field(default=1, ge=1, description="Number of individuals needing rescue")
    has_elderly: bool = Field(default=False, description="Presence of elderly individuals")
    has_infants: bool = Field(default=False, description="Presence of infants/young children")
    has_medical_emergency: bool = Field(default=False, description="Life-threatening medical emergency present")
    water_depth_level: str = Field(..., description="Water depth: Ankle, Knee, Waist, Chest, Submerged")
    notes: Optional[str] = Field(default=None, description="Additional distress notes or location details")
    is_simulated: bool = Field(default=True, description="Rule 3: demo SOS submissions must be flagged simulated")


class SOSStatusHistoryItem(BaseModel):
    """Single lifecycle status transition entry for an SOS request."""
    id: int
    sos_id: int
    from_status: Optional[str] = None
    to_status: str
    changed_at: Optional[str] = None
    updated_by: str
    assigned_team: Optional[str] = None
    estimated_eta_min: Optional[int] = None
    note: Optional[str] = None


class SOSTrackTimelineItem(BaseModel):
    """Sanitized status transition item exposed to Citizen request tracker."""
    status: str
    changed_at: Optional[str] = None
    updated_by: str


class SOSTrackResponse(BaseModel):
    """Privacy-preserving citizen tracking response scoped strictly by reference code."""
    reference_code: str
    status: str
    assigned_team: Optional[str] = None
    estimated_eta_min: Optional[int] = None
    updated_at: Optional[str] = None
    timeline: List[SOSTrackTimelineItem] = []
    demo_notice: str = "Demo status. No team is dispatched. In a real emergency, call 112."


class SOSResponse(BaseModel):
    """Stored SOS rescue request."""
    id: int
    reference_code: Optional[str] = None
    citizen_name: str
    phone: str
    lat: float
    lon: float
    zone_id: Optional[str] = None
    people_count: int
    has_elderly: bool
    has_infants: bool
    has_medical_emergency: bool
    water_depth_level: str
    urgency_score: float
    status: str
    updated_by: Optional[str] = None
    assigned_team: Optional[str] = None
    estimated_eta_min: Optional[int] = None
    notes: Optional[str] = None
    is_simulated: bool
    created_at: Optional[str] = None
    updated_at: Optional[str] = None
    timeline: List[SOSStatusHistoryItem] = []


# ===========================================================================
# Step 4 Schemas: Safe Routing Engine
# ===========================================================================

class RouteRequest(BaseModel):
    """Origin and destination coordinates for evacuation path calculation."""
    start_lat: float = Field(..., ge=20.0, le=30.0, description="Origin GPS Latitude (Assam range 24-28)")
    start_lon: float = Field(..., ge=88.0, le=97.0, description="Origin GPS Longitude (Assam range 89-96)")
    end_lat: float = Field(..., ge=20.0, le=30.0, description="Destination GPS Latitude")
    end_lon: float = Field(..., ge=88.0, le=97.0, description="Destination GPS Longitude")
    alpha_penalty: float = Field(default=15.0, ge=1.0, le=100.0, description="Risk penalty weight multiplier")
    district: str = Field(default="Kamrup Metropolitan", description="Routing district context")
    rain_7d: Optional[float] = Field(default=None, description="Optional what-if 7-day rainfall in mm")
    rain_15d: Optional[float] = Field(default=None, description="Optional what-if 15-day rainfall in mm")
    rain_30d: Optional[float] = Field(default=None, description="Optional what-if 30-day rainfall in mm")
    simulated: bool = Field(default=False, description="Flag indicating if the rainfall scenario is simulated")

    model_config = {
        "json_schema_extra": {
            "example": {
                "start_lat": 26.1445,
                "start_lon": 91.7362,
                "end_lat": 26.1158,
                "end_lon": 91.7086,
                "alpha_penalty": 15.0,
                "district": "Kamrup Metropolitan",
                "simulated": False
            }
        }
    }


class RoutePointInfo(BaseModel):
    """Snapped node metadata and connector geometry for origin or destination."""
    lat: float
    lon: float
    snapped_node: str
    snapped_lat: float
    snapped_lon: float
    snap_distance_m: float
    connector_coordinates: List[List[float]] = []
    connector_geojson: Optional[Dict[str, Any]] = None


class RouteStep(BaseModel):
    """Turn-by-turn navigation instruction along mapped roads."""
    step_number: int
    street_name: str
    distance_m: float
    estimated_time_min: float
    turn_direction: str
    instruction: str


class RoutePathDetails(BaseModel):
    """Detailed metrics, steps, and GeoJSON geometry for a computed route path."""
    nodes_count: int
    coordinates: List[List[float]] = []
    total_distance_km: float
    total_distance_m: float
    estimated_time_min: float
    assumed_speed_kmh: float = 15.0
    time_estimate_note: str = "Estimate assuming 15 km/h evacuation travel speed"
    average_risk_score: float
    max_risk_score: float
    flood_exposed_km: float
    flood_exposed_pct: float
    safety_status: str
    steps: List[RouteStep] = []
    geojson: Dict[str, Any]


class RouteSafetyComparison(BaseModel):
    """Comparative analysis between shortest path and flood-safe path."""
    risk_reduction_pct: float
    distance_overhead_km: float
    shortest_path_max_risk: float
    safe_path_max_risk: float
    recommendation: str


class RouteResponse(BaseModel):
    """Comprehensive route response containing shortest vs safe evacuation path."""
    status: str
    graph_source: str = "osm_graphml"
    start: RoutePointInfo
    destination: RoutePointInfo
    safety_comparison: RouteSafetyComparison
    routes: Dict[str, RoutePathDetails]
    simulated: bool


# ===========================================================================
# Step 5 Schemas: Shelter Recommendation Engine
# ===========================================================================

class ShelterRecommendationRequest(BaseModel):
    """Payload for finding nearest and safest emergency shelters."""
    lat: float = Field(..., ge=20.0, le=30.0, description="Citizen GPS Latitude")
    lon: float = Field(..., ge=88.0, le=97.0, description="Citizen GPS Longitude")
    district: str = Field(default="Kamrup Metropolitan", description="District context")
    limit: int = Field(default=3, ge=1, le=10, description="Number of top shelters to recommend")
    max_distance_km: float = Field(default=12.0, ge=1.0, le=100.0, description="Search radius in kilometers")
    include_route: bool = Field(default=True, description="Whether to include safe evacuation route to top shelter")
    rain_7d: Optional[float] = Field(default=None, description="Optional what-if 7-day rainfall")
    rain_15d: Optional[float] = Field(default=None, description="Optional what-if 15-day rainfall")
    rain_30d: Optional[float] = Field(default=None, description="Optional what-if 30-day rainfall")
    simulated: bool = Field(default=False, description="Whether scenario is simulated")

    model_config = {
        "json_schema_extra": {
            "example": {
                "lat": 26.1445,
                "lon": 91.7362,
                "district": "Kamrup Metropolitan",
                "limit": 3,
                "include_route": True,
                "simulated": False
            }
        }
    }


class ShelterRecommendationItem(BaseModel):
    """Recommended shelter with multi-criteria scores, live zone risk, and elevation."""
    id: int
    name: str
    district: str
    lat: float
    lon: float
    capacity: int
    current_occupancy: int
    available_capacity: int
    elevation_m: float
    status: str
    contact_person: Optional[str] = None
    contact_phone: Optional[str] = None
    zone_id: Optional[str] = None
    zone_risk_score: float
    zone_risk_level: str
    distance_km: float
    suitability_score: float
    suitability_rank: int
    safety_warning: Optional[str] = None
    verification_status: str = "unverified"
    data_status: str = "unverified"
    verified_by: Optional[str] = None
    verified_date: Optional[str] = None
    verification_source: Optional[str] = None
    verification_is_demo: bool = False
    verification_reason: Optional[str] = "No verification record yet"
    reported_occupancy: Optional[int] = None
    occupancy_reported_by: Optional[str] = None
    occupancy_reported_at: Optional[str] = None
    occupancy_status: str = "not_tracked"
    occupancy_label: str = "Not tracked"
    is_simulated: bool = False
    route_to_shelter: Optional[Dict[str, Any]] = None


class ShelterRecommendationResponse(BaseModel):
    """Response containing ranked shelter recommendations."""
    citizen_location: Dict[str, float]
    total_shelters_evaluated: int
    recommended_shelters: List[ShelterRecommendationItem]
    simulated: bool


# ===========================================================================
# Step 6 Schemas: SOS Distress Urgency Triage & Prioritization
# ===========================================================================

class SOSTriageUpdateRequest(BaseModel):
    """Payload for updating demo rescue lifecycle status, assigning teams, and setting ETA."""
    status: str = Field(
        ...,
        description="Operational lifecycle status: Received, Acknowledged, Team assigned (demo), En route (demo), Resolved"
    )
    updated_by: str = Field(..., min_length=2, description="Authority operator updating status")
    assigned_team: Optional[str] = Field(default=None, description="Rescue unit designation (e.g., 'SDRF Boat Unit 2')")
    estimated_eta_min: Optional[int] = Field(default=None, ge=1, le=1440, description="Estimated rescue team arrival in minutes")
    notes: Optional[str] = Field(default=None, description="Operational update notes")

    model_config = {
        "json_schema_extra": {
            "example": {
                "status": "Team assigned (demo)",
                "updated_by": "Duty Officer Sharma",
                "assigned_team": "SDRF Boat Unit 2",
                "estimated_eta_min": 25,
                "notes": "Demo team assigned from Boragaon base"
            }
        }
    }


class SOSTriageItem(BaseModel):
    """Single SOS distress call with computed urgency and triage details."""
    id: int
    reference_code: Optional[str] = None
    citizen_name: str
    phone: str
    lat: float
    lon: float
    zone_id: Optional[str] = None
    zone_flood_risk: float
    people_count: int
    has_elderly: bool
    has_infants: bool
    has_medical_emergency: bool
    water_depth_level: str
    urgency_score: float
    priority_level: str
    status: str
    updated_by: Optional[str] = None
    allowed_next_statuses: List[str] = []
    timeline: List[SOSStatusHistoryItem] = []
    assigned_team: Optional[str] = None
    estimated_eta_min: Optional[int] = None
    queue_position: int
    nearest_shelter: Optional[Dict[str, Any]] = None
    notes: Optional[str] = None
    is_simulated: bool = True
    created_at: Optional[str] = None
    updated_at: Optional[str] = None


class SOSTriageSummary(BaseModel):
    """Aggregate statistics for authority rescue command dashboard."""
    total_requests: int
    pending_requests: int
    dispatched_requests: int
    rescued_requests: int
    cancelled_requests: int
    status_breakdown: Dict[str, int] = {}
    total_people_at_risk: int
    medical_emergencies_pending: int
    priority_breakdown: Dict[str, int]


class SOSTriageResponse(BaseModel):
    """Comprehensive rescue triage queue response."""
    district: str
    summary: SOSTriageSummary
    queue: List[SOSTriageItem]


# ===========================================================================
# Step 7 Schemas: What-If Flood Scenario Simulation Engine
# ===========================================================================

class SimulationRequest(BaseModel):
    """Authority parameter payload for running dynamic what-if disaster scenarios."""
    scenario_name: str = Field(default="Custom Flood Surge Simulation", description="Human-readable scenario label")
    district: str = Field(default="Kamrup Metropolitan", description="Target district for simulation")
    rain_7d_mm: float = Field(..., ge=0.0, le=1500.0, description="Hypothetical 7-day cumulative rainfall in mm")
    rain_15d_mm: float = Field(..., ge=0.0, le=2500.0, description="Hypothetical 15-day cumulative rainfall in mm")
    rain_30d_mm: float = Field(..., ge=0.0, le=3500.0, description="Hypothetical 30-day cumulative rainfall in mm")
    baseline_7d: float = Field(default=65.0, description="Baseline comparison 7-day rainfall")
    baseline_15d: float = Field(default=145.0, description="Baseline comparison 15-day rainfall")
    baseline_30d: float = Field(default=280.0, description="Baseline comparison 30-day rainfall")

    model_config = {
        "json_schema_extra": {
            "example": {
                "scenario_name": "Torrential Monsoon Cloudburst (+300mm)",
                "district": "Kamrup Metropolitan",
                "rain_7d_mm": 320.0,
                "rain_15d_mm": 480.0,
                "rain_30d_mm": 720.0
            }
        }
    }


class SimulationPreset(BaseModel):
    """Preconfigured disaster scenario template for authority drills."""
    id: str
    name: str
    description: str
    severity: str
    rain_7d_mm: float
    rain_15d_mm: float
    rain_30d_mm: float


class SimulationResponse(BaseModel):
    """Complete simulation evaluation results across zones, road corridors, shelters, and distress calls."""
    status: str
    scenario: Dict[str, Any]
    zone_impact: Dict[str, Any]
    road_network_impact: Dict[str, Any]
    shelter_impact: Dict[str, Any]
    sos_impact: Dict[str, Any]
    simulated: bool = True  # Rule 3 requirement strictly maintained




