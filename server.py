import asyncio
import base64
import csv
import datetime
import io
import json
import os
import smtplib
import threading
import time
import urllib.request
from email.mime.text import MIMEText
from pathlib import Path
from typing import Any, Dict, List, Optional, Set

import numpy as np
import uvicorn
from fastapi import FastAPI, File, Form, Header, HTTPException, Query, UploadFile, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse, PlainTextResponse
from fastapi.staticfiles import StaticFiles
from PIL import Image
from pydantic import BaseModel

import database as db
from audio_module import analyze_audio_file
from edge_inference import detect_on_device
from geo_mapper import evaluate_geofence
from vision_module import detect_hazards, detect_hazards_on_frame, get_vision_capabilities, save_annotated_snapshot

try:
    import paho.mqtt.publish as mqtt_publish  # type: ignore
except ImportError:
    mqtt_publish = None

BASE_DIR = Path(__file__).resolve().parent
FRONTEND_DIST = BASE_DIR / "frontend" / "dist"
SAMPLE_AUDIO = BASE_DIR / "assests" / "sample_audio.wav"
SAMPLE_VIDEO = BASE_DIR / "assests" / "sample_video.mp4"
SNAPSHOTS_DIR = BASE_DIR / "snapshots"
SNAPSHOTS_DIR.mkdir(exist_ok=True)

app = FastAPI(title="AI Guardian Command API", version="3.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


# ---------------------- WEBSOCKET CONNECTION MANAGER ----------------------


class AlertStreamManager:
    def __init__(self) -> None:
        self.connections: Set[WebSocket] = set()
        self.loop: Optional[asyncio.AbstractEventLoop] = None

    async def connect(self, ws: WebSocket) -> None:
        await ws.accept()
        self.connections.add(ws)
        if self.loop is None:
            self.loop = asyncio.get_running_loop()

    def disconnect(self, ws: WebSocket) -> None:
        self.connections.discard(ws)

    async def broadcast(self, event: str, payload: Any) -> None:
        if not self.connections:
            return
        msg = json.dumps({"event": event, "payload": payload})
        stale: List[WebSocket] = []
        for ws in list(self.connections):
            try:
                await ws.send_text(msg)
            except Exception:
                stale.append(ws)
        for ws in stale:
            self.connections.discard(ws)

    def broadcast_sync(self, event: str, payload: Any) -> None:
        if self.loop and self.connections:
            try:
                asyncio.run_coroutine_threadsafe(self.broadcast(event, payload), self.loop)
            except Exception:
                pass


ws_manager = AlertStreamManager()


# ---------------------- HELPERS ----------------------


def prioritize_score(alert: Dict[str, Any], cfg: Dict[str, Any]) -> int:
    score = 0
    if alert.get("severity") == "critical":
        score += int(cfg.get("priority_critical_weight", 3))
    crit_type = str(cfg.get("critical_hazard_type", "")).strip().lower()
    if crit_type and crit_type in str(alert.get("message", "")).lower():
        score += int(cfg.get("priority_type_weight", 2))
    zones = [z.strip() for z in str(cfg.get("high_risk_zones", "")).split(",") if z.strip()]
    if alert.get("location") in zones:
        score += int(cfg.get("priority_zone_weight", 1))
    if alert.get("status") == "resolved":
        score = max(0, score - 2)
    return score


def maybe_send_email_alert(alert: Dict[str, Any], cfg: Dict[str, Any]) -> Optional[str]:
    if not cfg.get("email_notify") or alert.get("severity") != "critical":
        return None
    smtp_user = os.getenv("AI_GUARDIAN_SMTP_USER")
    smtp_pass = os.getenv("AI_GUARDIAN_SMTP_PASS")
    recipient = os.getenv("AI_GUARDIAN_ALERT_EMAIL", smtp_user or "")
    if not smtp_user or not smtp_pass or not recipient:
        return "Email notify enabled (configure AI_GUARDIAN_SMTP_USER / AI_GUARDIAN_SMTP_PASS env vars)."

    msg = MIMEText(
        f"A critical hazard has been detected:\n\n"
        f"Type: {alert.get('message')}\n"
        f"Location: {alert.get('location')}\n"
        f"Time: {alert.get('timestamp')}\n"
    )
    msg["Subject"] = "AI Guardian: Critical Hazard Alert"
    msg["From"] = smtp_user
    msg["To"] = recipient

    try:
        with smtplib.SMTP("smtp.gmail.com", 587, timeout=6) as server:
            server.starttls()
            server.login(smtp_user, smtp_pass)
            server.sendmail(smtp_user, recipient, msg.as_string())
        return "SMTP alert dispatched"
    except Exception as exc:
        return f"SMTP dispatch skipped: {exc}"


def maybe_send_webhook(alert: Dict[str, Any], cfg: Dict[str, Any]) -> None:
    webhook_url = str(cfg.get("webhook_url", "")).strip()
    if not webhook_url or alert.get("severity") != "critical":
        return

    def _post() -> None:
        try:
            body = json.dumps({
                "text": f"🚨 [AI GUARDIAN CRITICAL] {alert.get('message')} @ {alert.get('location')} ({alert.get('timestamp')})",
                "alert": alert,
            }).encode("utf-8")
            req = urllib.request.Request(
                webhook_url,
                data=body,
                headers={"Content-Type": "application/json"},
                method="POST",
            )
            urllib.request.urlopen(req, timeout=4)
        except Exception:
            pass

    threading.Thread(target=_post, daemon=True).start()


def append_alert(
    message: str,
    severity: str,
    location: str,
    source: str = "system",
    snapshot_url: str = "",
) -> Dict[str, Any]:
    cfg = db.get_config()
    ts = datetime.datetime.now().strftime("%Y-%m-%d %H:%M")
    entry = db.insert_alert(ts, message, severity, location, source, snapshot_url)
    enriched = {**entry, "priority_score": prioritize_score(entry, cfg)}
    email_status = maybe_send_email_alert(enriched, cfg)
    maybe_send_webhook(enriched, cfg)
    ws_manager.broadcast_sync("alert_created", enriched)
    return {"alert": enriched, "email_status": email_status}


def _extract_auth(authorization: Optional[str]) -> Optional[Dict[str, Any]]:
    if not authorization:
        return None
    token = authorization.replace("Bearer ", "").strip()
    return db.verify_token(token)


# ---------------------- SCHEMAS ----------------------


class LoginRequest(BaseModel):
    username: str
    password: str


class ConfigUpdate(BaseModel):
    confidence_threshold: Optional[float] = None
    iou_threshold: Optional[float] = None
    critical_hazard_type: Optional[str] = None
    high_risk_zones: Optional[str] = None
    email_notify: Optional[bool] = None
    ar_overlay: Optional[bool] = None
    edge_mode: Optional[bool] = None
    priority_critical_weight: Optional[int] = None
    priority_type_weight: Optional[int] = None
    priority_zone_weight: Optional[int] = None
    mqtt_enabled: Optional[bool] = None
    mqtt_broker: Optional[str] = None
    mqtt_port: Optional[int] = None
    webhook_url: Optional[str] = None
    siren_enabled: Optional[bool] = None
    custom_model_path: Optional[str] = None


class AlertCreate(BaseModel):
    message: str
    severity: str = "minor"
    location: str = "Zone A"
    source: str = "manual"
    snapshot_url: str = ""


class AlertStatusUpdate(BaseModel):
    status: str  # open | acknowledged | resolved
    notes: str = ""
    acknowledged_by: str = "admin"


class FrameRequest(BaseModel):
    image_base64: str
    log_alerts: bool = False
    location: str = "Live Webcam"
    source: str = "webcam"


class GeoCheckRequest(BaseModel):
    lat: float
    lng: float
    log_breach: bool = True


class ZoneUpsertRequest(BaseModel):
    zone_id: str
    name: str
    lat: float
    lng: float
    radius_m: float = 100.0
    risk: str = "high"
    sensors: List[str] = ["CAM-NEW"]
    twin_x: float = 0.0
    twin_z: float = 0.0


class AssistantRequest(BaseModel):
    query: str
    role: str = "user"


class WearablePingRequest(BaseModel):
    device_id: str
    message: str = "Hazard perimeter warning"


class WearableTelemetryUpdate(BaseModel):
    zone: Optional[str] = None
    battery: Optional[int] = None
    status: Optional[str] = None
    hr_bpm: Optional[int] = None
    twin_x: Optional[float] = None
    twin_z: Optional[float] = None


_LAST_FRAME_LOG: Dict[str, float] = {}
FRAME_LOG_COOLDOWN_SEC = 20.0


# ---------------------- WEBSOCKET ----------------------


@app.websocket("/ws/alerts")
async def alerts_websocket(websocket: WebSocket):
    await ws_manager.connect(websocket)
    try:
        while True:
            await websocket.receive_text()
    except WebSocketDisconnect:
        ws_manager.disconnect(websocket)
    except Exception:
        ws_manager.disconnect(websocket)


# ---------------------- ROUTES ----------------------


@app.get("/api/health")
def health():
    cfg = db.get_config()
    alerts = db.list_alerts()
    return {
        "status": "online",
        "service": "AI Guardian Workplace Hazard Detection",
        "version": "3.0.0",
        "hosting": "FastAPI + SQLite + WebSocket + Three.js",
        "capabilities": {
            **get_vision_capabilities(),
            "sqlite": True,
            "websocket": True,
            "paho_mqtt": mqtt_publish is not None,
        },
        "edge_mode": cfg.get("edge_mode", False),
        "ar_overlay": cfg.get("ar_overlay", True),
        "alert_count": len(alerts),
        "critical_count": sum(1 for a in alerts if a.get("severity") == "critical" and a.get("status") != "resolved"),
    }


@app.post("/api/auth/login")
def login(payload: LoginRequest):
    user = db.authenticate_user(payload.username, payload.password)
    if not user:
        raise HTTPException(status_code=401, detail="Invalid credentials")
    return {"authenticated": True, **user}


@app.get("/api/auth/verify")
def verify_auth(authorization: Optional[str] = Header(None)):
    claims = _extract_auth(authorization)
    if not claims:
        raise HTTPException(status_code=401, detail="Invalid or expired token")
    return {"authenticated": True, "username": claims["sub"], "role": claims["role"]}


@app.get("/api/config")
def get_config():
    return db.get_config()


@app.post("/api/config")
def update_config(update: ConfigUpdate):
    cfg = db.save_config(update.model_dump(exclude_none=True))
    ws_manager.broadcast_sync("config_updated", cfg)
    return cfg


@app.get("/api/alerts")
def get_alerts(
    severity: str = Query("All"),
    status: str = Query("All"),
    date: Optional[str] = Query(None),
    zone: Optional[str] = Query(None),
    search: Optional[str] = Query(None),
):
    cfg = db.get_config()
    raw = db.list_alerts()
    enriched = [{**item, "priority_score": prioritize_score(item, cfg)} for item in raw]
    enriched.sort(key=lambda a: (a["priority_score"], a.get("timestamp", ""), a["id"]), reverse=True)

    filtered = []
    for alert in enriched:
        if severity != "All" and alert.get("severity") != severity:
            continue
        if status != "All" and alert.get("status", "open") != status:
            continue
        if date and not str(alert.get("timestamp", "")).startswith(date):
            continue
        if zone and zone != "All" and alert.get("location") != zone:
            continue
        if search:
            q = search.lower()
            if (
                q not in str(alert.get("message", "")).lower()
                and q not in str(alert.get("location", "")).lower()
                and q not in str(alert.get("notes", "")).lower()
            ):
                continue
        filtered.append(alert)

    by_severity = {
        "critical": sum(1 for a in filtered if a.get("severity") == "critical"),
        "minor": sum(1 for a in filtered if a.get("severity") == "minor"),
        "info": sum(1 for a in filtered if a.get("severity") == "info"),
    }
    by_zone: Dict[str, int] = {}
    for a in filtered:
        loc = a.get("location", "Unknown")
        by_zone[loc] = by_zone.get(loc, 0) + 1

    last_time = max((a.get("timestamp", "") for a in filtered), default="N/A")

    return {
        "alerts": filtered,
        "metrics": {
            "total": len(filtered),
            "critical": by_severity["critical"],
            "minor": by_severity["minor"],
            "info": by_severity["info"],
            "open_count": sum(1 for a in filtered if a.get("status", "open") == "open"),
            "last_alert_time": last_time or "N/A",
            "by_severity": by_severity,
            "by_zone": by_zone,
        },
    }


@app.post("/api/alerts")
def create_alert(payload: AlertCreate):
    return append_alert(payload.message, payload.severity, payload.location, payload.source, payload.snapshot_url)


@app.patch("/api/alerts/{alert_id}/status")
def patch_alert_status(alert_id: int, payload: AlertStatusUpdate):
    if payload.status not in {"open", "acknowledged", "resolved"}:
        raise HTTPException(status_code=400, detail="Invalid status")
    updated = db.update_alert_status(alert_id, payload.status, payload.acknowledged_by, payload.notes)
    if not updated:
        raise HTTPException(status_code=404, detail="Alert not found")
    cfg = db.get_config()
    enriched = {**updated, "priority_score": prioritize_score(updated, cfg)}
    ws_manager.broadcast_sync("alert_updated", enriched)
    return enriched


@app.delete("/api/alerts/{alert_id}")
def delete_alert(alert_id: int):
    removed = db.delete_alert_by_id(alert_id)
    if not removed:
        raise HTTPException(status_code=404, detail="Alert not found")
    ws_manager.broadcast_sync("alert_deleted", {"id": alert_id})
    return {"deleted": removed}


@app.post("/api/alerts/deduplicate")
def deduplicate_alerts():
    res = db.deduplicate_alerts_db()
    ws_manager.broadcast_sync("alert_updated", {"deduplicated": True})
    return res


@app.get("/api/alerts/export")
def export_alerts(severity: str = Query("All"), date: Optional[str] = Query(None)):
    data = get_alerts(severity=severity, date=date)["alerts"]
    return JSONResponse(
        content=data,
        headers={"Content-Disposition": "attachment; filename=filtered_alert_report.json"},
    )


@app.get("/api/alerts/export-csv")
def export_alerts_csv(severity: str = Query("All"), date: Optional[str] = Query(None)):
    data = get_alerts(severity=severity, date=date)["alerts"]
    output = io.StringIO()
    writer = csv.writer(output)
    writer.writerow(["id", "timestamp", "severity", "status", "location", "source", "priority_score", "message", "notes"])
    for a in data:
        writer.writerow([
            a.get("id", ""),
            a.get("timestamp", ""),
            a.get("severity", ""),
            a.get("status", "open"),
            a.get("location", ""),
            a.get("source", "system"),
            a.get("priority_score", 0),
            a.get("message", ""),
            a.get("notes", ""),
        ])
    return PlainTextResponse(
        content=output.getvalue(),
        media_type="text/csv",
        headers={"Content-Disposition": "attachment; filename=filtered_alert_report.csv"},
    )


@app.get("/api/snapshots/{filename}")
def get_snapshot(filename: str):
    safe_name = os.path.basename(filename)
    path = SNAPSHOTS_DIR / safe_name
    if not path.exists():
        raise HTTPException(status_code=404, detail="Snapshot not found")
    return FileResponse(str(path), media_type="image/jpeg")


@app.get("/api/sample-audio")
def get_sample_audio():
    if not SAMPLE_AUDIO.exists():
        raise HTTPException(status_code=404, detail="Sample audio not found")
    return FileResponse(str(SAMPLE_AUDIO), media_type="audio/mpeg", filename="sample_audio.wav")


@app.get("/api/sample-video")
def get_sample_video():
    if not SAMPLE_VIDEO.exists() or SAMPLE_VIDEO.stat().st_size == 0:
        raise HTTPException(status_code=404, detail="Sample video not available")
    return FileResponse(str(SAMPLE_VIDEO), media_type="video/mp4", filename="sample_video.mp4")


@app.post("/api/detect/video")
async def detect_video_endpoint(
    file: UploadFile = File(...),
    location: str = Form("Zone A"),
    log_alerts: bool = Form(True),
):
    cfg = db.get_config()
    temp_path = BASE_DIR / "temp_video.mp4"
    content = await file.read()
    temp_path.write_bytes(content)

    hazards = detect_hazards(
        str(temp_path),
        confidence=float(cfg["confidence_threshold"]),
        iou=float(cfg["iou_threshold"]),
        edge_mode=bool(cfg["edge_mode"]),
        custom_model_path=str(cfg.get("custom_model_path", "")),
    )

    logged = []
    if log_alerts:
        for h in hazards[:5]:
            sev = "critical" if h["label"] in {"fire", "knife"} else "minor"
            res = append_alert(f"{h['label']} detected ({int(h['confidence'] * 100)}%)", sev, location, "video")
            logged.append(res["alert"])

    return {
        "filename": file.filename,
        "count": len(hazards),
        "hazards": hazards,
        "logged_alerts": logged,
        "edge_mode": cfg["edge_mode"],
    }


@app.post("/api/detect/frame")
def detect_frame_endpoint(payload: FrameRequest):
    cfg = db.get_config()
    raw_b64 = payload.image_base64
    if "," in raw_b64:
        raw_b64 = raw_b64.split(",", 1)[1]

    try:
        img_bytes = base64.b64decode(raw_b64)
        pil_img = Image.open(io.BytesIO(img_bytes)).convert("RGB")
        rgb_arr = np.array(pil_img)
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"Invalid image frame: {exc}")

    if cfg.get("edge_mode"):
        hazards = detect_on_device(
            rgb_arr,
            confidence=float(cfg["confidence_threshold"]),
            iou=float(cfg["iou_threshold"]),
        )
    else:
        hazards = detect_hazards_on_frame(
            rgb_arr,
            confidence=float(cfg["confidence_threshold"]),
            iou=float(cfg["iou_threshold"]),
            edge_mode=False,
            custom_model_path=str(cfg.get("custom_model_path", "")),
        )

    logged = []
    snapshot_url = ""
    if payload.log_alerts and hazards:
        now = time.time()
        for h in hazards[:2]:
            msg = f"{h['label']} detected"
            dedup_key = f"{payload.source}:{payload.location}:{msg}"
            last_t = _LAST_FRAME_LOG.get(dedup_key, 0.0)
            if payload.source != "webcam" or (now - last_t) >= FRAME_LOG_COOLDOWN_SEC:
                _LAST_FRAME_LOG[dedup_key] = now
                sev = "critical" if h["label"] in {"fire", "knife"} else "minor"
                if not snapshot_url:
                    fname = f"snap_{int(now * 1000)}.jpg"
                    saved = save_annotated_snapshot(rgb_arr, hazards, SNAPSHOTS_DIR / fname)
                    if saved:
                        snapshot_url = f"/api/snapshots/{saved}"
                logged.append(
                    append_alert(msg, sev, payload.location, payload.source, snapshot_url=snapshot_url)["alert"]
                )

    return {
        "hazards": hazards,
        "count": len(hazards),
        "edge_mode": cfg.get("edge_mode", False),
        "logged_alerts": logged,
        "snapshot_url": snapshot_url,
    }


@app.post("/api/detect/audio")
async def detect_audio_endpoint(
    file: Optional[UploadFile] = File(None),
    use_sample: bool = Form(False),
    location: str = Form("Zone B"),
    log_alerts: bool = Form(True),
):
    target_path = BASE_DIR / "temp_audio.wav"
    filename = "sample_audio.wav"

    if use_sample:
        if not SAMPLE_AUDIO.exists():
            raise HTTPException(status_code=404, detail="Sample audio file not found")
        target_path = SAMPLE_AUDIO
    elif file is not None:
        filename = file.filename or "uploaded.wav"
        content = await file.read()
        target_path.write_bytes(content)
    else:
        raise HTTPException(status_code=400, detail="Provide an audio file or set use_sample=true")

    analysis = analyze_audio_file(str(target_path))
    logged = None
    if log_alerts and analysis["severity"] != "info":
        logged = append_alert(analysis["label"], analysis["severity"], location, "audio")["alert"]

    return {"filename": filename, **analysis, "logged_alert": logged}


@app.get("/api/geo/zones")
def get_geo_zones():
    return {"zones": db.list_zones()}


@app.post("/api/geo/zones")
def upsert_geo_zone(payload: ZoneUpsertRequest):
    zone = db.upsert_zone(payload.model_dump())
    ws_manager.broadcast_sync("zone_updated", zone)
    return zone


@app.delete("/api/geo/zones/{zone_id}")
def remove_geo_zone(zone_id: str):
    if not db.delete_zone(zone_id):
        raise HTTPException(status_code=404, detail="Zone not found")
    ws_manager.broadcast_sync("zone_updated", {"deleted": zone_id})
    return {"deleted": zone_id}


@app.post("/api/geo/check")
def check_geofence(payload: GeoCheckRequest):
    result = evaluate_geofence(payload.lat, payload.lng)
    if payload.log_breach and result["breached_zone"]:
        append_alert(
            f"Geofence perimeter breach inside {result['breached_zone']}",
            "critical",
            result["breached_zone"],
            "gps",
        )
    return result


@app.get("/api/wearables")
def get_wearables():
    cfg = db.get_config()
    return {
        "mqtt_enabled": cfg.get("mqtt_enabled", True),
        "broker": cfg.get("mqtt_broker", "mqtt.ai-guardian.local"),
        "port": cfg.get("mqtt_port", 1883),
        "paho_available": mqtt_publish is not None,
        "devices": db.list_wearables(),
    }


@app.post("/api/wearables/{device_id}/telemetry")
def update_wearable(device_id: str, payload: WearableTelemetryUpdate):
    updated = db.update_wearable_telemetry(device_id, **payload.model_dump(exclude_none=True))
    if not updated:
        raise HTTPException(status_code=404, detail="Device not found")
    ws_manager.broadcast_sync("wearable_updated", updated)
    return updated


@app.post("/api/wearables/ping")
def ping_wearable(payload: WearablePingRequest):
    cfg = db.get_config()
    topic = f"ai-guardian/wearables/{payload.device_id}/alert"
    broker = str(cfg.get("mqtt_broker", "mqtt.ai-guardian.local"))
    port = int(cfg.get("mqtt_port", 1883))
    transport_mode = "simulated-mesh"

    if cfg.get("mqtt_enabled") and mqtt_publish is not None and broker != "mqtt.ai-guardian.local":
        try:
            mqtt_publish.single(topic, payload=payload.message, hostname=broker, port=port, timeout=2)
            transport_mode = "mqtt-live"
        except Exception:
            transport_mode = "mqtt-fallback-simulated"

    return {
        "dispatched": True,
        "device_id": payload.device_id,
        "topic": topic,
        "payload": payload.message,
        "transport": transport_mode,
        "timestamp": datetime.datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
    }


@app.post("/api/assistant/chat")
def assistant_chat(payload: AssistantRequest):
    q = payload.query.strip().lower()
    alerts = db.list_alerts()
    critical_count = sum(1 for a in alerts if a.get("severity") == "critical" and a.get("status") != "resolved")

    action = None
    if "start recording" in q or "record webcam" in q:
        action = "start_recording"
        reply = "Starting live webcam recording and arming real-time AR bounding box capture."
    elif "stop recording" in q:
        action = "stop_recording"
        reply = "Stopping live webcam recording and preparing the capture for inspection."
    elif "analyze video" in q or ("video" in q and ("open" in q or "go" in q or "switch" in q)):
        action = "tab:video"
        reply = "Opening Video Hazard Lab. Upload an MP4 clip or run the demo scan."
    elif "webcam" in q or "camera" in q:
        action = "tab:webcam"
        reply = "Switching to Live Webcam & AR HUD (single or 2x2 multi-camera grid)."
    elif "audio" in q or "sound" in q:
        action = "tab:audio"
        reply = "Opening Audio Anomaly Radar. Upload a WAV file or test the bundled sample audio."
    elif "alert" in q and ("show" in q or "open" in q or "log" in q):
        action = "tab:alerts"
        reply = f"Opening Alert Intelligence Log. Tracking {len(alerts)} total events ({critical_count} active critical)."
    elif "edge" in q:
        action = "toggle_edge"
        reply = "Toggling Edge AI low-latency inference mode (YOLOv5n / YOLOv8n)."
    elif "fire" in q:
        reply = "FIRE PROTOCOL: Trigger Zone A evacuation alarm, isolate electrical mains, dispatch wearable MQTT vibration alerts, and deploy Class A/B/C suppression."
    elif "knife" in q or "weapon" in q or "intrusion" in q:
        reply = "SECURITY PROTOCOL: Lock down perimeter gates, notify security dispatch, and review evidence snapshots in Alert Log."
    elif "gas" in q or "smoke" in q:
        reply = "HAZMAT PROTOCOL: Evacuate downwind immediately, engage ventilation scrubbers, and verify personnel count via Wearable MQTT Mesh."
    elif "zone" in q or "gps" in q or "geo" in q:
        zones = db.list_zones()
        zone_str = ", ".join(f"{z['zone_id']} ({z['lat']}, {z['lng']}, {int(z['radius_m'])}m)" for z in zones)
        reply = f"GEOFENCE STATUS: Active perimeters — {zone_str}."
    else:
        reply = (
            f"AI Guardian Copilot online. Monitoring {len(alerts)} logged events ({critical_count} active critical). "
            "Ask about fire/gas/knife protocols, geofence zones, or say 'open webcam', 'open audio', or 'start recording'."
        )

    return {"reply": reply, "action": action}


# ---------------------- FRONTEND SPA STATIC SERVING ----------------------

if FRONTEND_DIST.exists():
    assets_dir = FRONTEND_DIST / "assets"
    if assets_dir.exists():
        app.mount("/assets", StaticFiles(directory=str(assets_dir)), name="assets")

    @app.get("/{full_path:path}")
    def serve_spa(full_path: str):
        candidate = FRONTEND_DIST / full_path
        if full_path and candidate.exists() and candidate.is_file():
            return FileResponse(str(candidate))
        return FileResponse(str(FRONTEND_DIST / "index.html"))


if __name__ == "__main__":
    port = int(os.getenv("PORT", "8080"))
    uvicorn.run("server:app", host="127.0.0.1", port=port, reload=False)
