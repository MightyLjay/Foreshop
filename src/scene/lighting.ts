import * as THREE from "three";

/**
 * Sky light does not know about ceilings, so indoor surfaces would glow as if they were outside.
 * Indoor materials register here and receive only the share of sky that comes through the window.
 */
/** Weak, so a shop that is no longer on screen does not keep its materials alive. */
const indoor = new Set<WeakRef<THREE.MeshStandardMaterial>>();
const known = new WeakSet<THREE.Material>();
function* indoors() {
  for (const ref of indoor) { const m = ref.deref(); if (m) yield m; else indoor.delete(ref); }
}
let level = 0.2;
let sky: THREE.Texture | null = null;

export function asIndoor<T extends THREE.Material>(material: T, share = 1): T {
  if (material instanceof THREE.MeshStandardMaterial) {
    material.userData.skyShare = share;
    if (!known.has(material)) { known.add(material); indoor.add(new WeakRef<THREE.MeshStandardMaterial>(material)); }
    apply(material);
  }
  return material;
}

/** Copy of a material for indoor use, so the same plant can also stand outside. */
const copies = new WeakMap<THREE.Material, THREE.Material>();
export function indoorCopy(material: THREE.Material): THREE.Material {
  let c = copies.get(material);
  if (!c) copies.set(material, (c = asIndoor(material.clone())));
  return c;
}

function apply(m: THREE.MeshStandardMaterial) {
  if (!sky) return;
  if (m.envMap !== sky) { m.envMap = sky; m.needsUpdate = true; }
  m.envMapIntensity = level * ((m.userData.skyShare as number | undefined) ?? 1);
}

export function setIndoorSky(texture: THREE.Texture | null, intensity: number) {
  sky = texture;
  level = intensity;
  for (const m of indoors()) apply(m);
}

export function setIndoorRotation(rotation: THREE.Euler) {
  for (const m of indoors()) m.envMapRotation.copy(rotation);
}

/**
 * Lamps have no shadows, because that would cost too much, so their light would pass through walls.
 * Materials on the outside of the building skip lamp light altogether.
 */
export function asOutdoor<T extends THREE.Material>(material: T): T {
  material.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      "#include <lights_fragment_begin>",
      THREE.ShaderChunk.lights_fragment_begin.replace("( NUM_POINT_LIGHTS > 0 )", "( 0 > 1 )"),
    );
  };
  material.customProgramCacheKey = () => "outdoor";
  return material;
}

/** How much evening light is needed: 0 in daylight, 1 after dark. */
export function dusk(hour: number): number {
  const up = Math.sin(Math.max(0, Math.min(1, (hour - 6) / 13.5)) * Math.PI);
  const t = Math.max(0, Math.min(1, (0.46 - up) / 0.4));
  return t * t * (3 - 2 * t);
}
