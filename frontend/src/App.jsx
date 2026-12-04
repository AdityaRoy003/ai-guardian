import React, { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  LayoutGrid,
  Film,
  Camera,
  AudioWaveform,
  BellRing,
  Cpu,
  Eye,
  Sun,
  Moon,
  Lock,
  LogOut,
  Sliders,
  X,
  Volume2,
  VolumeX,
} from 'lucide-react';
import AmbientBackdrop3D from './components/AmbientBackdrop3D';
import { GuardianBrandLogo } from './components/Logos';
import { LoginModal, AdminSettingsDrawer } from './components/AdminModal';
import CopilotWidget from './components/CopilotWidget';

const CommandCenter = lazy(() => import('./components/CommandCenter'));
const VideoLab = lazy(() => import('./components/VideoLab'));
const WebcamHUD = lazy(() => import('./components/WebcamHUD'));
const AudioRadar = lazy(() => import('./components/AudioRadar'));
const AlertIntelligence = lazy(() => import('./components/AlertIntelligence'));

const NAV_TABS = [
  { id: 'command', label: '3D Command', icon: LayoutGrid },
  { id: 'video', label: 'Video Lab', icon: Film },
  { id: 'webcam', label: 'Webcam AR', icon: Camera },
  { id: 'audio', label: 'Audio Radar', icon: AudioWaveform },
  { id: 'alerts', label: 'Alert Log', icon: BellRing },
];

function playCriticalSiren() {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    [740, 560].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now + i * 0.16);
      gain.gain.setValueAtTime(0.08, now + i * 0.16);
      gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.16 + 0.15);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + i * 0.16);
      osc.stop(now + i * 0.16 + 0.15);
    });
  } catch {
    // Browser autoplay policy may block until user interaction
  }
}

export default function App() {
  const [activeTab, setActiveTab] = useState('command');
  const [theme, setTheme] = useState('dark');
  const [role, setRole] = useState('user');
  const [config, setConfig] = useState({
    confidence_threshold: 0.4,
    iou_threshold: 0.5,
    critical_hazard_type: 'fire',
    high_risk_zones: 'Zone A, Zone B',
    email_notify: false,
    ar_overlay: true,
    edge_mode: false,
    siren_enabled: true,
    priority_critical_weight: 3,
    priority_type_weight: 2,
    priority_zone_weight: 1,
  });
  const [capabilities, setCapabilities] = useState(null);
  const [alertsData, setAlertsData] = useState({
    alerts: [],
    metrics: { total: 0, critical: 0, minor: 0, info: 0, last_alert_time: 'N/A' },
  });
  const [geoZones, setGeoZones] = useState([]);
  const [wearables, setWearables] = useState(null);
  const [wsConnected, setWsConnected] = useState(false);
  const [loginOpen, setLoginOpen] = useState(false);
  const [adminDrawerOpen, setAdminDrawerOpen] = useState(false);
  const [toasts, setToasts] = useState([]);
  const [webcamCommand, setWebcamCommand] = useState(null);

  const sirenRef = useRef(true);
  useEffect(() => {
    sirenRef.current = config?.siren_enabled ?? true;
  }, [config?.siren_enabled]);

  const notify = useCallback((message, type = 'info') => {
    const id = Date.now() + Math.random();
    setToasts((prev) => [...prev.slice(-3), { id, message, type }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4200);
  }, []);

  const fetchAlerts = useCallback(async (filters = {}) => {
    try {
      const qs = new URLSearchParams();
      if (filters.severity) qs.set('severity', filters.severity);
      if (filters.status) qs.set('status', filters.status);
      if (filters.zone) qs.set('zone', filters.zone);
      if (filters.date) qs.set('date', filters.date);
      if (filters.search) qs.set('search', filters.search);
      const res = await fetch(`/api/alerts?${qs.toString()}`);
      if (res.ok) {
        setAlertsData(await res.json());
      }
    } catch {
      // ignore transient offline error
    }
  }, []);

  const fetchZones = useCallback(async () => {
    try {
      const res = await fetch('/api/geo/zones');
      if (res.ok) setGeoZones((await res.json()).zones || []);
    } catch {}
  }, []);

  const fetchWearables = useCallback(async () => {
    try {
      const res = await fetch('/api/wearables');
      if (res.ok) setWearables(await res.json());
    } catch {}
  }, []);

  const fetchInitialState = useCallback(async () => {
    try {
      const [healthRes, cfgRes] = await Promise.all([fetch('/api/health'), fetch('/api/config')]);
      if (healthRes.ok) {
        const h = await healthRes.json();
        setCapabilities(h.capabilities || null);
      }
      if (cfgRes.ok) setConfig(await cfgRes.json());

      const savedToken = localStorage.getItem('ai_guardian_token');
      if (savedToken) {
        const vRes = await fetch('/api/auth/verify', {
          headers: { Authorization: `Bearer ${savedToken}` },
        });
        if (vRes.ok) {
          const v = await vRes.json();
          setRole(v.role || 'user');
        }
      }
    } catch {}
    fetchZones();
    fetchWearables();
    fetchAlerts();
  }, [fetchAlerts, fetchZones, fetchWearables]);

  useEffect(() => {
    fetchInitialState();
  }, [fetchInitialState]);

  // Live WebSocket subscription for instant alert push, zone, wearable, and config sync
  useEffect(() => {
    let ws;
    let reconnectTimer;
    let closed = false;

    const connect = () => {
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      ws = new WebSocket(`${proto}//${window.location.host}/ws/alerts`);
      ws.onopen = () => setWsConnected(true);
      ws.onclose = () => {
        setWsConnected(false);
        if (!closed) {
          reconnectTimer = setTimeout(connect, 3000);
        }
      };
      ws.onmessage = (ev) => {
        try {
          const msg = JSON.parse(ev.data);
          if (msg.event === 'alert_created') {
            fetchAlerts();
            if (msg.payload?.severity === 'critical' && sirenRef.current) {
              playCriticalSiren();
            }
          } else if (msg.event === 'alert_updated' || msg.event === 'alert_deleted') {
            fetchAlerts();
          } else if (msg.event === 'zone_updated') {
            fetchZones();
          } else if (msg.event === 'wearable_updated') {
            fetchWearables();
          } else if (msg.event === 'config_updated' && msg.payload) {
            setConfig(msg.payload);
          }
        } catch {}
      };
    };

    connect();
    return () => {
      closed = true;
      clearTimeout(reconnectTimer);
      ws?.close();
    };
  }, [fetchAlerts, fetchZones, fetchWearables]);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
  }, [theme]);

  useEffect(() => {
    const onKeyDown = (e) => {
      const tag = e.target?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.key === 'Escape') {
        setLoginOpen(false);
        setAdminDrawerOpen(false);
      } else if (e.key >= '1' && e.key <= '5') {
        const idx = parseInt(e.key, 10) - 1;
        if (NAV_TABS[idx]) setActiveTab(NAV_TABS[idx].id);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const updateConfig = async (patch) => {
    try {
      const res = await fetch('/api/config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch),
      });
      if (res.ok) {
        const updated = await res.json();
        setConfig(updated);
        fetchAlerts();
        notify('System configuration updated', 'success');
      }
    } catch (err) {
      notify(`Failed to save config: ${err.message}`, 'error');
    }
  };

  const handleDeleteAlert = async (id) => {
    const res = await fetch(`/api/alerts/${id}`, { method: 'DELETE' });
    if (res.ok) {
      fetchAlerts();
      notify('Alert removed', 'success');
    }
  };

  const handleCopilotAction = (action) => {
    if (action.startsWith('tab:')) {
      setActiveTab(action.split(':')[1]);
    } else if (action === 'toggle_edge') {
      updateConfig({ edge_mode: !config.edge_mode });
    } else if (action === 'start_recording' || action === 'stop_recording') {
      setActiveTab('webcam');
      setWebcamCommand(action);
    }
  };

  const criticalCount = alertsData.metrics?.critical || 0;
  const threatLevel = criticalCount > 0 ? 'critical' : alertsData.metrics?.minor > 0 ? 'elevated' : 'nominal';

  return (
    <div className={`app-shell theme-${theme}`}>
      <AmbientBackdrop3D theme={theme} threatLevel={threatLevel} />

      <header className="top-bar glass-card">
        <div className="brand-block" onClick={() => setActiveTab('command')} role="button" tabIndex={0}>
          <GuardianBrandLogo size={42} threatLevel={threatLevel} />
          <div>
            <div className="brand-title-row">
              <h1>AI GUARDIAN</h1>
              <span className={`threat-badge ${threatLevel}`}>
                <span className="pulse-dot" />
                {threatLevel === 'critical'
                  ? `${criticalCount} CRITICAL`
                  : threatLevel === 'elevated'
                    ? 'ELEVATED'
                    : 'ARMED'}
              </span>
              {wsConnected && <span className="ws-pill">WS LIVE</span>}
            </div>
            <p className="brand-sub">3D Spatial Workplace Hazard Intelligence</p>
          </div>
        </div>

        <nav className="top-nav-pills" aria-label="Main sections">
          {NAV_TABS.map((tab) => {
            const Icon = tab.icon;
            return (
              <button
                key={tab.id}
                type="button"
                className={`nav-pill ${activeTab === tab.id ? 'active' : ''}`}
                onClick={() => setActiveTab(tab.id)}
              >
                <Icon size={16} />
                <span>{tab.label}</span>
                {tab.id === 'alerts' && alertsData.metrics?.total > 0 && (
                  <span className="nav-count">{alertsData.metrics.total}</span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="top-actions">
          <button
            type="button"
            className={`pill-btn ${config.edge_mode ? 'active amber' : ''}`}
            title="Toggle lightweight Edge AI (YOLOv5n / YOLOv8n)"
            onClick={() => updateConfig({ edge_mode: !config.edge_mode })}
          >
            <Cpu size={15} />
            <span>{config.edge_mode ? 'Edge AI' : 'Standard'}</span>
          </button>

          <button
            type="button"
            className={`pill-btn ${config.ar_overlay ? 'active' : ''}`}
            title="Toggle Augmented Reality overlays"
            onClick={() => updateConfig({ ar_overlay: !config.ar_overlay })}
          >
            <Eye size={15} />
            <span>AR</span>
          </button>

          <button
            type="button"
            className={`icon-btn ${config.siren_enabled ? '' : 'dimmed'}`}
            title={config.siren_enabled ? 'Critical Siren Armed (click to mute)' : 'Critical Siren Muted'}
            onClick={() => updateConfig({ siren_enabled: !config.siren_enabled })}
          >
            {config.siren_enabled ? <Volume2 size={16} /> : <VolumeX size={16} />}
          </button>

          <button
            type="button"
            className="icon-btn"
            title="Switch Light / Dark theme"
            onClick={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
          >
            {theme === 'dark' ? <Sun size={17} /> : <Moon size={17} />}
          </button>

          {role === 'admin' ? (
            <>
              <button
                type="button"
                className="pill-btn active"
                onClick={() => setAdminDrawerOpen(true)}
              >
                <Sliders size={15} />
                <span>Admin Rules</span>
              </button>
              <button
                type="button"
                className="icon-btn"
                title="Logout"
                onClick={() => {
                  localStorage.removeItem('ai_guardian_token');
                  setRole('user');
                  notify('Signed out to public viewer mode', 'info');
                }}
              >
                <LogOut size={16} />
              </button>
            </>
          ) : (
            <button type="button" className="secondary-btn sm" onClick={() => setLoginOpen(true)}>
              <Lock size={14} /> {role === 'operator' ? 'Operator' : 'Sign In'}
            </button>
          )}
        </div>
      </header>

      <main className="main-stage">
        <Suspense
          fallback={
            <div className="glass-card suspense-loader">
              <GuardianBrandLogo size={48} threatLevel={threatLevel} />
              <p>Loading 3D Command Module...</p>
            </div>
          }
        >
          {activeTab === 'command' && (
            <CommandCenter
              alertsData={alertsData}
              config={config}
              geoZones={geoZones}
              wearables={wearables}
              role={role}
              theme={theme}
              onNavigateTab={setActiveTab}
              onAlertsUpdated={fetchAlerts}
              onZonesUpdated={fetchZones}
              onWearablesUpdated={fetchWearables}
              notify={notify}
            />
          )}
          {activeTab === 'video' && (
            <VideoLab config={config} onAlertsUpdated={fetchAlerts} notify={notify} />
          )}
          {activeTab === 'webcam' && (
            <WebcamHUD
              config={config}
              onToggleAR={() => updateConfig({ ar_overlay: !config.ar_overlay })}
              onAlertsUpdated={fetchAlerts}
              notify={notify}
              externalCommand={webcamCommand}
              onCommandHandled={() => setWebcamCommand(null)}
            />
          )}
          {activeTab === 'audio' && (
            <AudioRadar onAlertsUpdated={fetchAlerts} notify={notify} />
          )}
          {activeTab === 'alerts' && (
            <AlertIntelligence
              alertsData={alertsData}
              role={role}
              onFilterChange={fetchAlerts}
              onDeleteAlert={handleDeleteAlert}
              onAlertsUpdated={fetchAlerts}
              notify={notify}
            />
          )}
        </Suspense>
      </main>

      <div className="toast-stack" aria-live="polite">
        <AnimatePresence>
          {toasts.map((t) => (
            <motion.div
              key={t.id}
              initial={{ opacity: 0, x: -24, scale: 0.96 }}
              animate={{ opacity: 1, x: 0, scale: 1 }}
              exit={{ opacity: 0, x: -20, scale: 0.96 }}
              className={`toast-item ${t.type}`}
            >
              <span>{t.message}</span>
              <button
                type="button"
                className="toast-close"
                aria-label="Dismiss notification"
                onClick={() => setToasts((prev) => prev.filter((item) => item.id !== t.id))}
              >
                <X size={13} />
              </button>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>

      <LoginModal
        open={loginOpen}
        onClose={() => setLoginOpen(false)}
        onLoginSuccess={(data) => setRole(data.role || 'admin')}
        notify={notify}
      />

      <AdminSettingsDrawer
        open={adminDrawerOpen}
        onClose={() => setAdminDrawerOpen(false)}
        config={config}
        capabilities={capabilities}
        onSaveConfig={updateConfig}
      />

      <CopilotWidget role={role} onAction={handleCopilotAction} notify={notify} />
    </div>
  );
}
