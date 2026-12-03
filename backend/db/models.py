"""
backend/db/models.py - SQLAlchemy ORM Models for JALDHRISHTI Database.

Defines:
- Zone: 1 km grid zones with terrain features and polygon geometry
- Shelter: Evacuation relief centers with capacity and elevation
- SOSRequest: Citizen distress requests with urgency score and vulnerability flags
"""

from datetime import datetime
from sqlalchemy import (
    Column,
    Integer,
    String,
    Float,
    Boolean,
    Text,
    DateTime,
    ForeignKey,
    CheckConstraint
)
from sqlalchemy.orm import declarative_base, relationship

Base = declarative_base()


class Zone(Base):
    """Represents a 1 km x 1 km grid zone with geomorphic features."""
    __tablename__ = "zones"

    zone_id = Column(String(32), primary_key=True, index=True)
    district = Column(String(64), nullable=False, index=True)
    centroid_lat = Column(Float, nullable=False)
    centroid_lon = Column(Float, nullable=False)
    elevation_mean = Column(Float, nullable=False)
    elevation_min = Column(Float, nullable=False)
    slope_mean = Column(Float, nullable=False)
    dist_to_river_m = Column(Float, nullable=False)
    drainage_density = Column(Float, nullable=False)
    geojson_geometry = Column(Text, nullable=False)  # GeoJSON string representation of Polygon
    created_at = Column(DateTime, default=datetime.utcnow)

    # Relationships
    shelters = relationship("Shelter", back_populates="zone", cascade="all, delete-orphan")
    sos_requests = relationship("SOSRequest", back_populates="zone", cascade="all, delete-orphan")

    def to_dict(self):
        return {
            "zone_id": self.zone_id,
            "district": self.district,
            "centroid_lat": self.centroid_lat,
            "centroid_lon": self.centroid_lon,
            "elevation_mean": self.elevation_mean,
            "elevation_min": self.elevation_min,
            "slope_mean": self.slope_mean,
            "dist_to_river_m": self.dist_to_river_m,
            "drainage_density": self.drainage_density,
            "created_at": self.created_at.isoformat() if self.created_at else None
        }


class Shelter(Base):
    """Emergency evacuation shelter."""
    __tablename__ = "shelters"

    id = Column(Integer, primary_key=True, autoincrement=True)
    name = Column(String(128), nullable=False)
    district = Column(String(64), nullable=False, index=True)
    lat = Column(Float, nullable=False)
    lon = Column(Float, nullable=False)
    capacity = Column(Integer, nullable=False)
    current_occupancy = Column(Integer, default=0, nullable=False)
    elevation_m = Column(Float, nullable=False)
    status = Column(String(32), default="Active", nullable=False, index=True)  # Active, Full, Inactive
    contact_person = Column(String(64), nullable=True)
    contact_phone = Column(String(32), nullable=True)
    zone_id = Column(String(32), ForeignKey("zones.zone_id"), nullable=True, index=True)
    is_simulated = Column(Boolean, default=False, nullable=False)
    # Verification workflow fields (Phase 1)
    verification_status = Column(String(32), default="unverified", nullable=False, index=True)  # unverified, verified, stale
    verified_by = Column(String(64), nullable=True)
    verified_at = Column(DateTime, nullable=True)
    verified_date = Column(String(16), nullable=True)
    verification_source = Column(String(128), nullable=True)
    verification_note = Column(Text, nullable=True)
    verification_is_demo = Column(Boolean, default=False, nullable=False)
    # Manual occupancy reporting fields (NULL until explicitly reported by authority)
    reported_occupancy = Column(Integer, nullable=True)
    occupancy_reported_by = Column(String(64), nullable=True)
    occupancy_reported_at = Column(DateTime, nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow)

    # Relationships
    zone = relationship("Zone", back_populates="shelters")

    def to_dict(self):
        return {
            "id": self.id,
            "name": self.name,
            "district": self.district,
            "lat": self.lat,
            "lon": self.lon,
            "capacity": self.capacity,
            "current_occupancy": self.current_occupancy,
            "available_capacity": max(0, self.capacity - self.current_occupancy),
            "elevation_m": self.elevation_m,
            "status": self.status,
            "contact_person": self.contact_person,
            "contact_phone": self.contact_phone,
            "zone_id": self.zone_id,
            "is_simulated": self.is_simulated,
            "verification_status": self.verification_status or "unverified",
            "verified_by": self.verified_by,
            "verified_at": self.verified_at.isoformat() if self.verified_at else None,
            "verified_date": self.verified_date or (self.verified_at.strftime("%Y-%m-%d") if self.verified_at else None),
            "verification_source": self.verification_source,
            "verification_note": self.verification_note,
            "verification_is_demo": bool(self.verification_is_demo),
            "reported_occupancy": self.reported_occupancy,
            "occupancy_reported_by": self.occupancy_reported_by,
            "occupancy_reported_at": self.occupancy_reported_at.isoformat() if self.occupancy_reported_at else None,
            "created_at": self.created_at.isoformat() if self.created_at else None
        }


class SOSRequest(Base):
    """Citizen distress call submission."""
    __tablename__ = "sos_requests"

    id = Column(Integer, primary_key=True, autoincrement=True)
    citizen_name = Column(String(128), nullable=False)
    phone = Column(String(32), nullable=False)
    lat = Column(Float, nullable=False)
    lon = Column(Float, nullable=False)
    zone_id = Column(String(32), ForeignKey("zones.zone_id"), nullable=True, index=True)
    people_count = Column(Integer, default=1, nullable=False)
    has_elderly = Column(Boolean, default=False, nullable=False)
    has_infants = Column(Boolean, default=False, nullable=False)
    has_medical_emergency = Column(Boolean, default=False, nullable=False)
    water_depth_level = Column(String(32), nullable=False)  # Ankle, Knee, Waist, Chest, Submerged
    urgency_score = Column(Float, default=0.0, nullable=False, index=True)  # 0.0 to 100.0
    status = Column(String(32), default="Received", nullable=False, index=True)  # Received, Acknowledged, Team assigned (demo), En route (demo), Resolved
    reference_code = Column(String(24), unique=True, nullable=True, index=True)
    updated_by = Column(String(64), nullable=True)
    assigned_team = Column(String(64), nullable=True)
    estimated_eta_min = Column(Integer, nullable=True)
    notes = Column(Text, nullable=True)
    is_simulated = Column(Boolean, default=True, nullable=False)  # Rule 3 requirement
    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

    # Relationships
    zone = relationship("Zone", back_populates="sos_requests")
    history = relationship(
        "SOSStatusHistory",
        back_populates="sos_request",
        order_by="SOSStatusHistory.changed_at.asc(), SOSStatusHistory.id.asc()",
        cascade="all, delete-orphan"
    )

    def to_dict(self):
        return {
            "id": self.id,
            "reference_code": self.reference_code,
            "citizen_name": self.citizen_name,
            "phone": self.phone,
            "lat": self.lat,
            "lon": self.lon,
            "zone_id": self.zone_id,
            "people_count": self.people_count,
            "has_elderly": self.has_elderly,
            "has_infants": self.has_infants,
            "has_medical_emergency": self.has_medical_emergency,
            "water_depth_level": self.water_depth_level,
            "urgency_score": round(self.urgency_score, 1),
            "status": self.status,
            "updated_by": self.updated_by,
            "assigned_team": self.assigned_team,
            "estimated_eta_min": self.estimated_eta_min,
            "notes": self.notes,
            "is_simulated": self.is_simulated,
            "created_at": self.created_at.isoformat() if self.created_at else None,
            "updated_at": self.updated_at.isoformat() if self.updated_at else None,
            "timeline": [h.to_dict() for h in (self.history or [])]
        }


class SOSStatusHistory(Base):
    """Append-only transition history for citizen SOS demo requests."""
    __tablename__ = "sos_status_history"

    id = Column(Integer, primary_key=True, autoincrement=True)
    sos_id = Column(Integer, ForeignKey("sos_requests.id"), nullable=False, index=True)
    from_status = Column(String(32), nullable=True)
    to_status = Column(String(32), nullable=False)
    changed_at = Column(DateTime, default=datetime.utcnow, nullable=False)
    updated_by = Column(String(64), nullable=False)
    assigned_team = Column(String(64), nullable=True)
    estimated_eta_min = Column(Integer, nullable=True)
    note = Column(Text, nullable=True)

    sos_request = relationship("SOSRequest", back_populates="history")

    def to_dict(self):
        return {
            "id": self.id,
            "sos_id": self.sos_id,
            "from_status": self.from_status,
            "to_status": self.to_status,
            "changed_at": self.changed_at.isoformat() if self.changed_at else None,
            "updated_by": self.updated_by,
            "assigned_team": self.assigned_team,
            "estimated_eta_min": self.estimated_eta_min,
            "note": self.note
        }


class VerificationLog(Base):
    """Append-only audit log for verification actions on shelters, roads, and contacts (Phase 1)."""
    __tablename__ = "verification_log"

    id = Column(Integer, primary_key=True, autoincrement=True)
    entity_type = Column(String(32), nullable=False, index=True)  # shelter, road, contact
    entity_id = Column(String(64), nullable=False, index=True)
    action = Column(String(32), nullable=False)  # verify, unverify
    by = Column(String(64), nullable=False)
    at = Column(DateTime, default=datetime.utcnow, nullable=False)
    verified_date = Column(String(16), nullable=True)
    source = Column(String(128), nullable=True)
    note = Column(Text, nullable=True)
    is_demo = Column(Boolean, default=False, nullable=False)

    def to_dict(self):
        return {
            "id": self.id,
            "entity_type": self.entity_type,
            "entity_id": self.entity_id,
            "action": self.action,
            "by": self.by,
            "at": self.at.isoformat() if self.at else None,
            "verified_date": self.verified_date,
            "source": self.source,
            "note": self.note,
            "is_demo": bool(self.is_demo)
        }


class DistrictMetric(Base):
    """Stored per-district and GroupKFold ML evaluation metrics."""
    __tablename__ = "district_metrics"

    district = Column(String(64), primary_key=True, index=True)
    threshold = Column(Float, nullable=False, default=0.5)
    total_samples = Column(Integer, nullable=False)
    base_rate = Column(Float, nullable=False)
    positive_count = Column(Integer, nullable=False)
    predicted_positive_count = Column(Integer, nullable=False)
    precision = Column(Float, nullable=False)
    recall = Column(Float, nullable=False)
    f1 = Column(Float, nullable=False)
    auc = Column(Float, nullable=True)
    pr_auc = Column(Float, nullable=True)
    kfold_fold = Column(Integer, nullable=True)
    kfold_auc = Column(Float, nullable=True)
    shared_with = Column(Text, nullable=True)  # JSON array of district names sharing this fold
    is_weakest_fold = Column(Boolean, default=False, nullable=False)
    note = Column(Text, nullable=True)
    updated_at = Column(DateTime, default=datetime.utcnow)

    def to_dict(self):
        import json as _json
        return {
            "district": self.district,
            "threshold": self.threshold,
            "total_samples": self.total_samples,
            "base_rate": self.base_rate,
            "positive_count": self.positive_count,
            "predicted_positive_count": self.predicted_positive_count,
            "precision": self.precision,
            "recall": self.recall,
            "f1": self.f1,
            "auc": self.auc,
            "pr_auc": self.pr_auc,
            "kfold_fold": self.kfold_fold,
            "kfold_auc": self.kfold_auc,
            "shared_with": _json.loads(self.shared_with) if self.shared_with else [],
            "is_weakest_fold": bool(self.is_weakest_fold),
            "note": self.note,
        }

