import React, { useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { Camera, CameraOff, CircleDot, Square, Download, Eye, Sparkles, Grid2x2, Monitor } from 'lucide-react';
import { AROverlayLogo, EdgeChipLogo } from './Logos';

function MultiCamTile({ camId, zone, mode, arOverlay }) {
  const canvasRef = useRef(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    let t = Math.random() * 10;
    const timer = setInterval(() => {
      if (document.hidden) return;
      t += 0.08;
      const w = canvas.width;
      const h = canvas.height;
      ctx.fillStyle = '#070f1e';
      ctx.fillRect(0, 0, w, h);

      ctx.strokeStyle = 'rgba(34, 211, 238, 0.1)';
      for (let y = 20; y < h; y += 22) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(w, y);
        ctx.stroke();
      }

      const cx = w * 0.5 + Math.sin(t) * (w * 0.22);
      const cy = h * 0.55 + Math.cos(t * 1.3) * 14;
      const isCrit = mode === 'thermal';
      const grad = ctx.createRadialGradient(cx, cy, 4, cx, cy, 28);
      grad.addColorStop(0, isCrit ? '#fff3b0' : '#67e8f9');
      grad.addColorStop(0.5, isCrit ? '#ff5400' : '#0ea5e9');
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(cx, cy, 28, 0, Math.PI * 2);
      ctx.fill();

      if (arOverlay) {
        ctx.strokeStyle = isCrit ? '#ff4d6d' : '#34d399';
        ctx.lineWidth = 2;
        ctx.strokeRect(cx - 26, cy - 26, 52, 52);
        ctx.fillStyle = isCrit ? '#ff4d6d' : '#34d399';
        ctx.font = '700 10px monospace';
        ctx.fillText(isCrit ? 'THERMAL 92%' : 'SECTOR OK', cx - 26, cy - 30);
      }
    }, 55);
    return () => clearInterval(timer);
  }, [mode, arOverlay]);

  return (
    <div className="multicam-tile">
      <canvas ref={canvasRef} width={360} height={200} className="multicam-canvas" />
      <div className="multicam-overlay">
        <span className="hud-chip live">● {camId}</span>
        <span className="hud-chip">{zone}</span>
      </div>
    </div>
  );
}

export default function WebcamHUD({
  config,
  onToggleAR,
  onAlertsUpdated,
  notify,
  externalCommand,
  onCommandHandled,
}) {
  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const streamRef = useRef(null);
  const recorderRef = useRef(null);
  const chunksRef = useRef([]);
  const demoRafRef = useRef(0);

  const [viewMode, setViewMode] = useState('single'); // 'single' | 'grid'
  const [streaming, setStreaming] = useState(false);
  const [demoMode, setDemoMode] = useState(false);
  const [recording, setRecording] = useState(false);
  const [recordedUrl, setRecordedUrl] = useState('');
  const [logAlerts, setLogAlerts] = useState(true);
  const [hazards, setHazards] = useState([]);
  const [fpsLatency, setFpsLatency] = useState(null);

  const stopCamera = () => {
    if (recording) stopRecording();
    cancelAnimationFrame(demoRafRef.current);
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setStreaming(false);
    setDemoMode(false);
    setHazards([]);
  };

  const startCamera = async () => {
    stopCamera();
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { width: { ideal: 960 }, height: { ideal: 540 } },
        audio: false,
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      setDemoMode(false);
      setStreaming(true);
      notify?.('Live Webcam AR HUD activated', 'success');
    } catch (err) {
      notify?.(`Camera unavailable (${err.message}). Try "Demo Synthetic Feed"!`, 'warning');
    }
  };

  const startDemoFeed = async () => {
    stopCamera();
    const simCanvas = document.createElement('canvas');
    simCanvas.width = 640;
    simCanvas.height = 360;
    const sctx = simCanvas.getContext('2d');
    let frameTick = 0;

    const drawSim = () => {
      frameTick += 0.03;
      const grad = sctx.createLinearGradient(0, 0, 0, 360);
      grad.addColorStop(0, '#0b1324');
      grad.addColorStop(1, '#111d36');
      sctx.fillStyle = grad;
      sctx.fillRect(0, 0, 640, 360);

      sctx.strokeStyle = 'rgba(34, 211, 238, 0.16)';
      for (let i = 0; i < 8; i++) {
        const y = 210 + i * 22;
        sctx.beginPath();
        sctx.moveTo(0, y);
        sctx.lineTo(640, y);
        sctx.stroke();
      }

      sctx.fillStyle = '#1e293b';
      sctx.fillRect(70, 120, 130, 160);
      sctx.fillRect(430, 140, 150, 140);

      const fx = 280 + Math.sin(frameTick) * 110;
      const fy = 185 + Math.cos(frameTick * 1.4) * 28;
      const fireGrad = sctx.createRadialGradient(fx, fy, 6, fx, fy, 46);
      fireGrad.addColorStop(0, '#fff4b8');
      fireGrad.addColorStop(0.45, '#ff7315');
      fireGrad.addColorStop(1, 'rgba(235, 64, 20, 0)');
      sctx.fillStyle = fireGrad;
      sctx.beginPath();
      sctx.arc(fx, fy, 48, 0, Math.PI * 2);
      sctx.fill();

      sctx.fillStyle = 'rgba(226, 232, 240, 0.72)';
      sctx.font = '600 12px monospace';
      sctx.fillText('SYNTHETIC SECTOR CAM-01 · THERMAL TEST STREAM', 16, 26);

      demoRafRef.current = requestAnimationFrame(drawSim);
    };
    drawSim();

    const stream = simCanvas.captureStream(24);
    streamRef.current = stream;
    if (videoRef.current) {
      videoRef.current.srcObject = stream;
      await videoRef.current.play();
    }
    setDemoMode(true);
    setStreaming(true);
    notify?.('Demo Synthetic Camera Feed running — capturing evidence snapshots', 'info');
  };

  const startRecording = () => {
    if (!streamRef.current) {
      notify?.('Enable Live Camera or Demo Feed first before recording.', 'warning');
      return;
    }
    chunksRef.current = [];
    const recorder = new MediaRecorder(streamRef.current);
    recorder.ondataavailable = (e) => {
      if (e.data.size > 0) chunksRef.current.push(e.data);
    };
    recorder.onstop = () => {
      const blob = new Blob(chunksRef.current, { type: 'video/webm' });
      if (recordedUrl) URL.revokeObjectURL(recordedUrl);
      setRecordedUrl(URL.createObjectURL(blob));
      notify?.('Live recording saved and ready for download.', 'success');
    };
    recorder.start();
    recorderRef.current = recorder;
    setRecording(true);
  };

  const stopRecording = () => {
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      recorderRef.current.stop();
    }
    setRecording(false);
  };

  useEffect(() => {
    if (!externalCommand) return;
    if (externalCommand === 'start_recording') {
      if (!streaming) startCamera().then(() => setTimeout(startRecording, 400));
      else startRecording();
      onCommandHandled?.();
    } else if (externalCommand === 'stop_recording') {
      stopRecording();
      onCommandHandled?.();
    }
  }, [externalCommand]);

  useEffect(() => {
    if (!streaming || viewMode !== 'single') return;
    let cancelled = false;
    const offscreen = document.createElement('canvas');

    const scanLoop = async () => {
      if (cancelled || !videoRef.current || videoRef.current.readyState < 2) return;
      const vid = videoRef.current;
      offscreen.width = vid.videoWidth || 640;
      offscreen.height = vid.videoHeight || 360;
      const ctx = offscreen.getContext('2d');
      ctx.drawImage(vid, 0, 0, offscreen.width, offscreen.height);

      const dataUrl = offscreen.toDataURL('image/jpeg', 0.65);
      const t0 = performance.now();
      try {
        const res = await fetch('/api/detect/frame', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            image_base64: dataUrl,
            log_alerts: logAlerts,
            location: 'Live Webcam',
            source: 'webcam',
          }),
        });
        if (res.ok && !cancelled) {
          const data = await res.json();
          setHazards(data.hazards || []);
          setFpsLatency(Math.round(performance.now() - t0));
          if (data.logged_alerts?.length) onAlertsUpdated?.();
        }
      } catch {
        // Ignore transient frame errors
      }
    };

    scanLoop();
    const timer = setInterval(scanLoop, 1200);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [streaming, logAlerts, viewMode]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const vid = videoRef.current;
    if (!canvas || !vid) return;
    const ctx = canvas.getContext('2d');
    canvas.width = vid.clientWidth || 640;
    canvas.height = vid.clientHeight || 360;
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    if (!streaming || !config?.ar_overlay) return;

    hazards.forEach((h) => {
      const norm = h.box_norm;
      if (!norm) return;
      const x = norm[0] * canvas.width;
      const y = norm[1] * canvas.height;
      const w = Math.max(24, (norm[2] - norm[0]) * canvas.width);
      const hBox = Math.max(24, (norm[3] - norm[1]) * canvas.height);
      const isCrit = h.severity === 'critical';
      const stroke = isCrit ? '#ff4d6d' : '#34d399';
      const fill = isCrit ? 'rgba(255, 77, 109, 0.22)' : 'rgba(52, 211, 153, 0.18)';

      ctx.fillStyle = fill;
      ctx.fillRect(x, y, w, hBox);
      ctx.strokeStyle = stroke;
      ctx.lineWidth = 2.5;
      ctx.strokeRect(x, y, w, hBox);

      const cLen = 12;
      ctx.beginPath();
      ctx.moveTo(x, y + cLen); ctx.lineTo(x, y); ctx.lineTo(x + cLen, y);
      ctx.moveTo(x + w - cLen, y); ctx.lineTo(x + w, y); ctx.lineTo(x + w, y + cLen);
      ctx.moveTo(x, y + hBox - cLen); ctx.lineTo(x, y + hBox); ctx.lineTo(x + cLen, y + hBox);
      ctx.moveTo(x + w - cLen, y + hBox); ctx.lineTo(x + w, y + hBox); ctx.lineTo(x + w, y + hBox - cLen);
      ctx.stroke();

      ctx.fillStyle = stroke;
      ctx.font = '700 12px "Space Grotesk", sans-serif';
      ctx.fillText(`${h.label.toUpperCase()} · ${Math.round(h.confidence * 100)}%`, x + 6, Math.max(18, y - 6));
    });
  }, [hazards, streaming, config?.ar_overlay]);

  useEffect(() => () => stopCamera(), []);

  return (
    <motion.div
      className="panel-stack"
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.28 }}
    >
      <div className="section-header glass-card">
        <div className="section-title-group">
          <AROverlayLogo size={36} />
          <div>
            <h2>Live Webcam & 2×2 Multi-Cam Wall</h2>
            <p>
              Switch between Single AR Inspection (with evidence snapshot capture) and 2×2 Sector Camera Wall.
            </p>
          </div>
        </div>
        <div className="header-controls">
          <button
            type="button"
            className={`pill-btn ${viewMode === 'single' ? 'active' : ''}`}
            onClick={() => setViewMode('single')}
          >
            <Monitor size={14} /> Single HUD
          </button>
          <button
            type="button"
            className={`pill-btn ${viewMode === 'grid' ? 'active' : ''}`}
            onClick={() => setViewMode('grid')}
          >
            <Grid2x2 size={14} /> 2×2 Wall
          </button>
          <button
            type="button"
            className={`pill-btn ${config?.ar_overlay ? 'active' : ''}`}
            onClick={onToggleAR}
          >
            <Eye size={15} />
            AR: {config?.ar_overlay ? 'ON' : 'OFF'}
          </button>
          <label className="inline-toggle">
            <input type="checkbox" checked={logAlerts} onChange={(e) => setLogAlerts(e.target.checked)} />
            <span>Auto-Log (20s)</span>
          </label>
        </div>
      </div>

      {viewMode === 'grid' ? (
        <div className="glass-card multicam-shell">
          <div className="multicam-grid">
            <MultiCamTile camId="CAM-01" zone="Zone A · Machinery Bay" mode="thermal" arOverlay={config?.ar_overlay} />
            <MultiCamTile camId="CAM-02" zone="Zone B · Loading Dock" mode="patrol" arOverlay={config?.ar_overlay} />
            <MultiCamTile camId="CAM-03" zone="Perimeter Gate" mode="patrol" arOverlay={config?.ar_overlay} />
            <MultiCamTile camId="CAM-04" zone="Boiler Sector" mode="thermal" arOverlay={config?.ar_overlay} />
          </div>
        </div>
      ) : (
        <div className="two-col-grid webcam-grid">
          <div className="glass-card webcam-stage">
            <div className="webcam-viewport">
              <video ref={videoRef} muted playsInline className="webcam-video" />
              <canvas ref={canvasRef} className="webcam-ar-canvas" />
              {!streaming && (
                <div className="webcam-placeholder">
                  <Camera size={46} />
                  <h3>Camera Feed Standby</h3>
                  <p>Arm your physical webcam or launch the synthetic thermal test feed to capture AR detections & snapshots.</p>
                </div>
              )}
              {streaming && (
                <div className="hud-telemetry-strip">
                  <span className="hud-chip live">● {demoMode ? 'DEMO FEED' : 'LIVE STREAM'}</span>
                  {recording && <span className="hud-chip rec">● REC</span>}
                  {fpsLatency !== null && <span className="hud-chip">{fpsLatency} ms RTT</span>}
                  <span className="hud-chip">
                    <EdgeChipLogo size={14} /> {config?.edge_mode ? 'EDGE YOLOv5n' : 'CLOUD YOLOv8n'}
                  </span>
                </div>
              )}
            </div>

            <div className="action-bar">
              {!streaming ? (
                <>
                  <button type="button" className="primary-btn" onClick={startCamera}>
                    <Camera size={16} /> Arm Live Camera
                  </button>
                  <button type="button" className="secondary-btn" onClick={startDemoFeed}>
                    <Sparkles size={16} /> Demo Synthetic Feed
                  </button>
                </>
              ) : (
                <button type="button" className="danger-btn" onClick={stopCamera}>
                  <CameraOff size={16} /> Disarm Feed
                </button>
              )}

              {!recording ? (
                <button type="button" className="secondary-btn" onClick={startRecording} disabled={!streaming}>
                  <CircleDot size={16} /> Start Recording
                </button>
              ) : (
                <button type="button" className="danger-btn" onClick={stopRecording}>
                  <Square size={16} /> Stop Recording
                </button>
              )}

              {recordedUrl && (
                <a className="secondary-btn" href={recordedUrl} download="ai_guardian_capture.webm">
                  <Download size={16} /> Save Recording
                </a>
              )}
            </div>
          </div>

          <div className="glass-card">
            <div className="card-heading-row">
              <h3>Live Frame Telemetry</h3>
              <span className={`status-pill ${hazards.length ? 'critical' : 'nominal'}`}>
                {hazards.length ? `${hazards.length} Active` : 'Clear'}
              </span>
            </div>
            {hazards.length === 0 ? (
              <div className="empty-state">
                <p>
                  {streaming
                    ? 'Scanning frames every 1.2s — no critical hazards detected in view.'
                    : 'Arm your camera or launch the Demo Synthetic Feed to see real-time AR object boxes and confidence scores.'}
                </p>
              </div>
            ) : (
              <div className="detection-list">
                {hazards.map((h, idx) => (
                  <div key={idx} className={`detection-item ${h.severity === 'critical' ? 'crit' : 'minor'}`}>
                    <div>
                      <strong>{h.label.toUpperCase()}</strong>
                      <span className="sub-meta">Engine: {h.engine} · {h.latency_ms} ms</span>
                    </div>
                    <span className="conf-badge">{Math.round(h.confidence * 100)}%</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </motion.div>
  );
}
