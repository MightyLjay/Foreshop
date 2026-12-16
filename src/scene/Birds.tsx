"use client";
import { useFrame } from "@react-three/fiber";
import { useMemo, useRef } from "react";
import * as THREE from "three";
import { rng } from "@/engine/random";
import { clock, dusk, moves } from "@/state/clock";
import { BLOCK, CHURCH } from "./layout";
import { useRelease } from "./materials";

const BIRDS = 11;
/** The flock circles the church spire, wide enough to be seen from the street. */
const ROUND = { x: CHURCH.column * BLOCK.across - 33, z: -CHURCH.row * BLOCK.down - 14, wide: 17, deep: 11, y: 24 };
const PACE = 0.24;

const m = new THREE.Matrix4(),
  wing = new THREE.Matrix4();

/** A few birds over the roofs by day. After sunset they are gone. */
export function Birds() {
  const mesh = useRef<THREE.InstancedMesh>(null);
  const time = useRef(0);
  const flock = useMemo(() => {
    const next = rng(17);
    return Array.from({ length: BIRDS }, () => ({
      behind: next() * 0.42,
      out: (next() - 0.5) * 6,
      up: (next() - 0.5) * 3.4,
      beat: 8 + next() * 3,
      phase: next() * 6.3,
    }));
  }, []);
  const g = useRelease(
    useMemo(() => {
      // One wing with half the body. The other wing is its mirror image.
      const s = new THREE.BufferGeometry();
      s.setAttribute(
        "position",
        new THREE.Float32BufferAttribute(
          [0, 0, 0.3, 0.5, 0, -0.02, 0, 0, -0.16, 0, 0, 0.3, 0.2, 0, 0.16, 0.5, 0, -0.02],
          3,
        ),
      );
      s.computeVertexNormals();
      return s;
    }, []),
  );
  useFrame((_, delta) => {
    const b = mesh.current;
    if (!b) return;
    b.visible = dusk(clock.time / 3600) < 0.5;
    if (moves()) time.current += Math.min(delta, 0.1);
    const t = time.current;
    flock.forEach((f, i) => {
      const a = t * PACE - f.behind,
        wide = ROUND.wide + f.out,
        deep = ROUND.deep + f.out * 0.6;
      const dx = Math.cos(a) * wide,
        dz = -Math.sin(a) * deep;
      m.makeRotationFromEuler(new THREE.Euler(0, Math.atan2(dx, dz), 0.32, "YXZ"));
      m.setPosition(
        ROUND.x + Math.sin(a) * wide,
        ROUND.y + f.up + Math.sin(a * 3 + f.phase) * 1.2,
        ROUND.z + Math.cos(a) * deep,
      );
      // They beat their wings for a while, then glide.
      const glide = Math.max(0, Math.min(1, Math.sin(t * 0.7 + f.phase) * 2 + 0.6));
      const flap = 0.16 + Math.sin(t * f.beat + f.phase) * 0.62 * glide;
      for (const side of [0, 1]) {
        wing.makeRotationZ(side ? -flap : flap);
        if (side) wing.scale(MIRROR);
        b.setMatrixAt(i * 2 + side, wing.premultiply(m));
      }
    });
    b.instanceMatrix.needsUpdate = true;
  });
  return (
    <instancedMesh ref={mesh} args={[g, undefined, BIRDS * 2]} frustumCulled={false}>
      <meshBasicMaterial color="#2c3237" side={THREE.DoubleSide} />
    </instancedMesh>
  );
}
const MIRROR = new THREE.Vector3(-1, 1, 1);
