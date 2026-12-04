# 🚨 AI Guardian: 3D Workplace Hazard Detection System

**AI Guardian** is a real-time workplace hazard detection platform powered by a **FastAPI** backend and an interactive **3D WebGL Spatial Command UI** (React + Three.js), designed to monitor industrial environments using video, webcam, audio, and GPS telemetry.

---

## 🔍 Features

- 🌐 **Interactive 3D Facility Digital Twin & Logos**  
  Orbitable Three.js workplace twin with live geofence domes, rotating holographic AI Shield core, threat shockwaves, and custom module emblems.

- 🎥 **Video & Live Webcam AR HUD**  
  Browser-native `getUserMedia` live webcam feed with semi-transparent Augmented Reality bounding boxes, recording capture, and MP4 video scanning.

- 🔊 **Audio Anomaly Radar**  
  Real-time acoustic spectrum visualizer and WAV RMS/dB DSP analysis for explosions, screams, and loud machinery impacts.

- 📍 **GPS-Based Geofencing**  
  Interactive perimeter checking against configured 100m hazard zones (`Zone A`, `Zone B`) with geodesic distance telemetry.

- ⌚ **Smart Wearable MQTT Mesh**  
  Connected smart helmets and bands with live status and one-click hazard vibration dispatch.

- 📈 **Smart Alert Prioritization & Copilot**  
  Weighted alert scoring (Severity + Hazard Type + High-Risk Zone), JSON report export, Admin Rules drawer, and Voice-enabled AI Safety Copilot.

- 🧠 **Edge AI Toggle**  
  Low-latency on-device inference mode (`YOLOv5n` / `YOLOv8n`).

---

## 🛠️ Running Locally

### 1. Start the Backend & 3D Command UI

```bash
pip install -r requirements.txt
python server.py
```

Then open **http://127.0.0.1:8080** in your browser.

### 2. Frontend Development (Optional)

```bash
cd frontend
npm install
npm run build
```
