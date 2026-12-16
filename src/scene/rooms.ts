import * as THREE from "three";
import { rng } from "@/engine/random";

export const ROOMS = 8,
  CELL = { w: 160, h: 256 };
const LIT = [1, 4, 6];
/** Eight rooms seen through a window, on one sheet. The second sheet holds only what glows in the evening. */
export function drawRooms(c: CanvasRenderingContext2D, glowing: boolean) {
  const next = rng(71);
  for (let i = 0; i < ROOMS; i++) {
    const { w, h } = CELL,
      x0 = i * w,
      lit = LIT.includes(i);
    c.save();
    c.translate(x0, 0);
    c.beginPath();
    c.rect(0, 0, w, h);
    c.clip();
    if (glowing) {
      c.fillStyle = "#000";
      c.fillRect(0, 0, w, h);
      if (lit) {
        const g = c.createRadialGradient(w * 0.5, h * 0.42, 6, w * 0.5, h * 0.45, h * 0.62);
        g.addColorStop(0, "#ffd9a0");
        g.addColorStop(0.5, "#b67a3d");
        g.addColorStop(1, "#4b2c14");
        c.fillStyle = g;
        c.fillRect(0, 0, w, h);
      }
    } else {
      const g = c.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0, "#1a2125");
      g.addColorStop(1, "#2b3134");
      c.fillStyle = g;
      c.fillRect(0, 0, w, h);
      // A suggestion of the far wall: a picture and a doorway.
      c.fillStyle = "#353c3e";
      c.fillRect(w * 0.3, h * 0.3, w * 0.2, h * 0.22);
      c.fillStyle = "#11171a";
      c.fillRect(w * 0.6, h * 0.25, w * 0.2, h * 0.75);
    }
    const cloth = ["#d8d0bf", "#b9c0b4", "#cfc4ae", "#a9b2b8", "#d9c9b4", "#c2b7a6", "#dcd6c8", "#b7a892"][i]!;
    const tone = (a: number) =>
      glowing
        ? lit
          ? `rgba(${170 + a * 60},${105 + a * 50},${55 + a * 30},.92)`
          : "#000"
        : shade(cloth, 0.62 + a * 0.38);
    const drape = (from: number, to: number) => {
      for (let x = from; x < to; x += 2) {
        c.fillStyle = tone(0.5 + 0.5 * Math.sin(x * 0.55 + i));
        c.fillRect(x, 0, 2, h);
      }
    };
    if (i % 4 === 0) {
      drape(0, w * 0.26);
      drape(w * 0.74, w);
    }
    if (i % 4 === 1) {
      drape(0, w * 0.2);
      drape(w * 0.8, w);
    }
    if (i % 4 === 2) {
      const end = h * (0.34 + next() * 0.3);
      c.fillStyle = tone(0.75);
      c.fillRect(0, 0, w, end);
      c.fillStyle = tone(0.2);
      c.fillRect(0, end - 7, w, 5);
    }
    if (i % 4 === 3)
      for (let y = 0; y < h * 0.62; y += 9) {
        c.fillStyle = tone(0.9);
        c.fillRect(0, y, w, 6);
        c.fillStyle = tone(0.1);
        c.fillRect(0, y + 6, w, 3);
      }
    if (i === 5) {
      c.fillStyle = glowing ? "#000" : "#8a4f34";
      c.fillRect(w * 0.4, h * 0.88, w * 0.2, h * 0.12);
      c.strokeStyle = glowing ? "#000" : "#3f6149";
      c.lineWidth = 7;
      for (let k = -3; k <= 3; k++) {
        c.beginPath();
        c.moveTo(w * 0.5, h * 0.89);
        c.quadraticCurveTo(w * 0.5 + k * 9, h * 0.75, w * 0.5 + k * 17, h * (0.7 + Math.abs(k) * 0.035));
        c.stroke();
      }
    }
    c.restore();
  }
}
function shade(hex: string, k: number) {
  const c = new THREE.Color(hex).convertLinearToSRGB();
  return `rgb(${Math.round(c.r * k * 255)},${Math.round(c.g * k * 255)},${Math.round(c.b * k * 255)})`;
}
