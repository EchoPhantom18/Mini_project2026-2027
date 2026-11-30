"""
ml/evaluate_district_metrics.py - Per-District ML Evaluation Metrics Computation.

Computes and saves actual measured metrics for each study district:
- threshold (0.5)
- total_samples
- base_rate (actual positive flood rate in district)
- positive_count
- predicted_positive_count
- precision, recall, f1
- roc_auc (AUC)
- pr_auc (Precision-Recall AUC)
- group_kfold_fold and fold_auc cross-reference from GroupKFold evaluation

Saves output to ml/district_evaluation_metrics.json.
NO MANUAL ENTRY - all values are calculated from existing model and dataset.
"""

import sys
import json
from pathlib import Path
import numpy as np
import pandas as pd
import joblib
from sklearn.metrics import (
    roc_auc_score,
    average_precision_score,
    recall_score,
    precision_score,
    f1_score
)

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from ml.config import (
    TRAINING_DATA_PATH,
    MODEL_SAVE_PATH,
    MODEL_METRICS_PATH,
    STUDY_DISTRICTS,
    FEATURE_COLUMNS,
    TARGET_COLUMN
)

OUTPUT_FILE = ROOT / "ml" / "district_evaluation_metrics.json"


def evaluate_district_metrics():
    print("[DISTRICT EVAL] Loading trained model and feature dataset...")
    if not MODEL_SAVE_PATH.exists():
        raise FileNotFoundError(f"Model not found at {MODEL_SAVE_PATH}")
    if not TRAINING_DATA_PATH.exists():
        raise FileNotFoundError(f"Training data not found at {TRAINING_DATA_PATH}")

    model_payload = joblib.load(MODEL_SAVE_PATH)
    model = model_payload["model"]
    feature_cols = model_payload.get("feature_columns", FEATURE_COLUMNS)

    df = pd.read_csv(TRAINING_DATA_PATH)
    print(f"[DISTRICT EVAL] Loaded {len(df):,} rows across {df['district'].nunique()} districts.")

    # Load stored GroupKFold fold details
    fold_mapping = {}
    if MODEL_METRICS_PATH.exists():
        with open(MODEL_METRICS_PATH, "r") as f:
            base_metrics = json.load(f)
            rf_folds = base_metrics.get("comparison", {}).get("random_forest", {}).get("fold_details", [])
            for fold_entry in rf_folds:
                f_num = fold_entry["fold"]
                f_auc = fold_entry["roc_auc"]
                f_districts = fold_entry["held_out_districts"]
                for d in f_districts:
                    shared = [x for x in f_districts if x != d]
                    fold_mapping[d] = {
                        "fold": f_num,
                        "fold_auc": f_auc,
                        "shared_with": shared
                    }

    district_metrics = {}
    threshold = 0.5

    print("\n" + "=" * 105)
    print(f"{'District':<22} | {'Samples':<8} | {'Base Rate':<9} | {'Pos':<6} | {'PredPos':<8} | {'PR-AUC':<8} | {'AUC':<8} | {'Recall':<8} | {'Fold (AUC)':<15}")
    print("=" * 105)

    for district, sub in df.groupby("district"):
        y_true = sub[TARGET_COLUMN].values
        X_sub = sub[feature_cols]

        probs = model.predict_proba(X_sub)[:, 1]
        preds = (probs >= threshold).astype(int)

        n_samples = len(y_true)
        pos_count = int(y_true.sum())
        pred_pos_count = int(preds.sum())
        base_rate = round(float(y_true.mean()), 4)

        rec = round(float(recall_score(y_true, preds, zero_division=0)), 4)
        prec = round(float(precision_score(y_true, preds, zero_division=0)), 4)
        f1 = round(float(f1_score(y_true, preds, zero_division=0)), 4)

        if len(np.unique(y_true)) > 1:
            auc = round(float(roc_auc_score(y_true, probs)), 4)
            pr_auc = round(float(average_precision_score(y_true, probs)), 4)
        else:
            auc = None
            pr_auc = None

        f_info = fold_mapping.get(district, {"fold": None, "fold_auc": None, "shared_with": []})
        fold_str = f"Fold {f_info['fold']} ({f_info['fold_auc']})" if f_info["fold"] else "N/A"

        print(f"{district:<22} | {n_samples:<8} | {base_rate:<9.4f} | {pos_count:<6} | {pred_pos_count:<8} | {pr_auc or 0:<8.4f} | {auc or 0:<8.4f} | {rec:<8.4f} | {fold_str:<15}")

        # Determine reliability label based on district AUC
        if auc is not None:
            if auc >= 0.75:
                label = "High"
            elif auc >= 0.65:
                label = "Moderate"
            else:
                label = "Low"
        else:
            label = "Not available"

        district_metrics[district] = {
            "district": district,
            "threshold": threshold,
            "total_samples": n_samples,
            "base_rate": base_rate,
            "positive_count": pos_count,
            "predicted_positive_count": pred_pos_count,
            "precision": prec,
            "recall": rec,
            "f1": f1,
            "auc": auc,
            "pr_auc": pr_auc,
            "reliability_label": label,
            "reliability_basis": "district",
            "group_kfold": f_info
        }

    print("=" * 105)

    # Save output to JSON
    with open(OUTPUT_FILE, "w") as f:
        json.dump(district_metrics, f, indent=2)
    print(f"\n[DISTRICT EVAL] Saved per-district metrics to: {OUTPUT_FILE}")

    # Also update model_evaluation_metrics.json with a district_metrics section for unified reference
    if MODEL_METRICS_PATH.exists():
        with open(MODEL_METRICS_PATH, "r") as f:
            all_metrics = json.load(f)
        all_metrics["district_metrics"] = district_metrics
        with open(MODEL_METRICS_PATH, "w") as f:
            json.dump(all_metrics, f, indent=2)
        print(f"[DISTRICT EVAL] Integrated district metrics into: {MODEL_METRICS_PATH}")

    return district_metrics


if __name__ == "__main__":
    evaluate_district_metrics()
