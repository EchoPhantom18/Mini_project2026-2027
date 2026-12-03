"""
backend/shelters/verification.py - Shared shelter verification & staleness helpers.

Verification confirms facility physical existence and location only.
Never modifies or infers bed capacity or occupancy.
"""

import os
from datetime import datetime, timedelta
from typing import Any, Dict, Optional


def compute_data_status(
    status: Optional[str],
    verified_at: Optional[datetime],
    stale_days: Optional[int] = None,
    now: Optional[datetime] = None,
) -> str:
    """
    Computes verification staleness at read time using optional injectable clock `now`.
    Returns: 'verified', 'stale', or 'unverified'.
    """
    threshold_days = (
        stale_days
        if stale_days is not None
        else int(os.getenv("STALE_AFTER_DAYS", "7"))
    )
    if not status or status.lower() != "verified" or not verified_at:
        return "unverified"
    ref_now = now if now is not None else datetime.utcnow()
    age = ref_now - verified_at
    if age > timedelta(days=threshold_days):
        return "stale"
    return "verified"


def build_shelter_verification_fields(
    shelter: Any,
    stale_days: Optional[int] = None,
    now: Optional[datetime] = None,
) -> Dict[str, Any]:
    """Builds canonical read-time verification status, date, demo flag, and reason string."""
    v_status = getattr(shelter, "verification_status", None) or "unverified"
    v_at = getattr(shelter, "verified_at", None)
    d_status = compute_data_status(v_status, v_at, stale_days=stale_days, now=now)

    v_date = getattr(shelter, "verified_date", None)
    if not v_date and v_at is not None:
        v_date = v_at.strftime("%Y-%m-%d")

    v_by = getattr(shelter, "verified_by", None)
    v_src = getattr(shelter, "verification_source", None)
    is_demo = bool(getattr(shelter, "verification_is_demo", False))

    if d_status == "unverified":
        reason = "No verification record yet"
    elif d_status == "stale":
        reason = (
            f"Verified by {v_by or 'Unknown'} on {v_date or 'Unknown'}, "
            f"source {v_src or 'Unknown'} (Stale)"
        )
    else:
        reason = (
            f"Verified by {v_by or 'Unknown'} on {v_date or 'Unknown'}, "
            f"source {v_src or 'Unknown'}"
        )

    return {
        "data_status": d_status,
        "verified_date": v_date,
        "verification_is_demo": is_demo,
        "verification_reason": reason,
    }


def build_shelter_occupancy_fields(
    shelter: Any,
    fresh_hours: Optional[int] = None,
    now: Optional[datetime] = None,
) -> Dict[str, Any]:
    """
    Computes read-time manual occupancy reporting state.
    Never falls back to static seeded current_occupancy or infers occupancy from capacity.
    """
    threshold_hours = (
        fresh_hours
        if fresh_hours is not None
        else int(os.getenv("OCCUPANCY_FRESH_HOURS", "12"))
    )
    rep_occ = getattr(shelter, "reported_occupancy", None)
    rep_by = getattr(shelter, "occupancy_reported_by", None)
    rep_at = getattr(shelter, "occupancy_reported_at", None)

    if rep_occ is None or rep_at is None:
        return {
            "reported_occupancy": None,
            "occupancy_reported_by": None,
            "occupancy_reported_at": None,
            "occupancy_status": "not_tracked",
            "occupancy_label": "Not tracked",
        }

    ref_now = now if now is not None else datetime.utcnow()
    if (ref_now - rep_at) > timedelta(hours=threshold_hours):
        return {
            "reported_occupancy": None,
            "occupancy_reported_by": rep_by,
            "occupancy_reported_at": rep_at.isoformat(),
            "occupancy_status": "stale",
            "occupancy_label": "Not reported",
        }

    return {
        "reported_occupancy": int(rep_occ),
        "occupancy_reported_by": rep_by,
        "occupancy_reported_at": rep_at.isoformat(),
        "occupancy_status": "reported",
        "occupancy_label": f"Manually reported, as of {rep_at.strftime('%H:%M')} UTC",
    }
