"use client";
import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { drawTexture, useRelease } from "./materials";
import type { ShopPlan } from "./plan";
import { PAINT } from "./views";

/** Steel roller shutter over the empty unit. It rolls up when there is a decision to show. */
export function Shutter({
  plan,
  open,
  lines,
  still,
  color = PAINT.change,
}: {
  plan: ShopPlan;
  open: boolean;
  lines: string[];
  still: boolean;
  color?: string;
}) {
  const body = useRef<THREE.Group>(null);
  const [gone, setGone] = useState(open);
  const gl = useThree((s) => s.gl);
  const width = plan.width - 0.28,
    height = plan.height - 0.5;
  const clip = useMemo(() => [new THREE.Plane(new THREE.Vector3(0, -1, 0), height)], [height]);
  useEffect(() => {
    gl.localClippingEnabled = true;
  }, [gl]);

  const ribs = useRelease(
    useMemo(() => {
      const rows = 34,
        steps = 6;
      const g = new THREE.PlaneGeometry(width, height, 1, rows * steps);
      const p = g.attributes.position!;
      for (let i = 0; i < p.count; i++) {
        const k = ((p.getY(i) + height / 2) / height) * rows;
        p.setZ(i, Math.abs(Math.sin(k * Math.PI)) ** 0.5 * 0.022);
      }
      g.computeVertexNormals();
      return g;
    }, [width, height]),
  );

  const [ready, setReady] = useState(false);
  useEffect(() => {
    document.fonts.load('760 100px "Archivo Variable"').then(
      () => setReady(true),
      () => setReady(true),
    );
  }, []);
  const text = useRelease(
    useMemo(
      () =>
        drawTexture(1536, 640, (c) => {
          void ready;
          (c as CanvasRenderingContext2D & { fontStretch: string }).fontStretch = "expanded";
          c.fillStyle = color;
          c.textAlign = "center";
          c.textBaseline = "middle";
          let size = 168;
          do {
            c.font = `780 ${size}px "Archivo Variable", sans-serif`;
            size -= 6;
          } while (Math.max(...lines.map((l) => c.measureText(l).width)) > 1440 && size > 40);
          lines.forEach((l, i) => c.fillText(l, 768, 320 + (i - (lines.length - 1) / 2) * size * 1.14));
        }),
      [lines, ready, color],
    ),
  );
  const steel = useRelease(
    useMemo(
      () =>
        new THREE.MeshStandardMaterial({ color: "#c9ced0", roughness: 0.42, metalness: 0.55, clippingPlanes: clip }),
      [clip],
    ),
  );
  const paint = useRelease(
    useMemo(
      () =>
        new THREE.MeshStandardMaterial({
          map: text,
          transparent: true,
          roughness: 0.6,
          clippingPlanes: clip,
          polygonOffset: true,
          polygonOffsetFactor: -2,
        }),
      [text, clip],
    ),
  );

  const lift = useRef(open ? 1 : 0);
  useFrame((_, dt) => {
    const want = open ? 1 : 0;
    const step = dt / 1.5;
    lift.current = still ? want : lift.current + Math.max(-step, Math.min(step, want - lift.current));
    const e = lift.current * lift.current * (3 - 2 * lift.current);
    if (body.current) body.current.position.y = height / 2 + e * (height + 0.05);
    if (lift.current >= 1 !== gone) setGone(lift.current >= 1);
  });

  return (
    <group visible={!gone} position={[0, 0, 0.135]}>
      <group ref={body}>
        <mesh geometry={ribs} material={steel} castShadow receiveShadow />
        <mesh position={[0, 0.12, 0.03]} material={paint}>
          <planeGeometry args={[6.6, 2.75]} />
        </mesh>
        <mesh position={[0, -height / 2 + 0.05, 0.01]} material={steel} castShadow>
          <boxGeometry args={[width, 0.1, 0.06]} />
        </mesh>
      </group>
    </group>
  );
}
