import torch
import cv2

# Load YOLOv5n model (smallest version)
model = torch.hub.load('ultralytics/yolov5', 'yolov5n', pretrained=True)

def detect_on_device(frame):
    results = model(frame)
    detections = []
    for *box, conf, cls in results.xyxy[0]:
        label = model.names[int(cls)]
        x1, y1, x2, y2 = map(int, box)
        detections.append({
            "label": label,
            "box": [x1, y1, x2, y2],
            "confidence": float(conf)
        })
    return detections
