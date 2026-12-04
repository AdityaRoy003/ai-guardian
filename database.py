import base64
import hashlib
import hmac
import json
import os
import secrets
import sqlite3
import time
from pathlib import Path
from typing import Any, Dict, List, Optional

BASE_DIR = Path(__file__).resolve().parent
DB_PATH = BASE_DIR / "ai_guardian.db"
LEGACY_ALERTS_JSON = BASE_DIR / "alerts.json"
LEGACY_CONFIG_JSON = BASE_DIR / "guardian_config.json"

_TOKEN_SECRET_FILE = BASE_DIR / ".auth_secret"

DEFAULT_CONFIG: Dict[str, Any] = {
    "confidence_threshold": 0.4,
    "iou_threshold": 0.5,
    "critical_hazard_type": "fire",
    "high_risk_zones": "Zone A, Zone B",
    "email_notify": False,
    "ar_overlay": True,
    "edge_mode": False,
    "priority_critical_weight": 3,
    "priority_type_weight": 2,
    "priority_zone_weight": 1,
    "mqtt_broker": "mqtt.ai-guardian.local",
    "mqtt_port": 1883,
    "mqtt_enabled": True,
    "webhook_url": "",
    "siren_enabled": True,
    "custom_model_path": "",
}

DEFAULT_ZONES = [
    {
        "zone_id": "Zone A",
        "name": "Zone A — Heavy Machinery Bay",
        "lat": 26.8500,
        "lng": 80.9490,
        "radius_m": 100.0,
        "risk": "critical",
        "sensors": ["CAM-01", "THERMAL-A2", "WEARABLE-MESH"],
        "twin_x": -2.9,
        "twin_z": -1.5,
    },
    {
        "zone_id": "Zone B",
        "name": "Zone B — Loading & Acoustic Dock",
        "lat": 26.8600,
        "lng": 80.9600,
        "radius_m": 100.0,
        "risk": "high",
        "sensors": ["MIC-04", "CAM-03", "RFID-GATE"],
        "twin_x": 2.9,
        "twin_z": -1.2,
    },
]

DEFAULT_WEARABLES = [
    {
        "device_id": "HELMET-A01",
        "worker": "Unit Alpha-1",
        "zone": "Zone A",
        "battery": 91,
        "status": "connected",
        "hr_bpm": 78,
        "twin_x": -2.3,
        "twin_z": -0.9,
    },
    {
        "device_id": "BAND-B04",
        "worker": "Unit Bravo-4",
        "zone": "Zone B",
        "battery": 84,
        "status": "connected",
        "hr_bpm": 82,
        "twin_x": 2.4,
        "twin_z": -0.6,
    },
    {
        "device_id": "HELMET-C09",
        "worker": "Unit Charlie-9",
        "zone": "Live Webcam",
        "battery": 67,
        "status": "standby",
        "hr_bpm": 74,
        "twin_x": 0.4,
        "twin_z": 2.3,
    },
]


def _get_conn() -> sqlite3.Connection:
    conn = sqlite3.connect(str(DB_PATH), check_same_thread=False)
    conn.row_factory = sqlite3.Row
    return conn


def _get_token_secret() -> bytes:
    env_secret = os.getenv("AI_GUARDIAN_SECRET")
    if env_secret:
        return env_secret.encode("utf-8")
    if _TOKEN_SECRET_FILE.exists():
        return _TOKEN_SECRET_FILE.read_bytes()
    secret = secrets.token_bytes(32)
    _TOKEN_SECRET_FILE.write_bytes(secret)
    return secret


def _hash_password(password: str, salt: Optional[str] = None) -> str:
    salt_hex = salt or secrets.token_hex(16)
    dk = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), bytes.fromhex(salt_hex), 100_000)
    return f"{salt_hex}${dk.hex()}"


def _verify_password(password: str, stored: str) -> bool:
    try:
        salt_hex, expected_hex = stored.split("$", 1)
        candidate = _hash_password(password, salt_hex).split("$", 1)[1]
        return hmac.compare_digest(candidate, expected_hex)
    except Exception:
        return False


def issue_token(username: str, role: str, ttl_seconds: int = 86400) -> str:
    payload = json.dumps({"sub": username, "role": role, "exp": int(time.time()) + ttl_seconds}).encode("utf-8")
    b64 = base64.urlsafe_b64encode(payload).decode("ascii").rstrip("=")
    sig = hmac.new(_get_token_secret(), b64.encode("ascii"), hashlib.sha256).hexdigest()
    return f"{b64}.{sig}"


def verify_token(token: Optional[str]) -> Optional[Dict[str, Any]]:
    if not token or "." not in token:
        return None
    try:
        b64, sig = token.rsplit(".", 1)
        expected = hmac.new(_get_token_secret(), b64.encode("ascii"), hashlib.sha256).hexdigest()
        if not hmac.compare_digest(sig, expected):
            return None
        padded = b64 + "=" * (-len(b64) % 4)
        data = json.loads(base64.urlsafe_b64decode(padded.encode("ascii")).decode("utf-8"))
        if data.get("exp", 0) < int(time.time()):
            return None
        return data
    except Exception:
        return None


def init_db() -> None:
    conn = _get_conn()
    try:
        cur = conn.cursor()
        cur.executescript(
            """
            CREATE TABLE IF NOT EXISTS alerts (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                timestamp TEXT NOT NULL,
                message TEXT NOT NULL,
                severity TEXT NOT NULL,
                location TEXT NOT NULL,
                source TEXT NOT NULL DEFAULT 'system',
                status TEXT NOT NULL DEFAULT 'open',
                acknowledged_by TEXT DEFAULT '',
                notes TEXT DEFAULT '',
                snapshot_url TEXT DEFAULT ''
            );

            CREATE TABLE IF NOT EXISTS zones (
                zone_id TEXT PRIMARY KEY,
                name TEXT NOT NULL,
                lat REAL NOT NULL,
                lng REAL NOT NULL,
                radius_m REAL NOT NULL DEFAULT 100.0,
                risk TEXT NOT NULL DEFAULT 'high',
                sensors_json TEXT NOT NULL DEFAULT '[]',
                twin_x REAL NOT NULL DEFAULT 0.0,
                twin_z REAL NOT NULL DEFAULT 0.0
            );

            CREATE TABLE IF NOT EXISTS users (
                username TEXT PRIMARY KEY,
                password_hash TEXT NOT NULL,
                role TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS config (
                key TEXT PRIMARY KEY,
                value_json TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS wearables (
                device_id TEXT PRIMARY KEY,
                worker TEXT NOT NULL,
                zone TEXT NOT NULL,
                battery INTEGER NOT NULL,
                status TEXT NOT NULL,
                hr_bpm INTEGER NOT NULL,
                twin_x REAL NOT NULL,
                twin_z REAL NOT NULL
            );
            """
        )

        # Seed users if empty
        if cur.execute("SELECT COUNT(*) FROM users").fetchone()[0] == 0:
            cur.execute(
                "INSERT INTO users (username, password_hash, role) VALUES (?, ?, ?)",
                ("admin", _hash_password("guardian123"), "admin"),
            )
            cur.execute(
                "INSERT INTO users (username, password_hash, role) VALUES (?, ?, ?)",
                ("operator", _hash_password("operator123"), "operator"),
            )

        # Seed zones if empty
        if cur.execute("SELECT COUNT(*) FROM zones").fetchone()[0] == 0:
            for z in DEFAULT_ZONES:
                cur.execute(
                    """
                    INSERT INTO zones (zone_id, name, lat, lng, radius_m, risk, sensors_json, twin_x, twin_z)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        z["zone_id"],
                        z["name"],
                        z["lat"],
                        z["lng"],
                        z["radius_m"],
                        z["risk"],
                        json.dumps(z["sensors"]),
                        z["twin_x"],
                        z["twin_z"],
                    ),
                )

        # Seed wearables if empty
        if cur.execute("SELECT COUNT(*) FROM wearables").fetchone()[0] == 0:
            for w in DEFAULT_WEARABLES:
                cur.execute(
                    """
                    INSERT INTO wearables (device_id, worker, zone, battery, status, hr_bpm, twin_x, twin_z)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (w["device_id"], w["worker"], w["zone"], w["battery"], w["status"], w["hr_bpm"], w["twin_x"], w["twin_z"]),
                )

        # Migrate legacy config if empty
        if cur.execute("SELECT COUNT(*) FROM config").fetchone()[0] == 0:
            initial_cfg = dict(DEFAULT_CONFIG)
            if LEGACY_CONFIG_JSON.exists():
                try:
                    initial_cfg.update(json.loads(LEGACY_CONFIG_JSON.read_text(encoding="utf-8")))
                except Exception:
                    pass
            for k, v in initial_cfg.items():
                cur.execute("INSERT INTO config (key, value_json) VALUES (?, ?)", (k, json.dumps(v)))

        # Migrate legacy alerts.json if alerts table empty
        if cur.execute("SELECT COUNT(*) FROM alerts").fetchone()[0] == 0 and LEGACY_ALERTS_JSON.exists():
            try:
                legacy = json.loads(LEGACY_ALERTS_JSON.read_text(encoding="utf-8"))
                if isinstance(legacy, list):
                    for item in legacy:
                        cur.execute(
                            """
                            INSERT INTO alerts (timestamp, message, severity, location, source, status)
                            VALUES (?, ?, ?, ?, ?, ?)
                            """,
                            (
                                str(item.get("timestamp", "")),
                                str(item.get("message", "")),
                                str(item.get("severity", "minor")),
                                str(item.get("location", "Zone A")),
                                str(item.get("source", "legacy")),
                                "open",
                            ),
                        )
            except Exception:
                pass

        conn.commit()
    finally:
        conn.close()


# ---------------------- CONFIG ----------------------


def get_config() -> Dict[str, Any]:
    conn = _get_conn()
    try:
        rows = conn.execute("SELECT key, value_json FROM config").fetchall()
        cfg = dict(DEFAULT_CONFIG)
        for r in rows:
            try:
                cfg[r["key"]] = json.loads(r["value_json"])
            except Exception:
                pass
        return cfg
    finally:
        conn.close()


def save_config(cfg: Dict[str, Any]) -> Dict[str, Any]:
    merged = {**get_config(), **cfg}
    conn = _get_conn()
    try:
        for k, v in merged.items():
            conn.execute(
                "INSERT INTO config (key, value_json) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value_json=excluded.value_json",
                (k, json.dumps(v)),
            )
        conn.commit()
        return merged
    finally:
        conn.close()


# ---------------------- AUTH ----------------------


def authenticate_user(username: str, password: str) -> Optional[Dict[str, str]]:
    conn = _get_conn()
    try:
        row = conn.execute("SELECT username, password_hash, role FROM users WHERE username = ?", (username,)).fetchone()
        if not row or not _verify_password(password, row["password_hash"]):
            return None
        token = issue_token(row["username"], row["role"])
        return {"username": row["username"], "role": row["role"], "token": token}
    finally:
        conn.close()


# ---------------------- ALERTS ----------------------


def list_alerts() -> List[Dict[str, Any]]:
    conn = _get_conn()
    try:
        rows = conn.execute(
            "SELECT id, timestamp, message, severity, location, source, status, acknowledged_by, notes, snapshot_url FROM alerts ORDER BY id DESC"
        ).fetchall()
        return [dict(r) for r in rows]
    finally:
        conn.close()


def insert_alert(
    timestamp: str,
    message: str,
    severity: str,
    location: str,
    source: str = "system",
    snapshot_url: str = "",
) -> Dict[str, Any]:
    conn = _get_conn()
    try:
        cur = conn.execute(
            """
            INSERT INTO alerts (timestamp, message, severity, location, source, status, snapshot_url)
            VALUES (?, ?, ?, ?, ?, 'open', ?)
            """,
            (timestamp, message, severity, location, source, snapshot_url),
        )
        conn.commit()
        row = conn.execute("SELECT * FROM alerts WHERE id = ?", (cur.lastrowid,)).fetchone()
        return dict(row)
    finally:
        conn.close()


def update_alert_status(alert_id: int, status: str, acknowledged_by: str = "", notes: str = "") -> Optional[Dict[str, Any]]:
    conn = _get_conn()
    try:
        existing = conn.execute("SELECT * FROM alerts WHERE id = ?", (alert_id,)).fetchone()
        if not existing:
            return None
        conn.execute(
            "UPDATE alerts SET status = ?, acknowledged_by = ?, notes = ? WHERE id = ?",
            (status, acknowledged_by or existing["acknowledged_by"], notes if notes != "" else existing["notes"], alert_id),
        )
        conn.commit()
        return dict(conn.execute("SELECT * FROM alerts WHERE id = ?", (alert_id,)).fetchone())
    finally:
        conn.close()


def delete_alert_by_id(alert_id: int) -> Optional[Dict[str, Any]]:
    conn = _get_conn()
    try:
        existing = conn.execute("SELECT * FROM alerts WHERE id = ?", (alert_id,)).fetchone()
        if not existing:
            return None
        conn.execute("DELETE FROM alerts WHERE id = ?", (alert_id,))
        conn.commit()
        return dict(existing)
    finally:
        conn.close()


def deduplicate_alerts_db() -> Dict[str, int]:
    conn = _get_conn()
    try:
        rows = conn.execute("SELECT * FROM alerts ORDER BY id DESC").fetchall()
        seen = set()
        keep_ids = []
        for r in rows:
            key = (r["timestamp"], r["message"], r["severity"], r["location"])
            if key not in seen:
                seen.add(key)
                keep_ids.append(r["id"])
        removed = len(rows) - len(keep_ids)
        if removed > 0:
            placeholders = ",".join("?" for _ in keep_ids)
            conn.execute(f"DELETE FROM alerts WHERE id NOT IN ({placeholders})", keep_ids)
            conn.commit()
        return {"before": len(rows), "after": len(keep_ids), "removed": removed}
    finally:
        conn.close()


# ---------------------- ZONES ----------------------


def list_zones() -> List[Dict[str, Any]]:
    conn = _get_conn()
    try:
        rows = conn.execute("SELECT * FROM zones ORDER BY zone_id ASC").fetchall()
        out = []
        for r in rows:
            out.append({
                "zone_id": r["zone_id"],
                "name": r["name"],
                "lat": r["lat"],
                "lng": r["lng"],
                "radius_m": r["radius_m"],
                "risk": r["risk"],
                "sensors": json.loads(r["sensors_json"] or "[]"),
                "twin_x": r["twin_x"],
                "twin_z": r["twin_z"],
            })
        return out
    finally:
        conn.close()


def upsert_zone(zone: Dict[str, Any]) -> Dict[str, Any]:
    conn = _get_conn()
    try:
        conn.execute(
            """
            INSERT INTO zones (zone_id, name, lat, lng, radius_m, risk, sensors_json, twin_x, twin_z)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(zone_id) DO UPDATE SET
                name=excluded.name,
                lat=excluded.lat,
                lng=excluded.lng,
                radius_m=excluded.radius_m,
                risk=excluded.risk,
                sensors_json=excluded.sensors_json,
                twin_x=excluded.twin_x,
                twin_z=excluded.twin_z
            """,
            (
                zone["zone_id"],
                zone["name"],
                float(zone["lat"]),
                float(zone["lng"]),
                float(zone.get("radius_m", 100.0)),
                zone.get("risk", "high"),
                json.dumps(zone.get("sensors", ["CAM-NEW"])),
                float(zone.get("twin_x", 0.0)),
                float(zone.get("twin_z", 0.0)),
            ),
        )
        conn.commit()
        return next(z for z in list_zones() if z["zone_id"] == zone["zone_id"])
    finally:
        conn.close()


def delete_zone(zone_id: str) -> bool:
    conn = _get_conn()
    try:
        cur = conn.execute("DELETE FROM zones WHERE zone_id = ?", (zone_id,))
        conn.commit()
        return cur.rowcount > 0
    finally:
        conn.close()


# ---------------------- WEARABLES ----------------------


def list_wearables() -> List[Dict[str, Any]]:
    conn = _get_conn()
    try:
        rows = conn.execute("SELECT * FROM wearables ORDER BY device_id ASC").fetchall()
        return [
            {
                "id": r["device_id"],
                "worker": r["worker"],
                "zone": r["zone"],
                "battery": r["battery"],
                "status": r["status"],
                "hr_bpm": r["hr_bpm"],
                "twin_x": r["twin_x"],
                "twin_z": r["twin_z"],
            }
            for r in rows
        ]
    finally:
        conn.close()


def update_wearable_telemetry(device_id: str, **fields: Any) -> Optional[Dict[str, Any]]:
    conn = _get_conn()
    try:
        row = conn.execute("SELECT * FROM wearables WHERE device_id = ?", (device_id,)).fetchone()
        if not row:
            return None
        allowed = {"zone", "battery", "status", "hr_bpm", "twin_x", "twin_z"}
        updates = {k: v for k, v in fields.items() if k in allowed and v is not None}
        if updates:
            set_clause = ", ".join(f"{k} = ?" for k in updates)
            conn.execute(f"UPDATE wearables SET {set_clause} WHERE device_id = ?", (*updates.values(), device_id))
            conn.commit()
        return next((w for w in list_wearables() if w["id"] == device_id), None)
    finally:
        conn.close()


init_db()

