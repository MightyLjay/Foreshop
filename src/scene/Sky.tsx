"use client";
import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { rng } from "@/engine/random";
import { clock } from "@/state/clock";
import { useRelease } from "./materials";

interface Look {
  at: number;
  zenith: string;
  horizon: string;
  cloud: string;
  shade: string;
  glow: string;
  light: number;
  cover: number;
}
/** Colours of the sky through the day. Between two rows they blend. */
const LOOKS: Look[] = [
  {
    at: 4.8,
    zenith: "#0b1324",
    horizon: "#25324b",
    cloud: "#2b3750",
    shade: "#151e31",
    glow: "#35405c",
    light: 0.5,
    cover: 0.55,
  },
  {
    at: 6.4,
    zenith: "#3f66a0",
    horizon: "#e8bd9a",
    cloud: "#ffdcc0",
    shade: "#8b8ba6",
    glow: "#ffb070",
    light: 0.9,
    cover: 0.55,
  },
  {
    at: 8.2,
    zenith: "#3f7fc4",
    horizon: "#cfe0e8",
    cloud: "#fffaf0",
    shade: "#a9bacb",
    glow: "#f6ecd6",
    light: 1.1,
    cover: 0.53,
  },
  {
    at: 12.5,
    zenith: "#2f76c2",
    horizon: "#c4dbe8",
    cloud: "#ffffff",
    shade: "#a6bace",
    glow: "#e9f0f0",
    light: 1.18,
    cover: 0.52,
  },
  {
    at: 16,
    zenith: "#3a78bb",
    horizon: "#d8dfd8",
    cloud: "#fff8ea",
    shade: "#a3b3c5",
    glow: "#fbe6c2",
    light: 1.1,
    cover: 0.53,
  },
  {
    at: 17.9,
    zenith: "#3d649f",
    horizon: "#f2c79c",
    cloud: "#ffdcb4",
    shade: "#8487a6",
    glow: "#ffab68",
    light: 0.95,
    cover: 0.55,
  },
  {
    at: 19.3,
    zenith: "#22345f",
    horizon: "#b98a8c",
    cloud: "#d99c94",
    shade: "#434a70",
    glow: "#f08a58",
    light: 0.65,
    cover: 0.56,
  },
  {
    at: 20.6,
    zenith: "#0c1630",
    horizon: "#2c3c5e",
    cloud: "#34425f",
    shade: "#17213a",
    glow: "#3d4d74",
    light: 0.5,
    cover: 0.55,
  },
];
const KEYS = ["zenith", "horizon", "cloud", "shade", "glow"] as const;
const table = LOOKS.map((l) => ({
  ...l,
  zenith: new THREE.Color(l.zenith),
  horizon: new THREE.Color(l.horizon),
  cloud: new THREE.Color(l.cloud),
  shade: new THREE.Color(l.shade),
  glow: new THREE.Color(l.glow),
}));

/** Sky colours at an hour of the day. */
export function skyAt(hour: number) {
  const h = THREE.MathUtils.clamp(hour, LOOKS[0]!.at, LOOKS.at(-1)!.at);
  const i = Math.max(
      1,
      table.findIndex((l) => l.at >= h),
    ),
    a = table[i - 1]!,
    b = table[i]!;
  const k = THREE.MathUtils.smoothstep(h, a.at, b.at);
  const mix = (n: (typeof KEYS)[number]) => a[n].clone().lerp(b[n], k);
  return {
    zenith: mix("zenith"),
    horizon: mix("horizon"),
    cloud: mix("cloud"),
    shade: mix("shade"),
    glow: mix("glow"),
    light: THREE.MathUtils.lerp(a.light, b.light, k),
    cover: THREE.MathUtils.lerp(a.cover, b.cover, k),
  };
}

const N = 256;
/** Soft noise that repeats without a seam, worked out once. Two different fields share the sheet. */
function cloudNoise(): THREE.DataTexture {
  const next = rng(1207),
    data = new Uint8Array(N * N * 4),
    sums = [new Float32Array(N * N), new Float32Array(N * N)];
  for (const field of sums)
    for (let cells = 4, weight = 0.5; cells <= 128; cells *= 2, weight *= 0.53) {
      const grid = Float32Array.from({ length: cells * cells }, next),
        step = N / cells;
      for (let y = 0; y < N; y++)
        for (let x = 0; x < N; x++) {
          const gx = Math.floor(x / step),
            gy = Math.floor(y / step),
            fx = x / step - gx,
            fy = y / step - gy,
            u = fx * fx * (3 - 2 * fx),
            v = fy * fy * (3 - 2 * fy);
          const at = (i: number, j: number) => grid[(j % cells) * cells + (i % cells)]!;
          field[y * N + x]! +=
            weight *
            ((at(gx, gy) * (1 - u) + at(gx + 1, gy) * u) * (1 - v) +
              (at(gx, gy + 1) * (1 - u) + at(gx + 1, gy + 1) * u) * v);
        }
    }
  for (let i = 0; i < N * N; i++) {
    data[i * 4] = Math.min(255, sums[0]![i]! * 255);
    data[i * 4 + 1] = Math.min(255, sums[1]![i]! * 255);
    data[i * 4 + 3] = 255;
  }
  const t = new THREE.DataTexture(data, N, N);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
}

const FRAGMENT = /* glsl */ `
uniform sampler2D noise; uniform vec3 zenith, horizon, cloud, shade, glow, sun; uniform float light, cover, drift;
varying vec3 vDir;
float hills(float a, float s, float o) { return textureLod(noise, vec2(a * s + o, 0.37 + o), 0.0).r * 0.7 + textureLod(noise, vec2(a * s * 3.1 + o, 0.71), 0.0).g * 0.3; }
void main() {
  vec3 d = normalize(vDir);
  float up = max(d.y, 0.0);
  float side = pow(clamp(0.5 + 0.5 * dot(normalize(d.xz + 1e-5), normalize(sun.xz)), 0.0, 1.0), 2.5);
  vec3 low = mix(horizon, glow, side * 0.55);
  vec3 c = mix(low, zenith, 1.0 - exp(-up * 6.5));
  // Clouds lie on a flat layer, so they crowd together towards the horizon as real ones do.
  vec2 p = d.xz / (up + 0.2);
  vec2 q = p * 0.15 + vec2(drift, drift * 0.3);
  vec4 wide = texture2D(noise, q), fine = texture2D(noise, q * 3.7 + 0.31);
  float body = wide.r * 0.74 + fine.g * 0.26;
  float beyond = texture2D(noise, q + normalize(sun.xz) * 0.022).r * 0.74 + fine.g * 0.2;
  float thick = smoothstep(cover, cover + 0.11, body);
  float lit = clamp(0.62 + (body - beyond) * 3.2 - thick * 0.22, 0.0, 1.0);
  vec3 puff = mix(shade, cloud, lit);
  puff = mix(puff, low, exp(-up * 14.0) * 0.8);
  c = mix(c, puff, thick * smoothstep(0.01, 0.07, up) * 0.95);
  // Two lines of hills, paler the further away.
  float a = atan(d.x, -d.z);
  float back = 0.012 + hills(a, 0.23, 0.13) * 0.085, front = 0.002 + hills(a, 0.36, 0.52) * 0.058;
  vec3 land = vec3(0.10, 0.15, 0.13) * (0.35 + light * 0.75);
  c = mix(c, mix(low, land, 0.26), smoothstep(0.0015, -0.0015, d.y - back));
  c = mix(c, mix(low, land, 0.44), smoothstep(0.0015, -0.0015, d.y - front));
  c = mix(c, horizon, smoothstep(0.022, -0.03, d.y) * 0.9);
  gl_FragColor = vec4(c * light, 1.0);
}`;

/** A painted sky with drifting clouds and hills. Distant streets fade into its horizon. */
export function Sky({ still, sun }: { still: boolean; sun: (hour: number) => THREE.Vector3 }) {
  const dome = useRef<THREE.Mesh>(null);
  const scene = useThree((s) => s.scene);
  const last = useRef(-1);
  const made = useRelease(
    useMemo(() => {
      const noise = cloudNoise(),
        first = skyAt(clock.time / 3600);
      return {
        noise,
        shape: new THREE.SphereGeometry(400, 24, 16),
        paint: new THREE.ShaderMaterial({
          side: THREE.BackSide,
          depthWrite: false,
          depthTest: false,
          fog: false,
          toneMapped: false,
          uniforms: {
            noise: { value: noise },
            zenith: { value: first.zenith },
            horizon: { value: first.horizon },
            cloud: { value: first.cloud },
            shade: { value: first.shade },
            glow: { value: first.glow },
            sun: { value: new THREE.Vector3(0, 1, 1) },
            light: { value: first.light },
            cover: { value: first.cover },
            drift: { value: 0.2 },
          },
          vertexShader:
            "varying vec3 vDir; void main() { vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
          fragmentShader: FRAGMENT,
        }),
      };
    }, []),
  );
  const fog = useMemo(() => new THREE.Fog("#d3e0e6", 115, 440), []);
  useEffect(() => {
    scene.fog = fog;
    return () => {
      scene.fog = null;
    };
  }, [scene, fog]);
  useFrame(({ camera }, dt) => {
    dome.current?.position.copy(camera.position);
    const u = made.paint.uniforms;
    if (!still) u.drift!.value += dt * 0.00035;
    const hour = Math.round((clock.time / 3600) * 30) / 30;
    if (hour === last.current) return;
    last.current = hour;
    const s = skyAt(hour);
    for (const k of KEYS) (u[k]!.value as THREE.Color).copy(s[k]);
    u.light!.value = s.light;
    u.cover!.value = s.cover;
    (u.sun!.value as THREE.Vector3).copy(sun(hour)).normalize();
    fog.color.copy(s.horizon).multiplyScalar(s.light);
  });
  return <mesh ref={dome} geometry={made.shape} material={made.paint} renderOrder={-10} frustumCulled={false} />;
}
