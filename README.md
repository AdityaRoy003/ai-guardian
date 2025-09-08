# 🚨 AI Guardian: Workplace Hazard Detection System

**AI Guardian** is a real-time hazard detection platform built with Streamlit, designed to monitor workplace environments using webcam, audio, and GPS data. It identifies critical threats like fire, knives, gas leaks, and more — and instantly alerts admins via email, wearable devices, and visual overlays.

---

## 🔍 Features

- 🎥 **Webcam-Based Hazard Detection**  
  Real-time detection of visual threats using computer vision models.

- 🔊 **Audio Anomaly Detection**  
  Identifies hazardous sounds like explosions, screams, or alarms.

- 🧭 **Augmented Reality Overlay**  
  Semi-transparent bounding boxes over hazards for immersive feedback.

- 📍 **GPS-Based Geofencing**  
  Maps user location and triggers alerts when entering high-risk zones.

- ⌚ **Smart Wearable Integration**  
  Sends MQTT-based alerts to connected devices (e.g., smart bands, helmets).

- 📈 **Alert Logging & Prioritization**  
  Logs all alerts with severity scoring and customizable rules.

- 📧 **Email Notifications**  
  Sends critical alerts to admins with timestamp and location.

- 🧠 **Edge AI Toggle**  
  Enables lightweight on-device inference using YOLOv5n for low-latency detection.

---

## 🚀 Deployment

### Streamlit Cloud

1. Push this project to a public GitHub repo
2. Go to [streamlit.io/cloud](https://streamlit.io/cloud)
3. Click **New App** → Select your repo and `app.py`
4. Click **Deploy**

> Your app will be live at: `https://yourusername-ai-guardian.streamlit.app`

---

## 🛠️ Installation (Local)

```bash
git clone https://github.com/AdityaRoy003/ai-guardian.git
cd ai-guardian
pip install -r requirements.txt
streamlit run app.py
