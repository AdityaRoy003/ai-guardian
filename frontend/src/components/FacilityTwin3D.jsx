import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RotateCw, Pause, Compass } from 'lucide-react';

const BASE_ZONE_PRESETS = {
  Overview: { pos: [8.6, 7.0, 9.4], target: [0, 0.8, 0] },
  'Live Webcam': { pos: [0.4, 4.1, 7.6], target: [0, 0.8, 3.1] },
};

/**
 * Performance-optimized Interactive 3D Workplace Digital Twin.
 * Syncs zones/wearables outside RAF, throttles DOM pin transforms with GPU translate3d,
 * pauses when tab/canvas is hidden, and caps pixelRatio for 60fps smoothness.
 */
function FacilityTwin3D({
  selectedZone = 'Zone A',
  onSelectZone,
  zoneAlerts = {},
  geoZones = [],
  wearables = [],
  arOverlay = true,
  edgeMode = false,
  theme = 'dark',
}) {
  const containerRef = useRef(null);
  const labelRefs = useRef({});
  const workerLabelRefs = useRef({});
  const propsRef = useRef({ selectedZone, zoneAlerts, geoZones, wearables, arOverlay, edgeMode, theme });
  const selectCbRef = useRef(onSelectZone);
  const cameraGoalRef = useRef(null);
  const sceneHooksRef = useRef(null);

  const [autoRotate, setAutoRotate] = useState(true);
  const autoRotateRef = useRef(true);

  const dynamicZoneList = useMemo(() => {
    const list = (geoZones || []).map((z, idx) => {
      const angle = (idx * Math.PI * 2) / Math.max(2, geoZones.length + 1);
      const tx = z.twin_x !== undefined && z.twin_x !== 0 ? z.twin_x : idx === 0 ? -2.9 : idx === 1 ? 2.9 : Math.cos(angle) * 3.4;
      const tz = z.twin_z !== undefined && z.twin_z !== 0 ? z.twin_z : idx === 0 ? -1.5 : idx === 1 ? -1.2 : Math.sin(angle) * 2.8;
      return {
        zone_id: z.zone_id,
        x: tx,
        z: tz,
        color: z.risk === 'critical' ? 0x22d3ee : z.risk === 'high' ? 0xa855f7 : 0x38bdf8,
      };
    });
    list.push({ zone_id: 'Live Webcam', x: 0, z: 3.1, color: 0x34d399 });
    return list;
  }, [geoZones]);

  useEffect(() => {
    propsRef.current = { selectedZone, zoneAlerts, geoZones, wearables, arOverlay, edgeMode, theme, dynamicZoneList };
    selectCbRef.current = onSelectZone;
  }, [selectedZone, zoneAlerts, geoZones, wearables, arOverlay, edgeMode, theme, dynamicZoneList, onSelectZone]);

  useEffect(() => {
    autoRotateRef.current = autoRotate;
  }, [autoRotate]);

  // Sync zones & wearables outside the 60fps animation loop
  useEffect(() => {
    sceneHooksRef.current?.syncZones(dynamicZoneList);
  }, [dynamicZoneList]);

  useEffect(() => {
    sceneHooksRef.current?.syncWearables(wearables || []);
  }, [wearables]);

  const focusPreset = (presetName) => {
    if (presetName === 'Overview' || presetName === 'Live Webcam') {
      const preset = BASE_ZONE_PRESETS[presetName];
      cameraGoalRef.current = {
        pos: new THREE.Vector3(...preset.pos),
        target: new THREE.Vector3(...preset.target),
        frames: 40,
      };
    } else {
      const found = dynamicZoneList.find((z) => z.zone_id === presetName);
      if (found) {
        const signX = found.x >= 0 ? 1 : -1;
        cameraGoalRef.current = {
          pos: new THREE.Vector3(found.x + signX * 2.8, 4.4, found.z + 4.4),
          target: new THREE.Vector3(found.x, 0.7, found.z),
          frames: 40,
        };
      }
    }
    if (presetName !== 'Overview' && onSelectZone) {
      onSelectZone(presetName);
    }
  };

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    let width = container.clientWidth || 720;
    let height = container.clientHeight || 430;

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 100);
    camera.position.set(8.6, 7.0, 9.4);

    const renderer = new THREE.WebGLRenderer({
      alpha: true,
      antialias: window.devicePixelRatio < 2,
      powerPreference: 'high-performance',
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
    renderer.setSize(width, height);
    container.appendChild(renderer.domElement);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.07;
    controls.maxPolarAngle = Math.PI / 2.15;
    controls.minDistance = 5.5;
    controls.maxDistance = 20;
    controls.target.set(0, 0.8, 0);
    controls.autoRotate = true;
    controls.autoRotateSpeed = 0.45;

    scene.add(new THREE.AmbientLight(0x94a3b8, 1.45));
    const keyLight = new THREE.DirectionalLight(0x38bdf8, 2.1);
    keyLight.position.set(7, 12, 8);
    scene.add(keyLight);

    const fillLight = new THREE.PointLight(0x34d399, 1.7, 22);
    fillLight.position.set(-6, 5, -5);
    scene.add(fillLight);

    const deckMat = new THREE.MeshStandardMaterial({
      color: 0x0f172a,
      metalness: 0.5,
      roughness: 0.35,
      transparent: true,
      opacity: 0.9,
    });
    const deck = new THREE.Mesh(new THREE.CylinderGeometry(7.6, 8.0, 0.35, 8), deckMat);
    deck.position.y = -0.2;
    scene.add(deck);

    const gridDark = new THREE.GridHelper(13, 20, 0x22d3ee, 0x1e293b);
    gridDark.position.y = 0.01;
    scene.add(gridDark);

    const gridLight = new THREE.GridHelper(13, 20, 0x0284c7, 0xcbd5e1);
    gridLight.position.y = 0.012;
    gridLight.visible = false;
    scene.add(gridLight);

    const coreGroup = new THREE.Group();
    coreGroup.position.set(0, 2.55, 0);
    scene.add(coreGroup);

    const coreOcta = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.6, 0),
      new THREE.MeshStandardMaterial({
        color: 0x22d3ee,
        emissive: 0x0ea5e9,
        emissiveIntensity: 0.72,
        metalness: 0.4,
        roughness: 0.2,
      })
    );
    coreGroup.add(coreOcta);

    const coreWire = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.86, 0),
      new THREE.MeshBasicMaterial({ color: 0x67e8f9, wireframe: true, transparent: true, opacity: 0.58 })
    );
    coreGroup.add(coreWire);

    const ring1 = new THREE.Mesh(
      new THREE.TorusGeometry(1.16, 0.024, 8, 36),
      new THREE.MeshBasicMaterial({ color: 0x34d399, transparent: true, opacity: 0.75 })
    );
    coreGroup.add(ring1);

    const ring2 = new THREE.Mesh(
      new THREE.TorusGeometry(1.4, 0.02, 8, 36),
      new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.55 })
    );
    ring2.rotation.x = Math.PI / 3;
    coreGroup.add(ring2);

    const zonesRoot = new THREE.Group();
    scene.add(zonesRoot);
    const clickableMeshes = [];
    const zoneObjects = {};

    const syncZones = (zList) => {
      while (zonesRoot.children.length > 0) {
        zonesRoot.remove(zonesRoot.children[0]);
      }
      clickableMeshes.length = 0;
      Object.keys(zoneObjects).forEach((k) => delete zoneObjects[k]);

      const linkMat = new THREE.LineBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.3 });

      (zList || []).forEach((zDef) => {
        const group = new THREE.Group();
        group.position.set(zDef.x, 0, zDef.z);
        zonesRoot.add(group);

        const linkPts = [new THREE.Vector3(0, 2.2, 0), new THREE.Vector3(zDef.x, 0.15, zDef.z)];
        zonesRoot.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(linkPts), linkMat));

        const ringGeo = new THREE.RingGeometry(1.78, 1.98, 36);
        ringGeo.rotateX(-Math.PI / 2);
        const ringMat = new THREE.MeshBasicMaterial({
          color: zDef.color,
          side: THREE.DoubleSide,
          transparent: true,
          opacity: 0.85,
        });
        const perimRing = new THREE.Mesh(ringGeo, ringMat);
        perimRing.position.y = 0.04;
        group.add(perimRing);

        const domeMat = new THREE.MeshBasicMaterial({
          color: zDef.color,
          wireframe: true,
          transparent: true,
          opacity: 0.14,
        });
        group.add(new THREE.Mesh(new THREE.SphereGeometry(1.85, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), domeMat));

        const wedgeGeo = new THREE.CircleGeometry(1.78, 16, 0, Math.PI / 4);
        wedgeGeo.rotateX(-Math.PI / 2);
        const wedgeMat = new THREE.MeshBasicMaterial({
          color: zDef.color,
          transparent: true,
          opacity: 0.22,
          side: THREE.DoubleSide,
        });
        const wedge = new THREE.Mesh(wedgeGeo, wedgeMat);
        wedge.position.y = 0.05;
        group.add(wedge);

        const shockGeo = new THREE.RingGeometry(0.35, 0.48, 28);
        shockGeo.rotateX(-Math.PI / 2);
        const shockMat = new THREE.MeshBasicMaterial({
          color: 0xff4d6d,
          transparent: true,
          opacity: 0,
          side: THREE.DoubleSide,
        });
        const shockwave = new THREE.Mesh(shockGeo, shockMat);
        shockwave.position.y = 0.06;
        group.add(shockwave);

        const hitMesh = new THREE.Mesh(
          new THREE.CylinderGeometry(1.9, 1.9, 1.85, 12),
          new THREE.MeshBasicMaterial({ visible: false })
        );
        hitMesh.position.y = 0.92;
        hitMesh.userData = { zoneId: zDef.zone_id };
        group.add(hitMesh);
        clickableMeshes.push(hitMesh);

        const beacon = new THREE.Mesh(
          new THREE.OctahedronGeometry(0.24, 0),
          new THREE.MeshStandardMaterial({
            color: zDef.color,
            emissive: zDef.color,
            emissiveIntensity: 0.85,
          })
        );
        beacon.position.y = 2.2;
        group.add(beacon);

        let arBoxRef = null;
        if (zDef.zone_id === 'Zone A') {
          const box1 = new THREE.Mesh(
            new THREE.BoxGeometry(1.05, 1.15, 0.85),
            new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.7, roughness: 0.3 })
          );
          box1.position.set(-0.35, 0.58, 0);
          group.add(box1);
          const arBox = new THREE.LineSegments(
            new THREE.EdgesGeometry(new THREE.BoxGeometry(1.25, 1.35, 1.05)),
            new THREE.LineBasicMaterial({ color: 0x22d3ee, transparent: true, opacity: 0.85 })
          );
          arBox.position.set(-0.35, 0.68, 0);
          group.add(arBox);
          arBoxRef = arBox;
        } else if (zDef.zone_id === 'Live Webcam') {
          const crossbar = new THREE.Mesh(
            new THREE.BoxGeometry(2.0, 0.2, 0.28),
            new THREE.MeshStandardMaterial({ color: 0x0f766e, metalness: 0.6, roughness: 0.3 })
          );
          crossbar.position.set(0, 1.55, 0);
          group.add(crossbar);
          const cone = new THREE.Mesh(
            new THREE.ConeGeometry(0.9, 1.45, 12, 1, true),
            new THREE.MeshBasicMaterial({ color: 0x34d399, transparent: true, opacity: 0.15, side: THREE.DoubleSide })
          );
          cone.position.set(0, 0.75, 0);
          group.add(cone);
          arBoxRef = cone;
        } else {
          const tower = new THREE.Mesh(
            new THREE.CylinderGeometry(0.28, 0.42, 1.25, 10),
            new THREE.MeshStandardMaterial({ color: 0x312e81, metalness: 0.6, roughness: 0.35 })
          );
          tower.position.set(0, 0.62, 0);
          group.add(tower);
        }

        zoneObjects[zDef.zone_id] = {
          anchor: new THREE.Vector3(zDef.x, 2.7, zDef.z),
          ringMat,
          domeMat,
          wedge,
          wedgeMat,
          shockwave,
          shockMat,
          beacon,
          arBox: arBoxRef,
          baseColor: new THREE.Color(zDef.color),
        };
      });
    };

    const workersRoot = new THREE.Group();
    scene.add(workersRoot);
    const workerMeshes = {};

    const syncWearables = (list) => {
      Object.keys(workerMeshes).forEach((id) => {
        if (!list.find((w) => w.id === id)) {
          workersRoot.remove(workerMeshes[id].group);
          delete workerMeshes[id];
        }
      });
      list.forEach((w, idx) => {
        if (!workerMeshes[w.id]) {
          const g = new THREE.Group();
          const orb = new THREE.Mesh(
            new THREE.SphereGeometry(0.16, 12, 12),
            new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x0ea5e9, emissiveIntensity: 0.9 })
          );
          orb.position.y = 0.45;
          g.add(orb);

          const stem = new THREE.Mesh(
            new THREE.CylinderGeometry(0.02, 0.02, 0.45, 6),
            new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.55 })
          );
          stem.position.y = 0.22;
          g.add(stem);

          workersRoot.add(g);
          workerMeshes[w.id] = { group: g, orb, stem, phase: idx * 2.1 };
        }
      });
    };

    sceneHooksRef.current = { syncZones, syncWearables };
    syncZones(propsRef.current.dynamicZoneList);
    syncWearables(propsRef.current.wearables || []);

    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    let downPos = { x: 0, y: 0 };

    const onPointerDown = (e) => {
      downPos = { x: e.clientX, y: e.clientY };
      cameraGoalRef.current = null;
    };

    const onPointerUp = (e) => {
      const moved = Math.hypot(e.clientX - downPos.x, e.clientY - downPos.y);
      if (moved > 6) return;
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(clickableMeshes, false);
      if (hits.length > 0 && selectCbRef.current) {
        selectCbRef.current(hits[0].object.userData.zoneId);
      }
    };

    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointerup', onPointerUp);

    const resizeObserver = new ResizeObserver(() => {
      if (!container) return;
      width = container.clientWidth || 720;
      height = container.clientHeight || 430;
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      renderer.setSize(width, height);
    });
    resizeObserver.observe(container);

    let inViewport = true;
    const io = new IntersectionObserver(
      (entries) => {
        inViewport = entries[0]?.isIntersecting ?? true;
      },
      { threshold: 0.05 }
    );
    io.observe(container);

    const clock = new THREE.Clock();
    let rafId = 0;
    let lastFrameTime = 0;
    let lastDomSync = 0;
    const pinCache = {};
    const criticalColor = new THREE.Color(0xff4d6d);
    const minorColor = new THREE.Color(0xfbbf24);
    const okWorkerColor = new THREE.Color(0x38bdf8);
    const projVec = new THREE.Vector3();

    const updateDomPin = (el, key, worldVec) => {
      if (!el) return;
      projVec.copy(worldVec).project(camera);
      if (projVec.z > 1) {
        if (pinCache[key]?.visible !== false) {
          el.style.opacity = '0';
          pinCache[key] = { visible: false, x: -999, y: -999 };
        }
        return;
      }
      const px = Math.round(((projVec.x * 0.5 + 0.5) * width) * 10) / 10;
      const py = Math.round(((-projVec.y * 0.5 + 0.5) * height) * 10) / 10;
      const prev = pinCache[key];
      if (!prev || prev.visible === false || Math.abs(prev.x - px) > 0.6 || Math.abs(prev.y - py) > 0.6) {
        el.style.opacity = '1';
        el.style.transform = `translate3d(${px}px, ${py}px, 0) translate(-50%, -50%)`;
        pinCache[key] = { visible: true, x: px, y: py };
      }
    };

    const animate = (now) => {
      rafId = requestAnimationFrame(animate);
      if (document.hidden || !inViewport) return;
      // Smooth 30fps cap keeps GPU/CPU cool and browser super responsive
      if (now - lastFrameTime < 30) return;
      lastFrameTime = now;

      const t = clock.getElapsedTime();
      const { selectedZone: sel, zoneAlerts: zAlerts, wearables: wList, arOverlay: ar, edgeMode: edge, theme: th } = propsRef.current;

      controls.autoRotate = autoRotateRef.current;

      if (cameraGoalRef.current && cameraGoalRef.current.frames > 0) {
        camera.position.lerp(cameraGoalRef.current.pos, 0.11);
        controls.target.lerp(cameraGoalRef.current.target, 0.11);
        cameraGoalRef.current.frames -= 1;
      }

      const isLight = th === 'light';
      deckMat.color.setHex(isLight ? 0xe2e8f0 : 0x0f172a);
      deckMat.opacity = isLight ? 0.8 : 0.9;
      gridDark.visible = !isLight;
      gridLight.visible = isLight;

      coreGroup.position.y = 2.55 + Math.sin(t * 1.8) * 0.14;
      coreOcta.rotation.y = t * (edge ? 1.6 : 0.85);
      coreWire.rotation.y = -t * 0.55;
      ring1.rotation.z = t * 0.7;
      ring2.rotation.y = -t * 0.9;
      coreOcta.material.color.setHex(edge ? 0xfbbf24 : 0x22d3ee);

      const syncDomThisFrame = now - lastDomSync > 48;
      if (syncDomThisFrame) lastDomSync = now;

      Object.entries(zoneObjects).forEach(([zid, z]) => {
        const info = zAlerts[zid] || { critical: 0, minor: 0 };
        const isSelected = sel === zid;
        z.wedge.rotation.y = -t * (info.critical > 0 ? 2.2 : 1.05);
        z.beacon.rotation.y = t * 1.4;
        z.beacon.position.y = 2.2 + Math.sin(t * 2.4 + zid.length) * 0.12;

        const activeColor = info.critical > 0 ? criticalColor : info.minor > 0 ? minorColor : z.baseColor;
        z.ringMat.color.lerp(activeColor, 0.12);
        z.domeMat.color.lerp(activeColor, 0.12);
        z.wedgeMat.color.lerp(activeColor, 0.12);
        z.beacon.material.color.lerp(activeColor, 0.12);
        z.beacon.material.emissive.lerp(activeColor, 0.12);
        z.domeMat.opacity = isSelected ? 0.34 : 0.14;
        z.ringMat.opacity = isSelected ? 1.0 : 0.65;

        if (z.arBox) z.arBox.visible = ar;

        if (info.critical > 0 || isSelected) {
          const cycle = (t * (info.critical > 0 ? 1.2 : 0.65)) % 1;
          const scale = 1 + cycle * 4.0;
          z.shockwave.scale.set(scale, scale, 1);
          z.shockMat.color.copy(info.critical > 0 ? criticalColor : z.baseColor);
          z.shockMat.opacity = (1 - cycle) * (info.critical > 0 ? 0.72 : 0.32);
        } else {
          z.shockMat.opacity = 0;
        }

        if (syncDomThisFrame) {
          updateDomPin(labelRefs.current[zid], `zone:${zid}`, z.anchor);
        }
      });

      const workerWorld = new THREE.Vector3();
      (wList || []).forEach((worker) => {
        const entry = workerMeshes[worker.id];
        if (!entry) return;
        const bx = Number(worker.twin_x ?? 0);
        const bz = Number(worker.twin_z ?? 0);
        const px = bx + Math.cos(t * 0.65 + entry.phase) * 0.45;
        const pz = bz + Math.sin(t * 0.65 + entry.phase) * 0.45;
        entry.group.position.set(px, 0, pz);
        entry.orb.position.y = 0.48 + Math.sin(t * 2.5 + entry.phase) * 0.06;

        const alertState =
          worker.hr_bpm > 110 ? criticalColor : worker.battery < 25 || worker.status === 'standby' ? minorColor : okWorkerColor;
        entry.orb.material.color.lerp(alertState, 0.14);
        entry.orb.material.emissive.lerp(alertState, 0.14);
        entry.stem.material.color.lerp(alertState, 0.14);

        if (syncDomThisFrame) {
          workerWorld.set(px, 0.92, pz);
          updateDomPin(workerLabelRefs.current[worker.id], `worker:${worker.id}`, workerWorld);
        }
      });

      controls.update();
      renderer.render(scene, camera);
    };
    rafId = requestAnimationFrame(animate);

    return () => {
      cancelAnimationFrame(rafId);
      io.disconnect();
      resizeObserver.disconnect();
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      controls.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  return (
    <div className="twin-3d-wrapper">
      <div ref={containerRef} className="twin-3d-canvas" />

      <div className="spatial-pins-layer">
        {dynamicZoneList.map((z) => {
          const stats = zoneAlerts[z.zone_id] || { critical: 0, minor: 0, total: 0 };
          const statusCls = stats.critical > 0 ? 'crit' : stats.minor > 0 ? 'warn' : 'ok';
          return (
            <button
              key={z.zone_id}
              type="button"
              ref={(node) => {
                labelRefs.current[z.zone_id] = node;
              }}
              onClick={() => focusPreset(z.zone_id)}
              className={`spatial-pin ${statusCls} ${selectedZone === z.zone_id ? 'selected' : ''}`}
            >
              <span className="pin-dot" />
              <span>{z.zone_id}</span>
              {stats.total > 0 && <small>{stats.total}</small>}
            </button>
          );
        })}

        {(wearables || []).map((w) => (
          <div
            key={w.id}
            ref={(node) => {
              workerLabelRefs.current[w.id] = node;
            }}
            className={`worker-3d-tag ${w.hr_bpm > 110 ? 'crit' : w.status === 'standby' ? 'warn' : ''}`}
          >
            <span>{w.id}</span>
            <small>{w.hr_bpm}bpm · {w.battery}%</small>
          </div>
        ))}
      </div>

      <div className="twin-hud-overlay">
        <div className="twin-hud-top">
          <div className="twin-hud-badge">
            <span className="pulse-dot" />
            3D SPATIAL TWIN · LIVE TELEMETRY
          </div>

          <div className="twin-camera-tools">
            <button
              type="button"
              className="cam-tool-btn"
              title="Reset Overview Camera"
              onClick={() => focusPreset('Overview')}
            >
              <Compass size={14} /> Reset View
            </button>
            <button
              type="button"
              className={`cam-tool-btn ${autoRotate ? 'active' : ''}`}
              title="Toggle 3D Auto-Orbit"
              onClick={() => setAutoRotate((v) => !v)}
            >
              {autoRotate ? <Pause size={13} /> : <RotateCw size={13} />}
              {autoRotate ? 'Pause Orbit' : 'Auto Orbit'}
            </button>
          </div>
        </div>

        <div className="twin-zone-pills">
          {dynamicZoneList.map((z) => (
            <button
              key={z.zone_id}
              type="button"
              onClick={() => focusPreset(z.zone_id)}
              className={`zone-pill ${selectedZone === z.zone_id ? 'active' : ''}`}
            >
              {z.zone_id}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

export default React.memo(FacilityTwin3D);
