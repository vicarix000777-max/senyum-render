// KURSI KOSONG (60.89 s, 1827 frames @ 30 fps) — "Di Desaku, Kursi Kosong di Depan Rumah Tidak Boleh
// Diduduki... Kenapa?" (gaya naskah Bang Lucky, video cartoon-audio-short).
// Standing rules: 9 shots, HARD CUTS only (no crossfade, no flash), LOCKED camera per shot, shots 5-10 s
// (closing shot 4.5 s), ends on the twist shot, DOF blur kept, subtitles word-by-word pop (rule 1, demo v5),
// big centre keywords per beat (TERNYATA... yellow, the rest white).
// Word timing: faster-whisper (tiny, id) on narasi-full.mp3, reconciled to the approved script text
// (see timing.ts). Shot cuts sit at the midpoints of the inter-sentence gaps.
import { SHOT_FRAMES } from "./timing";

export const FPS = 30;
export const TOTAL = 1827; // 60.89 s
export const D0 = 0; // ground level
export type V3 = [number, number, number];

export const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
export const smooth = (x: number) => { const u = clamp01(x); return u * u * (3 - 2 * u); };

// ---------------- shots ----------------
export type Light = "day" | "golden" | "dusk";
export type ShotDef = { id: number; a: number; b: number; light: Light };
export const SHOTS: ShotDef[] = SHOT_FRAMES.map(([a, b], i) => ({
  id: i + 1, a, b,
  light: i + 1 === 7 ? "golden" : i + 1 >= 8 ? "dusk" : "day", // shot 7: flashback sunset; 8-9: dusk
}));
export const shotAt = (f: number) => SHOTS.find((s) => f >= s.a && f < s.b) ?? SHOTS[SHOTS.length - 1];

// ---------------- staging positions ----------------
// The yard: main house front at z = -6 (door faces +z), two wooden chairs at z = -3.2 facing the
// road/camera, tea table between them, fence at z = +1.8, dirt road along x at z = +4..+7.
export const CHAIR_EMPTY: V3 = [-0.95, 0, -3.2]; // the hero chair — never sat on
export const CHAIR_IBU: V3 = [0.95, 0, -3.2];    // the second chair — Ibu sits here in the twist
export const TEA_TABLE: V3 = [0, 0, -2.9];       // small table between the chairs: teapot + 2 glasses
export const FENCE_Z = 1.8;
export const NEIGH_MAN_3: V3 = [-1.3, 0, 2.4];   // shot 3: whispering at the fence, facing each other
export const NEIGH_WOMAN_3: V3 = [-0.3, 0, 2.4];
export const CHILD_4: V3 = [-1.6, 0, -2.5];      // shot 4: child walking to the hero chair
export const IBU_4: V3 = [0.3, 0, -2.4];         // Ibu stops him (side view, arm out)
export const IBU_5: V3 = [0.35, 0, -3.5];        // shot 5: Ibu behind the tea table, pouring
export const NEIGH_MAN_6: V3 = [-4.2, 0, 2.0];   // shot 6: neighbours at the fence, pointing at the house
export const NEIGH_WOMAN_6: V3 = [-5.2, 0, 2.0]; // (was same x as the man — she was hidden behind him)
export const AYAH_7: V3 = [-0.95, 0, -3.2];      // shot 7 (flashback): Ayah in the hero chair
export const IBU_7: V3 = [0.3, 0, -2.9];
export const IBU_8: V3 = [0.95, 0, -3.2];        // shots 8-9: Ibu in the second chair
/** tea pour (shot 5): the stream is visible while Ibu pours, ~27.5-31.5 s */
export const POUR_A = 27.5 * FPS;
export const POUR_B = 31.5 * FPS;

// ---------------- camera: LOCKED per shot (standing rule 10) ----------------
export type Cam = { pos: V3; look: V3; fov: number; roll: number };
const CAMS: Record<number, Cam> = {
  // 1: close-up hook of the empty chair (afternoon light) — framed left so the tea table stays out of frame
  1: { pos: [-1.15, 1.2, -0.2], look: [-1.15, 0.82, -3.2], fov: 38, roll: 0 },
  // 2: wide of the yard — chair facing the road, house behind. look.y 0.9 -> 0.5 (round 3):
  // pitches the camera down so the fence top rail moves up off the subtitle band
  // (it crossed the subtitle text at ~y1490 in still f0281).
  2: { pos: [0, 2.6, 6.0], look: [0, 0.5, -4.5], fov: 46, roll: 0 },
  // 3: neighbours whispering at the fence (camera on the house side, looking out) — pulled back
  // and aimed lower so their feet stay in frame (was: feet cut off at the bottom edge)
  3: { pos: [-0.8, 1.55, -1.8], look: [-0.8, 1.05, 2.4], fov: 40, roll: 0 },
  // 4: child walks to the chair, Ibu stops him (both in profile) — pulled back + wider so the
  // child (left edge) and Ibu (right edge) are both fully in frame
  4: { pos: [-0.8, 1.8, 3.0], look: [-0.8, 1.05, -2.5], fov: 46, roll: 0 },
  // 5: Ibu pouring tea at the table, empty chair in frame — fov 44 so the chair (left edge) and
  // Ibu (right edge) both clear the frame sides
  5: { pos: [0, 1.6, 1.0], look: [-0.3, 0.95, -3.0], fov: 44, roll: 0 },
  // 6: neighbours at the fence, pointing toward the house (camera on the side).
  // look.y 1.4 -> 1.6 (round 3): pitches the camera up so the fence lower rail moves down
  // below the subtitle band (it crossed the subtitle text at ~y1480 in still f1149).
  6: { pos: [-4.7, 1.7, -2.8], look: [-4.7, 1.6, 2.2], fov: 42, roll: 0 },
  // 7: flashback — Ayah in the chair laughing, Ibu beside him, sunset — pulled back + wider so
  // Ayah (left edge) and Ibu (right edge) are both fully in frame
  7: { pos: [-0.2, 1.6, 1.0], look: [-0.4, 1.0, -3.0], fov: 46, roll: 0 },
  // 8: twist — Ibu in the second chair, empty chair beside her, two glasses between them, dusk —
  // pulled back so neither chair is cut off at the frame sides
  8: { pos: [0, 1.7, 2.0], look: [0, 0.95, -3.2], fov: 46, roll: 0 },
  // 9: closing — same scene, wider, calm
  9: { pos: [0, 2.0, 3.2], look: [0, 0.9, -3.2], fov: 46, roll: 0 },
};
export const camAt = (id: number, _f: number): Cam => CAMS[id];

// ---------------- lens: depth of field (kept — Klip rejected sharp backgrounds) ----------------
export type Dof = { cInf: number; focus: V3 };
const DOF: Record<number, Dof> = {
  1: { cInf: 12, focus: [-0.95, 0.9, -3.2] },  // the empty chair
  2: { cInf: 8, focus: [-0.95, 0.9, -3.2] },   // yard wide, mild blur
  3: { cInf: 12, focus: [-0.8, 1.5, 2.4] },    // the whispering neighbours
  4: { cInf: 12, focus: [-0.8, 1.2, -2.5] },   // child + Ibu
  5: { cInf: 14, focus: [-0.1, 1.0, -3.0] },   // Ibu + tea table
  6: { cInf: 12, focus: [-4.7, 1.5, 2.0] },    // the pointing neighbours
  7: { cInf: 14, focus: [-0.95, 1.1, -3.2] },  // Ayah laughing
  8: { cInf: 12, focus: [0, 1.0, -3.2] },      // between the two chairs
  9: { cInf: 8, focus: [0, 1.0, -3.2] },        // closing wide, mild blur
};
export const dofAt = (f: number) => DOF[shotAt(f).id];
export const focusAt = (_id: number, f: number): V3 => dofAt(f).focus;

// ---------------- keywords (standing rule 1 + 4): big centre, TERNYATA... yellow, rest white ----------------
export type Key = { a: number; b: number; text: string; yellow: boolean };
export const KEYWORDS: Key[] = [
  { a: 0.4, b: 5.8, text: "KURSI KOSONG", yellow: false },
  { a: 6.4, b: 12.6, text: "MENUNGGU", yellow: false },
  { a: 13.2, b: 19.7, text: "KERAMAT?", yellow: false },
  { a: 20.3, b: 26.5, text: "JANGAN DUDUK", yellow: false },
  { a: 27.1, b: 34.6, text: "DUA GELAS", yellow: false },
  { a: 35.2, b: 41.6, text: "ANEH?", yellow: false },
  { a: 42.2, b: 48.2, text: "AYAH", yellow: false },
  { a: 48.7, b: 56.2, text: "TERNYATA...", yellow: true },
  { a: 56.8, b: 60.7, text: "TIDAK PERNAH PERGI", yellow: false },
];
export const keyAt = (t: number) => KEYWORDS.find((s) => t >= s.a && t < s.b);

// ---------------- foreground ----------------
export type Fg = { a: number; b: number; kit: string; pos: V3; s?: number; yaw?: number };
export const FOREGROUND: Fg[] = [];
