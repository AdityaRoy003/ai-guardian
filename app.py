# app.py
import streamlit as st
import json
import datetime
import cv2
import os
import pandas as pd
import seaborn as sns
import matplotlib.pyplot as plt
from streamlit_webrtc import webrtc_streamer, VideoTransformerBase
from vision_module import detect_hazards, detect_hazards_on_frame
import speech_recognition as sr
# ---------------------- PAGE SETUP ----------------------
st.set_page_config(page_title="AI Guardian Dashboard", layout="wide")
st.markdown("<h1 style='text-align: center;'>🚨 AI Guardian: Workplace Hazard Detection</h1>", unsafe_allow_html=True)
st.markdown("---")

# ---------------------- DARK MODE ----------------------
dark_mode = st.sidebar.toggle("🌙 Dark Mode", value=False, key="dark_mode_toggle")
if dark_mode:
    st.markdown("""
        <style>
        body { background-color: #0e1117; color: white; }
        .stApp { background-color: #0e1117; }
        </style>
    """, unsafe_allow_html=True)

# mobile_mode = st.sidebar.toggle("📱 Mobile Mode", value=False, key="mobile_mode_toggle")
# if mobile_mode:
#     st.markdown("""
#         <style>
#         html, body, [class*="css"] {
#             font-size: 16px !important;
#         }
#         .stButton button {
#             padding: 12px 20px;
#             font-size: 16px;
#             border-radius: 8px;
#         }
#         .stTextInput input {
#             font-size: 16px;
#             padding: 10px;
#         }
#         .stSelectbox div[data-baseweb="select"] {
#             font-size: 16px;
#         }
#         .stExpanderHeader {
#             font-size: 16px !important;
#         }
#         .stMetric {
#             font-size: 18px !important;
#         }
#         .block-container {
#             padding: 0.5rem 1rem;
#         }
#         </style>
#     """, unsafe_allow_html=True)

# ---------------------- AUTHENTICATION ----------------------

# ---------------------- ROLE-BASED ACCESS ----------------------
if "authenticated" not in st.session_state:
    st.session_state.authenticated = False
if "role" not in st.session_state:
    st.session_state.role = "user"  # Default role for public access
if "chat_response" not in st.session_state:
    st.session_state.chat_response = "I'm here to help with hazard types, safety protocols, and dashboard usage."
if "active_tab" not in st.session_state:
    st.session_state.active_tab = "Alert Log"

# ---------------------- SIDEBAR ----------------------
st.sidebar.title("🧭 AI Guardian Control Panel")

# ---------------------- ADMIN LOGIN ----------------------
if st.session_state.role != "admin":
    with st.sidebar.expander("🔐 Admin Login", expanded=False):
        username = st.text_input("Username", key="admin_username")
        password = st.text_input("Password", type="password", key="admin_password")
        login_attempt = st.sidebar.button("Login as Admin", key="admin_login_button")

        if login_attempt:
            if username == "admin" and password == "guardian123":
                st.session_state.authenticated = True
                st.session_state.role = "admin"
                st.session_state.active_tab = "Video Detection"
                st.session_state.show_admin_login_success = True 
            else:
                st.error("❌ Invalid admin credentials")
# ---------------------- LOGOUT BUTTON ----------------------
if st.sidebar.button("Logout", key="logout_button"):
    st.session_state.authenticated = False
    st.session_state.role = "user"  # Reset role to user
    st.session_state.active_tab = "Alert Log"
    st.rerun()


# ✅ INSERT THIS BLOCK HERE
# ---------------------- ADVANCED CONTROLS ----------------------
if st.session_state.role == "admin":
    with st.sidebar.expander("🛠️ Advanced Controls", expanded=False):
        st.markdown("### 🎛️ Detection Settings")
        confidence_threshold = st.slider("Confidence Threshold", 0.1, 1.0, 0.4, 0.05, key="expander_confidence_slider")
        iou_threshold = st.slider("IOU Threshold", 0.1, 1.0, 0.5, 0.05, key="expander_iou_slider")

        st.markdown("### ⚙️ Custom Alert Rules")


        st.selectbox("Critical Hazard Type", ["fire", "knife", "gas leak", "smoke"], key="admin_critical_type")
        st.checkbox("Enable Email Notifications", key="admin_email_notify")
        st.text_input("High-Risk Zones (comma-separated)", key="admin_custom_zones")
        st.markdown("### 🧠 Smart Prioritization Settings")
        st.slider("Critical Weight", 1, 5, 3, key="priority_critical_weight")
        st.slider("Hazard Type Match Weight", 1, 5, 2, key="priority_type_weight")
        st.slider("Zone Match Weight", 1, 5, 1, key="priority_zone_weight")

        st.markdown("### 🎙️ Voice Command")
        if st.button("🎤 Activate Microphone", key="voice_button"):
            recognizer = sr.Recognizer()
            with sr.Microphone() as source:
                st.info("Listening...")
                audio = recognizer.listen(source)
                try:
                    command = recognizer.recognize_google(audio)
                    st.success(f"You said: {command}")

                    # Trigger assistant response
                    if "start recording" in command.lower():
                        st.session_state.voice_trigger = "start"
                        st.session_state.chat_response = "🎬 Starting recording as requested."
                    elif "analyze video" in command.lower():
                        st.session_state.voice_trigger = "analyze"
                        st.session_state.chat_response = "🔍 Beginning video analysis now."
                    else:
                        st.session_state.chat_response = "🤖 Voice command received, but no matching action found."
                except sr.UnknownValueError:
                    st.error("Could not understand audio")


# ---------------------- NAVIGATION ----------------------
# ---------------------- NAVIGATION ----------------------
section = st.sidebar.radio(
    "Go to section:",
    ["Video Detection", "Audio Detection", "Alert Log", "Webcam Detection"],
    index=["Video Detection", "Audio Detection", "Alert Log", "Webcam Detection"].index(
        st.session_state.get("active_tab", "Video Detection")
    ),
    key="nav_radio"
)



# ---------------------- FILTERS ----------------------
st.sidebar.markdown("---")
st.sidebar.subheader("🔍 Filter Alerts")
severity_filter = st.sidebar.selectbox("Severity", ["All", "critical", "minor", "info"], key="severity_filter")
date_filter = st.sidebar.date_input("Date", value=None, key="date_filter")
if st.sidebar.button("Show Filtered Alerts", key="filter_button"):
    st.session_state.active_tab = "Alert Log"
    section = "Alert Log"

# ---------------------- VIDEO DETECTION ----------------------
if section == "Video Detection":
    st.markdown("## 🎥 Video Hazard Detection")
    video_file = st.file_uploader("Upload Video", type=["mp4"], key="video_uploader")

    if video_file:
        col1, col2 = st.columns([1, 2])
        with col1:
            st.metric("Hazards Detected", "Analyzing...")
        with col2:
            st.video(video_file)

        with st.spinner("Analyzing video..."):
            with open("temp_video.mp4", "wb") as f:
                f.write(video_file.read())
            hazards = detect_hazards("temp_video.mp4")

        st.success("✅ Video analysis complete!")
        st.metric("Hazards Detected", len(hazards))

        with st.expander("📋 View Detection Details"):
            st.json(hazards)

        for hazard in hazards:
            alert = {
                "timestamp": datetime.datetime.now().strftime("%Y-%m-%d %H:%M"),
                "message": f"{hazard['label']} detected",
                "severity": "critical" if hazard['label'] in ["fire", "knife"] else "minor",
                "location": "Zone A"
            }
            try:
                with open("alerts.json", "r") as f:
                    existing = json.load(f)
            except:
                existing = []
            existing.append(alert)
            with open("alerts.json", "w") as f:
                json.dump(existing, f, indent=2)
            
            if alert["severity"] == "critical":
                st.toast(f"🚨 Critical Alert: {alert['message']} in {alert['location']}", icon="⚠️")

                if st.session_state.role == "admin" and st.session_state.get("admin_email_notify", False):
                    import smtplib
                    from email.mime.text import MIMEText

                    sender_email = "royadityaa003@gmail.com"
                    receiver_email = "royadityaa003@gmail.com"
                    subject = "AI Guardian: Critical Hazard Alert"
                    body = f"""
                    A critical hazard has been detected:

                    Type: {alert['message']}
                    Location: {alert['location']}
                    Time: {alert['timestamp']}

                    Please take immediate action.
                    """

                    msg = MIMEText(body)
                    msg["Subject"] = subject
                    msg["From"] = sender_email
                    msg["To"] = receiver_email

                    try:
                        with smtplib.SMTP("smtp.gmail.com", 587) as server:
                            server.starttls()
                            server.login("royadityaa003@gmail.com", "ksmkcfwhhdutesls")
                            server.sendmail("royadityaa003@gmail.com", "royadityaa003@gmail.com", msg.as_string())
                    except Exception as e:
                        st.warning(f"Email failed: {e}")
                        
# ---------------------- AUDIO DETECTION ----------------------
elif section == "Audio Detection":
    st.markdown("## 🔊 Audio Anomaly Detection")
    audio_file = st.file_uploader("Upload Audio", type=["wav"], key="audio_uploader")

    # ✅ Define placeholder anomaly detector
    def detect_audio_anomaly(audio_path):
        # Simulated logic — replace with real model later
        if "explosion" in audio_path.lower():
            return "Explosion detected"
        else:
            return "Loud Sound detected"

    if audio_file:
        st.audio(audio_file, format='audio/wav')
        with st.spinner("Analyzing audio..."):
            with open("temp_audio.wav", "wb") as f:
                f.write(audio_file.read())
            result = detect_audio_anomaly("temp_audio.wav")

        st.success("✅ Audio analysis complete!")
        st.warning(result)

        # ---------------------- ALERT CREATION ----------------------
        alert = {
            "timestamp": datetime.datetime.now().strftime("%Y-%m-%d %H:%M"),
            "message": result,
            "severity": "critical" if "Explosion" in result else (
                "minor" if "Loud Sound" in result else "info"
            ),
            "location": "Zone B"
        }

        # ---------------------- ALERT LOGGING ----------------------
        try:
            with open("alerts.json", "r") as f:
                existing = json.load(f)
        except:
            existing = []
        existing.append(alert)
        with open("alerts.json", "w") as f:
            json.dump(existing, f, indent=2)

        # ---------------------- REAL-TIME NOTIFICATIONS ----------------------
        st.toast(f"🚨 Alert: {alert['message']} in {alert['location']}", icon="🔊")

        if st.session_state.role == "admin" and st.session_state.get("admin_email_notify", False):
            import smtplib
            from email.mime.text import MIMEText

            sender_email = "royadityaa003@gmail.com"
            receiver_email = "royadityaa003@gmail.com"
            subject = f"AI Guardian Alert: {alert['severity'].capitalize()} Hazard Detected"
            body = f"""
            A hazard has been detected:

            Type: {alert['message']}
            Severity: {alert['severity'].capitalize()}
            Location: {alert['location']}
            Time: {alert['timestamp']}

            Please review the situation.
            """

            msg = MIMEText(body)
            msg["Subject"] = subject
            msg["From"] = sender_email
            msg["To"] = receiver_email

            try:
                with smtplib.SMTP("smtp.gmail.com", 587) as server:
                    server.starttls()
                    server.login("royadityaa003@gmail.com", "ksmkcfwhhdutesls")  # ✅ Your Gmail App Password
                    server.sendmail("royadityaa003@gmail.com", "royadityaa003@gmail.com", msg.as_string())
            except Exception as e:
                st.warning(f"Email failed: {e}")


# ---------------------- ALERT LOG ----------------------
elif section == "Alert Log":
    st.markdown("## 📁 Alert Log")

    # Load alerts
    try:
        with open("alerts.json", "r") as f:
            alerts = json.load(f)
    except:
        alerts = []

    # ---------------------- SMART ALERT PRIORITIZATION ----------------------
    def prioritize_alert(alert):
        score = 0
        if alert["severity"] == "critical":
            score += st.session_state.get("priority_critical_weight", 3)
        if st.session_state.get("admin_critical_type", "") in alert["message"].lower():
            score += st.session_state.get("priority_type_weight", 2)
        if alert["location"] in st.session_state.get("admin_custom_zones", "").split(","):
            score += st.session_state.get("priority_zone_weight", 1)
        return score

    alerts.sort(key=prioritize_alert, reverse=True)

    # ---------------------- FILTERING ----------------------
    filtered_alerts = []
    for alert in alerts:
        match_severity = severity_filter == "All" or alert["severity"] == severity_filter
        match_date = not date_filter or alert["timestamp"].startswith(str(date_filter))
        if match_severity and match_date:
            filtered_alerts.append(alert)

    # ---------------------- METRICS ----------------------
    total_alerts = len(filtered_alerts)
    critical_count = sum(1 for a in filtered_alerts if a["severity"] == "critical")
    last_alert_time = filtered_alerts[0]["timestamp"] if filtered_alerts else "N/A"

    col1, col2, col3 = st.columns(3)
    col1.metric("📊 Total Alerts", total_alerts)
    col2.metric("🔥 Critical Alerts", critical_count)
    col3.metric("🕒 Last Alert Time", last_alert_time)

    # ---------------------- DISPLAY ALERTS ----------------------
     # ---------------------- DISPLAY ALERTS ----------------------
    if filtered_alerts:
        st.success(f"Showing {len(filtered_alerts)} prioritized & filtered alerts")
        for alert in filtered_alerts:
            severity_color = {
                "critical": "#ff4b4b",
                "minor": "#f9c74f",
                "info": "#90be6d"
            }.get(alert["severity"], "#ccc")

            st.markdown(f"""
                <div style='
                    border-left: 6px solid {severity_color};
                    padding: 10px;
                    margin-bottom: 10px;
                    border-radius: 6px;
                    background-color: rgba(255,255,255,0.05);
                    color: white;
                    font-size: 14px;
                '>
                    <strong>🚨 [{alert['severity'].upper()}]</strong> {alert['timestamp']}<br>
                    <strong>Message:</strong> {alert['message']}<br>
                    <strong>Location:</strong> {alert['location']}
                </div>
            """, unsafe_allow_html=True)
    else:
        st.info("No alerts match the selected filters.")
    # ---------------------- DOWNLOAD BUTTON ----------------------
    st.download_button(
        label="📥 Download Filtered Alert Report",
        data=json.dumps(filtered_alerts, indent=2),
        file_name="filtered_alert_report.json",
        mime="application/json",
        key="alert_download_button"
    )

# ---------------------- WEBCAM DETECTION ----------------------
elif section == "Webcam Detection":
    st.markdown("## 🎥 Real-Time Webcam Hazard Detection")

    from vision_module import detect_hazards_on_frame, detect_hazards
    import os

    # ---------------------- DASHBOARD METRICS ----------------------
    col1, col2, col3 = st.columns(3)
    col1.metric("🔥 Critical Alerts Today", "3", "-1 from yesterday")
    col2.metric("🕒 Time Since Last Alert", "12 min", "+5 min")
    col3.metric("🎯 Detection Accuracy", "92%", "+2%")

    # ---------------------- CUSTOM ALERT RULES ----------------------
    if st.session_state.role == "admin":
        st.markdown("### ⚙️ Custom Alert Rules")
        st.text_input("High-Risk Zones (comma-separated)", key="custom_zones")
        st.selectbox("Critical Hazard Types", ["fire", "knife", "gas leak", "smoke"], key="critical_type")
        st.sidebar.checkbox("Enable Email Notifications", key="sidebar_email_notify")

    # ---------------------- ALERT LOGGING TOGGLE ----------------------
    enable_logging = st.checkbox("📝 Enable Alert Logging", value=True, key="log_toggle")

    # ---------------------- AR OVERLAY TOGGLE ----------------------
    enable_ar_overlay = st.sidebar.toggle("🧭 Enable AR Overlay", value=True, key="sidebar_ar_overlay_toggle")

    class RealTimeDetector(VideoTransformerBase):
        def __init__(self):
            self.last_hazards = []
            self.recording = False
            self.out = None

        def transform(self, frame):
            img = frame.to_ndarray(format="bgr24")
            hazards = detect_hazards_on_frame(img)
            self.last_hazards = hazards

            overlay = img.copy()

            for hazard in hazards:
                label = hazard["label"]
                x1, y1, x2, y2 = map(int, hazard["box"])
                severity = "critical" if label in ["fire", "knife"] else "minor"
                color = (0, 0, 255) if severity == "critical" else (0, 255, 0)

                # Draw bounding box and label
                cv2.rectangle(img, (x1, y1), (x2, y2), color, 2)
                cv2.putText(img, f"{label}", (x1, y1 - 10),
                            cv2.FONT_HERSHEY_SIMPLEX, 0.9, color, 2)

                # AR-style overlay
                cv2.rectangle(overlay, (x1, y1), (x2, y2), color, -1)

            if st.session_state.get("sidebar_ar_overlay_toggle", True):
                alpha = 0.3
                cv2.addWeighted(overlay, alpha, img, 1 - alpha, 0, img)

            if self.recording:
                if self.out is None:
                    os.makedirs("recordings", exist_ok=True)
                    fourcc = cv2.VideoWriter_fourcc(*'XVID')
                    self.out = cv2.VideoWriter("recordings/live_recording.avi", fourcc, 20.0, (img.shape[1], img.shape[0]))
                self.out.write(img)

            return img

        def start_recording(self):
            self.recording = True

        def stop_recording(self):
            self.recording = False
            if self.out:
                self.out.release()
                self.out = None

    ctx = webrtc_streamer(key="live_detect", video_transformer_factory=RealTimeDetector)

    if ctx.video_transformer:
        col1, col2 = st.columns(2)
        with col1:
            if st.button("🎥 Start Recording", key="start_record"):
                ctx.video_transformer.start_recording()
                st.toast("Recording started 🎬")

        with col2:
            if st.button("⏹️ Stop Recording", key="stop_record"):
                ctx.video_transformer.stop_recording()
                st.toast("Recording stopped ✅")

                with st.spinner("Analyzing saved video..."):
                    hazards = detect_hazards("recordings/live_recording.avi")
                st.success("✅ Analysis complete!")
                st.metric("Hazards Detected", len(hazards))
                with st.expander("📋 View Detection Details"):
                    st.json(hazards)

        # ---------------------- SMART ALERT PRIORITIZATION ----------------------
        def prioritize_alert(alert):
            score = 0
            if alert["severity"] == "critical":
                score += 3
            if st.session_state.get("admin_critical_type") in alert["message"].lower():
                score += 2
            if alert["location"] in st.session_state.get("custom_zones", "").split(","):
                score += 1
            return score

        hazards = ctx.video_transformer.last_hazards
        if hazards:
            st.toast(f"🚨 {len(hazards)} hazard(s) detected")
            with st.expander("📋 Live Detection Details"):
                st.json(hazards)

            if enable_logging:
                for hazard in hazards:
                    alert = {
                        "timestamp": datetime.datetime.now().strftime("%Y-%m-%d %H:%M"),
                        "message": f"{hazard['label']} detected",
                        "severity": "critical" if hazard['label'] in ["fire", "knife"] else "minor",
                        "location": "Live Webcam"
                    }
                    try:
                        with open("alerts.json", "r") as f:
                            existing = json.load(f)
                    except:
                        existing = []
                    existing.append(alert)
                    existing.sort(key=prioritize_alert, reverse=True)
                    with open("alerts.json", "w") as f:
                        json.dump(existing, f, indent=2)

                    if alert["severity"] == "critical":
                        st.toast(f"🚨 Critical Alert: {alert['message']} in {alert['location']}", icon="⚠️")

                        if st.session_state.role == "admin" and st.session_state.get("admin_email_notify", False):
                            import smtplib
                            from email.mime.text import MIMEText

                            sender_email = "royadityaa003@gmail.com"
                            receiver_email = "royadityaa003@gmail.com"
                            subject = "AI Guardian: Critical Hazard Alert"
                            body = f"""
                            A critical hazard has been detected:

                            Type: {alert['message']}
                            Location: {alert['location']}
                            Time: {alert['timestamp']}

                            Please take immediate action.
                            """

                            msg = MIMEText(body)
                            msg["Subject"] = subject
                            msg["From"] = sender_email
                            msg["To"] = receiver_email

                            try:
                                with smtplib.SMTP("smtp.gmail.com", 587) as server:
                                    server.starttls()
                                    server.login(sender_email, "ksmkcfwhhdutesls")
                                    server.sendmail(sender_email, receiver_email, msg.as_string())
                            except Exception as e:
                                st.warning(f"Email failed: {e}")

            # ---------------------- AI ASSISTANT RESPONSE ----------------------
            label = hazards[0]["label"].lower()
            if "fire" in label:
                st.session_state.chat_response = "🔥 Fire detected via webcam. Evacuate immediately."
            elif "knife" in label:
                st.session_state.chat_response = "🔪 Knife detected via webcam. Alert security."
            else:
                st.session_state.chat_response = f"⚠️ {label.capitalize()} detected via webcam."
enable_ar_overlay = st.sidebar.toggle("🧭 Enable AR Overlay", value=True, key="ar_overlay_toggle")

# Create a floating container using HTML/CSS
st.markdown("""
    <style>
    .floating-chat {
        position: fixed;
        bottom: 20px;
        right: 20px;
        width: 260px;
        background-color: #111;
        color: white;
        border: 1px solid #444;
        padding: 12px;
        border-radius: 8px;
        font-size: 13px;
        box-shadow: 0 4px 12px rgba(0,0,0,0.3);
        z-index: 9999;
    }
    .floating-chat .input-wrapper {
        position: relative;
        margin-top: 8px;
    }
    .floating-chat input[type="text"] {
        width: 100%;
        padding: 6px 30px 6px 8px;
        border-radius: 4px;
        border: 1px solid #555;
        background-color: #222;
        color: white;
    }
    .floating-chat .arrow-button {
        position: absolute;
        right: 6px;
        top: 50%;
        transform: translateY(-50%);
        background: none;
        border: none;
        color: #aaa;
        font-size: 16px;
        cursor: pointer;
    }
    .floating-chat .arrow-button:hover {
        color: #fff;
    }
    </style>
    <div class="floating-chat">
        <strong>💬 AI Assistant</strong>
        <form onsubmit="document.getElementById('streamlitSubmit').click(); return false;">
            <div class="input-wrapper">
                <input type="text" name="user_query" id="user_query" placeholder="Ask something..." />
                <button class="arrow-button" onclick="document.getElementById('streamlitSubmit').click(); return false;">➤</button>
            </div>
        </form>
    </div>
""", unsafe_allow_html=True)


