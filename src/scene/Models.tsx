"use client";
import { useGLTF } from "@react-three/drei";
import { useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { asIndoor, indoorCopy } from "./lighting";
import { simpleParts, type Part } from "./goods";
import type { Prop } from "./plan";

export const modelUrl = (id: string) => `/assets/models/${id}.glb`;

/** How solid the glass of a model looks. Clear glass unless listed. */
const GLASS: Record<string, number> = { modern_ceiling_lamp_01: 0.9 };

type Places = Omit<Prop, "model">[];

/** Draws many copies of one model in a single call per material. Names starting with @ are built from simple shapes. */
export function Repeat(props: { model: string; at: Places; capacity?: number; indoor?: boolean }) {
  return props.model.startsWith("@") ? <Simple {...props} /> : <Scanned {...props} />;
}

const coats = new Map<string, THREE.Material>();
function coat(p: Part, indoor: boolean): THREE.Material {
  const key = `${p.color}|${p.roughness}|${p.metalness ?? 0}|${p.glass ?? false}|${indoor}`;
  let m = coats.get(key);
  if (!m) {
    const made = new THREE.MeshStandardMaterial({
      color: p.color ?? "#ffffff",
      roughness: p.roughness,
      metalness: p.metalness ?? 0,
      ...(p.glass ? { color: "#dfe8e6", transparent: true, opacity: 0.22, depthWrite: false } : {}),
    });
    coats.set(key, (m = indoor ? asIndoor(made, (p.metalness ?? 0) > 0.5 ? 2.6 : 1) : made));
  }
  return m;
}

const HERE = new THREE.Matrix4();
function Simple({
  model,
  at,
  capacity,
  indoor = true,
}: {
  model: string;
  at: Places;
  capacity?: number;
  indoor?: boolean;
}) {
  return (
    <>
      {simpleParts(model).map((p, i) => (
        <Copies
          key={`${model}${i}`}
          geometry={p.geometry}
          material={coat(p, indoor)}
          local={HERE}
          at={at}
          tinted={!p.color && !p.glass}
          capacity={Math.max(capacity ?? 0, at.length, 1)}
        />
      ))}
    </>
  );
}

function Scanned({
  model,
  at,
  capacity,
  indoor = true,
}: {
  model: string;
  at: Places;
  capacity?: number;
  indoor?: boolean;
}) {
  const { scene } = useGLTF(modelUrl(model), false, true);
  const parts = useMemo(() => {
    const out: { geometry: THREE.BufferGeometry; material: THREE.Material; local: THREE.Matrix4 }[] = [];
    scene.updateMatrixWorld(true);
    scene.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        const material = (Array.isArray(o.material) ? o.material[0] : o.material) as THREE.MeshStandardMaterial;
        if (material.map) material.map.anisotropy = 4;
        // Refracting glass makes the whole scene draw twice, for a few small lampshades and clock faces.
        if (material instanceof THREE.MeshPhysicalMaterial && material.transmission > 0) {
          material.transmission = 0;
          material.transparent = true;
          material.opacity = GLASS[model] ?? 0.25;
          material.depthWrite = material.opacity > 0.5;
          material.needsUpdate = true;
        }
        out.push({
          geometry: o.geometry as THREE.BufferGeometry,
          material: indoor ? indoorCopy(material) : material,
          local: o.matrixWorld.clone(),
        });
      }
    });
    return out;
  }, [scene, indoor, model]);
  return (
    <>
      {parts.map((p, i) => (
        <Copies key={i} {...p} at={at} capacity={Math.max(capacity ?? 0, at.length, 1)} />
      ))}
    </>
  );
}

function Copies({
  geometry,
  material,
  local,
  at,
  capacity,
  tinted = false,
}: {
  geometry: THREE.BufferGeometry;
  material: THREE.Material;
  local: THREE.Matrix4;
  at: Places;
  capacity: number;
  tinted?: boolean;
}) {
  const ref = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const c = new THREE.Color();
    at.forEach((p, i) => {
      q.setFromEuler(new THREE.Euler(0, p.turn ?? 0, 0));
      const s = p.scale ?? 1;
      m.compose(new THREE.Vector3(...p.at), q, new THREE.Vector3(s, s, s)).multiply(local);
      mesh.setMatrixAt(i, m);
      if (tinted) mesh.setColorAt(i, c.set(p.color ?? "#c8b79c"));
    });
    mesh.count = at.length;
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, [at, local, capacity, tinted]);
  return <instancedMesh key={capacity} ref={ref} args={[geometry, material, capacity]} castShadow receiveShadow />;
}

/** Groups a plan's props by model, so ten chairs cost the same as one. */
export function Props({ props, indoor = true }: { props: Prop[]; indoor?: boolean }) {
  const groups = useMemo(() => {
    const map = new Map<string, Prop[]>();
    for (const p of props) map.set(p.model, [...(map.get(p.model) ?? []), p]);
    return [...map];
  }, [props]);
  return (
    <>
      {groups.map(([model, at]) => (
        <Repeat key={model} model={model} at={at} indoor={indoor} />
      ))}
    </>
  );
}
