"""
backend/db/session.py - Database Connection & Session Management for JALDHRISHTI.

Supports:
- PostgreSQL + PostGIS via DATABASE_URL environment variable
- Automatic fallback to local SQLite database (data/jaldhrishti.db) if Postgres is not configured
"""

import os
from pathlib import Path
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker, scoped_session
from backend.db.models import Base

# Database URL from environment or default
DEFAULT_PG_URL = "postgresql://postgres:postgres@localhost:5432/jaldhrishti"
SQLITE_PATH = Path(__file__).resolve().parent.parent.parent / "data" / "jaldhrishti.db"
DEFAULT_SQLITE_URL = f"sqlite:///{SQLITE_PATH}"

DATABASE_URL = os.getenv("DATABASE_URL")

engine = None
_SessionFactory = None


def get_engine():
    """Initializes and returns the database engine with automatic fallback."""
    global engine, _SessionFactory
    if engine is not None:
        return engine

    target_url = DATABASE_URL
    # Try PostgreSQL first if explicit DATABASE_URL is set
    if target_url and target_url.startswith("postgres"):
        try:
            print(f"[DB] Attempting PostgreSQL connection to {target_url.split('@')[-1]}...")
            test_engine = create_engine(target_url, pool_pre_ping=True)
            with test_engine.connect() as conn:
                print("[DB] PostgreSQL connection successful.")
            engine = test_engine
        except Exception as e:
            print(f"[DB] PostgreSQL unavailable ({e}). Falling back to SQLite.")
            target_url = None

    if target_url is None:
        target_url = DEFAULT_SQLITE_URL
        print(f"[DB] Using database: {target_url}")
        engine = create_engine(
            target_url,
            connect_args={"check_same_thread": False} if target_url.startswith("sqlite") else {}
        )

    _SessionFactory = sessionmaker(autocommit=False, autoflush=False, bind=engine)
    return engine


def get_session():
    """Returns a new SQLAlchemy database session."""
    get_engine()
    return _SessionFactory()


def _generate_ref_code(existing_codes):
    """Generate a unique hard-to-guess JLD-XXXX-XXXX reference code."""
    import secrets
    alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
    for _ in range(32):
        part1 = "".join(secrets.choice(alphabet) for _ in range(4))
        part2 = "".join(secrets.choice(alphabet) for _ in range(4))
        code = f"JLD-{part1}-{part2}"
        if code not in existing_codes:
            existing_codes.add(code)
            return code
    raise RuntimeError("Could not generate unique SOS reference code")


def init_db():
    """Creates all database tables defined in models.py and applies lightweight SQLite migrations."""
    eng = get_engine()
    Base.metadata.create_all(bind=eng)
    if eng.url.drivername.startswith("sqlite"):
        with eng.connect() as conn:
            import sqlalchemy as sa
            # SOS requests migrations
            sos_cols = [row[1] for row in conn.execute(sa.text("PRAGMA table_info(sos_requests)")).fetchall()]
            if "assigned_team" not in sos_cols:
                conn.execute(sa.text("ALTER TABLE sos_requests ADD COLUMN assigned_team VARCHAR(64)"))
            if "estimated_eta_min" not in sos_cols:
                conn.execute(sa.text("ALTER TABLE sos_requests ADD COLUMN estimated_eta_min INTEGER"))
            if "reference_code" not in sos_cols:
                conn.execute(sa.text("ALTER TABLE sos_requests ADD COLUMN reference_code VARCHAR(24)"))
            if "updated_by" not in sos_cols:
                conn.execute(sa.text("ALTER TABLE sos_requests ADD COLUMN updated_by VARCHAR(64)"))

            conn.execute(sa.text(
                "CREATE UNIQUE INDEX IF NOT EXISTS ix_sos_requests_reference_code ON sos_requests (reference_code)"
            ))

            # Migrate legacy SOS status names idempotently
            legacy_map = {
                "Pending": "Received",
                "Dispatched": "Team assigned (demo)",
                "Rescued": "Resolved",
                "Cancelled": "Resolved",
            }
            for old_val, new_val in legacy_map.items():
                conn.execute(
                    sa.text("UPDATE sos_requests SET status = :new_s WHERE status = :old_s"),
                    {"new_s": new_val, "old_s": old_val},
                )

            # Backfill reference_code, updated_by, and initial history entries for legacy rows
            rows = conn.execute(
                sa.text("SELECT id, status, reference_code, updated_by, assigned_team, estimated_eta_min, notes, created_at, updated_at FROM sos_requests")
            ).fetchall()
            used_codes = {r[2] for r in rows if r[2]}
            for row in rows:
                sos_id, st, ref_code, upd_by, team, eta, notes, created_at, updated_at = row
                if not ref_code:
                    ref_code = _generate_ref_code(used_codes)
                    conn.execute(
                        sa.text("UPDATE sos_requests SET reference_code = :rc WHERE id = :sid"),
                        {"rc": ref_code, "sid": sos_id},
                    )
                if not upd_by:
                    upd_by = "system_migration"
                    conn.execute(
                        sa.text("UPDATE sos_requests SET updated_by = :ub WHERE id = :sid"),
                        {"ub": upd_by, "sid": sos_id},
                    )
                hist_count = conn.execute(
                    sa.text("SELECT COUNT(*) FROM sos_status_history WHERE sos_id = :sid"),
                    {"sid": sos_id},
                ).scalar()
                if not hist_count:
                    conn.execute(
                        sa.text(
                            "INSERT INTO sos_status_history (sos_id, from_status, to_status, changed_at, updated_by, assigned_team, estimated_eta_min, note) "
                            "VALUES (:sid, NULL, :to_s, COALESCE(:ch_at, CURRENT_TIMESTAMP), :ub, :team, :eta, :note)"
                        ),
                        {
                            "sid": sos_id,
                            "to_s": st,
                            "ch_at": updated_at or created_at,
                            "ub": upd_by,
                            "team": team,
                            "eta": eta,
                            "note": notes,
                        },
                    )

            # Shelters verification workflow migrations (Phase 1)
            shelter_cols = [row[1] for row in conn.execute(sa.text("PRAGMA table_info(shelters)")).fetchall()]
            if "verification_status" not in shelter_cols:
                conn.execute(sa.text("ALTER TABLE shelters ADD COLUMN verification_status VARCHAR(32) DEFAULT 'unverified' NOT NULL"))
            if "verified_by" not in shelter_cols:
                conn.execute(sa.text("ALTER TABLE shelters ADD COLUMN verified_by VARCHAR(64)"))
            if "verified_at" not in shelter_cols:
                conn.execute(sa.text("ALTER TABLE shelters ADD COLUMN verified_at DATETIME"))
            if "verification_source" not in shelter_cols:
                conn.execute(sa.text("ALTER TABLE shelters ADD COLUMN verification_source VARCHAR(128)"))
            if "verification_note" not in shelter_cols:
                conn.execute(sa.text("ALTER TABLE shelters ADD COLUMN verification_note TEXT"))
            if "verified_date" not in shelter_cols:
                conn.execute(sa.text("ALTER TABLE shelters ADD COLUMN verified_date VARCHAR(16)"))
            if "verification_is_demo" not in shelter_cols:
                conn.execute(sa.text("ALTER TABLE shelters ADD COLUMN verification_is_demo BOOLEAN DEFAULT 0 NOT NULL"))
            if "reported_occupancy" not in shelter_cols:
                conn.execute(sa.text("ALTER TABLE shelters ADD COLUMN reported_occupancy INTEGER"))
            if "occupancy_reported_by" not in shelter_cols:
                conn.execute(sa.text("ALTER TABLE shelters ADD COLUMN occupancy_reported_by VARCHAR(64)"))
            if "occupancy_reported_at" not in shelter_cols:
                conn.execute(sa.text("ALTER TABLE shelters ADD COLUMN occupancy_reported_at DATETIME"))

            verlog_cols = [row[1] for row in conn.execute(sa.text("PRAGMA table_info(verification_log)")).fetchall()]
            if "verified_date" not in verlog_cols:
                conn.execute(sa.text("ALTER TABLE verification_log ADD COLUMN verified_date VARCHAR(16)"))
            if "is_demo" not in verlog_cols:
                conn.execute(sa.text("ALTER TABLE verification_log ADD COLUMN is_demo BOOLEAN DEFAULT 0 NOT NULL"))

            # Populate district_metrics table from stored evaluation JSON files if empty
            dm_count = conn.execute(sa.text("SELECT COUNT(*) FROM district_metrics")).scalar()
            if not dm_count:
                import json
                ml_dir = Path(__file__).resolve().parent.parent.parent / "ml"
                dist_json = ml_dir / "district_evaluation_metrics.json"
                model_json = ml_dir / "model_evaluation_metrics.json"
                metrics_map = {}
                if dist_json.exists():
                    metrics_map = json.loads(dist_json.read_text(encoding="utf-8"))
                elif model_json.exists():
                    metrics_map = json.loads(model_json.read_text(encoding="utf-8")).get("district_metrics", {})

                fold_aucs = [
                    (d_info.get("group_kfold") or {}).get("fold_auc")
                    for d_info in metrics_map.values()
                    if (d_info.get("group_kfold") or {}).get("fold_auc") is not None
                ]
                min_fold_auc = min(fold_aucs) if fold_aucs else None

                for dist_name, d_info in metrics_map.items():
                    gk = d_info.get("group_kfold") or {}
                    f_auc = gk.get("fold_auc")
                    is_weakest = bool(f_auc is not None and min_fold_auc is not None and f_auc == min_fold_auc)
                    note_txt = (
                        f"Fold {gk.get('fold')} was the weakest cross-validation fold in GroupKFold."
                        if is_weakest
                        else None
                    )
                    conn.execute(
                        sa.text(
                            "INSERT INTO district_metrics "
                            "(district, threshold, total_samples, base_rate, positive_count, predicted_positive_count, "
                            "precision, recall, f1, auc, pr_auc, kfold_fold, kfold_auc, shared_with, is_weakest_fold, note) "
                            "VALUES (:district, :threshold, :total_samples, :base_rate, :positive_count, :predicted_positive_count, "
                            ":precision, :recall, :f1, :auc, :pr_auc, :kfold_fold, :kfold_auc, :shared_with, :is_weakest_fold, :note)"
                        ),
                        {
                            "district": dist_name,
                            "threshold": d_info.get("threshold", 0.5),
                            "total_samples": d_info.get("total_samples", 0),
                            "base_rate": d_info.get("base_rate", 0.0),
                            "positive_count": d_info.get("positive_count", 0),
                            "predicted_positive_count": d_info.get("predicted_positive_count", 0),
                            "precision": d_info.get("precision", 0.0),
                            "recall": d_info.get("recall", 0.0),
                            "f1": d_info.get("f1", 0.0),
                            "auc": d_info.get("auc"),
                            "pr_auc": d_info.get("pr_auc"),
                            "kfold_fold": gk.get("fold"),
                            "kfold_auc": f_auc,
                            "shared_with": json.dumps(gk.get("shared_with") or []),
                            "is_weakest_fold": is_weakest,
                            "note": note_txt,
                        },
                    )
            conn.commit()
    print(f"[DB] Initialized database tables on {eng.url.drivername}")


def get_db():
    """FastAPI dependency for yielding database session."""
    session = get_session()
    try:
        yield session
    finally:
        session.close()
