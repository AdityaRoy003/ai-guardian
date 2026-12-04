import React from 'react';

/**
 * Hardware-accelerated CSS atmospheric backdrop.
 * Zero extra WebGL context overhead while preserving threat-reactive glow and depth grid.
 */
function AmbientBackdrop3D({ theme = 'dark', threatLevel = 'nominal' }) {
  return (
    <div className={`ambient-backdrop theme-${theme} threat-${threatLevel}`} aria-hidden="true">
      <div className="ambient-aurora-orb orb-1" />
      <div className="ambient-aurora-orb orb-2" />
      <div className="ambient-perspective-grid" />
    </div>
  );
}

export default React.memo(AmbientBackdrop3D);
