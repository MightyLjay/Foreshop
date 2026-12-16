// Downloads CC0 models, textures and lighting from Poly Haven and compresses them for the web.
// Usage: node scripts/fetch-assets.mjs [id ...]   (no ids = everything missing)
//        node scripts/fetch-assets.mjs --local [id ...]
// --local compresses the files that are already here with the settings below, without downloading.
// Pictures lose a little each time, so use it once after making a setting smaller.
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS, EXTMeshoptCompression } from "@gltf-transform/extensions";
import {
  dedup,
  flatten,
  join,
  prune,
  reorder,
  quantize,
  simplify,
  textureCompress,
  weld,
} from "@gltf-transform/functions";
import { MeshoptDecoder, MeshoptEncoder, MeshoptSimplifier } from "meshoptimizer";
import * as THREE from "three";
import { HDRLoader } from "three/examples/jsm/loaders/HDRLoader.js";

const API = "https://api.polyhaven.com";
const headers = { "User-Agent": "foreshop-assets/1.0" };

/** id: [size of the colour picture, most triangles to keep] */
const MODELS = {
  outdoor_table_chair_set_01: [1024, 5600],
  painted_wooden_chair_01: [512, 2500],
  round_wooden_table_01: [512, 2500],
  bar_chair_round_01: [512, 3000],
  CashRegister_01: [512, 4200],
  CoffeeCart_01: [1024, 22000],
  croissant: [384, 700],
  carrot_cake: [384, 1600],
  strawberry_chocolate_cake: [384, 1600],
  hamburger_buns: [384, 1500],
  tea_set_01: [384, 3000],
  steel_frame_shelves_01: [1024, 2500],
  wooden_display_shelves_01: [1024, 3000],
  modern_ceiling_lamp_01: [512, 1500],
  potted_plant_01: [512, 5200],
  potted_plant_02: [512, 4600],
  potted_plant_04: [512, 2600],
  planter_box_01: [512, 2500],
  wicker_basket_01: [384, 2400],
  BarberShopChair_01: [1024, 11000],
  ornate_mirror_01: [1024, 5000],
  sofa_02: [512, 6000],
  modern_arm_chair_01: [512, 5000],
  street_lamp_01: [512, 3800],
  long_life_food: [1024, 3500],
  wine_bottles_01: [512, 4000],
  bananas: [384, 2500],
  food_apple_01: [256, 700],
  lemon: [256, 700],
  food_avocado_01: [256, 700],
  yellow_onion: [256, 900],
  sweet_potato: [256, 700],
  hanging_picture_frame_01: [512, 800],
  wall_clock: [384, 1800],
  multi_cleaner_bottle: [384, 1500],
  ceramic_vase_01: [256, 1200],
  vintage_electric_kettle: [384, 2600],
};
const TEXTURES = {
  herringbone_parquet: 768,
  laminate_floor_02: 768,
  floor_tiles_06: 768,
  beige_wall_001: 512,
  long_white_tiles: 768,
  red_brick: 768,
  whitewashed_brick: 768,
  concrete_pavement_02: 768,
  asphalt_02: 768,
  oak_veneer_01: 768,
  natural_walnut_veneer: 512,
  marble_01: 512,
};
const SKIES = ["qwantani_late_afternoon_puresky"];
/** Light brighter than this is cut off, so the sky fits in an ordinary picture. Must match src/scene/Fetch.tsx. */
const BRIGHTEST = 1.6;
/** Nobody notices detail in how shiny a thing is, so those pictures are half the size. */
const QUALITY = { color: 78, normal: 75, shine: 70 };

const OUT = "public/assets";
const local = process.argv.includes("--local");
const wanted = new Set(process.argv.slice(2).filter((a) => a !== "--local"));
const want = (id, file) => (wanted.size ? wanted.has(id) : local || !fs.existsSync(file));

async function get(url, tries = 5) {
  for (let i = 1; ; i++) {
    try {
      const r = await fetch(url, { headers });
      if (!r.ok) throw new Error(`${r.status} ${url}`);
      return Buffer.from(await r.arrayBuffer());
    } catch (e) {
      if (i >= tries) throw e;
      await new Promise((done) => setTimeout(done, 500 * i));
    }
  }
}
const json = async (url) => JSON.parse((await get(url)).toString());
const kb = (f) => `${Math.round(fs.statSync(f).size / 1024)} KB`;

await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready, MeshoptSimplifier.ready]);
const io = new NodeIO()
  .registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({ "meshopt.decoder": MeshoptDecoder, "meshopt.encoder": MeshoptEncoder });

async function download(id) {
  const entry = (await json(`${API}/files/${id}`)).gltf["1k"].gltf;
  const resources = {};
  await Promise.all(
    Object.entries(entry.include).map(async ([name, f]) => {
      resources[name] = new Uint8Array(await get(f.url));
    }),
  );
  return io.readJSON({ json: JSON.parse((await get(entry.url)).toString()), resources });
}

async function model(id, [size, maxTriangles]) {
  const file = `${OUT}/models/${id}.glb`;
  if (!want(id, file)) return;
  const was = local ? fs.statSync(file).size : 0;
  const doc = local ? await io.readBinary(new Uint8Array(fs.readFileSync(file))) : await download(id);
  const count = () =>
    doc
      .getRoot()
      .listMeshes()
      .flatMap((m) => m.listPrimitives())
      .reduce((n, p) => n + (p.getIndices()?.getCount() ?? p.getAttribute("POSITION").getCount()) / 3, 0);
  await doc.transform(dedup(), flatten(), join(), weld());
  const before = Math.round(count());
  if (before > maxTriangles)
    await doc.transform(simplify({ simplifier: MeshoptSimplifier, ratio: maxTriangles / before, error: 0.02 }));
  const pictures = (slots, to, quality) =>
    textureCompress({ encoder: sharp, targetFormat: "webp", slots, resize: [to, to], quality, effort: 100 });
  await doc.transform(
    pictures(/baseColor/, size, QUALITY.color),
    pictures(/normal/, Math.min(512, size), QUALITY.normal),
    pictures(/metallicRoughness|occlusion|transmission|specular/, size / 2, QUALITY.shine),
    prune(),
    reorder({ encoder: MeshoptEncoder }),
    quantize(),
  );
  doc
    .createExtension(EXTMeshoptCompression)
    .setRequired(true)
    .setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.FILTER });
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, await io.writeBinary(doc));
  console.log(
    id,
    `${before} -> ${Math.round(count())} triangles`,
    was ? `${Math.round(was / 1024)} KB ->` : "",
    kb(file),
  );
}

async function texture(id, size) {
  const dir = `${OUT}/textures/${id}`;
  if (!want(id, `${dir}/arm.webp`)) return;
  const maps = { color: null, normal: null, arm: null };
  if (local) for (const name in maps) maps[name] = fs.readFileSync(`${dir}/${name}.webp`);
  else {
    const files = await json(`${API}/files/${id}`);
    const names = { color: ["Diffuse", "diffuse", "col_1", "col_01"], normal: ["nor_gl"], arm: ["arm"] };
    for (const name in maps) {
      const url = names[name].map((n) => files[n]?.["1k"]?.jpg?.url).find(Boolean);
      if (!url) throw new Error(`${id} has no ${name} map: ${Object.keys(files)}`);
      maps[name] = await get(url);
    }
  }
  fs.mkdirSync(dir, { recursive: true });
  for (const [name, picture] of Object.entries(maps)) {
    // Of the "arm" picture only the green part, the roughness, is used. Without the rest it is grey and far smaller.
    const made =
      name === "arm"
        ? sharp(picture)
            .resize(size / 2)
            .extractChannel("green")
        : sharp(picture).resize(size);
    const quality = { color: QUALITY.color, normal: QUALITY.normal, arm: QUALITY.shine }[name];
    await made.webp({ quality, effort: 6, smartSubsample: name === "normal" }).toFile(`${dir}/${name}.webp`);
  }
  console.log(
    id,
    Object.keys(maps)
      .map((n) => kb(`${dir}/${n}.webp`))
      .join(" / "),
  );
}

/**
 * The photographed sky is only used as a source of light. Its real sun is thousands of times brighter than
 * the rest, but the scene has its own sun, so everything above BRIGHTEST is cut off and the rest is stored
 * as an ordinary picture. That is 20 KB instead of more than 1 MB.
 */
async function sky(id) {
  const file = `${OUT}/skies/${id}.webp`;
  if (!want(id, file)) return;
  const photo = file.replace(/webp$/, "hdr");
  if (local && !fs.existsSync(photo)) return;
  await light(local ? fs.readFileSync(photo) : await get((await json(`${API}/files/${id}`)).hdri["1k"].hdr.url), file);
  console.log(id, kb(file));
}
async function light(photo, file) {
  const { data, width, height } = new HDRLoader()
    .setDataType(THREE.FloatType)
    .parse(photo.buffer.slice(photo.byteOffset, photo.byteOffset + photo.length));
  const out = Buffer.alloc(width * height * 3);
  for (let i = 0; i < width * height; i++)
    for (let c = 0; c < 3; c++) {
      const v = Math.min(1, data[i * 4 + c] / BRIGHTEST);
      out[i * 3 + c] = Math.round(255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055));
    }
  fs.mkdirSync(path.dirname(file), { recursive: true });
  await sharp(out, { raw: { width, height, channels: 3 } })
    .webp({ quality: 90, effort: 6 })
    .toFile(file);
}

const jobs = [
  ...Object.entries(MODELS).map(
    ([id, o]) =>
      () =>
        model(id, o),
  ),
  ...Object.entries(TEXTURES).map(
    ([id, s]) =>
      () =>
        texture(id, s),
  ),
  ...SKIES.map((id) => () => sky(id)),
];
let failed = 0;
await Promise.all(
  Array.from({ length: 4 }, async () => {
    for (let job; (job = jobs.shift());)
      await job().catch((e) => {
        failed++;
        console.error("FAILED", e.message);
      });
  }),
);
if (failed) process.exitCode = 1;
