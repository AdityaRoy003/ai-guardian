import React, { useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { UploadCloud, Film, ShieldAlert, CheckCircle2, Sparkles, Crosshair } from 'lucide-react';
import { VisionAILogo, AROverlayLogo } from './Logos';

export default function VideoLab({ config, onAlertsUpdated, notify }) {
  const [file, setFile] = useState(null);
  const [previewUrl, setPreviewUrl] = useState('');
  const [location, setLocation] = useState('Zone A');
  const [logAlerts, setLogAlerts] = useState(true);
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState(null);
  const [dragOver, setDragOver] = useState(false);
  const inputRef = useRef(null);
  const videoElemRef = useRef(null);

  const handleSelectFile = (selected) => {
    if (!selected) return;
    setFile(selected);
    setResult(null);
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setPreviewUrl(URL.createObjectURL(selected));
  };

  /**
   * Browser-native frame sampler fallback so MP4/WebM clips can be inspected
   * frame-by-frame even when OpenCV (cv2) is not installed on the server.
   */
  const sampleVideoFramesInBrowser = async () => {
    const vid = videoElemRef.current;
    if (!vid || !vid.duration || Number.isNaN(vid.duration)) return [];
    const canvas = document.createElement('canvas');
    canvas.width = Math.min(640, vid.videoWidth || 640);
    canvas.height = Math.min(360, vid.videoHeight || 360);
    const ctx = canvas.getContext('2d');

    const collected = [];
    const sampleCount = 5;
    const origTime = vid.currentTime;

    for (let i = 0; i < sampleCount; i++) {
      const targetTime = (vid.duration * (i + 0.5)) / sampleCount;
      await new Promise((resolve) => {
        const onSeek = () => {
          vid.removeEventListener('seeked', onSeek);
          resolve();
        };
        vid.addEventListener('seeked', onSeek);
        vid.currentTime = targetTime;
      });
      ctx.drawImage(vid, 0, 0, canvas.width, canvas.height);
      const b64 = canvas.toDataURL('image/jpeg', 0.72);
      const res = await fetch('/api/detect/frame', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          image_base64: b64,
          log_alerts: logAlerts && i === 0,
          location,
          source: 'video',
        }),
      });
      if (res.ok) {
        const d = await res.json();
        (d.hazards || []).forEach((h) => {
          collected.push({ ...h, frame: Math.round(targetTime * 24) });
        });
      }
    }
    vid.currentTime = origTime;
    return collected;
  };

  const handleAnalyze = async () => {
    if (!file) return;
    setLoading(true);
    try {
      let finalResult = { filename: file.name, count: 0, hazards: [] };
      if (file.size > 0) {
        const form = new FormData();
        form.append('file', file);
        form.append('location', location);
        form.append('log_alerts', String(logAlerts));

        const res = await fetch('/api/detect/video', { method: 'POST', body: form });
        const data = await res.json();
        if (!res.ok) throw new Error(data.detail || 'Video analysis failed');
        finalResult = data;
      }

      // If server had no cv2 detections or using bundled sample URL, sample frames directly in browser
      if ((finalResult.hazards || []).length === 0 && videoElemRef.current) {
        const sampledHazards = await sampleVideoFramesInBrowser();
        if (sampledHazards.length > 0) {
          finalResult = {
            ...finalResult,
            count: sampledHazards.length,
            hazards: sampledHazards,
          };
        }
      }

      setResult(finalResult);
      if (logAlerts && finalResult.count > 0) {
        onAlertsUpdated?.();
      }
      notify?.(
        finalResult.count > 0
          ? `Detected ${finalResult.count} hazard instance(s) in ${file.name}`
          : 'Video scan complete — no critical hazards detected.',
        finalResult.count > 0 ? 'warning' : 'success'
      );
    } catch (err) {
      notify?.(err.message, 'error');
    } finally {
      setLoading(false);
    }
  };

  const loadSampleVideo = async () => {
    setResult(null);
    setFile(new File([], 'sample_video.mp4', { type: 'video/mp4' }));
    setPreviewUrl('/api/sample-video');
    notify?.('Loaded bundled sample_video.mp4 — click "Run AI Hazard Scan" to inspect frames', 'info');
  };

  const runDemoVideoTest = async () => {
    setLoading(true);
    try {
      // Generate a crisp synthetic thermal hazard frame and run detection
      const c = document.createElement('canvas');
      c.width = 480;
      c.height = 270;
      const ctx = c.getContext('2d');
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(0, 0, 480, 270);
      const grad = ctx.createRadialGradient(240, 145, 10, 240, 145, 78);
      grad.addColorStop(0, '#fff7cc');
      grad.addColorStop(0.5, '#ff7714');
      grad.addColorStop(1, 'rgba(235,60,15,0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(240, 145, 78, 0, Math.PI * 2);
      ctx.fill();

      const res = await fetch('/api/detect/frame', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          image_base64: c.toDataURL('image/jpeg', 0.85),
          log_alerts: logAlerts,
          location,
          source: 'video',
        }),
      });
      const data = await res.json();
      setResult({
        filename: 'demo_thermal_sample.mp4',
        count: data.count,
        hazards: (data.hazards || []).map((h) => ({ ...h, frame: 18 })),
      });
      if (data.logged_alerts?.length) onAlertsUpdated?.();
      notify?.('Demo video thermal scan complete', 'warning');
    } catch (err) {
      notify?.(err.message, 'error');
    } finally {
      setLoading(false);
    }
  };

  return (
    <motion.div
      className="panel-stack"
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.28 }}
    >
      <div className="section-header glass-card">
        <div className="section-title-group">
          <VisionAILogo size={36} />
          <div>
            <h2>Video Hazard Detection Lab</h2>
            <p>
              Upload workplace footage to scan frames with{' '}
              <span className="mono-badge">{config?.edge_mode ? 'YOLOv5n / v8n Edge' : 'YOLOv5s / v8n Vision'}</span>
              {' '}at confidence ≥ {Math.round((config?.confidence_threshold ?? 0.4) * 100)}%
            </p>
          </div>
        </div>
        <div className="header-controls">
          <select
            className="glass-select"
            value={location}
            onChange={(e) => setLocation(e.target.value)}
            aria-label="Target zone"
          >
            <option value="Zone A">Zone A (Machinery)</option>
            <option value="Zone B">Zone B (Loading Dock)</option>
            <option value="Live Webcam">Perimeter Gate</option>
          </select>
          <label className="inline-toggle">
            <input type="checkbox" checked={logAlerts} onChange={(e) => setLogAlerts(e.target.checked)} />
            <span>Auto-Log Alerts</span>
          </label>
          <button type="button" className="secondary-btn" onClick={loadSampleVideo} disabled={loading}>
            <Film size={15} /> Load Sample MP4
          </button>
          <button type="button" className="secondary-btn" onClick={runDemoVideoTest} disabled={loading}>
            <Sparkles size={15} /> Run Demo Scan
          </button>
        </div>
      </div>

      <div className="two-col-grid">
        <div className="glass-card upload-card">
          <div
            className={`dropzone ${dragOver ? 'drag-over' : ''}`}
            onDragOver={(e) => {
              e.preventDefault();
              setDragOver(true);
            }}
            onDragLeave={() => setDragOver(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragOver(false);
              handleSelectFile(e.dataTransfer.files?.[0]);
            }}
            onClick={() => inputRef.current?.click()}
          >
            <input
              ref={inputRef}
              type="file"
              accept="video/mp4,video/webm,video/*"
              hidden
              onChange={(e) => handleSelectFile(e.target.files?.[0])}
            />
            <UploadCloud size={38} className="drop-icon" />
            <h3>{file ? file.name : 'Drop MP4 / WebM Clip Here'}</h3>
            <p>{file ? `${(file.size / (1024 * 1024)).toFixed(2)} MB ready for AI frame inspection` : 'or click to browse local surveillance footage'}</p>
          </div>

          {previewUrl && (
            <div className="video-preview-shell">
              <video ref={videoElemRef} src={previewUrl} controls className="video-player" />
              {config?.ar_overlay && result?.hazards?.[0]?.box_norm && (
                <div
                  className="ar-preview-box"
                  style={{
                    left: `${result.hazards[0].box_norm[0] * 100}%`,
                    top: `${result.hazards[0].box_norm[1] * 100}%`,
                    width: `${(result.hazards[0].box_norm[2] - result.hazards[0].box_norm[0]) * 100}%`,
                    height: `${(result.hazards[0].box_norm[3] - result.hazards[0].box_norm[1]) * 100}%`,
                  }}
                >
                  <span>
                    {result.hazards[0].label.toUpperCase()} {Math.round(result.hazards[0].confidence * 100)}%
                  </span>
                </div>
              )}
            </div>
          )}

          <button
            type="button"
            className="primary-btn full-width"
            disabled={!file || loading}
            onClick={handleAnalyze}
          >
            <Sparkles size={17} />
            {loading ? 'Scanning Video Frames...' : 'Run AI Hazard Scan'}
          </button>
        </div>

        <div className="glass-card results-card">
          <div className="card-heading-row">
            <div className="title-with-icon">
              <AROverlayLogo size={26} />
              <h3>Detection Telemetry</h3>
            </div>
            {result && (
              <span className={`status-pill ${result.count > 0 ? 'critical' : 'nominal'}`}>
                {result.count} Detections
              </span>
            )}
          </div>

          {!result && (
            <div className="empty-state">
              <Film size={40} opacity={0.45} />
              <p>Upload a video or click "Run Demo Scan" to inspect frame-by-frame bounding boxes and confidence scores.</p>
            </div>
          )}

          {result && result.hazards.length === 0 && (
            <div className="empty-state safe">
              <CheckCircle2 size={42} />
              <h4>All Clear</h4>
              <p>No hazardous objects (`fire`, `knife`, `person`, `smoke`) exceeded the configured threshold.</p>
            </div>
          )}

          {result && result.hazards.length > 0 && (
            <div className="detection-list">
              {result.hazards.map((h, i) => (
                <div key={i} className={`detection-item ${h.severity === 'critical' ? 'crit' : 'minor'}`}>
                  <div className="det-left">
                    <ShieldAlert size={18} />
                    <div>
                      <strong>{h.label.toUpperCase()}</strong>
                      <span className="sub-meta">
                        Frame #{h.frame ?? 0} · Engine: {h.engine}
                      </span>
                    </div>
                  </div>
                  <div className="det-right">
                    <span className="conf-badge">{Math.round(h.confidence * 100)}% conf</span>
                    <span className="coords-mini">
                      <Crosshair size={12} /> [{h.box.join(', ')}]
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </motion.div>
  );
}
