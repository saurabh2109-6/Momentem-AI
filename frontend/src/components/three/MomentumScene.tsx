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
  envScene.background = new THREE.Color('#0F141E');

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
  addSoftbox('#E2E8F0', 2.4, [0, 8, 5], [14, 4]);
  addSoftbox('#7C9BFF', 2.8, [9, 3, 6], [6, 9]);
  addSoftbox('#A8D8E8', 2.2, [-9, 2, 5], [7, 10]);
  addSoftbox('#93AEFF', 2.0, [0, -7, 4], [12, 5]);
  addSoftbox('#171E2E', 1.4, [0, 0, -9], [16, 12]);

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
        <div className="absolute inset-4 rounded-full border border-[#7C9BFF]/30 animate-orbit-slow" />
        <div
          className="absolute inset-0 rounded-full border border-[#A8D8E8]/26"
          style={{ transform: 'rotateX(72deg) rotateY(22deg)' }}
        />
        <div className="relative animate-float drop-shadow-[0_24px_48px_rgba(124,155,255,0.28)]">
          <svg width="160" height="160" viewBox="0 0 64 64" fill="none">
            <defs>
              <linearGradient id="fb-ml" x1="10" y1="54" x2="26" y2="10" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="#171E2E" />
                <stop offset="48%" stopColor="#5371D4" />
                <stop offset="100%" stopColor="#7C9BFF" />
              </linearGradient>
              <linearGradient id="fb-mc" x1="18" y1="12" x2="46" y2="42" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="#E2E8F0" />
                <stop offset="55%" stopColor="#7C9BFF" />
                <stop offset="100%" stopColor="#4F6AC7" />
              </linearGradient>
              <linearGradient id="fb-mr" x1="38" y1="54" x2="54" y2="10" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="#202A3D" />
                <stop offset="55%" stopColor="#6BA8E5" />
                <stop offset="100%" stopColor="#A8D8E8" />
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
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
    renderer.setSize(width, height);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    renderer.shadowMap.enabled = false;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const envTex = buildStudioEnvironment(renderer);
    scene.environment = envTex;

    const camera = new THREE.PerspectiveCamera(36, width / height, 0.1, 100);
    const computeBaseZ = (w: number, h: number) => {
      const aspect = w / Math.max(1, h);
      const base = variant === 'hero' ? 11.2 : variant === 'step' ? 10.8 : 8.6;
      return aspect < 1.05 ? base * (1.05 / Math.max(0.82, aspect)) : base;
    };
    let restCameraZ = computeBaseZ(width, height);
    camera.position.set(0, 0.1, restCameraZ);

    // Architectural studio lighting rig
    const ambient = new THREE.AmbientLight('#202A3D', 0.6);
    scene.add(ambient);

    const keyLight = new THREE.DirectionalLight('#E2E8F0', 2.2);
    keyLight.position.set(5, 6, 7);
    scene.add(keyLight);

    const blueRim = new THREE.PointLight('#7C9BFF', 28, 22, 1.5);
    blueRim.position.set(5.2, 2.6, 3.2);
    scene.add(blueRim);

    const arcticRim = new THREE.PointLight('#A8D8E8', 22, 22, 1.5);
    arcticRim.position.set(-5.0, -1.8, 3.4);
    scene.add(arcticRim);

    const blueFill = new THREE.PointLight('#93AEFF', 16, 20, 1.6);
    blueFill.position.set(0, -4.5, 4.2);
    scene.add(blueFill);

    // Master sculptural rig
    const rig = new THREE.Group();
    scene.add(rig);

    // Metallic brushed-titanium/obsidian extruded Momentum M
    const mGeo = createMomentumMGeometry();
    const mMat = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color('#D3DCEF'),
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
      color: '#7C9BFF',
      transparent: true,
      opacity: 0.28,
    });
    const mEdges = new THREE.LineSegments(edgeGeo, edgeMat);
    mEdges.scale.setScalar(1.003);
    rig.add(mEdges);

    // Subtle glass-chevron energy core hovering inside the apex of M (no extra transmission render pass)
    const coreGeo = new THREE.OctahedronGeometry(0.32, 0);
    const coreMat = new THREE.MeshPhysicalMaterial({
      color: '#A8D8E8',
      emissive: '#7C9BFF',
      emissiveIntensity: 0.65,
      metalness: 0.35,
      roughness: 0.12,
      clearcoat: 1.0,
      clearcoatRoughness: 0.08,
      transparent: true,
      opacity: 0.88,
    });
    const coreMesh = new THREE.Mesh(coreGeo, coreMat);
    coreMesh.position.set(0, 0.92, 0.42);
    rig.add(coreMesh);

    // Precision gyroscopic orbital rings
    const ringGroup = new THREE.Group();
    rig.add(ringGroup);

    const ringSpecs =
      variant === 'auth'
        ? [{ radius: 2.85, tube: 0.022, color: '#7C9BFF', opacity: 0.5, rx: 1.15, ry: 0.35 }]
        : [
            { radius: 2.45, tube: 0.022, color: '#7C9BFF', opacity: 0.6, rx: 1.2, ry: 0.32 },
            { radius: 2.82, tube: 0.016, color: '#A8D8E8', opacity: 0.44, rx: 1.0, ry: -0.68 },
            { radius: 3.16, tube: 0.012, color: '#E6CFA8', opacity: 0.28, rx: 1.48, ry: 0.92 },
          ];

    const ringMeshes: THREE.Mesh[] = [];
    const ringGeos: THREE.TorusGeometry[] = [];
    const ringMats: THREE.MeshStandardMaterial[] = [];

    ringSpecs.forEach((spec) => {
      const geo = new THREE.TorusGeometry(spec.radius, spec.tube, 14, 72);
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
    const nodeMatBlue = new THREE.MeshStandardMaterial({
      color: '#7C9BFF',
      emissive: '#7C9BFF',
      emissiveIntensity: 0.55,
      metalness: 0.8,
      roughness: 0.18,
    });
    const nodeMatArctic = new THREE.MeshStandardMaterial({
      color: '#A8D8E8',
      emissive: '#A8D8E8',
      emissiveIntensity: 0.45,
      metalness: 0.8,
      roughness: 0.2,
    });

    const nodeCount = variant === 'auth' ? 4 : 6;
    const nodes: Array<{
      mesh: THREE.Mesh;
      radius: number;
      speed: number;
      phase: number;
      yAmp: number;
      tilt: number;
    }> = [];

    for (let i = 0; i < nodeCount; i++) {
      const mesh = new THREE.Mesh(nodeGeo, i % 2 === 0 ? nodeMatBlue : nodeMatArctic);
      const radius = 2.4 + (i % 3) * 0.34;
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

    // Seamless floating void — no clipped floor plane edge
    const floorMesh: THREE.Mesh | null = null;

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
        restCameraZ = computeBaseZ(w, h);
        camera.position.z = restCameraZ;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h);
      }
    });
    resizeObserver.observe(container);

    const STEP_PALETTES = [
      { primary: '#7C9BFF', secondary: '#A8D8E8', rx: 0.08, ry: -0.25 },
      { primary: '#A8D8E8', secondary: '#7C9BFF', rx: -0.14, ry: 0.42 },
      { primary: '#6EE7B7', secondary: '#7C9BFF', rx: 0.2, ry: 1.05 },
      { primary: '#E6CFA8', secondary: '#7C9BFF', rx: -0.06, ry: Math.PI * 0.65 },
    ];

    const tmpColor = new THREE.Color();
    const clock = new THREE.Clock();
    let rafId = 0;
    let isVisible = true;
    let isDisposed = false;

    const animate = () => {
      if (isDisposed || !isVisible || document.hidden) {
        rafId = 0;
        return;
      }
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
        blueRim.color.lerp(tmpColor.set(st.primary), 0.05);
        arcticRim.color.lerp(tmpColor.set(st.secondary), 0.05);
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
          camera.position.z = restCameraZ + Math.min(1.4, scrollRatio * 0.9);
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

    const scheduleNext = () => {
      if (!isDisposed && isVisible && !document.hidden && rafId === 0) {
        rafId = requestAnimationFrame(animate);
      }
    };

    const intersectionObserver = new IntersectionObserver(
      (entries) => {
        isVisible = entries.some((entry) => entry.isIntersecting);
        scheduleNext();
      },
      { threshold: 0.01 },
    );
    intersectionObserver.observe(container);

    const onVisibilityChange = () => {
      scheduleNext();
    };
    document.addEventListener('visibilitychange', onVisibilityChange);

    animate();

    return () => {
      isDisposed = true;
      cancelAnimationFrame(rafId);
      intersectionObserver.disconnect();
      document.removeEventListener('visibilitychange', onVisibilityChange);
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
      nodeMatBlue.dispose();
      nodeMatArctic.dispose();
      if (floorMesh) {
        (floorMesh as THREE.Mesh).geometry.dispose();
        ((floorMesh as THREE.Mesh).material as THREE.Material).dispose();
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
