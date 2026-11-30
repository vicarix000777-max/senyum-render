// TEST ATURAN (10 detik, 300 frame @ 30 fps) — "Kenapa Ada Pedagang Jeruk yang Nggak Pernah
// Menjual Jeruk Terakhirnya...?"
// Standing-rule test: 2 shots x 5 s, HARD CUT at 5.0 s (frame 150), LOCKED camera per shot
// (no push-in, no glide, no roll, no crossfade, no flash). Day market, seller's stall at (-7, 2).
// Shot 1: medium close-up hook of the seller + the last orange on his counter.
// Shot 2: two-shot, buyer reaches for the orange, seller refuses, twist grin + TERNYATA.
// Narasi (placeholder TTS, BUKAN suara Klip): A 0.15-4.78 s | B 5.10-6.95 s | C 7.10-9.96 s.
export const FPS = 30;
export const TOTAL = 300; // 10.0 s
export const D0 = 0; // ground level
export type V3 = [number, number, number];

export const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
export const smooth = (x: number) => { const u = clamp01(x); return u * u * (3 - 2 * u); };

// ---------------- shots ----------------
export type Light = "day" | "night";
export type ShotDef = { id: number; a: number; b: number; light: Light };
export const SHOTS: ShotDef[] = [
  { id: 1, a: 0, b: 150, light: "day" },   // hook: seller + the last orange (MCU, locked)
  { id: 2, a: 150, b: TOTAL, light: "day" }, // buyer reaches, refusal, twist grin (two-shot, locked)
];
export const shotAt = (f: number) => SHOTS.find((s) => f >= s.a && f < s.b) ?? SHOTS[SHOTS.length - 1];

// ---------------- staging positions ----------------
export const SELLER_AT: V3 = [-5.9, 0, 1.2]; // seller in front of his stall counter (stall at x=-7, z=2)
export const BUYER_AT: V3 = [-4.7, 0, 2.2];  // buyer on the street side, facing the seller
/** the last orange (hero) + small pile, on the seller's counter (top y = 0.95) */
export const HERO_ORANGE: V3 = [-6.6, 1.1, 2.2];
export const ORANGE_PILE: V3[] = [[-6.55, 1.04, 2.45], [-6.62, 1.04, 2.6], [-6.57, 1.13, 2.52]];

// ---------------- camera: LOCKED per shot (standing rule 10) ----------------
export type Cam = { pos: V3; look: V3; fov: number; roll: number };
const CAMS: Record<number, Cam> = {
  // shot 1: MCU of the seller (head right of centre), hero orange + pile visible left of him
  1: { pos: [-2.1, 1.8, 1.6], look: [-5.9, 1.5, 1.6], fov: 44, roll: 0 },
  // shot 2: two-shot, seller left, buyer right, oranges on the counter between them
  2: { pos: [-1.0, 1.9, 0.2], look: [-5.3, 1.45, 1.9], fov: 46, roll: 0 },
};
export const camAt = (id: number, _f: number): Cam => CAMS[id];

// ---------------- lens: depth of field ----------------
export type Dof = { cInf: number; focus: V3 };
const DOF: Record<number, Dof> = {
  1: { cInf: 12, focus: [-5.9, 1.7, 1.2] }, // seller's eyes
  2: { cInf: 12, focus: [-5.3, 1.6, 1.9] }, // between the two faces
};
export const dofAt = (f: number) => DOF[shotAt(f).id];
export const focusAt = (_id: number, f: number): V3 => dofAt(f).focus;

// ---------------- subtitles + keywords (standing rule 1) ----------------
// Times from the measured placeholder TTS: A 0.15-4.78 s, B 5.10-6.95 s, C 7.10-9.96 s.
// Subtitles: small white, black outline, bottom. Keywords: big yellow capitals, centre.
export type Sub = { a: number; b: number; text: string };
export const SUBTITLES: Sub[] = [
  { a: 0.15, b: 5.0, text: "Jadi gini, di pasar ada pedagang jeruk yang nggak pernah menjual jeruk terakhirnya." },
  { a: 5.0, b: 7.05, text: "Pembeli menawar, dia cuma tersenyum." },
  { a: 7.05, b: 9.95, text: "Ternyata, jeruk itu contohnya, bukti dagangannya segar." },
];
export const KEYWORDS: Sub[] = [
  { a: 0.6, b: 4.8, text: "JERUK TERAKHIR" },
  { a: 7.1, b: 9.95, text: "TERNYATA..." },
];
export const subAt = (t: number) => SUBTITLES.find((s) => t >= s.a && t < s.b);
export const keyAt = (t: number) => KEYWORDS.find((s) => t >= s.a && t < s.b);

// ---------------- foreground ----------------
export type Fg = { a: number; b: number; kit: string; pos: V3; s?: number; yaw?: number };
export const FOREGROUND: Fg[] = [];
