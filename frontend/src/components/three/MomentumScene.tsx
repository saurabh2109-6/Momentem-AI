'use client';

import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';

export interface MomentumSceneProps {
  variant?: 'hero' | 'auth' | 'step';
  /** Active storytelling step (0-3) when variant="step" */
  stepIndex?: number;
  className?: string;
}

/**
 * Generates an offscreen studio softbox environment texture via PMREMGenerator
 * so metallic 3D surfaces show crisp reflections without downloading external HDR assets.
 */
function buildStudioEnvironment(renderer: THREE.WebGLRenderer): THREE.Texture {
  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color('#070916');

  const panelGeo = new THREE.PlaneGeometry(1, 1);

  const addSoftbox = (
    color: string,
    intensity: number,
    pos: [number, number, number],
    scale: [number, number],
  ) => {
    const mat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(color).multiplyScalar(intensity),
      side: THREE.DoubleSide,
    });
    const mesh = new THREE.Mesh(panelGeo, mat);
    mesh.position.set(pos[0], pos[1], pos[2]);
    mesh.scale.set(scale[0], scale[1], 1);
    mesh.lookAt(0, 0, 0);
    envScene.add(mesh);
  };

  // Architectural studio reflection panels matching the Momentum palette
  addSoftbox('#F8FAFC', 2.4, [0, 8, 5], [14, 4]);
  addSoftbox('#36D9FF', 2.8, [9, 3, 6], [6, 9]);
  addSoftbox('#9146FF', 2.6, [-9, 2, 5], [7, 10]);
  addSoftbox('#397BFF', 2.2, [0, -7, 4], [12, 5]);
  addSoftbox('#21123F', 1.4, [0, 0, -9], [16, 12]);

  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();
  const target = pmrem.fromScene(envScene, 0.04);

  panelGeo.dispose();
  envScene.traverse((obj) => {
    if (obj instanceof THREE.Mesh && obj.material instanceof THREE.Material) {
      obj.material.dispose();
    }
  });
  pmrem.dispose();

  return target.texture;
}

/**
 * Builds the extruded sculptural Momentum "M" silhouette matching MomentumLogo.tsx & icon.svg.
 */
function createMomentumMGeometry(): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  // Centered around (0,0), total width ~4.0, height ~3.1
  shape.moveTo(-1.95, -1.5);
  shape.lineTo(-1.25, 1.5);
  shape.lineTo(-0.48, 1.5);
  shape.lineTo(0.0, 0.18);
  shape.lineTo(0.48, 1.5);
  shape.lineTo(1.25, 1.5);
  shape.lineTo(1.95, -1.5);
  shape.lineTo(1.18, -1.5);
  shape.lineTo(0.76, 0.36);
  shape.lineTo(0.24, -0.95);
  shape.lineTo(-0.24, -0.95);
  shape.lineTo(-0.76, 0.36);
  shape.lineTo(-1.18, -1.5);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.62,
    bevelEnabled: true,
    bevelSegments: 5,
    steps: 1,
    bevelSize: 0.09,
    bevelThickness: 0.11,
  });
  geo.center();
  return geo;
}

/**
 * Crisp CSS 3D fallback for devices without WebGL or with reduced motion preference.
 */
function Css3DMomentumFallback({ className = '' }: { className?: string }) {
  return (
    <div
      className={`relative flex items-center justify-center perspective-1200 select-none ${className}`}
      aria-hidden="true"
    >
      <div className="relative w-56 h-56 sm:w-72 sm:h-72 flex items-center justify-center preserve-3d">
        <div className="absolute inset-4 rounded-full border border-[#36D9FF]/30 animate-orbit-slow" />
        <div
          className="absolute inset-0 rounded-full border border-[#9146FF]/25"
          style={{ transform: 'rotateX(72deg) rotateY(22deg)' }}
        />
        <div className="relative animate-float drop-shadow-[0_24px_48px_rgba(57,123,255,0.35)]">
          <svg width="160" height="160" viewBox="0 0 64 64" fill="none">
            <defs>
              <linearGradient id="fb-ml" x1="10" y1="54" x2="26" y2="10" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="#21123F" />
                <stop offset="48%" stopColor="#9146FF" />
                <stop offset="100%" stopColor="#C4B5FD" />
              </linearGradient>
              <linearGradient id="fb-mc" x1="18" y1="12" x2="46" y2="42" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="#36D9FF" />
                <stop offset="55%" stopColor="#397BFF" />
                <stop offset="100%" stopColor="#9146FF" />
              </linearGradient>
              <linearGradient id="fb-mr" x1="38" y1="54" x2="54" y2="10" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="#1B3A8A" />
                <stop offset="55%" stopColor="#397BFF" />
                <stop offset="100%" stopColor="#36D9FF" />
              </linearGradient>
            </defs>
            <path d="M10 50L18 14H28L20 50H10Z" fill="url(#fb-ml)" />
            <path d="M18 14H28L34.5 34L44 14H53L36 45H29L18 14Z" fill="url(#fb-mc)" />
            <path d="M44 50L47.5 28L53 14L56 50H44Z" fill="url(#fb-mr)" />
          </svg>
        </div>
      </div>
    </div>
  );
}

/**
 * Real-time Three.js WebGL sculptural centerpiece for Momentum.
 * Features extruded metallic M, studio PMREM reflections, gyroscopic orbital rings,
 * floating knowledge polyhedra, mouse parallax, scroll-linked rotation, and clean WebGL fallback.
 */
export function MomentumScene({
  variant = 'hero',
  stepIndex = 0,
  className = '',
}: MomentumSceneProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const stepRef = useRef(stepIndex);
  const [fallback, setFallback] = useState(false);

  useEffect(() => {
    stepRef.current = stepIndex;
  }, [stepIndex]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (reducedMotion) {
      setFallback(true);
      return;
    }

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: true,
        powerPreference: 'high-performance',
      });
    } catch {
      setFallback(true);
      return;
    }

    const width = container.clientWidth || 480;
    const height = container.clientHeight || 480;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    renderer.shadowMap.enabled = variant === 'hero';
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const envTex = buildStudioEnvironment(renderer);
    scene.environment = envTex;

    const camera = new THREE.PerspectiveCamera(36, width / height, 0.1, 100);
    camera.position.set(0, 0.15, variant === 'hero' ? 8.2 : variant === 'step' ? 7.6 : 7.8);

    // Architectural studio lighting rig
    const ambient = new THREE.AmbientLight('#1A1D3D', 0.55);
    scene.add(ambient);

    const keyLight = new THREE.DirectionalLight('#F8FAFC', 2.2);
    keyLight.position.set(5, 6, 7);
    if (variant === 'hero') {
      keyLight.castShadow = true;
      keyLight.shadow.mapSize.set(1024, 1024);
      keyLight.shadow.radius = 4;
    }
    scene.add(keyLight);

    const cyanRim = new THREE.PointLight('#36D9FF', 28, 22, 1.5);
    cyanRim.position.set(5.2, 2.6, 3.2);
    scene.add(cyanRim);

    const purpleRim = new THREE.PointLight('#9146FF', 26, 22, 1.5);
    purpleRim.position.set(-5.0, -1.8, 3.4);
    scene.add(purpleRim);

    const blueFill = new THREE.PointLight('#397BFF', 16, 20, 1.6);
    blueFill.position.set(0, -4.5, 4.2);
    scene.add(blueFill);

    // Master sculptural rig
    const rig = new THREE.Group();
    scene.add(rig);

    // Metallic brushed-titanium/obsidian extruded Momentum M
    const mGeo = createMomentumMGeometry();
    const mMat = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color('#C7D2FE'),
      metalness: 0.92,
      roughness: 0.19,
      clearcoat: 1.0,
      clearcoatRoughness: 0.14,
      reflectivity: 1.0,
      envMapIntensity: 1.45,
    });
    const mMesh = new THREE.Mesh(mGeo, mMat);
    mMesh.castShadow = true;
    mMesh.receiveShadow = true;
    rig.add(mMesh);

    // Razor wireframe edge shimmer wrapping the extruded M
    const edgeGeo = new THREE.EdgesGeometry(mGeo, 24);
    const edgeMat = new THREE.LineBasicMaterial({
      color: '#36D9FF',
      transparent: true,
      opacity: 0.28,
    });
    const mEdges = new THREE.LineSegments(edgeGeo, edgeMat);
    mEdges.scale.setScalar(1.003);
    rig.add(mEdges);

    // Subtle glass-chevron energy core hovering inside the apex of M
    const coreGeo = new THREE.OctahedronGeometry(0.32, 0);
    const coreMat = new THREE.MeshPhysicalMaterial({
      color: '#36D9FF',
      emissive: '#397BFF',
      emissiveIntensity: 0.9,
      metalness: 0.1,
      roughness: 0.08,
      transmission: 0.6,
      thickness: 0.5,
      transparent: true,
      opacity: 0.9,
    });
    const coreMesh = new THREE.Mesh(coreGeo, coreMat);
    coreMesh.position.set(0, 0.92, 0.42);
    rig.add(coreMesh);

    // Precision gyroscopic orbital rings
    const ringGroup = new THREE.Group();
    rig.add(ringGroup);

    const ringSpecs =
      variant === 'auth'
        ? [{ radius: 2.95, tube: 0.022, color: '#36D9FF', opacity: 0.5, rx: 1.15, ry: 0.35 }]
        : [
            { radius: 2.75, tube: 0.022, color: '#36D9FF', opacity: 0.62, rx: 1.2, ry: 0.32 },
            { radius: 3.18, tube: 0.016, color: '#9146FF', opacity: 0.46, rx: 1.0, ry: -0.68 },
            { radius: 3.55, tube: 0.012, color: '#397BFF', opacity: 0.32, rx: 1.48, ry: 0.92 },
          ];

    const ringMeshes: THREE.Mesh[] = [];
    const ringGeos: THREE.TorusGeometry[] = [];
    const ringMats: THREE.MeshStandardMaterial[] = [];

    ringSpecs.forEach((spec) => {
      const geo = new THREE.TorusGeometry(spec.radius, spec.tube, 18, 128);
      const mat = new THREE.MeshStandardMaterial({
        color: spec.color,
        emissive: spec.color,
        emissiveIntensity: 0.55,
        metalness: 0.85,
        roughness: 0.2,
        transparent: true,
        opacity: spec.opacity,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.rotation.x = spec.rx;
      mesh.rotation.y = spec.ry;
      ringGroup.add(mesh);
      ringMeshes.push(mesh);
      ringGeos.push(geo);
      ringMats.push(mat);
    });

    // Subtle floating geometric study nodes orbiting the rings (intentionally sparse & architectural)
    const nodeGeo = new THREE.OctahedronGeometry(0.11, 0);
    const nodeMatCyan = new THREE.MeshStandardMaterial({
      color: '#36D9FF',
      emissive: '#36D9FF',
      emissiveIntensity: 0.65,
      metalness: 0.8,
      roughness: 0.18,
    });
    const nodeMatPurple = new THREE.MeshStandardMaterial({
      color: '#9146FF',
      emissive: '#9146FF',
      emissiveIntensity: 0.55,
      metalness: 0.8,
      roughness: 0.2,
    });

    const nodeCount = variant === 'auth' ? 4 : 7;
    const nodes: Array<{
      mesh: THREE.Mesh;
      radius: number;
      speed: number;
      phase: number;
      yAmp: number;
      tilt: number;
    }> = [];

    for (let i = 0; i < nodeCount; i++) {
      const mesh = new THREE.Mesh(nodeGeo, i % 2 === 0 ? nodeMatCyan : nodeMatPurple);
      const radius = 2.75 + (i % 3) * 0.42;
      const scale = 0.72 + ((i * 37) % 10) * 0.08;
      mesh.scale.setScalar(scale);
      scene.add(mesh);
      nodes.push({
        mesh,
        radius,
        speed: 0.22 + (i % 3) * 0.09,
        phase: (Math.PI * 2 * i) / nodeCount,
        yAmp: 0.85 + (i % 3) * 0.3,
        tilt: (i % 2 === 0 ? 1 : -1) * 0.35,
      });
    }

    // Soft architectural ground reflection disc for hero grounding
    let floorMesh: THREE.Mesh | null = null;
    if (variant === 'hero') {
      const floorGeo = new THREE.CircleGeometry(3.8, 64);
      const floorMat = new THREE.MeshBasicMaterial({
        color: '#21123F',
        transparent: true,
        opacity: 0.22,
      });
      floorMesh = new THREE.Mesh(floorGeo, floorMat);
      floorMesh.rotation.x = -Math.PI / 2;
      floorMesh.position.y = -2.65;
      scene.add(floorMesh);
    }

    // Pointer + Scroll tracking
    const targetPointer = { x: 0, y: 0 };
    const currentPointer = { x: 0, y: 0 };
    let scrollRatio = 0;

    const onPointerMove = (e: PointerEvent) => {
      targetPointer.x = (e.clientX / window.innerWidth) * 2 - 1;
      targetPointer.y = (e.clientY / window.innerHeight) * 2 - 1;
    };

    const onScroll = () => {
      scrollRatio = Math.min(1.5, window.scrollY / Math.max(window.innerHeight, 1));
    };

    window.addEventListener('pointermove', onPointerMove, { passive: true });
    if (variant === 'hero') {
      window.addEventListener('scroll', onScroll, { passive: true });
    }

    const resizeObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const w = entry.contentRect.width;
        const h = entry.contentRect.height;
        if (w <= 0 || h <= 0) continue;
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h);
      }
    });
    resizeObserver.observe(container);

    const STEP_PALETTES = [
      { cyan: '#36D9FF', purple: '#9146FF', rx: 0.08, ry: -0.25 },
      { cyan: '#397BFF', purple: '#36D9FF', rx: -0.14, ry: 0.42 },
      { cyan: '#9146FF', purple: '#36D9FF', rx: 0.2, ry: 1.05 },
      { cyan: '#36D9FF', purple: '#397BFF', rx: -0.06, ry: Math.PI * 0.65 },
    ];

    const tmpColor = new THREE.Color();
    const clock = new THREE.Clock();
    let rafId = 0;

    const animate = () => {
      rafId = requestAnimationFrame(animate);
      const t = clock.getElapsedTime();

      currentPointer.x += (targetPointer.x - currentPointer.x) * 0.045;
      currentPointer.y += (targetPointer.y - currentPointer.y) * 0.045;

      if (variant === 'step') {
        const st = STEP_PALETTES[stepRef.current % STEP_PALETTES.length];
        const targetRy = st.ry + Math.sin(t * 0.5) * 0.18 + currentPointer.x * 0.25;
        const targetRx = st.rx + Math.cos(t * 0.45) * 0.08 + currentPointer.y * 0.15;
        rig.rotation.y += (targetRy - rig.rotation.y) * 0.06;
        rig.rotation.x += (targetRx - rig.rotation.x) * 0.06;
        rig.position.y = Math.sin(t * 0.9) * 0.12;
        cyanRim.color.lerp(tmpColor.set(st.cyan), 0.05);
        purpleRim.color.lerp(tmpColor.set(st.purple), 0.05);
        ringMeshes.forEach((rm, idx) => {
          rm.rotation.z = t * (0.28 + idx * 0.12) * (idx % 2 === 0 ? 1 : -1);
          const m = ringMats[idx];
          m.opacity += ((idx === stepRef.current % ringMats.length ? 0.85 : 0.25) - m.opacity) * 0.06;
        });
      } else {
        const scrollSpin = variant === 'hero' ? scrollRatio * 1.15 : 0;
        const targetRy = Math.sin(t * 0.34) * 0.42 + currentPointer.x * 0.38 + scrollSpin;
        const targetRx = Math.cos(t * 0.28) * 0.1 + currentPointer.y * 0.22;
        rig.rotation.y += (targetRy - rig.rotation.y) * 0.055;
        rig.rotation.x += (targetRx - rig.rotation.x) * 0.055;
        rig.position.y = Math.sin(t * 0.8) * 0.14 - (variant === 'hero' ? scrollRatio * 0.25 : 0);

        if (variant === 'hero') {
          camera.position.z = 8.2 + Math.min(1.6, scrollRatio * 1.1);
        }

        ringMeshes.forEach((rm, idx) => {
          rm.rotation.z = t * (0.18 + idx * 0.09) * (idx % 2 === 0 ? 1 : -1);
        });
      }

      coreMesh.rotation.y = t * 0.95;
      coreMesh.rotation.x = t * 0.55;
      coreMesh.position.y = 0.92 + Math.sin(t * 1.6) * 0.06;

      nodes.forEach((n) => {
        const ang = t * n.speed + n.phase;
        n.mesh.position.set(
          Math.cos(ang) * n.radius,
          Math.sin(ang * 1.3 + n.phase) * n.yAmp,
          Math.sin(ang) * n.radius * 0.6 + Math.cos(ang) * n.tilt,
        );
        n.mesh.rotation.x = t * 0.6 + n.phase;
        n.mesh.rotation.y = t * 0.8;
      });

      renderer.render(scene, camera);
    };

    animate();

    return () => {
      cancelAnimationFrame(rafId);
      resizeObserver.disconnect();
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('scroll', onScroll);

      mGeo.dispose();
      mMat.dispose();
      edgeGeo.dispose();
      edgeMat.dispose();
      coreGeo.dispose();
      coreMat.dispose();
      ringGeos.forEach((g) => g.dispose());
      ringMats.forEach((m) => m.dispose());
      nodeGeo.dispose();
      nodeMatCyan.dispose();
      nodeMatPurple.dispose();
      if (floorMesh) {
        floorMesh.geometry.dispose();
        (floorMesh.material as THREE.Material).dispose();
      }
      envTex.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [variant]);

  if (fallback) {
    return <Css3DMomentumFallback className={className} />;
  }

  return (
    <div
      ref={containerRef}
      className={`relative w-full h-full min-h-[280px] ${className}`}
      aria-label="Interactive 3D Momentum metallic emblem"
    />
  );
}
