"use client";
import { useGLTF, useTexture } from "@react-three/drei";
import { useFrame, useLoader } from "@react-three/fiber";
import { useEffect, useRef } from "react";
import { TextureLoader } from "three";
import { surfaceFiles } from "./materials";
import { modelUrl } from "./Models";
import type { ShopPlan } from "./plan";

/** The photographed sky that lights the scene. */
export const LIGHT = "/assets/skies/qwantani_late_afternoon_puresky.webp";
/** How bright white is in that picture. scripts/fetch-assets.mjs cuts off everything above it. */
export const BRIGHTEST = 1.6;

export interface Needs {
  surfaces: string[];
  models: string[];
}
/** Everything that has to be downloaded to show these shops and the street they stand on. */
export function needsOf(plans: ShopPlan[]): Needs {
  const surfaces = new Set(["red_brick", "concrete_pavement_02", "asphalt_02", "beige_wall_001", "marble_01"]);
  const models = new Set([
    "street_lamp_01",
    "planter_box_01",
    "potted_plant_01",
    "potted_plant_02",
    "modern_ceiling_lamp_01",
  ]);
  for (const p of plans) {
    for (const s of [p.style.floor, p.style.backWall, p.style.counter]) surfaces.add(s);
    for (const m of [...p.props, ...p.goods]) if (!m.model.startsWith("@")) models.add(m.model);
  }
  return { surfaces: [...surfaces], models: [...models] };
}

/** Starts every download at the same time. */
export function fetchAll({ surfaces, models }: Needs) {
  useLoader.preload(TextureLoader, LIGHT);
  for (const s of surfaces) useTexture.preload(surfaceFiles(s));
  for (const m of models) useGLTF.preload(modelUrl(m), false, true);
}

function Surface({ id }: { id: string }) {
  useTexture(surfaceFiles(id));
  return null;
}
function Model({ id }: { id: string }) {
  useGLTF(modelUrl(id), false, true);
  return null;
}
/**
 * Shows nothing, but waits for all downloads. The street is built only afterwards. Otherwise it would
 * be built, thrown away and built again each time one more file was missing.
 */
export function Fetch({ needs, onDone }: { needs: Needs; onDone: () => void }) {
  useLoader(TextureLoader, LIGHT);
  return (
    <>
      {needs.surfaces.map((s) => (
        <Surface key={s} id={s} />
      ))}
      {needs.models.map((m) => (
        <Model key={m} id={m} />
      ))}
      <Then call={onDone} />
    </>
  );
}
function Then({ call }: { call: () => void }) {
  useEffect(() => {
    call();
  }, [call]);
  return null;
}

/** Reports once, after a few pictures have really been drawn. The first one is slow. */
export function Drawn({ call }: { call?: () => void }) {
  const frames = useRef(0);
  useFrame(() => {
    if (frames.current < 4 && ++frames.current === 4) call?.();
  });
  return null;
}
