// Timeline of the Senyum short (cartoon-audio-short style, Remotion + bridge engine):
// 7 shots timed to the voice words (words.json, faster-whisper), 68.1 s = 2043 frames @ 30 fps.
// Camera grammar (bridge story): continuous slow push-ins, symmetric smootherstep glides 18-40 f,
// holds creep, rolls of 3-5 deg on drama beats, DOF on close-ups. No hard cuts except place/time jumps.
// Geography (ground y = 0, street along Z): bakso cart at (0,0,0), Darman behind it at (0,0,1.3)
// facing -z; market stalls at x = +/-7; houses at x = +/-12; gang (kid waits) at z = +18;
// bus parked at z = +22, son walks from the bus to the cart in shot 4.
export const FPS = 30;
export const TOTAL = 2043; // 68.1 s
export const D0 = 0; // ground level
export type V3 = [number, number, number];

export const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
export const smooth = (x: number) => { const u = clamp01(x); return u * u * (3 - 2 * u); };
export const easeOut = (u: number) => 1 - (1 - clamp01(u)) ** 4;

// ---------------- shots ----------------
export type Light = "day" | "night";
export type Crowd = "market" | "whisper" | "arrival" | "two" | "none";
export type ShotDef = { id: number; a: number; b: number; light: Light; crowd: Crowd; tau: (t: number) => number };
export const SHOTS: ShotDef[] = [
  { id: 1, a: 0, b: 330, light: "day", crowd: "market", tau: (t) => t }, // hook: the 3-smiles rule
  { id: 2, a: 330, b: 612, light: "day", crowd: "market", tau: (t) => t }, // Darman knows the rule, meets hundreds
  { id: 3, a: 612, b: 1005, light: "day", crowd: "whisper", tau: (t) => t }, // smile 1, smile 2, saved smile, "sombong"
  { id: 4, a: 1005, b: 1377, light: "night", crowd: "arrival", tau: (t) => t }, // night: bus arrives, son walks to the cart
  { id: 5, a: 1377, b: 1584, light: "night", crowd: "two", tau: (t) => t }, // son smiles first, Darman stares
  { id: 6, a: 1584, b: 1746, light: "night", crowd: "two", tau: (t) => t }, // Darman uses his third smile (CU)
  { id: 7, a: 1746, b: TOTAL, light: "night", crowd: "two", tau: (t) => t }, // twist: son saved one smile for his father
];
/** crossfades (frames) at place/time changes; a white 4-frame flash at the day -> night jump */
export const XFADE: Record<number, number> = { 4: 8 };
export const FLASH_AT = 1005;

export const shotAt = (f: number) => SHOTS.find((s) => f >= s.a && f < s.b) ?? SHOTS[SHOTS.length - 1];
/** layers to draw at frame f: base shot, plus the next shot fading in during a crossfade */
export const layersAt = (f: number): { id: number; alpha: number }[] => {
  for (const s of SHOTS) {
    const x = XFADE[s.id];
    if (x && f >= s.a - x / 2 && f < s.a + x / 2) return [{ id: s.id - 1, alpha: 1 }, { id: s.id, alpha: (f - (s.a - x / 2) + 1) / (x + 1) }];
  }
  return [{ id: shotAt(f).id, alpha: 1 }];
};

// ---------------- the son's walk (shot 4): bus door to the cart ----------------
export const SON_X = -1.5; // walks down the street at x = -1.5
export const sonWalkZ = (f: number) => {
  // steps down ~40.0 s (f 1200), reaches the cart ~45.5 s (f 1365)
  const u = smooth((f - 1200) / 165);
  return 19 - 13.5 * u; // z 19 -> 5.5
};
export const CART: V3 = [0, 0, 0];
export const DARMAN: V3 = [0, 0, -1.1]; // in front of the cart, facing the street camera: the cart must never hide him
export const SON_AT_CART: V3 = [-1.2, 0, 0.8]; // at the cart's left end, clear of it from the two-shot cameras
export const KID_AT: V3 = [0, 0, 18];
export const BUS_AT: V3 = [-3, 0, 22];

// ---------------- camera ----------------
export type Cam = { pos: V3; look: V3; fov: number; roll: number };
type Shot = Partial<Cam> & { pos: V3; look: V3 };
type Key = { f: number; dur?: number; cut?: boolean; s: (f: number) => Shot };
/** reference camera ease: symmetric smootherstep */
export const glide = (u: number) => { const x = clamp01(u); return x * x * x * (x * (6 * x - 15) + 10); };
const mix = (a: Cam, b: Cam, k: number): Cam => ({
  pos: a.pos.map((v, i) => v + (b.pos[i] - v) * k) as V3, look: a.look.map((v, i) => v + (b.look[i] - v) * k) as V3,
  fov: a.fov + (b.fov - a.fov) * k, roll: a.roll + (b.roll - a.roll) * k,
});
const full = (c: Shot): Cam => ({ fov: 40, roll: 0, ...c });
const run = (keys: Key[], f: number) => {
  let cur = full(keys[0].s(f));
  for (let i = 1; i < keys.length; i++) {
    const k = keys[i];
    if (f < k.f) break;
    cur = k.cut ? full(k.s(f)) : mix(cur, full(k.s(f)), glide((f - k.f) / (k.dur ?? 24)));
  }
  return cur;
};
/** push-in factor since f0: the subject grows ~rate per frame; `punch` raises it (with 8 f soft edges) */
const pushK = (f: number, f0: number, rate: number, punch = 0, n = 35) => {
  const x = Math.max(0, f - f0);
  let s = rate * x;
  if (punch > rate) for (let i = 0; i < Math.min(x, n); i++) s += (punch - rate) * Math.max(0, Math.min(1, (i + 0.5) / 8, (n - i - 0.5) / 8));
  return Math.exp(-s);
};
/** dolly push: camera slides toward the look point by factor k */
const dolly = (pos: V3, look: V3, k: number, rest: Partial<Cam> = {}): Shot =>
  ({ pos: [look[0] + (pos[0] - look[0]) * k, look[1] + (pos[1] - look[1]) * k, look[2] + (pos[2] - look[2]) * k], look, ...rest });
/** zoom push (camera stays put): tan(fov/2) shrinks by k */
const zoom = (pos: V3, look: V3, fov: number, k: number, rest: Partial<Cam> = {}): Shot =>
  ({ pos, look, fov: (360 / Math.PI) * Math.atan(Math.tan((fov * Math.PI) / 360) * k), ...rest });
/** a roll-only move on top of an existing framing */
const rolled = (s: (f: number) => Shot, roll: number) => (f: number): Shot => ({ ...s(f), roll });

// ---- framings (f -> camera); each pushes in from the frame its key starts ----
// shot 1 (hook): market wide, near-straight down the street (cart centre, gang + kid in the depth) -> push toward the cart -> MS of Darman
const S1a = (f: number) => dolly([2.5, 3.0, -13.5], [0, 1.55, 2], pushK(f, 0, 0.002), { fov: 44 });
const S1b = (f: number) => dolly([1.5, 2.2, -9.5], [-0.2, 1.6, 0], pushK(f, 150, 0.002), { fov: 40 });
const S1c = (f: number) => dolly([0.8, 1.9, -6], [-0.2, 1.6, -0.2], pushK(f, 240, 0.002), { fov: 38 });
// shot 2: MS of Darman serving the crowd -> closer on "cuma tersenyum tiga kali"
const S2a = (f: number) => dolly([2.0, 1.9, -6], [0, 1.55, -0.6], pushK(f, 330, 0.002), { fov: 38 });
const S2b = (f: number) => dolly([1.2, 1.85, -4.6], [0, 1.6, -0.7], pushK(f, 480, 0.002), { fov: 36 });
// shot 3: smile to customer 1 (CU) -> kid waiting at the gang -> Darman holding his third smile, folk whispering
const S3a = (f: number) => dolly([1.8, 1.8, -5.5], [0.45, 1.55, -1.6], pushK(f, 612, 0.0025), { fov: 38 });
const S3b = (f: number) => dolly([0.6, 1.6, 9], [0, 1.05, 18], pushK(f, 690, 0.0015), { fov: 38 });
const S3c = (f: number) => dolly([2.6, 2.0, -6.5], [0, 1.55, -0.6], pushK(f, 780, 0.002), { fov: 38 });
// shot 4 (night): wide of the bus under the street lamps -> tracking side view of the son walking to the cart
const S4a = (f: number) => dolly([6, 3.5, -2], [-2, 1.5, 20], pushK(f, 1005, 0.0016), { fov: 46 });
const S4b = (f: number) => {
  const z = sonWalkZ(f);
  return dolly([SON_X + 6.5, 2.2, z + 2.5], [SON_X, 1.3, z], pushK(f, 1200, 0.0015), { fov: 40 });
};
// shot 5: two-shot, son in front of the cart -> closer on his first smile
const S5a = (f: number) => dolly([-2.0, 2.0, -7.0], [-0.6, 1.5, -0.15], pushK(f, 1377, 0.002), { fov: 38 });
const S5b = (f: number) => dolly([-2.2, 1.75, -3.2], [-1.1, 1.55, 0.8], pushK(f, 1470, 0.002), { fov: 34 });
// shot 6: close-up of Darman, neutral -> warm smile with a roll on "memakai senyum ketiganya"
const S6a = (f: number) => dolly([-0.2, 1.85, -3.4], [0, 1.7, -1.0], pushK(f, 1584, 0.0025), { fov: 32 });
const S6b = (f: number) => dolly([-0.5, 1.85, -3.4], [0, 1.7, -1.0], pushK(f, 1665, 0.002, 0.006, 35), { fov: 31, roll: 0.05 });
// shot 7 (twist): two-shot at the lantern-lit cart -> slow pull-back and crane up
const S7a = (f: number) => dolly([-3.0, 2.3, -8.5], [-0.6, 1.5, -0.15], pushK(f, 1746, 0.0015), { fov: 40 });
const S7b = (f: number) => dolly([-4.5, 3.2, -10], [-0.6, 1.4, -0.1], pushK(f, 1900, 0.0012), { fov: 42 });

const CAMS: Record<number, Key[]> = {
  1: [
    { f: 0, s: S1a },
    { f: 150, dur: 30, s: S1b }, // centred on 165, push toward the cart
    { f: 240, dur: 24, s: S1c }, // centred on 252 ("tidak bisa kembali sampai besok pagi")
  ],
  2: [
    { f: 330, s: S2a },
    { f: 480, dur: 24, s: S2b }, // centred on 492 ("cuma tersenyum tiga kali")
  ],
  3: [
    { f: 612, s: S3a }, // cut to the first customer's smile
    { f: 690, cut: true, s: S3b }, // cut down the street to the waiting kid
    { f: 780, cut: true, s: S3c }, // cut back: Darman holds his third smile, folk whisper
  ],
  4: [
    { f: 1005, s: S4a }, // cut to night: the bus
    { f: 1200, cut: true, s: S4b }, // cut to the son stepping down and walking
  ],
  5: [
    { f: 1377, s: S5a }, // cut to the two-shot at the cart
    { f: 1470, dur: 20, s: S5b }, // centred on 1480 ("tapi dia tersenyum duluan")
  ],
  6: [
    { f: 1584, s: S6a }, // cut to Darman's close-up
    { f: 1665, dur: 24, s: S6b }, // centred on 1677 ("memakai senyum ketiganya"): push + roll
  ],
  7: [
    { f: 1746, s: S7a }, // cut to the twist two-shot
    { f: 1900, dur: 40, s: S7b }, // slow pull-back on "satu senyum, untuk ayahnya"
  ],
};
export const camAt = (id: number, f: number): Cam => run(CAMS[id], f);
/** frame at which the current key's move has finished (for picking billboard views per key, not per frame) */
export const keyEnd = (id: number, f: number) => {
  let e = 0;
  for (const k of CAMS[id]) if (f >= k.f) e = k.f + (k.cut ? 0 : k.dur ?? 24);
  return Math.max(f, e);
};

// ---------------- lens: depth of field ----------------
export type Dof = { f: number; dur?: number; cInf: number; focus?: (f: number) => V3 };
const darmanEyes: V3 = [0, 1.7, -1.0];
const sonEyes: V3 = [-1.2, 1.65, 0.8];
const kidAt: V3 = [0, 1.0, 18];
export const DOF: Dof[] = [
  { f: 0, cInf: 0 }, // market wide (establishing, sharp)
  { f: 240, dur: 24, cInf: 10, focus: () => darmanEyes }, // MS of Darman
  { f: 330, cInf: 10, focus: () => darmanEyes }, // serving the crowd
  { f: 612, cInf: 14, focus: () => darmanEyes }, // first smile CU
  { f: 690, cInf: 12, focus: () => kidAt }, // the waiting kid
  { f: 780, cInf: 10, focus: () => darmanEyes }, // holding the third smile
  { f: 1005, cInf: 0 }, // night bus wide
  { f: 1200, dur: 30, cInf: 12, focus: (f) => [SON_X, 1.5, sonWalkZ(f)] }, // tracking the son
  { f: 1377, cInf: 12, focus: () => sonEyes }, // two-shot
  { f: 1470, dur: 20, cInf: 14, focus: () => sonEyes }, // his first smile
  { f: 1584, cInf: 16, focus: () => darmanEyes }, // the third smile CU
  { f: 1746, cInf: 10, focus: () => [-0.6, 1.6, -0.15] }, // twist two-shot
];
export const dofAt = (f: number) => {
  let i = 0; while (i + 1 < DOF.length && f >= DOF[i + 1].f) i++;
  const d = DOF[i], p = DOF[Math.max(0, i - 1)];
  const k = d.dur ? Math.min(1, (f - d.f) / d.dur) : 1;
  return { cInf: p.cInf + (d.cInf - p.cInf) * k, focus: d.focus };
};
/** what the lens focuses on (DOF): the DOF table's focus point, else the camera look point */
export const focusAt = (id: number, f: number): V3 => {
  const d = dofAt(f);
  return d.focus ? d.focus(f) : camAt(id, f).look;
};

/** near framing objects: none (no Kenney props available); the cart itself frames shots 5-7 */
export type Fg = { a: number; b: number; kit: string; pos: V3; s?: number; yaw?: number };
export const FOREGROUND: Fg[] = [];
