"""
ml/reliability_config.py - Reliability Badge & Threshold Configuration for JALDHRISHTI.

Reads stored per-district evaluation metrics and spatial GroupKFold AUC directly
from the SQLite/PostgreSQL `district_metrics` table (no hardcoded per-district numbers).

Thresholds on held-out spatial GroupKFold AUC (fallback to stored AUC only if fold_auc missing):
- High: AUC >= 0.75 (strong discrimination across unseen districts)
- Moderate: 0.65 <= AUC < 0.75 (usable regional signal with moderate variance)
- Low: AUC < 0.65 (weak spatial discrimination; requires local caution)
- Not available: Missing evaluation row in DB
"""

import json
from typing import Dict, Any, Optional
import sqlalchemy as sa

RELIABILITY_THRESHOLDS = {
    "High": 0.75,
    "Moderate": 0.65,
    "Low": 0.0,
}

KAMRUP_URBAN_LIMITATION = (
    "URBAN WATERLOGGING LIMITATION: Kamrup Metropolitan (Guwahati) shares Fold 4 with Barpeta "
    "(GroupKFold AUC: 0.6054, the weakest evaluation fold in GroupKFold cross-validation). "
    "The Random Forest model measures physical floodplain and hydrological susceptibility "
    "(elevation, slope, river proximity, drainage density, rainfall). It does NOT model localized "
    "urban storm-drain choke points, artificial culvert clogs, or localized city flash waterlogging. "
    "Risk scores represent physical susceptibility, never deterministic flood probability or water depth."
)


def load_district_metrics() -> Dict[str, Any]:
    """Loads stored per-district metrics strictly from the database `district_metrics` table."""
    try:
        from backend.db.session import get_session, init_db
        from backend.db.models import DistrictMetric

        init_db()
        session = get_session()
        try:
            rows = session.query(DistrictMetric).all()
            return {r.district: r.to_dict() for r in rows}
        finally:
            session.close()
    except Exception:
        return {}


def classify_reliability_score(score: Optional[float]) -> str:
    """Classifies an AUC into High / Moderate / Low / Not available."""
    if score is None:
        return "Not available"
    if score >= RELIABILITY_THRESHOLDS["High"]:
        return "High"
    if score >= RELIABILITY_THRESHOLDS["Moderate"]:
        return "Moderate"
    return "Low"


def get_district_reliability(district: str) -> Dict[str, Any]:
    """
    Returns reliability metadata for a given district from stored `district_metrics` DB rows:
    - Uses held-out spatial `kfold_auc` when available so in-sample fit never inflates reliability.
    - Labels shared folds explicitly: 'fold-level (shared with: ...)'.
    - Returns 'Not available' when no DB metrics row exists.
    """
    norm_dist = (district or "").strip()
    if not norm_dist:
        return {
            "district": district,
            "reliability_label": "Not available",
            "reliability_basis": "none",
            "metric_value": None,
            "pr_auc": None,
            "fold_context": None,
            "limitation_note": None,
        }

    row_dict: Optional[Dict[str, Any]] = None
    try:
        from backend.db.session import get_session, init_db
        from backend.db.models import DistrictMetric

        init_db()
        session = get_session()
        try:
            row = (
                session.query(DistrictMetric)
                .filter(sa.func.lower(DistrictMetric.district) == norm_dist.lower())
                .first()
            )
            if row is not None:
                row_dict = row.to_dict()
        finally:
            session.close()
    except Exception:
        row_dict = None

    if not row_dict:
        return {
            "district": district,
            "reliability_label": "Not available",
            "reliability_basis": "none",
            "metric_value": None,
            "pr_auc": None,
            "fold_context": None,
            "limitation_note": None,
        }

    fold_auc = row_dict.get("kfold_auc")
    in_sample_auc = row_dict.get("auc")
    eval_auc = fold_auc if fold_auc is not None else in_sample_auc
    label = classify_reliability_score(eval_auc)

    shared = row_dict.get("shared_with") or []
    if shared:
        basis = f"fold-level (shared with: {', '.join(shared)})"
    elif fold_auc is not None:
        basis = "fold-level"
    else:
        basis = "district"

    fold_context = None
    if row_dict.get("kfold_fold") is not None or fold_auc is not None:
        fold_context = {
            "fold": row_dict.get("kfold_fold"),
            "fold_auc": fold_auc,
            "shared_with": shared,
            "is_weakest_fold": bool(row_dict.get("is_weakest_fold", False)),
            "note": row_dict.get("note"),
        }

    limitation = None
    if norm_dist.lower() == "kamrup metropolitan":
        limitation = KAMRUP_URBAN_LIMITATION

    return {
        "district": row_dict["district"],
        "reliability_label": label,
        "reliability_basis": basis,
        "metric_value": eval_auc,
        "in_sample_auc": in_sample_auc,
        "pr_auc": row_dict.get("pr_auc"),
        "threshold": row_dict.get("threshold"),
        "base_rate": row_dict.get("base_rate"),
        "predicted_positive_count": row_dict.get("predicted_positive_count"),
        "fold_context": fold_context,
        "limitation_note": limitation,
    }
