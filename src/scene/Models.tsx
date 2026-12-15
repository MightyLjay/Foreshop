"use client";
import { useGLTF } from "@react-three/drei";
import { useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { indoorCopy } from "./lighting";
import type { Prop } from "./plan";

export const modelUrl = (id: string) => `/assets/models/${id}.glb`;

/** Draws many copies of one scanned model in a single call per material. */
export function Repeat({ model, at, capacity, indoor = true }: { model: string; at: Omit<Prop, "model">[]; capacity?: number; indoor?: boolean }) {
  const { scene } = useGLTF(modelUrl(model), false, true);
  const parts = useMemo(() => {
    const out: { geometry: THREE.BufferGeometry; material: THREE.Material; local: THREE.Matrix4 }[] = [];
    scene.updateMatrixWorld(true);
    scene.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        const material = (Array.isArray(o.material) ? o.material[0] : o.material) as THREE.MeshStandardMaterial;
        if (material.map) material.map.anisotropy = 4;
        out.push({ geometry: o.geometry as THREE.BufferGeometry, material: indoor ? indoorCopy(material) : material, local: o.matrixWorld.clone() });
      }
    });
    return out;
  }, [scene, indoor]);
  return <>{parts.map((p, i) => <Copies key={i} {...p} at={at} capacity={Math.max(capacity ?? 0, at.length, 1)} />)}</>;
}

function Copies({ geometry, material, local, at, capacity }: {
  geometry: THREE.BufferGeometry; material: THREE.Material; local: THREE.Matrix4; at: Omit<Prop, "model">[]; capacity: number;
}) {
  const ref = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    at.forEach((p, i) => {
      q.setFromEuler(new THREE.Euler(0, p.turn ?? 0, 0));
      const s = p.scale ?? 1;
      m.compose(new THREE.Vector3(...p.at), q, new THREE.Vector3(s, s, s)).multiply(local);
      mesh.setMatrixAt(i, m);
    });
    mesh.count = at.length;
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, [at, local, capacity]);
  return <instancedMesh key={capacity} ref={ref} args={[geometry, material, capacity]} castShadow receiveShadow />;
}

/** Groups a plan's props by model, so ten chairs cost the same as one. */
export function Props({ props, indoor = true }: { props: Prop[]; indoor?: boolean }) {
  const groups = useMemo(() => {
    const map = new Map<string, Prop[]>();
    for (const p of props) map.set(p.model, [...(map.get(p.model) ?? []), p]);
    return [...map];
  }, [props]);
  return <>{groups.map(([model, at]) => <Repeat key={model} model={model} at={at} indoor={indoor} />)}</>;
}
