"""
ml/reliability_config.py - Reliability Badge & Threshold Configuration for JALDHRISHTI.

Implements:
1. Documented thresholds for reliability categories:
   - High: AUC >= 0.75
   - Moderate: 0.65 <= AUC < 0.75
   - Low: AUC < 0.65
   - Not available: Missing evaluation data
2. District-level metrics where available; otherwise fold metrics labeled "fold-level (shared with: districts)".
3. Urban waterlogging limitation for Kamrup Metropolitan (citing Fold 4 AUC 0.6054 from stored evaluation file).
4. Strict scientific guardrail: Risk score is never called a flood probability.
"""

import json
from pathlib import Path
from typing import Dict, Any, Optional

METRICS_FILE = Path(__file__).resolve().parent / "district_evaluation_metrics.json"
MODEL_METRICS_FILE = Path(__file__).resolve().parent / "model_evaluation_metrics.json"

# Documented single config threshold map for AUC
RELIABILITY_THRESHOLDS = {
    "High": 0.75,
    "Moderate": 0.65,
    "Low": 0.0
}

# GroupKFold mappings from model_evaluation_metrics.json (stored validation)
# Explicitly documents which districts shared folds
FOLD_MAPPINGS = {
    "Kamrup Metropolitan": {
        "fold": 4,
        "fold_auc": 0.6054,
        "shared_with": ["Barpeta"],
        "is_weakest_fold": True,
        "note": "Fold 4 was the weakest cross-validation fold in GroupKFold."
    },
    "Barpeta": {
        "fold": 4,
        "fold_auc": 0.6054,
        "shared_with": ["Kamrup Metropolitan"],
        "is_weakest_fold": True,
        "note": "Fold 4 was the weakest cross-validation fold in GroupKFold."
    },
    "Morigaon": {
        "fold": 5,
        "fold_auc": 0.7104,
        "shared_with": ["Dhemaji"],
        "is_weakest_fold": False,
        "note": None
    },
    "Dhemaji": {
        "fold": 5,
        "fold_auc": 0.7104,
        "shared_with": ["Morigaon"],
        "is_weakest_fold": False,
        "note": None
    },
    "Nagaon": {
        "fold": 1,
        "fold_auc": 0.7193,
        "shared_with": [],
        "is_weakest_fold": False,
        "note": None
    },
    "Dhubri": {
        "fold": 2,
        "fold_auc": 0.7434,
        "shared_with": [],
        "is_weakest_fold": False,
        "note": None
    },
    "Dima Hasao": {
        "fold": 3,
        "fold_auc": 0.7004,
        "shared_with": [],
        "is_weakest_fold": False,
        "note": "Steep hilly terrain; negative control district."
    }
}

KAMRUP_URBAN_LIMITATION = (
    "URBAN WATERLOGGING LIMITATION: Kamrup Metropolitan (Guwahati) shares Fold 4 with Barpeta "
    "(GroupKFold AUC: 0.6054, the weakest evaluation fold in GroupKFold cross-validation). "
    "The Random Forest model measures physical floodplain and hydrological susceptibility "
    "(elevation, slope, river proximity, drainage density, rainfall). It does NOT model localized "
    "urban storm-drain choke points, artificial culvert clogs, or localized city flash waterlogging. "
    "Risk scores represent physical susceptibility, never deterministic flood probability or water depth."
)

_CACHED_DISTRICT_METRICS: Optional[Dict[str, Any]] = None


def load_district_metrics() -> Dict[str, Any]:
    """Loads stored per-district evaluation metrics from JSON."""
    global _CACHED_DISTRICT_METRICS
    if _CACHED_DISTRICT_METRICS is not None:
        return _CACHED_DISTRICT_METRICS

    if METRICS_FILE.exists():
        with open(METRICS_FILE, "r") as f:
            _CACHED_DISTRICT_METRICS = json.load(f)
            return _CACHED_DISTRICT_METRICS
    elif MODEL_METRICS_FILE.exists():
        with open(MODEL_METRICS_FILE, "r") as f:
            data = json.load(f)
            _CACHED_DISTRICT_METRICS = data.get("district_metrics", {})
            return _CACHED_DISTRICT_METRICS

    return {}


def classify_reliability_score(score: Optional[float]) -> str:
    """Classifies an AUC or metric into High / Moderate / Low / Not available."""
    if score is None:
        return "Not available"
    if score >= RELIABILITY_THRESHOLDS["High"]:
        return "High"
    if score >= RELIABILITY_THRESHOLDS["Moderate"]:
        return "Moderate"
    return "Low"


def get_district_reliability(district: str) -> Dict[str, Any]:
    """
    Returns reliability metadata for a given district:
    - reliability_label: High | Moderate | Low | Not available
    - reliability_basis: 'district' if district-level metric is available;
                         else 'fold-level (shared with: districts)'
    - metric_value: AUC value cited strictly from stored evaluation files
    - pr_auc: PR-AUC value if available
    - fold_context: GroupKFold cross-validation context
    - limitation_note: Special scientific limitations (e.g. Kamrup urban drainage)
    """
    metrics = load_district_metrics()
    norm_dist = district.strip() if district else ""

    # Look up in stored district metrics
    d_data = metrics.get(norm_dist)
    fold_info = FOLD_MAPPINGS.get(norm_dist)

    if d_data and d_data.get("auc") is not None:
        auc = d_data["auc"]
        label = classify_reliability_score(auc)
        basis = "district"
        pr_auc = d_data.get("pr_auc")
    elif fold_info and fold_info.get("fold_auc") is not None:
        auc = fold_info["fold_auc"]
        label = classify_reliability_score(auc)
        shared = fold_info.get("shared_with", [])
        if shared:
            basis = f"fold-level (shared with: {', '.join(shared)})"
        else:
            basis = "fold-level"
        pr_auc = None
    else:
        return {
            "district": district,
            "reliability_label": "Not available",
            "reliability_basis": "none",
            "metric_value": None,
            "pr_auc": None,
            "fold_context": None,
            "limitation_note": None
        }

    limitation = None
    if norm_dist.lower() == "kamrup metropolitan":
        limitation = KAMRUP_URBAN_LIMITATION

    return {
        "district": norm_dist,
        "reliability_label": label,
        "reliability_basis": basis,
        "metric_value": auc,
        "pr_auc": pr_auc,
        "fold_context": fold_info,
        "limitation_note": limitation
    }
