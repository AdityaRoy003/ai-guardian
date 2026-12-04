import React, { useState } from 'react';
import { X, Lock, Sliders, Shield } from 'lucide-react';

export function LoginModal({ open, onClose, onLoginSuccess, notify }) {
  const [username, setUsername] = useState('admin');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);

  if (!open) return null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password }),
      });
      if (!res.ok) throw new Error('Invalid credentials');
      const data = await res.json();
      if (data.token) {
        localStorage.setItem('ai_guardian_token', data.token);
      }
      onLoginSuccess?.(data);
      notify?.(`Authenticated as ${data.username} (${data.role})`, 'success');
      onClose();
    } catch (err) {
      notify?.(err.message, 'error');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="glass-card modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="card-heading-row">
          <div className="title-with-icon">
            <Lock size={20} className="text-cyan" />
            <h3>Role Authentication</h3>
          </div>
          <button type="button" className="icon-btn" onClick={onClose}><X size={18} /></button>
        </div>
        <p className="muted-note">
          Sign in with your account (`admin` or `operator`) to unlock rule editing, zone creation, and incident controls.
        </p>
        <form onSubmit={handleSubmit} className="modal-form">
          <label>
            <span>Username</span>
            <input
              type="text"
              className="glass-input"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              required
            />
          </label>
          <label>
            <span>Password</span>
            <input
              type="password"
              className="glass-input"
              placeholder="Enter password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
          </label>
          <button type="submit" className="primary-btn full-width" disabled={loading}>
            <Shield size={16} />
            {loading ? 'Verifying Token...' : 'Sign In'}
          </button>
        </form>
      </div>
    </div>
  );
}

export function AdminSettingsDrawer({ open, onClose, config, capabilities, onSaveConfig }) {
  const [draft, setDraft] = useState(config || {});

  React.useEffect(() => {
    if (config) setDraft(config);
  }, [config, open]);

  if (!open) return null;

  const handleSave = async () => {
    await onSaveConfig?.(draft);
    onClose();
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="glass-card drawer-card wide" onClick={(e) => e.stopPropagation()}>
        <div className="card-heading-row">
          <div className="title-with-icon">
            <Sliders size={20} className="text-cyan" />
            <h3>Admin Detection, Webhooks & MQTT</h3>
          </div>
          <button type="button" className="icon-btn" onClick={onClose}><X size={18} /></button>
        </div>

        <div className="drawer-fields scroll-fields">
          <label className="range-field">
            <div>
              <span>Confidence Threshold</span>
              <strong>{draft.confidence_threshold ?? 0.4}</strong>
            </div>
            <input
              type="range"
              min="0.1"
              max="1.0"
              step="0.05"
              value={draft.confidence_threshold ?? 0.4}
              onChange={(e) => setDraft({ ...draft, confidence_threshold: parseFloat(e.target.value) })}
            />
          </label>

          <label className="range-field">
            <div>
              <span>IOU Threshold</span>
              <strong>{draft.iou_threshold ?? 0.5}</strong>
            </div>
            <input
              type="range"
              min="0.1"
              max="1.0"
              step="0.05"
              value={draft.iou_threshold ?? 0.5}
              onChange={(e) => setDraft({ ...draft, iou_threshold: parseFloat(e.target.value) })}
            />
          </label>

          <label>
            <span>Critical Hazard Type</span>
            <select
              className="glass-select full"
              value={draft.critical_hazard_type || 'fire'}
              onChange={(e) => setDraft({ ...draft, critical_hazard_type: e.target.value })}
            >
              <option value="fire">fire</option>
              <option value="knife">knife</option>
              <option value="gas leak">gas leak</option>
              <option value="smoke">smoke</option>
              <option value="no-helmet">no-helmet</option>
            </select>
          </label>

          <label>
            <span>High-Risk Zones (comma-separated)</span>
            <input
              type="text"
              className="glass-input"
              value={draft.high_risk_zones || ''}
              onChange={(e) => setDraft({ ...draft, high_risk_zones: e.target.value })}
            />
          </label>

          <label>
            <span>Critical Alert Webhook URL (Slack / Discord / Teams)</span>
            <input
              type="url"
              className="glass-input"
              placeholder="https://hooks.slack.com/services/..."
              value={draft.webhook_url || ''}
              onChange={(e) => setDraft({ ...draft, webhook_url: e.target.value })}
            />
          </label>

          <label>
            <span>MQTT Broker Hostname</span>
            <input
              type="text"
              className="glass-input"
              value={draft.mqtt_broker || 'mqtt.ai-guardian.local'}
              onChange={(e) => setDraft({ ...draft, mqtt_broker: e.target.value })}
            />
          </label>

          <label>
            <span>Custom YOLO Weights Path (optional `.pt`)</span>
            <input
              type="text"
              className="glass-input"
              placeholder="e.g. models/fire_ppe_yolov8.pt"
              value={draft.custom_model_path || ''}
              onChange={(e) => setDraft({ ...draft, custom_model_path: e.target.value })}
            />
          </label>

          <label className="inline-toggle">
            <input
              type="checkbox"
              checked={Boolean(draft.email_notify)}
              onChange={(e) => setDraft({ ...draft, email_notify: e.target.checked })}
            />
            <span>Enable SMTP Email Critical Notifications</span>
          </label>

          <div className="weights-box">
            <span className="eyebrow">SMART PRIORITIZATION WEIGHTS</span>
            <label className="range-field">
              <div><span>Critical Severity Weight</span><strong>{draft.priority_critical_weight ?? 3}</strong></div>
              <input
                type="range"
                min="1"
                max="5"
                step="1"
                value={draft.priority_critical_weight ?? 3}
                onChange={(e) => setDraft({ ...draft, priority_critical_weight: parseInt(e.target.value, 10) })}
              />
            </label>
            <label className="range-field">
              <div><span>Hazard Type Match Weight</span><strong>{draft.priority_type_weight ?? 2}</strong></div>
              <input
                type="range"
                min="1"
                max="5"
                step="1"
                value={draft.priority_type_weight ?? 2}
                onChange={(e) => setDraft({ ...draft, priority_type_weight: parseInt(e.target.value, 10) })}
              />
            </label>
            <label className="range-field">
              <div><span>High-Risk Zone Weight</span><strong>{draft.priority_zone_weight ?? 1}</strong></div>
              <input
                type="range"
                min="1"
                max="5"
                step="1"
                value={draft.priority_zone_weight ?? 1}
                onChange={(e) => setDraft({ ...draft, priority_zone_weight: parseInt(e.target.value, 10) })}
              />
            </label>
          </div>

          {capabilities && (
            <div className="weights-box">
              <span className="eyebrow">ACTIVE RUNTIME ENGINES</span>
              <div className="zone-sensor-chips">
                {Object.entries(capabilities)
                  .filter(([, v]) => typeof v === 'boolean')
                  .map(([k, v]) => (
                    <span key={k} className={`sensor-chip ${v ? '' : 'dim'}`}>
                      {k}: {v ? 'ACTIVE' : 'FALLBACK'}
                    </span>
                  ))}
              </div>
            </div>
          )}
        </div>

        <button type="button" className="primary-btn full-width" onClick={handleSave}>
          Save & Apply Rules
        </button>
      </div>
    </div>
  );
}
