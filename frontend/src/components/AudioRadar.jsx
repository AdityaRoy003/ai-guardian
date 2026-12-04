import React, { useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { UploadCloud, Mic, MicOff, PlayCircle, Volume2, Activity } from 'lucide-react';
import { AudioRadarLogo } from './Logos';

export default function AudioRadar({ onAlertsUpdated, notify }) {
  const [file, setFile] = useState(null);
  const [audioUrl, setAudioUrl] = useState('');
  const [location, setLocation] = useState('Zone B');
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState(null);
  const [micActive, setMicActive] = useState(false);
  const [liveBars, setLiveBars] = useState(new Array(32).fill(0.12));

  const fileInputRef = useRef(null);
  const micStreamRef = useRef(null);
  const rafRef = useRef(0);
  const audioCtxRef = useRef(null);

  const runAnalysis = async ({ useSample = false, selectedFile = file } = {}) => {
    setLoading(true);
    try {
      if (useSample) {
        setAudioUrl('/api/sample-audio');
      }

      const form = new FormData();
      form.append('location', location);
      form.append('log_alerts', 'true');
      form.append('use_sample', String(useSample));
      if (!useSample && selectedFile) {
        form.append('file', selectedFile);
      }

      const res = await fetch('/api/detect/audio', { method: 'POST', body: form });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || 'Audio scan failed');

      setResult(data);
      if (data.logged_alert) onAlertsUpdated?.();
      notify?.(data.label, data.severity === 'critical' ? 'error' : data.severity === 'minor' ? 'warning' : 'success');
    } catch (err) {
      notify?.(err.message, 'error');
    } finally {
      setLoading(false);
    }
  };

  const toggleLiveMic = async () => {
    if (micActive) {
      cancelAnimationFrame(rafRef.current);
      micStreamRef.current?.getTracks().forEach((t) => t.stop());
      audioCtxRef.current?.close();
      setMicActive(false);
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      micStreamRef.current = stream;
      const AudioContextCls = window.AudioContext || window.webkitAudioContext;
      const ctx = new AudioContextCls();
      audioCtxRef.current = ctx;
      const src = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 64;
      src.connect(analyser);

      const dataArr = new Uint8Array(analyser.frequencyBinCount);
      setMicActive(true);

      let lastTick = 0;
      const tick = (now) => {
        rafRef.current = requestAnimationFrame(tick);
        if (now - lastTick < 50) return;
        lastTick = now;
        analyser.getByteFrequencyData(dataArr);
        const normalized = Array.from(dataArr).slice(0, 32).map((v) => Math.max(0.08, v / 255));
        setLiveBars(normalized);
      };
      rafRef.current = requestAnimationFrame(tick);
    } catch (err) {
      notify?.(`Microphone unavailable: ${err.message}`, 'error');
    }
  };

  useEffect(() => {
    return () => {
      cancelAnimationFrame(rafRef.current);
      micStreamRef.current?.getTracks().forEach((t) => t.stop());
      audioCtxRef.current?.close();
    };
  }, []);

  const bars = micActive ? liveBars : result?.waveform || new Array(48).fill(0.15);

  return (
    <motion.div
      className="panel-stack"
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.28 }}
    >
      <div className="section-header glass-card">
        <div className="section-title-group">
          <AudioRadarLogo size={36} />
          <div>
            <h2>Audio Anomaly Radar</h2>
            <p>Detect explosions, alarms, screams, and heavy machinery impacts using RMS acoustic energy profiling.</p>
          </div>
        </div>
        <div className="header-controls">
          <select className="glass-select" value={location} onChange={(e) => setLocation(e.target.value)}>
            <option value="Zone B">Zone B (Loading Dock)</option>
            <option value="Zone A">Zone A (Machinery)</option>
          </select>
          <button type="button" className="secondary-btn" onClick={() => runAnalysis({ useSample: true })} disabled={loading}>
            <PlayCircle size={16} /> Test Sample WAV
          </button>
          <button type="button" className={`pill-btn ${micActive ? 'active' : ''}`} onClick={toggleLiveMic}>
            {micActive ? <MicOff size={15} /> : <Mic size={15} />}
            {micActive ? 'Stop Live Mic' : 'Live Mic Monitor'}
          </button>
        </div>
      </div>

      <div className="two-col-grid">
        <div className="glass-card upload-card">
          <div className="dropzone" onClick={() => fileInputRef.current?.click()}>
            <input
              ref={fileInputRef}
              type="file"
              accept=".wav,.mp3,audio/*"
              hidden
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (!f) return;
                setFile(f);
                if (audioUrl && audioUrl.startsWith('blob:')) URL.revokeObjectURL(audioUrl);
                setAudioUrl(URL.createObjectURL(f));
              }}
            />
            <UploadCloud size={36} className="drop-icon" />
            <h3>{file ? file.name : 'Upload WAV / Audio Clip'}</h3>
            <p>Click to select a recording or use "Test Sample WAV" above.</p>
          </div>

          {audioUrl && <audio controls src={audioUrl} className="audio-player" />}

          <button
            type="button"
            className="primary-btn full-width"
            disabled={!file || loading}
            onClick={() => runAnalysis({ useSample: false, selectedFile: file })}
          >
            <Volume2 size={17} />
            {loading ? 'Computing Acoustic Spectrum...' : 'Analyze Uploaded Audio'}
          </button>
        </div>

        <div className="glass-card">
          <div className="card-heading-row">
            <div className="title-with-icon">
              <Activity size={20} />
              <h3>{micActive ? 'Live Acoustic Spectrum' : 'Waveform & Anomaly Signature'}</h3>
            </div>
            {result && (
              <span className={`status-pill ${result.severity === 'critical' ? 'critical' : result.severity === 'minor' ? 'elevated' : 'nominal'}`}>
                {result.severity.toUpperCase()}
              </span>
            )}
          </div>

          <div className="waveform-stage">
            <div className="threshold-line crit" title="Critical Shockwave Threshold"><span>CRIT</span></div>
            <div className="threshold-line warn" title="Loud Sound Anomaly Threshold"><span>WARN</span></div>
            {bars.map((val, idx) => (
              <div
                key={idx}
                className={`wave-bar ${result?.severity === 'critical' ? 'crit' : result?.severity === 'minor' ? 'warn' : ''}`}
                style={{ height: `${Math.max(8, Math.min(100, val * 100))}%` }}
              />
            ))}
          </div>

          {result ? (
            <div className="metrics-mini-grid">
              <div className="mini-stat">
                <span>Classification</span>
                <strong>{result.label}</strong>
              </div>
              <div className="mini-stat">
                <span>RMS Energy</span>
                <strong>{result.rms}</strong>
              </div>
              <div className="mini-stat">
                <span>Peak Level</span>
                <strong>{result.peak_db} dB</strong>
              </div>
              <div className="mini-stat">
                <span>Duration / Rate</span>
                <strong>{result.duration_sec}s · {result.sample_rate} Hz</strong>
              </div>
            </div>
          ) : (
            <p className="muted-note">
              Click <strong>Test Sample WAV</strong> to listen to and analyze the bundled workplace audio clip (`assests/sample_audio.wav`).
            </p>
          )}
        </div>
      </div>
    </motion.div>
  );
}
