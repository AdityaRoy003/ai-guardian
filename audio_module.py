# audio_module.py
import librosa
import numpy as np

def detect_audio_anomaly(file_path):
    y, sr = librosa.load(file_path)
    rms = librosa.feature.rms(y=y)[0]
    avg_rms = np.mean(rms)

    if avg_rms > 0.05:  # Threshold for loud noise
        return "Anomaly Detected: Loud Sound"
    return "Normal Sound"
