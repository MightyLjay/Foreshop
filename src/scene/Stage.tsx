"use client";
import { Environment, OrbitControls, PerformanceMonitor, useProgress } from "@react-three/drei";
import { Canvas, useFrame, useLoader, useThree } from "@react-three/fiber";
import { Bloom, EffectComposer, N8AO, SMAA, ToneMapping, Vignette } from "@react-three/postprocessing";
import { ToneMappingMode } from "postprocessing";
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { HDRLoader } from "three/examples/jsm/loaders/HDRLoader.js";
import type { OrbitControls as Controls } from "three-stdlib";
import { clock, dusk, tick } from "@/state/clock";
import { Drawn, Fetch, fetchAll, LIGHT, type Needs } from "./Fetch";
import { setIndoorRotation, setIndoorSky } from "./lighting";
import { Sky } from "./Sky";
import type { Insets, View } from "./views";

/** Sun position, colour and strength for a time of day. The street faces south. */
export function daylight(hour: number) {
  const k = (hour - 6) / 13.5; // sunrise 6:00, sunset 19:30
  const up = Math.sin(Math.max(0, Math.min(1, k)) * Math.PI);
  const day = THREE.MathUtils.smoothstep(up, 0.02, 0.42);
  const swing = THREE.MathUtils.lerp(-1.05, 1.05, THREE.MathUtils.clamp(k, 0, 1));
  const elevation = 0.12 + up * 0.72;
  return {
    position: new THREE.Vector3(
      Math.sin(swing) * Math.cos(elevation),
      Math.sin(elevation),
      Math.cos(swing) * Math.cos(elevation),
    ).multiplyScalar(30),
    color: new THREE.Color("#ff9a52").lerp(new THREE.Color("#fff1dc"), THREE.MathUtils.smoothstep(up, 0.1, 0.75)),
    sun: day * 3.7,
    sky: 0.07 + day * 0.5,
    indoor: 0.05 + day * 0.4,
  };
}

const sunAt = (hour: number) => daylight(hour).position;

function Daylight({ span }: { span: number }) {
  const light = useRef<THREE.DirectionalLight>(null);
  const night = useRef<THREE.HemisphereLight>(null);
  const last = useRef(-1);
  const sky = useRef<THREE.Texture | null>(null);
  const scene = useThree((s) => s.scene);
  const target = useMemo(() => new THREE.Object3D(), []);
  const wait = useRef(0);
  useFrame(({ gl }, dt) => {
    // People move slowly, so shadows look the same at 20 redraws a second as at 60.
    gl.shadowMap.autoUpdate = false;
    wait.current += dt;
    if (wait.current > 0.05) {
      wait.current = 0;
      gl.shadowMap.needsUpdate = true;
    }
    // The sun only needs to move a few times per simulated hour.
    const hour = Math.round((clock.time / 3600) * 12) / 12;
    if ((hour === last.current && sky.current === scene.environment) || !light.current) return;
    last.current = hour;
    sky.current = scene.environment;
    const d = daylight(hour);
    light.current.position.copy(d.position);
    light.current.color.copy(d.color);
    light.current.intensity = d.sun;
    if (night.current) night.current.intensity = dusk(hour) * 1.7;
    scene.environmentIntensity = d.sky;
    setIndoorSky(scene.environment, d.indoor);
    setIndoorRotation(scene.environmentRotation);
  });
  return (
    <>
      <primitive object={target} position={[0, 1, -2]} />
      {/* A town is never black after sunset. */}
      <hemisphereLight ref={night} color="#7f97c9" groundColor="#4a3a2c" intensity={0} />
      <directionalLight
        ref={light}
        target={target}
        castShadow
        shadow-mapSize={[2048, 2048]}
        shadow-bias={-0.0004}
        shadow-normalBias={0.05}
        shadow-radius={3}
      >
        <orthographicCamera attach="shadow-camera" args={[-span * 0.75, span * 0.75, 11, -9, 1, 70]} />
      </directionalLight>
    </>
  );
}

/**
 * Light from a photographed sky. What you see overhead is painted in Sky.tsx, so it can follow the clock.
 * The photo contains the real sun, which is thousands of times brighter than the rest
 * and would sparkle on every edge. Our own sun casts the light, so the photo's is capped.
 */
function Skylight() {
  const texture = useLoader(HDRLoader, LIGHT);
  const sky = useMemo(() => {
    const data = texture.image.data as unknown as Uint16Array;
    const cap = THREE.DataUtils.toHalfFloat(1.6);
    for (let i = 0; i < data.length; i++) if (i % 4 !== 3 && (data[i] ?? 0) > cap) data[i] = cap;
    texture.mapping = THREE.EquirectangularReflectionMapping;
    texture.needsUpdate = true;
    return texture;
  }, [texture]);
  // Turned so the photographed sun is behind the viewer, where our own sun is.
  return <Environment map={sky} environmentRotation={[0, -0.94, 0]} />;
}

function Ticker() {
  useFrame(({ gl }) => {
    gl.info.reset();
    tick();
  }, -2);
  return null;
}

const NONE: Insets = { left: 0, right: 0, top: 0, bottom: 0 };
const FOV = 30;

function placeCamera(view: View, size: { width: number; height: number }, inset: Insets) {
  const free = Math.max(160, size.width - inset.left - inset.right);
  const distance = Math.max(view.span / (free / size.height), view.tall ?? 0) / (2 * Math.tan((FOV * Math.PI) / 360));
  const turn = view.turn ?? 0,
    lift = view.lift ?? 0.05;
  const t = new THREE.Vector3(...view.target);
  return {
    target: t,
    position: new THREE.Vector3(Math.sin(turn) * Math.cos(lift), Math.sin(lift), Math.cos(turn) * Math.cos(lift))
      .multiplyScalar(distance)
      .add(t),
  };
}

/** Moves the camera smoothly to a requested view, then hands control back to the visitor. */
function CameraRig({
  view,
  inset,
  still,
  drive,
  onTake,
}: {
  view: View;
  inset: Insets;
  still: boolean;
  drive: boolean;
  onTake?: () => void;
}) {
  const controls = useRef<Controls>(null);
  const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera;
  const size = useThree((s) => s.size);
  const move = useRef<{
    from: THREE.Vector3;
    fromTarget: THREE.Vector3;
    to: ReturnType<typeof placeCamera>;
    start: number;
    seconds: number;
  } | null>(null);
  const offset = useRef<{ x: number; y: number } | null>(null);
  const first = useRef(true);
  /** The view the visitor turned or zoomed away from. Until another is asked for, the camera stays where they put it. */
  const left = useRef<View | null>(null);

  useEffect(() => {
    const c = controls.current;
    if (!c || left.current === view) return;
    left.current = null;
    const to = placeCamera(view, size, inset);
    const seconds = still || first.current ? 0 : (view.seconds ?? 1.6);
    if (seconds === 0) {
      camera.position.copy(to.position);
      c.target.copy(to.target);
      c.update();
      move.current = null;
    } else
      move.current = {
        from: camera.position.clone(),
        fromTarget: c.target.clone(),
        to,
        start: performance.now(),
        seconds,
      };
    first.current = false;
  }, [view, size, inset, still, camera]);

  useFrame((_, dt) => {
    // Slide the picture so the shops sit in the middle of the free space, not behind a panel.
    const want = { x: (inset.right - inset.left) / 2, y: (inset.bottom - inset.top) / 2 };
    const o = (offset.current ??= { ...want });
    const k = still ? 1 : Math.min(1, dt * 5);
    o.x += (want.x - o.x) * k;
    o.y += (want.y - o.y) * k;
    camera.setViewOffset(size.width, size.height, o.x, o.y, size.width, size.height);

    const m = move.current,
      c = controls.current;
    if (!m || !c) return;
    const p = Math.min(1, (performance.now() - m.start) / 1000 / m.seconds);
    const e = p < 0.5 ? 4 * p ** 3 : 1 - (-2 * p + 2) ** 3 / 2;
    camera.position.lerpVectors(m.from, m.to.position, e);
    c.target.lerpVectors(m.fromTarget, m.to.target, e);
    c.update();
    if (p >= 1) move.current = null;
  }, -1);

  return (
    <OrbitControls
      ref={controls}
      enabled={drive}
      enablePan={false}
      enableDamping
      dampingFactor={0.08}
      minDistance={2.2}
      maxDistance={110}
      minPolarAngle={Math.PI * 0.3}
      maxPolarAngle={Math.PI * 0.505}
      minAzimuthAngle={-0.95}
      maxAzimuthAngle={0.95}
      zoomSpeed={0.6}
      rotateSpeed={0.5}
      onStart={() => {
        move.current = null;
        left.current = view;
        onTake?.();
      }}
    />
  );
}

const NOTHING: Needs = { surfaces: [], models: [] };

export function Stage({
  children,
  view,
  span,
  needs = NOTHING,
  onReady,
  onTake,
  inset = NONE,
  still = false,
  drive = true,
  free = false,
  paused = false,
  onProgress,
  onSlow,
  onLost,
}: {
  children: React.ReactNode;
  view: View;
  span: number;
  inset?: Insets;
  /** Files to download before anything is built. */
  needs?: Needs;
  /** Called once, when the first complete picture is on screen. */
  onReady?: () => void;
  /** Called when the visitor turns or zooms the view. */
  onTake?: () => void;
  /** Jump between views instead of flying, for people who prefer less motion. */
  still?: boolean;
  /** Whether the visitor can turn and zoom. */
  drive?: boolean;
  /** Leaves the camera alone, for taking pictures from fixed positions. */
  free?: boolean;
  /** Stops drawing while something else is on screen. */
  paused?: boolean;
  /** Called with the share of the downloads that have arrived, in percent. */
  onProgress?: (percent: number) => void;
  /** Called when the graphics chip cannot keep up, even with the fewest pixels. */
  onSlow?: () => void;
  /** Called when the browser took the graphics chip away and did not give it back. */
  onLost?: () => void;
}) {
  // Detail never changes. Only the pixel density does, so a slower graphics chip stays smooth.
  const [sharpness, setSharpness] = useState(() =>
    typeof window === "undefined" ? 1 : Math.min(2, window.devicePixelRatio),
  );
  const [fetched, setFetched] = useState(false);
  const done = useCallback(() => setFetched(true), []);
  useEffect(() => {
    fetchAll(needs);
  }, [needs]);
  useEffect(() => {
    if (!onProgress) return;
    // Files arrive in bursts. A few reports a second are enough to move a bar.
    const id = setInterval(() => onProgress(Math.round(useProgress.getState().progress)), 250);
    return () => clearInterval(id);
  }, [onProgress]);
  return (
    <Canvas
      frameloop={paused ? "never" : "always"}
      shadows="percentage"
      dpr={sharpness}
      camera={{ fov: FOV, near: 0.3, far: 900, position: [0, 5, 40] }}
      onCreated={({ gl }) => {
        gl.info.autoReset = false;
        const el = gl.domElement;
        let back = false;
        el.addEventListener("webglcontextrestored", () => {
          back = true;
        });
        el.addEventListener("webglcontextlost", () => {
          back = false;
          setTimeout(() => {
            if (!back && el.isConnected) onLost?.();
          }, 4000);
        });
      }}
      gl={{ antialias: false, powerPreference: "high-performance", toneMapping: THREE.NoToneMapping }}
      aria-label="3D view of the shop street"
      role="img"
    >
      <PerformanceMonitor
        bounds={() => [32, 56]}
        flipflops={4}
        factor={1}
        onChange={({ factor, fps }) => {
          setSharpness(Math.round((0.75 + factor * (Math.min(2, window.devicePixelRatio) - 0.75)) * 8) / 8);
          if (factor === 0 && fps < 18) onSlow?.();
        }}
      />
      {!fetched && (
        <Suspense fallback={null}>
          <Fetch needs={needs} onDone={done} />
        </Suspense>
      )}
      {fetched && (
        <Suspense fallback={null}>
          <Skylight />
          <Sky still={still} sun={sunAt} />
          <Daylight span={span} />
          {children}
          <Ticker />
          <EffectComposer multisampling={0}>
            <N8AO aoRadius={0.7} distanceFalloff={0.6} intensity={2.4} halfRes quality="medium" />
            <Bloom mipmapBlur luminanceThreshold={1.1} intensity={0.35} radius={0.6} />
            <ToneMapping mode={ToneMappingMode.ACES_FILMIC} />
            <Vignette offset={0.28} darkness={0.42} />
            <SMAA />
          </EffectComposer>
          <Drawn call={onReady} />
        </Suspense>
      )}
      {!free && <CameraRig onTake={onTake} view={view} inset={inset} still={still} drive={drive} />}
    </Canvas>
  );
}
