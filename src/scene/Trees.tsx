"use client";
import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { rng } from "@/engine/random";
import { drawTexture, fuse, useRelease, type Piece } from "./materials";
import { row } from "./views";
import type { Spot } from "./layout";

/** A crown of leafy cards around a dark core, so it stays full from far away. */
function treeShape(seed: number) {
  const next = rng(seed * 131 + 7),
    lobes: { at: THREE.Vector3; r: number }[] = [];
  const wood: Piece[] = [[new THREE.CylinderGeometry(0.13, 0.24, 3.4, 7, 1, true), 0, 1.7, 0]];
  for (let i = 0; i < 7; i++) {
    const a = (i / 6) * 6.283 + next(),
      out = i === 6 ? 0.2 : 1.25 + next() * 0.5;
    lobes.push({
      at: new THREE.Vector3(Math.cos(a) * out, i === 6 ? 6.3 : 4.1 + next() * 1.3, Math.sin(a) * out),
      r: i === 6 ? 1.5 : 1.35 + next() * 0.45,
    });
  }
  const centre = new THREE.Vector3(0, 4.3, 0),
    pos: number[] = [],
    nor: number[] = [],
    uv: number[] = [],
    col: number[] = [];
  const push = (p: THREE.Vector3, u: number, v: number, dim: number) => {
    // Shaded as one soft crown, darker underneath, not as separate cards.
    const n = p.clone().sub(centre).normalize(),
      k = (0.42 + 0.58 * THREE.MathUtils.smoothstep(p.y, 2.6, 6.6)) * dim;
    pos.push(p.x, p.y, p.z);
    nor.push(n.x, n.y * 0.8 + 0.35, n.z);
    uv.push(u, v);
    col.push(k, k, k);
  };
  lobes.forEach(({ at: c, r }, i) => {
    const core = new THREE.IcosahedronGeometry(r * 0.7, 1),
      p = core.attributes.position!;
    // The middle of the leaf picture is solid, so the core can share it.
    for (let k = 0; k < p.count; k++) push(new THREE.Vector3().fromBufferAttribute(p, k).add(c), 0.5, 0.5, 0.5);
    core.dispose();
    for (let k = 0; k < 26; k++) {
      const y = 1 - (2 * (k + 0.5)) / 26,
        s = Math.sqrt(1 - y * y),
        a = k * 2.39996 + i,
        d = new THREE.Vector3(Math.cos(a) * s, y, Math.sin(a) * s);
      const at = c.clone().addScaledVector(d, r * (0.82 + next() * 0.2)),
        half = r * (0.5 + next() * 0.16),
        dim = 0.8 + next() * 0.35;
      const x = new THREE.Vector3(next() - 0.5, next() - 0.5, next() - 0.5).cross(d).normalize(),
        z = d
          .clone()
          .cross(x)
          .normalize()
          .lerp(d, next() * 0.5)
          .normalize();
      for (const [e, f] of [
        [-1, -1],
        [1, -1],
        [1, 1],
        [-1, -1],
        [1, 1],
        [-1, 1],
      ] as const)
        push(
          at
            .clone()
            .addScaledVector(x, e * half)
            .addScaledVector(z, f * half),
          (e + 1) / 2,
          (f + 1) / 2,
          dim,
        );
    }
  });
  const leaves = new THREE.BufferGeometry();
  leaves.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  leaves.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
  leaves.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  leaves.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  return { leaves, wood: fuse(wood) };
}

function drawLeaves(c: CanvasRenderingContext2D) {
  const next = rng(21),
    S = 256;
  c.clearRect(0, 0, S, S);
  c.fillStyle = "#a9b394";
  c.beginPath();
  c.arc(128, 128, 44, 0, 7);
  c.fill();
  for (let i = 0; i < 260; i++) {
    const a = next() * 6.283,
      r = Math.sqrt(next()) * 114,
      v = 150 + next() * 105;
    c.save();
    c.translate(128 + Math.cos(a) * r, 128 + Math.sin(a) * r);
    c.rotate(next() * 6.283);
    c.fillStyle = `rgb(${v * 0.96},${v},${v * 0.8})`;
    c.beginPath();
    c.ellipse(0, 0, 11.5, 5.8, 0, 0, 7);
    c.fill();
    c.restore();
  }
}
function drawShade(c: CanvasRenderingContext2D) {
  const r = c.createRadialGradient(32, 32, 3, 32, 32, 32);
  r.addColorStop(0, "rgba(0,0,0,.62)");
  r.addColorStop(0.6, "rgba(0,0,0,.4)");
  r.addColorStop(1, "rgba(0,0,0,0)");
  c.fillStyle = r;
  c.fillRect(0, 0, 64, 64);
}

/** Lets single copies dissolve into fine dots, so a tree or a car can step aside without popping. */
export function dissolving<T extends THREE.Material>(material: T): T {
  material.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader
      .replace("#include <common>", "#include <common>\nattribute float aShow; varying float vShow;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvShow = aShow;");
    s.fragmentShader = s.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying float vShow;")
      .replace(
        "#include <map_fragment>",
        "if (vShow < 0.995 && fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) >= vShow) discard;\n#include <map_fragment>",
      )
      // Leaves seen from behind keep the light of the crown, or every edge would turn black.
      .replace(
        "#include <normal_fragment_begin>",
        THREE.ShaderChunk.normal_fragment_begin.replace("gl_FrontFacing ? 1.0 : - 1.0", "1.0"),
      );
  };
  material.customProgramCacheKey = () => "dissolving";
  return material;
}

const GREENS = ["#4f6b2f", "#5d7a38", "#476233", "#6b7f3a", "#75803c", "#3f5a30"];

/** Many trees drawn at once. With `yields`, a tree fades while it stands between the viewer and the shops. */
export function Trees({ at, yields = false }: { at: Spot[]; yields?: boolean }) {
  return (
    <>
      {[0, 1].map((k) => (
        <Grove key={k} at={at} odd={k} yields={yields} />
      ))}
    </>
  );
}

function Grove({ at, odd, yields }: { at: Spot[]; odd: number; yields: boolean }) {
  const mine = useMemo(() => at.filter((_, i) => i % 2 === odd), [at, odd]);
  const made = useRelease(
    useMemo(() => {
      const g = treeShape(odd + 1),
        shade = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
      const show = new THREE.InstancedBufferAttribute(new Float32Array(mine.length).fill(1), 1).setUsage(
        THREE.DynamicDrawUsage,
      );
      for (const x of [g.leaves, g.wood, shade]) x.setAttribute("aShow", show);
      return {
        ...g,
        shade,
        leafMap: drawTexture(256, 256, drawLeaves),
        shadeMap: drawTexture(64, 64, drawShade),
      };
    }, [mine, odd]),
  );
  const m = useRelease(
    useMemo(
      () => ({
        green: dissolving(
          new THREE.MeshStandardMaterial({
            map: made.leafMap,
            alphaTest: 0.42,
            vertexColors: true,
            roughness: 0.85,
            side: THREE.DoubleSide,
          }),
        ),
        bark: dissolving(new THREE.MeshStandardMaterial({ color: "#57483a", roughness: 0.95 })),
        dark: dissolving(
          new THREE.MeshBasicMaterial({ map: made.shadeMap, color: "#10140c", transparent: true, depthWrite: false }),
        ),
      }),
      [made],
    ),
  );
  const crown = useRef<THREE.InstancedMesh>(null),
    trunk = useRef<THREE.InstancedMesh>(null),
    shadow = useRef<THREE.InstancedMesh>(null);
  useEffect(() => {
    const x = new THREE.Matrix4(),
      turn = new THREE.Quaternion(),
      up = new THREE.Vector3(0, 1, 0),
      c = new THREE.Color();
    mine.forEach((t, i) => {
      x.compose(
        new THREE.Vector3(t.x, 0, t.z),
        turn.setFromAxisAngle(up, t.tint * 6.283),
        new THREE.Vector3(t.size, t.size * (0.92 + t.tint * 0.2), t.size),
      );
      crown.current?.setMatrixAt(i, x);
      trunk.current?.setMatrixAt(i, x);
      crown.current?.setColorAt(i, c.set(GREENS[Math.floor(t.tint * 997) % GREENS.length]!).multiplyScalar(1.25));
      // The sun is always on the viewer's side, so shade falls behind the tree.
      shadow.current?.setMatrixAt(
        i,
        x.makeScale(6.6 * t.size, 1, 7.4 * t.size).setPosition(t.x, 0.05, t.z - 1.3 * t.size),
      );
    });
    for (const p of [crown.current, trunk.current, shadow.current])
      if (p) {
        p.instanceMatrix.needsUpdate = true;
        if (p.instanceColor) p.instanceColor.needsUpdate = true;
        p.computeBoundingSphere();
      }
  }, [mine]);
  useYield(yields ? mine : null, made.leaves);
  return (
    <>
      <instancedMesh ref={crown} args={[made.leaves, m.green, mine.length]} />
      <instancedMesh ref={trunk} args={[made.wood, m.bark, mine.length]} />
      <instancedMesh ref={shadow} args={[made.shade, m.dark, mine.length]} renderOrder={1} />
    </>
  );
}

/** Corners of the space the shops and their pavement take up. */
const CORNERS = (["left", "right"] as const).flatMap((end) =>
  [0, 7.4].flatMap((y) => [0, 3.6].map((z) => ({ end, y, z }))),
);
function useYield(at: Spot[] | null, shape: THREE.BufferGeometry) {
  const size = useThree((s) => s.size);
  const v = useMemo(() => new THREE.Vector3(), []);
  useFrame(({ camera }, dt) => {
    if (!at || !(camera instanceof THREE.PerspectiveCamera)) return;
    const show = shape.getAttribute("aShow") as THREE.InstancedBufferAttribute;
    let x0 = 9,
      x1 = -9,
      y0 = 9,
      y1 = -9;
    for (const { end, y, z } of CORNERS) {
      v.set(row[end], y, z).project(camera);
      x0 = Math.min(x0, v.x);
      x1 = Math.max(x1, v.x);
      y0 = Math.min(y0, v.y);
      y1 = Math.max(y1, v.y);
    }
    const f = 1 / Math.tan((camera.fov * Math.PI) / 360),
      wide = size.width / size.height;
    let moved = false;
    at.forEach((t, i) => {
      v.set(t.x, 3.6 * t.size, t.z).applyMatrix4(camera.matrixWorldInverse);
      const far = -v.z,
        r = 3.6 * t.size;
      let want = 1;
      // Right in front of the camera, or between it and the shops.
      if (far < 11 + r) want = 0;
      else {
        v.applyMatrix4(camera.projectionMatrix);
        const ry = (r * f) / far,
          rx = ry / wide;
        if (v.x + rx > x0 && v.x - rx < x1 && v.y + ry > y0 && v.y - ry < y1) want = 0;
      }
      const now = show.getX(i),
        step = dt * 3.2;
      if (now === want) return;
      show.setX(i, Math.abs(want - now) <= step ? want : now + Math.sign(want - now) * step);
      moved = true;
    });
    if (moved) show.needsUpdate = true;
  });
}
