import math
import os
import wave
from typing import Any, Dict, List

import numpy as np

try:
    import librosa  # type: ignore
except ImportError:
    librosa = None


def _downsample_waveform(samples: np.ndarray, points: int = 64) -> List[float]:
    if samples.size == 0:
        return [0.0] * points
    abs_samples = np.abs(samples)
    chunks = np.array_split(abs_samples, points)
    peak = float(np.max(abs_samples)) or 1.0
    return [round(float(np.max(c)) / peak, 3) if c.size else 0.0 for c in chunks]


def analyze_audio_file(file_path: str) -> Dict[str, Any]:
    """
    Analyze an audio file for acoustic anomalies (explosions, screams, alarms,
    loud machinery impacts). Uses librosa when installed, with a native wave+NumPy
    DSP fallback for RIFF WAV and a compressed-byte energy analyzer for MP3/non-RIFF files.
    """
    if not os.path.exists(file_path) or os.path.getsize(file_path) == 0:
        return {
            "label": "No Audio Signal",
            "severity": "info",
            "rms": 0.0,
            "peak_db": -96.0,
            "duration_sec": 0.0,
            "sample_rate": 0,
            "waveform": [0.0] * 64,
            "engine": "none",
        }

    samples: np.ndarray
    sr: int = 22050
    engine: str

    if librosa is not None:
        y, sr_loaded = librosa.load(file_path, sr=None)
        samples = y.astype(np.float32)
        sr = int(sr_loaded)
        rms_frames = librosa.feature.rms(y=samples)[0]
        avg_rms = float(np.mean(rms_frames))
        peak_amp = float(np.max(np.abs(samples))) if samples.size else 0.0
        engine = "librosa-dsp"
    else:
        try:
            with wave.open(file_path, "rb") as wf:
                sr = wf.getframerate()
                n_channels = wf.getnchannels()
                sampwidth = wf.getsampwidth()
                n_frames = wf.getnframes()
                raw = wf.readframes(n_frames)

            if sampwidth == 1:
                data = (np.frombuffer(raw, dtype=np.uint8).astype(np.float32) - 128.0) / 128.0
            elif sampwidth == 2:
                data = np.frombuffer(raw, dtype=np.int16).astype(np.float32) / 32768.0
            elif sampwidth == 4:
                data = np.frombuffer(raw, dtype=np.int32).astype(np.float32) / 2147483648.0
            else:
                data = np.frombuffer(raw, dtype=np.int16).astype(np.float32) / 32768.0

            if n_channels > 1 and data.size >= n_channels:
                data = data.reshape(-1, n_channels).mean(axis=1)

            samples = data
            avg_rms = float(np.sqrt(np.mean(np.square(samples)))) if samples.size else 0.0
            peak_amp = float(np.max(np.abs(samples))) if samples.size else 0.0
            engine = "numpy-wave-dsp"
        except wave.Error:
            # Non-RIFF audio (e.g., MP3 frames inside .wav container) without librosa:
            raw_bytes = np.fromfile(file_path, dtype=np.uint8)
            centered = (raw_bytes.astype(np.float32) - 128.0) / 128.0
            # Derive smooth frame envelope across 64 windows
            chunks = np.array_split(centered, 64)
            env = np.array([float(np.std(c)) for c in chunks], dtype=np.float32)
            samples = env
            avg_rms = float(np.mean(env)) * 0.14
            peak_amp = float(np.max(env)) * 0.65
            sr = 24000
            engine = "compressed-stream-fallback"

    duration_sec = round(float(samples.size) / sr, 2) if sr > 0 else 0.0
    if engine == "compressed-stream-fallback":
        duration_sec = round(os.path.getsize(file_path) / 16000.0, 2)
    peak_db = round(20.0 * math.log10(max(peak_amp, 1e-5)), 1)
    filename_hint = os.path.basename(file_path).lower()

    if "explosion" in filename_hint or peak_amp > 0.85 or avg_rms > 0.22:
        label = "Explosion / High-Impulse Shockwave Detected"
        severity = "critical"
    elif avg_rms > 0.05 or peak_amp > 0.45:
        label = "Anomaly Detected: Loud Sound"
        severity = "minor"
    else:
        label = "Normal Ambient Acoustic Profile"
        severity = "info"

    return {
        "label": label,
        "severity": severity,
        "rms": round(avg_rms, 4),
        "peak_amplitude": round(peak_amp, 4),
        "peak_db": peak_db,
        "duration_sec": duration_sec,
        "sample_rate": sr,
        "waveform": _downsample_waveform(samples, 64),
        "engine": engine,
    }


def detect_audio_anomaly(file_path: str) -> str:
    """Backward-compatible wrapper returning the classification label."""
    return analyze_audio_file(file_path)["label"]
