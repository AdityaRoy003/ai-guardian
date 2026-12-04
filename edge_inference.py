from typing import Any, Dict, List

from vision_module import detect_hazards_on_frame, get_model


def get_edge_model(confidence: float = 0.4, iou: float = 0.5):
    """Lazy-load the lightweight Edge AI model (YOLOv5n / YOLOv8n)."""
    return get_model(confidence=confidence, iou=iou, edge_mode=True)


def detect_on_device(frame: Any, confidence: float = 0.4, iou: float = 0.5) -> List[Dict[str, Any]]:
    """Run low-latency Edge AI hazard detection on a single frame."""
    return detect_hazards_on_frame(frame, confidence=confidence, iou=iou, edge_mode=True)
