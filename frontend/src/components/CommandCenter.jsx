import React, { useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import {
  MapPin,
  Radio,
  ShieldAlert,
  Activity,
  Navigation,
  Cpu,
  ArrowUpRight,
  Zap,
  Plus,
  Trash2,
  HeartPulse,
} from 'lucide-react';
import FacilityTwin3D from './FacilityTwin3D';
import {
  VisionAILogo,
  AudioRadarLogo,
  AROverlayLogo,
  GeofenceLogo,
  EdgeChipLogo,
  WearableMqttLogo,
} from './Logos';

export default function CommandCenter({
  alertsData,
  config,
  geoZones,
  wearables,
  role,
  theme,
  onNavigateTab,
  onAlertsUpdated,
  onZonesUpdated,
  onWearablesUpdated,
  notify,
}) {
  const [selectedZone, setSelectedZone] = useState('Zone A');
  const [latInput, setLatInput] = useState('26.8502');
  const [lngInput, setLngInput] = useState('80.9492');
  const [geoResult, setGeoResult] = useState(null);
  const [simulating, setSimulating] = useState(false);

  // Admin Zone Editor state
  const [showZoneForm, setShowZoneForm] = useState(false);
  const [newZone, setNewZone] = useState({
    zone_id: 'Zone C',
    name: 'Zone C — Chemical Storage',
    lat: '26.8545',
    lng: '80.9555',
    radius_m: '120',
    risk: 'critical',
    twin_x: '0.2',
    twin_z: '-3.1',
  });

  const alerts = alertsData?.alerts || [];

  const zoneAlertStats = useMemo(() => {
    const stats = {};
    alerts.forEach((a) => {
      if (a.status === 'resolved') return;
      const z = a.location || 'Zone A';
      if (!stats[z]) stats[z] = { critical: 0, minor: 0, info: 0, total: 0 };
      stats[z][a.severity] = (stats[z][a.severity] || 0) + 1;
      stats[z].total += 1;
    });
    return stats;
  }, [alerts]);

  const activeZoneDetail = useMemo(() => {
    return (
      geoZones.find((z) => z.zone_id === selectedZone) || {
        zone_id: 'Live Webcam',
        name: 'Perimeter Gate & AR Camera Gantry',
        lat: 26.855,
        lng: 80.954,
        radius_m: 100,
        risk: 'monitored',
        sensors: ['WEBCAM-HUD', 'EDGE-YOLOv5n', 'AR-OVERLAY'],
      }
    );
  }, [geoZones, selectedZone]);

  const activeZoneAlerts = alerts.filter((a) => a.location === selectedZone).slice(0, 3);

  const checkGeofence = async (latVal = latInput, lngVal = lngInput) => {
    try {
      const res = await fetch('/api/geo/check', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          lat: parseFloat(latVal),
          lng: parseFloat(lngVal),
          log_breach: true,
        }),
      });
      const data = await res.json();
      setGeoResult(data);
      if (data.breached_zone) {
        onAlertsUpdated?.();
        notify?.(`Geofence breach detected inside ${data.breached_zone}!`, 'error');
      } else {
        notify?.('Coordinates verified inside safe perimeter.', 'success');
      }
    } catch (err) {
      notify?.(`Geofence check failed: ${err.message}`, 'error');
    }
  };

  const useBrowserGPS = () => {
    if (!navigator.geolocation) {
      notify?.('Geolocation is not supported by this browser.', 'warning');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = pos.coords.latitude.toFixed(5);
        const lng = pos.coords.longitude.toFixed(5);
        setLatInput(lat);
        setLngInput(lng);
        checkGeofence(lat, lng);
      },
      (err) => notify?.(`GPS unavailable: ${err.message}`, 'warning')
    );
  };

  const handleSaveZone = async (e) => {
    e.preventDefault();
    try {
      const res = await fetch('/api/geo/zones', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          zone_id: newZone.zone_id.trim(),
          name: newZone.name.trim(),
          lat: parseFloat(newZone.lat),
          lng: parseFloat(newZone.lng),
          radius_m: parseFloat(newZone.radius_m) || 100,
          risk: newZone.risk,
          sensors: ['CAM-NEW', 'GEO-RADAR'],
          twin_x: parseFloat(newZone.twin_x) || 0,
          twin_z: parseFloat(newZone.twin_z) || -3.0,
        }),
      });
      if (!res.ok) throw new Error('Failed to save zone');
      setShowZoneForm(false);
      onZonesUpdated?.();
      notify?.(`Zone "${newZone.zone_id}" added to 3D Twin & Geofence Radar`, 'success');
    } catch (err) {
      notify?.(err.message, 'error');
    }
  };

  const handleDeleteZone = async (zoneId) => {
    const res = await fetch(`/api/geo/zones/${encodeURIComponent(zoneId)}`, { method: 'DELETE' });
    if (res.ok) {
      onZonesUpdated?.();
      if (selectedZone === zoneId) setSelectedZone('Zone A');
      notify?.(`Removed zone ${zoneId}`, 'info');
    }
  };

  const simulateHazard = async () => {
    setSimulating(true);
    try {
      const message =
        selectedZone === 'Zone B'
          ? 'Explosion / Acoustic shockwave simulated in Loading Dock'
          : selectedZone === 'Live Webcam'
            ? 'Knife / security breach simulated at Perimeter Gate'
            : `Fire thermal spike simulated in ${selectedZone}`;
      const res = await fetch('/api/alerts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message,
          severity: 'critical',
          location: selectedZone,
          source: '3d-twin-sim',
        }),
      });
      if (res.ok) {
        onAlertsUpdated?.();
        notify?.(`Critical alert triggered in ${selectedZone}`, 'error');
      }
    } finally {
      setSimulating(false);
    }
  };

  const pingWearable = async (deviceId) => {
    const res = await fetch('/api/wearables/ping', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        device_id: deviceId,
        message: `AI Guardian alert dispatched from ${selectedZone}`,
      }),
    });
    if (res.ok) {
      const data = await res.json();
      notify?.(`MQTT alert (${data.transport}) sent to ${deviceId}`, 'success');
    }
  };

  const toggleWorkerStressTest = async (dev) => {
    const nextHr = dev.hr_bpm > 110 ? 78 : 128;
    const res = await fetch(`/api/wearables/${encodeURIComponent(dev.id)}/telemetry`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ hr_bpm: nextHr, status: nextHr > 110 ? 'alert' : 'connected' }),
    });
    if (res.ok) {
      onWearablesUpdated?.();
      notify?.(`${dev.id} heart rate ${nextHr > 110 ? 'spike (128 bpm)' : 'normalized (78 bpm)'}`, nextHr > 110 ? 'warning' : 'success');
    }
  };

  // Normalize geo coordinates onto tactical 2D radar box
  const radarBounds = useMemo(() => {
    const lats = geoZones.map((z) => z.lat).concat(parseFloat(latInput) || 26.85);
    const lngs = geoZones.map((z) => z.lng).concat(parseFloat(lngInput) || 80.95);
    const minLat = Math.min(...lats) - 0.004;
    const maxLat = Math.max(...lats) + 0.004;
    const minLng = Math.min(...lngs) - 0.004;
    const maxLng = Math.max(...lngs) + 0.004;
    return { minLat, maxLat, minLng, maxLng };
  }, [geoZones, latInput, lngInput]);

  const toRadarXY = (lat, lng) => {
    const x = ((lng - radarBounds.minLng) / Math.max(1e-5, radarBounds.maxLng - radarBounds.minLng)) * 280 + 20;
    const y = 140 - ((lat - radarBounds.minLat) / Math.max(1e-5, radarBounds.maxLat - radarBounds.minLat)) * 120;
    return { x: Math.max(18, Math.min(302, x)), y: Math.max(18, Math.min(142, y)) };
  };

  const moduleCards = [
    {
      title: 'Vision Hazard Lab',
      desc: 'YOLOv5s / YOLOv8n video scan',
      logo: <VisionAILogo size={32} />,
      tab: 'video',
      badge: 'MP4 / AI',
    },
    {
      title: 'Webcam & 2×2 Wall',
      desc: 'Live AR & multi-cam grid',
      logo: <AROverlayLogo size={32} />,
      tab: 'webcam',
      badge: config?.ar_overlay ? 'AR ON' : 'AR OFF',
    },
    {
      title: 'Audio Anomaly Radar',
      desc: 'RMS acoustic shockwave DSP',
      logo: <AudioRadarLogo size={32} />,
      tab: 'audio',
      badge: 'WAV / MIC',
    },
    {
      title: 'Alert Intelligence',
      desc: 'Lifecycle, snapshots & exports',
      logo: <GeofenceLogo size={32} />,
      tab: 'alerts',
      badge: `${alerts.length} LOGS`,
    },
  ];

  const userPin = toRadarXY(parseFloat(latInput) || 26.85, parseFloat(lngInput) || 80.95);

  return (
    <motion.div
      className="panel-stack"
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.28 }}
    >
      {/* Hero 3D Twin + Zone Inspector */}
      <div className="twin-hero-grid">
        <div className="glass-card twin-stage-card">
          <FacilityTwin3D
            selectedZone={selectedZone}
            onSelectZone={setSelectedZone}
            zoneAlerts={zoneAlertStats}
            geoZones={geoZones}
            wearables={wearables?.devices || []}
            arOverlay={config?.ar_overlay ?? true}
            edgeMode={config?.edge_mode ?? false}
            theme={theme}
          />
        </div>

        <div className="glass-card zone-inspector">
          <div className="card-heading-row">
            <div className="title-with-icon">
              <GeofenceLogo size={28} />
              <div>
                <span className="eyebrow">ACTIVE 3D SECTOR</span>
                <h3>{activeZoneDetail.name}</h3>
              </div>
            </div>
            <span className={`status-pill ${(zoneAlertStats[selectedZone]?.critical || 0) > 0 ? 'critical' : 'nominal'}`}>
              {(zoneAlertStats[selectedZone]?.critical || 0) > 0 ? 'CRITICAL' : 'MONITORED'}
            </span>
          </div>

          <div className="zone-sensor-chips">
            {(activeZoneDetail.sensors || []).map((s) => (
              <span key={s} className="sensor-chip">
                <Cpu size={12} /> {s}
              </span>
            ))}
          </div>

          <div className="zone-mini-metrics">
            <div className="mini-stat">
              <span>Critical Events</span>
              <strong className="text-red">{zoneAlertStats[selectedZone]?.critical || 0}</strong>
            </div>
            <div className="mini-stat">
              <span>Minor Warnings</span>
              <strong className="text-amber">{zoneAlertStats[selectedZone]?.minor || 0}</strong>
            </div>
            <div className="mini-stat">
              <span>Geofence Radius</span>
              <strong>{activeZoneDetail.radius_m} m</strong>
            </div>
            <div className="mini-stat">
              <span>Inference Mode</span>
              <strong>{config?.edge_mode ? 'Edge YOLOv5n' : 'YOLOv8n / v5s'}</strong>
            </div>
          </div>

          <div className="zone-recent-alerts">
            <span className="eyebrow">LATEST IN {selectedZone.toUpperCase()}</span>
            {activeZoneAlerts.length === 0 ? (
              <p className="muted-note">No incidents recorded in this sector yet.</p>
            ) : (
              activeZoneAlerts.map((a, idx) => (
                <div key={idx} className={`mini-alert-line ${a.severity}`}>
                  <span>{a.message}</span>
                  <small>{a.timestamp}</small>
                </div>
              ))
            )}
          </div>

          <button type="button" className="danger-btn full-width" onClick={simulateHazard} disabled={simulating}>
            <Zap size={16} />
            {simulating ? 'Triggering Alert...' : `Simulate Hazard in ${selectedZone}`}
          </button>
        </div>
      </div>

      {/* Quick Module Launch Strip */}
      <div className="module-launch-grid">
        {moduleCards.map((m) => (
          <button
            key={m.tab}
            type="button"
            className="glass-card module-card"
            onClick={() => onNavigateTab(m.tab)}
          >
            <div className="module-card-top">
              {m.logo}
              <span className="module-badge">{m.badge}</span>
            </div>
            <div className="module-card-body">
              <h4>{m.title}</h4>
              <p>{m.desc}</p>
            </div>
            <ArrowUpRight size={16} className="module-arrow" />
          </button>
        ))}
      </div>

      {/* Bottom Row: GPS Geofence Radar + Zone Manager + Smart Wearable MQTT Mesh */}
      <div className="two-col-grid">
        <div className="glass-card">
          <div className="card-heading-row">
            <div className="title-with-icon">
              <GeofenceLogo size={28} />
              <div>
                <h3>GPS Geofence Radar & Zone Editor</h3>
                <p className="sub-copy">Dynamic geodesic perimeters synced with the 3D Twin</p>
              </div>
            </div>
            <div className="header-controls">
              <button type="button" className="pill-btn" onClick={useBrowserGPS}>
                <Navigation size={14} /> Use GPS
              </button>
              {role === 'admin' && (
                <button type="button" className="pill-btn active" onClick={() => setShowZoneForm((v) => !v)}>
                  <Plus size={14} /> Add Zone
                </button>
              )}
            </div>
          </div>

          {/* Tactical 2D Geo Radar Map */}
          <svg viewBox="0 0 320 160" className="geo-radar-svg" aria-label="Geofence tactical map">
            <rect x="0" y="0" width="320" height="160" rx="12" fill="rgba(6, 11, 22, 0.55)" />
            <line x1="0" y1="80" x2="320" y2="80" stroke="rgba(148,163,184,0.12)" />
            <line x1="160" y1="0" x2="160" y2="160" stroke="rgba(148,163,184,0.12)" />
            {geoZones.map((z) => {
              const p = toRadarXY(z.lat, z.lng);
              const color = z.risk === 'critical' ? '#ff4d6d' : '#22d3ee';
              return (
                <g key={z.zone_id} onClick={() => setSelectedZone(z.zone_id)} style={{ cursor: 'pointer' }}>
                  <circle cx={p.x} cy={p.y} r="22" fill={color} fillOpacity="0.16" stroke={color} strokeDasharray="3 3" />
                  <circle cx={p.x} cy={p.y} r="4" fill={color} />
                  <text x={p.x + 7} y={p.y + 4} fill="#e2e8f0" fontSize="10" fontFamily="Space Grotesk, sans-serif">
                    {z.zone_id}
                  </text>
                </g>
              );
            })}
            <circle cx={userPin.x} cy={userPin.y} r="5" fill="#34d399" stroke="#ffffff" strokeWidth="1.5" />
            <text x={userPin.x + 8} y={userPin.y - 4} fill="#34d399" fontSize="9" fontFamily="JetBrains Mono, monospace">
              TARGET
            </text>
          </svg>

          {showZoneForm && role === 'admin' && (
            <form onSubmit={handleSaveZone} className="zone-editor-form">
              <div className="zone-form-grid">
                <input
                  className="glass-input"
                  placeholder="Zone ID (e.g. Zone C)"
                  value={newZone.zone_id}
                  onChange={(e) => setNewZone({ ...newZone, zone_id: e.target.value })}
                  required
                />
                <input
                  className="glass-input"
                  placeholder="Display Name"
                  value={newZone.name}
                  onChange={(e) => setNewZone({ ...newZone, name: e.target.value })}
                  required
                />
                <input
                  className="glass-input"
                  placeholder="Latitude"
                  value={newZone.lat}
                  onChange={(e) => setNewZone({ ...newZone, lat: e.target.value })}
                  required
                />
                <input
                  className="glass-input"
                  placeholder="Longitude"
                  value={newZone.lng}
                  onChange={(e) => setNewZone({ ...newZone, lng: e.target.value })}
                  required
                />
                <input
                  className="glass-input"
                  placeholder="Radius (m)"
                  value={newZone.radius_m}
                  onChange={(e) => setNewZone({ ...newZone, radius_m: e.target.value })}
                />
                <select
                  className="glass-select"
                  value={newZone.risk}
                  onChange={(e) => setNewZone({ ...newZone, risk: e.target.value })}
                >
                  <option value="critical">critical</option>
                  <option value="high">high</option>
                  <option value="moderate">moderate</option>
                </select>
              </div>
              <button type="submit" className="primary-btn full-width">
                Save Zone to 3D Twin
              </button>
            </form>
          )}

          <div className="geo-form-row">
            <label>
              <span>Latitude</span>
              <input
                type="text"
                className="glass-input"
                value={latInput}
                onChange={(e) => setLatInput(e.target.value)}
              />
            </label>
            <label>
              <span>Longitude</span>
              <input
                type="text"
                className="glass-input"
                value={lngInput}
                onChange={(e) => setLngInput(e.target.value)}
              />
            </label>
            <button type="button" className="primary-btn" onClick={() => checkGeofence()}>
              <MapPin size={15} /> Check Perimeter
            </button>
          </div>

          <div className="preset-row">
            {geoZones.map((z) => (
              <div key={z.zone_id} className="zone-chip-action">
                <button
                  type="button"
                  className="mini-chip-btn"
                  onClick={() => {
                    setLatInput(String(z.lat));
                    setLngInput(String(z.lng));
                    checkGeofence(z.lat, z.lng);
                  }}
                >
                  Test {z.zone_id}
                </button>
                {role === 'admin' && z.zone_id !== 'Zone A' && z.zone_id !== 'Zone B' && (
                  <button
                    type="button"
                    className="mini-del-btn"
                    title={`Delete ${z.zone_id}`}
                    onClick={() => handleDeleteZone(z.zone_id)}
                  >
                    <Trash2 size={11} />
                  </button>
                )}
              </div>
            ))}
            <button
              type="button"
              className="mini-chip-btn"
              onClick={() => {
                setLatInput('26.8720');
                setLngInput('80.9750');
                checkGeofence('26.8720', '80.9750');
              }}
            >
              Test Safe Perimeter
            </button>
          </div>

          {geoResult && (
            <div className={`geo-result-banner ${geoResult.breached_zone ? 'breach' : 'safe'}`}>
              <strong>
                {geoResult.breached_zone
                  ? `ALERT: Inside ${geoResult.breached_zone}`
                  : 'SAFE: Outside all high-risk geofence zones'}
              </strong>
              <div className="geo-distances">
                {geoResult.zones.map((z) => (
                  <span key={z.zone_id}>
                    {z.zone_id}: {z.distance_m}m
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="glass-card">
          <div className="card-heading-row">
            <div className="title-with-icon">
              <WearableMqttLogo size={28} />
              <div>
                <h3>Smart Wearable MQTT Mesh</h3>
                <p className="sub-copy">
                  Broker: {wearables?.broker || 'mqtt.ai-guardian.local'} ·{' '}
                  {wearables?.paho_available ? 'paho-mqtt ready' : 'simulated'}
                </p>
              </div>
            </div>
            <div className="edge-tag">
              <EdgeChipLogo size={20} />
              <span>{config?.edge_mode ? 'Edge Active' : 'Standard'}</span>
            </div>
          </div>

          <div className="wearable-list">
            {(wearables?.devices || []).map((dev) => (
              <div key={dev.id} className="wearable-row">
                <div className="wearable-info">
                  <Radio size={16} className={dev.hr_bpm > 110 ? 'text-red' : dev.status === 'connected' ? 'text-cyan' : 'text-amber'} />
                  <div>
                    <strong>{dev.id} · {dev.worker}</strong>
                    <span>
                      {dev.zone} · <Activity size={11} style={{ display: 'inline' }} /> {dev.hr_bpm} bpm · {dev.battery}% bat
                    </span>
                  </div>
                </div>
                <div className="header-controls">
                  <button
                    type="button"
                    className="secondary-btn sm"
                    title="Simulate heart-rate stress spike in 3D Twin"
                    onClick={() => toggleWorkerStressTest(dev)}
                  >
                    <HeartPulse size={14} /> {dev.hr_bpm > 110 ? 'Calm' : 'Stress'}
                  </button>
                  <button type="button" className="secondary-btn sm" onClick={() => pingWearable(dev.id)}>
                    <ShieldAlert size={14} /> Ping
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </motion.div>
  );
}
