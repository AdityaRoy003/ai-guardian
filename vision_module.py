import cv2
import torch

# ---------------------- MODEL LOADER ----------------------
def get_model(confidence=0.4, iou=0.5):
    model = torch.hub.load('ultralytics/yolov5', 'yolov5s', pretrained=True)
    model.conf = confidence
    model.iou = iou
    return model

# ---------------------- VIDEO FILE DETECTION ----------------------
def detect_hazards(video_path, confidence=0.4, iou=0.5):
    cap = cv2.VideoCapture(video_path)
    model = get_model(confidence, iou)
    hazards = []

    while cap.isOpened():
        ret, frame = cap.read()
        if not ret:
            break

        results = model(frame)
        for *box, conf, cls in results.xyxy[0]:
            label = model.names[int(cls)]
            if label in ["fire", "knife", "person"]:  # Customize hazard labels
                hazards.append({
                    "label": label,
                    "confidence": round(float(conf), 2),
                    "box": [round(float(x), 2) for x in box]
                })

    cap.release()
    return hazards

# ---------------------- REAL-TIME FRAME DETECTION ----------------------
def detect_hazards_on_frame(img, confidence=0.4, iou=0.5):
    model = get_model(confidence, iou)
    results = model(img)
    hazards = []

    for *box, conf, cls in results.xyxy[0]:
        label = model.names[int(cls)]
        if label in ["fire", "knife", "person"]:  # Customize hazard labels
            hazards.append({
                "label": label,
                "confidence": round(float(conf), 2),
                "box": [round(float(x), 2) for x in box]
            })

    return hazards




# & "C:\Users\adity\AppData\Local\Packages\PythonSoftwareFoundation.Python.3.11_qbz5n2kfra8p0\LocalCache\local-packages\Python311\Scripts\streamlit.exe" run app.py
