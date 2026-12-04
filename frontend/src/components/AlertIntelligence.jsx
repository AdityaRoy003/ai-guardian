import React, { useState } from 'react';
import { motion } from 'framer-motion';
import {
  Search,
  Download,
  Trash2,
  AlertTriangle,
  ShieldCheck,
  Flame,
  Clock,
  Layers,
  CheckCheck,
  Eye,
  X,
} from 'lucide-react';

export default function AlertIntelligence({
  alertsData,
  role,
  onFilterChange,
  onDeleteAlert,
  onAlertsUpdated,
  notify,
}) {
  const [severity, setSeverity] = useState('All');
  const [statusFilter, setStatusFilter] = useState('All');
  const [zone, setZone] = useState('All');
  const [date, setDate] = useState('');
  const [search, setSearch] = useState('');
  const [lightboxUrl, setLightboxUrl] = useState('');

  const applyFilter = (next = {}) => {
    const params = {
      severity: next.severity ?? severity,
      status: next.status ?? statusFilter,
      zone: next.zone ?? zone,
      date: next.date ?? date,
      search: next.search ?? search,
    };
    onFilterChange?.(params);
  };

  const alerts = alertsData?.alerts || [];
  const metrics = alertsData?.metrics || {
    total: 0,
    critical: 0,
    minor: 0,
    info: 0,
    last_alert_time: 'N/A',
    by_zone: {},
  };

  const totalSafe = Math.max(1, metrics.total);
  const critPct = Math.round((metrics.critical / totalSafe) * 100);
  const minorPct = Math.round((metrics.minor / totalSafe) * 100);
  const infoPct = Math.max(0, 100 - critPct - minorPct);

  const exportReport = (format = 'json') => {
    const endpoint = format === 'csv' ? '/api/alerts/export-csv' : '/api/alerts/export';
    const url = `${endpoint}?severity=${encodeURIComponent(severity)}&date=${encodeURIComponent(date)}`;
    window.open(url, '_blank');
    notify?.(`Exported filtered ${format.toUpperCase()} alert report`, 'success');
  };

  const deduplicateAlerts = async () => {
    const res = await fetch('/api/alerts/deduplicate', { method: 'POST' });
    if (res.ok) {
      const data = await res.json();
      onAlertsUpdated?.();
      notify?.(`Collapsed ${data.removed} duplicate alert(s)`, 'success');
    }
  };

  const updateIncidentStatus = async (alertId, nextStatus) => {
    const res = await fetch(`/api/alerts/${alertId}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: nextStatus, acknowledged_by: role }),
    });
    if (res.ok) {
      onAlertsUpdated?.();
      notify?.(`Alert #${alertId} marked ${nextStatus}`, 'success');
    }
  };

  return (
    <motion.div
      className="panel-stack"
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.28 }}
    >
      <div className="kpi-grid">
        <div className="glass-card kpi-card">
          <div className="kpi-icon cyan"><AlertTriangle size={20} /></div>
          <div>
            <span>Filtered Alerts</span>
            <strong>{metrics.total}</strong>
          </div>
        </div>
        <div className="glass-card kpi-card">
          <div className="kpi-icon red"><Flame size={20} /></div>
          <div>
            <span>Critical Threats</span>
            <strong>{metrics.critical}</strong>
          </div>
        </div>
        <div className="glass-card kpi-card">
          <div className="kpi-icon amber"><ShieldCheck size={20} /></div>
          <div>
            <span>Minor Warnings</span>
            <strong>{metrics.minor}</strong>
          </div>
        </div>
        <div className="glass-card kpi-card">
          <div className="kpi-icon emerald"><Clock size={20} /></div>
          <div>
            <span>Last Alert Time</span>
            <strong className="small-val">{metrics.last_alert_time}</strong>
          </div>
        </div>
      </div>

      {/* Visual Threat Breakdown Bar */}
      <div className="glass-card breakdown-card">
        <div className="card-heading-row">
          <span className="eyebrow">THREAT DISTRIBUTION & ZONE TELEMETRY</span>
          <div className="zone-breakdown-chips">
            {Object.entries(metrics.by_zone || {}).map(([zName, count]) => (
              <span key={zName} className="zone-tag">
                {zName}: {count}
              </span>
            ))}
          </div>
        </div>
        <div className="dist-bar-track" aria-label="Alert severity breakdown">
          {metrics.critical > 0 && (
            <div className="dist-seg crit" style={{ width: `${critPct}%` }} title={`Critical: ${metrics.critical}`} />
          )}
          {metrics.minor > 0 && (
            <div className="dist-seg minor" style={{ width: `${minorPct}%` }} title={`Minor: ${metrics.minor}`} />
          )}
          {metrics.info > 0 && (
            <div className="dist-seg info" style={{ width: `${infoPct}%` }} title={`Info: ${metrics.info}`} />
          )}
        </div>
      </div>

      <div className="glass-card filter-toolbar">
        <div className="search-box">
          <Search size={16} />
          <input
            type="text"
            placeholder="Search hazard message or zone..."
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              applyFilter({ search: e.target.value });
            }}
          />
        </div>

        <div className="severity-pills">
          {['All', 'critical', 'minor', 'info'].map((sev) => (
            <button
              key={sev}
              type="button"
              className={`pill-btn ${severity === sev ? 'active' : ''}`}
              onClick={() => {
                setSeverity(sev);
                applyFilter({ severity: sev });
              }}
            >
              {sev.toUpperCase()}
            </button>
          ))}
        </div>

        <select
          className="glass-select"
          value={statusFilter}
          onChange={(e) => {
            setStatusFilter(e.target.value);
            applyFilter({ status: e.target.value });
          }}
        >
          <option value="All">All Statuses</option>
          <option value="open">Open</option>
          <option value="acknowledged">Acknowledged</option>
          <option value="resolved">Resolved</option>
        </select>

        <select
          className="glass-select"
          value={zone}
          onChange={(e) => {
            setZone(e.target.value);
            applyFilter({ zone: e.target.value });
          }}
        >
          <option value="All">All Zones</option>
          <option value="Zone A">Zone A</option>
          <option value="Zone B">Zone B</option>
          <option value="Live Webcam">Live Webcam</option>
        </select>

        <input
          type="date"
          className="glass-input date-input"
          value={date}
          onChange={(e) => {
            setDate(e.target.value);
            applyFilter({ date: e.target.value });
          }}
        />

        <button type="button" className="secondary-btn" onClick={deduplicateAlerts} title="Collapse duplicate alerts">
          <Layers size={15} /> Deduplicate
        </button>

        <button type="button" className="secondary-btn" onClick={() => exportReport('json')}>
          <Download size={15} /> JSON
        </button>

        <button type="button" className="secondary-btn" onClick={() => exportReport('csv')}>
          <Download size={15} /> CSV
        </button>
      </div>

      <div className="glass-card alert-feed-card">
        <div className="card-heading-row">
          <h3>Smart-Prioritized Incident Feed</h3>
          <span className="muted-note">SQLite-backed lifecycle · Sorted by Priority Score</span>
        </div>

        {alerts.length === 0 ? (
          <div className="empty-state">
            <p>No alerts match the selected filters.</p>
          </div>
        ) : (
          <div className="alert-feed-list">
            {alerts.map((alert) => {
              const st = alert.status || 'open';
              return (
                <div key={alert.id} className={`alert-row ${alert.severity} ${st === 'resolved' ? 'is-resolved' : ''}`}>
                  <div className="alert-row-main">
                    <div className="alert-badges">
                      <span className={`sev-tag ${alert.severity}`}>{alert.severity.toUpperCase()}</span>
                      <span className={`lifecycle-tag ${st}`}>{st.toUpperCase()}</span>
                      <span className="score-tag">Priority: {alert.priority_score}</span>
                      <span className="zone-tag">{alert.location}</span>
                      {alert.source && <span className="source-tag">{alert.source}</span>}
                    </div>
                    <h4>{alert.message}</h4>
                    <span className="alert-time">{alert.timestamp}</span>
                  </div>

                  <div className="alert-row-actions">
                    {alert.snapshot_url && (
                      <button
                        type="button"
                        className="snap-thumb-btn"
                        title="View annotated evidence snapshot"
                        onClick={() => setLightboxUrl(alert.snapshot_url)}
                      >
                        <img src={alert.snapshot_url} alt="Evidence snapshot" />
                      </button>
                    )}

                    {st === 'open' && (
                      <button
                        type="button"
                        className="secondary-btn sm"
                        onClick={() => updateIncidentStatus(alert.id, 'acknowledged')}
                      >
                        <Eye size={13} /> Ack
                      </button>
                    )}
                    {st !== 'resolved' && (
                      <button
                        type="button"
                        className="secondary-btn sm"
                        onClick={() => updateIncidentStatus(alert.id, 'resolved')}
                      >
                        <CheckCheck size={13} /> Resolve
                      </button>
                    )}
                    {role === 'admin' && (
                      <button
                        type="button"
                        className="icon-btn danger"
                        title="Delete alert"
                        onClick={() => onDeleteAlert?.(alert.id)}
                      >
                        <Trash2 size={15} />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {lightboxUrl && (
        <div className="modal-backdrop" onClick={() => setLightboxUrl('')}>
          <div className="glass-card lightbox-card" onClick={(e) => e.stopPropagation()}>
            <div className="card-heading-row">
              <h3>Annotated Hazard Snapshot</h3>
              <button type="button" className="icon-btn" onClick={() => setLightboxUrl('')}>
                <X size={17} />
              </button>
            </div>
            <img src={lightboxUrl} alt="Captured hazard evidence" className="lightbox-img" />
          </div>
        </div>
      )}
    </motion.div>
  );
}
