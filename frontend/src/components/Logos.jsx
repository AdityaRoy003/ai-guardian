import React from 'react';

/**
 * Primary AI Guardian Animated Holographic Shield Logo
 * Features rotating orbital radar rings, pulsing sentinel iris, and threat-reactive glow.
 */
export function GuardianBrandLogo({ size = 44, threatLevel = 'nominal' }) {
  const palette =
    threatLevel === 'critical'
      ? { primary: '#ff4d6d', secondary: '#ff9e00', glow: 'rgba(255, 77, 109, 0.55)' }
      : threatLevel === 'elevated'
        ? { primary: '#fbbf24', secondary: '#38bdf8', glow: 'rgba(251, 191, 36, 0.45)' }
        : { primary: '#22d3ee', secondary: '#34d399', glow: 'rgba(34, 211, 238, 0.45)' };

  return (
    <div
      className="guardian-logo-wrap"
      style={{
        width: size,
        height: size,
        filter: `drop-shadow(0 0 12px ${palette.glow})`,
      }}
    >
      <svg viewBox="0 0 100 100" width={size} height={size} fill="none" xmlns="http://www.w3.org/2000/svg">
        <defs>
          <linearGradient id="shieldGrad" x1="12" y1="8" x2="88" y2="92" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor={palette.primary} />
            <stop offset="100%" stopColor={palette.secondary} />
          </linearGradient>
          <radialGradient id="coreGrad" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#ffffff" stopOpacity="0.95" />
            <stop offset="45%" stopColor={palette.primary} stopOpacity="0.85" />
            <stop offset="100%" stopColor={palette.secondary} stopOpacity="0" />
          </radialGradient>
        </defs>

        {/* Outer Rotating Telemetry Ring */}
        <g className="logo-spin-slow" style={{ transformOrigin: '50px 50px' }}>
          <circle
            cx="50"
            cy="50"
            r="45"
            stroke="url(#shieldGrad)"
            strokeWidth="1.5"
            strokeDasharray="10 6 3 6"
            opacity="0.7"
          />
        </g>

        {/* Octagonal Guardian Shield */}
        <path
          d="M50 10 L82 22 V49 C82 69 68 83 50 90 C32 83 18 69 18 49 V22 L50 10 Z"
          stroke="url(#shieldGrad)"
          strokeWidth="3"
          fill="rgba(10, 18, 34, 0.55)"
        />

        {/* Inner Neural Circuit Framing */}
        <path
          d="M50 19 L73 28 V48 C73 63 63 74 50 80 C37 74 27 63 27 48 V28 L50 19 Z"
          stroke={palette.primary}
          strokeWidth="1.2"
          opacity="0.55"
        />

        {/* Counter-Rotating Scanner Arc */}
        <g className="logo-spin-reverse" style={{ transformOrigin: '50px 50px' }}>
          <circle
            cx="50"
            cy="50"
            r="19"
            stroke={palette.secondary}
            strokeWidth="2"
            strokeDasharray="24 14"
            strokeLinecap="round"
          />
        </g>

        {/* Pulsing Sentinel Eye Core */}
        <circle cx="50" cy="50" r="11" fill="url(#coreGrad)" className="logo-pulse" />
        <circle cx="50" cy="50" r="4.5" fill="#ffffff" />
      </svg>
    </div>
  );
}

/**
 * Custom Subsystem & Technology Logos for AI Guardian Modules
 */
export function VisionAILogo({ size = 28 }) {
  return (
    <svg viewBox="0 0 40 40" width={size} height={size} fill="none">
      <rect x="4" y="4" width="32" height="32" rx="9" fill="rgba(34,211,238,0.14)" stroke="#22d3ee" strokeWidth="1.6" />
      <path d="M11 15V11H15M25 11H29V15M29 25V29H25M15 29H11V25" stroke="#22d3ee" strokeWidth="2" strokeLinecap="round" />
      <circle cx="20" cy="20" r="5" stroke="#34d399" strokeWidth="2" />
      <circle cx="20" cy="20" r="2" fill="#ffffff" />
    </svg>
  );
}

export function AudioRadarLogo({ size = 28 }) {
  return (
    <svg viewBox="0 0 40 40" width={size} height={size} fill="none">
      <rect x="4" y="4" width="32" height="32" rx="9" fill="rgba(168,85,247,0.14)" stroke="#a855f7" strokeWidth="1.6" />
      <path d="M10 20H13L15.5 13L19 27L22.5 11L25.5 24L27.5 20H30" stroke="#e879f9" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function GeofenceLogo({ size = 28 }) {
  return (
    <svg viewBox="0 0 40 40" width={size} height={size} fill="none">
      <rect x="4" y="4" width="32" height="32" rx="9" fill="rgba(52,211,153,0.14)" stroke="#34d399" strokeWidth="1.6" />
      <circle cx="20" cy="20" r="10" stroke="#34d399" strokeWidth="1.4" strokeDasharray="3 3" />
      <path d="M20 12C16.7 12 14 14.7 14 18C14 22.5 20 29 20 29C20 29 26 22.5 26 18C26 14.7 23.3 12 20 12Z" stroke="#6ee7b7" strokeWidth="1.8" />
      <circle cx="20" cy="18" r="2.2" fill="#ffffff" />
    </svg>
  );
}

export function EdgeChipLogo({ size = 28 }) {
  return (
    <svg viewBox="0 0 40 40" width={size} height={size} fill="none">
      <rect x="4" y="4" width="32" height="32" rx="9" fill="rgba(251,191,36,0.14)" stroke="#fbbf24" strokeWidth="1.6" />
      <rect x="13" y="13" width="14" height="14" rx="3" stroke="#fbbf24" strokeWidth="1.8" />
      <rect x="17" y="17" width="6" height="6" rx="1" fill="#fde68a" />
      <path d="M16 9V13M24 9V13M16 27V31M24 27V31M9 16H13M9 24H13M27 16H31M27 24H31" stroke="#fbbf24" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}

export function WearableMqttLogo({ size = 28 }) {
  return (
    <svg viewBox="0 0 40 40" width={size} height={size} fill="none">
      <rect x="4" y="4" width="32" height="32" rx="9" fill="rgba(56,189,248,0.14)" stroke="#38bdf8" strokeWidth="1.6" />
      <rect x="14" y="12" width="12" height="16" rx="3.5" stroke="#38bdf8" strokeWidth="1.8" />
      <path d="M17 9H23M17 31H23" stroke="#7dd3fc" strokeWidth="1.8" strokeLinecap="round" />
      <path d="M17 20H19L20.5 17L22 23L23.5 20H24.5" stroke="#22d3ee" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function AROverlayLogo({ size = 28 }) {
  return (
    <svg viewBox="0 0 40 40" width={size} height={size} fill="none">
      <rect x="4" y="4" width="32" height="32" rx="9" fill="rgba(244,63,94,0.14)" stroke="#fb7185" strokeWidth="1.6" />
      <path d="M20 10L29 15V25L20 30L11 25V15L20 10Z" stroke="#fda4af" strokeWidth="1.7" />
      <path d="M11 15L20 20L29 15M20 20V30" stroke="#fb7185" strokeWidth="1.5" />
    </svg>
  );
}
