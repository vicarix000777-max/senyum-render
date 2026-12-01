// Our cast as lit flat sprites in the 3D world. Same engine as the test video (Pool/Actor/Fx, Pen
// drawings), new characters designed fresh for this story (standing rule 14 — NEVER presets):
//   Ibu (purple kebaya + brown sarong, grey-streaked bun), anak (red shirt, kid build),
//   tetangga pria (blue shirt, GREEN CAP — not a tall hat, thin moustache),
//   tetangga wanita (yellow headscarf — new "scarf" hat in toon.ts, rose jacket + yellow dress),
//   Ayah (white shirt + sarong, straw cap, thin moustache, stout build, flashback only).
// Mouth movement = expression animation only (standing rule 12): expressions swap across beats with a
// blink across each swap (lidAt); no lip-sync, no character dialogue.
import * as THREE from "three";
import {
  Pen, bodyFront, bodySide, fxShadow, fxContact,
  Outfit, Expr, FrontOpts, SideOpts,
} from "./toon";
import {
  FPS, D0, SHOTS, clamp01, smooth,
  CHAIR_EMPTY, CHAIR_IBU,
  NEIGH_MAN_3, NEIGH_WOMAN_3, CHILD_4, IBU_4, IBU_5, NEIGH_MAN_6, NEIGH_WOMAN_6,
  AYAH_7, IBU_7, IBU_8,
} from "./story";
import { LIGHTS } from "./lights";
import { NOINK } from "./ink";
import { cardShade, blobMaterial, CARD_K } from "./cardshade";

// ---------------- canvas pool ----------------
type Entry = { cv: HTMLCanvasElement; tex: THREE.CanvasTexture; w: number; h: number };
export type Req = { key: string; w: number; h: number; k: number; draw: (p: Pen) => void; tex?: THREE.CanvasTexture };
const makeEntry = (w: number, h: number): Entry => {
  const cv = document.createElement("canvas");
  cv.width = w; cv.height = h;
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
  return { cv, tex, w, h };
};
export class Pool {
  private live = new Map<string, Entry>();
  private free: Entry[] = [];
  private reqs: Req[] = [];
  req(key: string, w: number, h: number, k: number, draw: (p: Pen) => void) {
    const r: Req = { key: `${w}x${h}|${key}`, w, h, k, draw };
    this.reqs.push(r);
    return r;
  }
  flush() {
    const want = new Map<string, Req[]>();
    for (const r of this.reqs) { const l = want.get(r.key); if (l) l.push(r); else want.set(r.key, [r]); }
    for (const [key, e] of this.live) if (!want.has(key)) { this.live.delete(key); this.free.push(e); }
    for (const [key, rs] of want) {
      let e = this.live.get(key);
      if (!e) {
        const r = rs[0], i = this.free.findIndex((x) => x.w === r.w && x.h === r.h);
        e = i >= 0 ? this.free.splice(i, 1)[0] : makeEntry(r.w, r.h);
        const g = e.cv.getContext("2d")!;
        g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, e.w, e.h); g.setTransform(r.k, 0, 0, r.k, 0, 0);
        r.draw(new Pen(g));
        e.tex.needsUpdate = true;
        this.live.set(key, e);
      }
      for (const r of rs) r.tex = e.tex;
    }
    this.reqs = [];
  }
}

// ---------------- sprite meshes ----------------
const blank = (() => { const c = document.createElement("canvas"); c.width = c.height = 2; return new THREE.CanvasTexture(c); })();
export const SU = 0.00216; // metres per design unit: 1000 units = 2.16 m
export const SU_SWING = 2.3 / 1830;
const BODY = (() => { const g = new THREE.PlaneGeometry(600 * SU, 1000 * SU); g.translate(0, (975 - 500) * SU, 0); return g; })();
const CARD = new THREE.PlaneGeometry(1, 1);
const ROOTS = new Set<THREE.Object3D>();

export class Actor {
  mesh: THREE.Mesh; mat: THREE.MeshLambertMaterial; dmat: THREE.MeshDepthMaterial; r: Req | null = null;
  constructor(parent: THREE.Object3D, geo: THREE.BufferGeometry = BODY) {
    this.mat = cardShade(new THREE.MeshLambertMaterial({ map: blank, alphaTest: 0.5, side: THREE.DoubleSide }));
    this.mat.alphaToCoverage = false;
    this.dmat = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: blank, alphaTest: 0.5, side: THREE.DoubleSide });
    this.mesh = new THREE.Mesh(geo, this.mat);
    this.mesh.customDepthMaterial = this.dmat;
    this.mesh.onBeforeRender = (r) => { const rt = r.getRenderTarget(); CARD_K.uPx.value = (rt ? rt.height : r.domElement.height) / 1920; };
    this.mesh.castShadow = false; this.mesh.receiveShadow = true; this.mesh.visible = false;
    this.mesh.rotation.order = "YXZ"; this.mesh.renderOrder = 1; this.mesh.layers.set(NOINK);
    parent.add(this.mesh);
    ROOTS.add(parent);
  }
  bind() { const t = this.r?.tex; if (t) { this.mat.map = t; this.dmat.map = t; } }
}
export class Fx {
  mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial; soft: THREE.MeshBasicMaterial; blob: THREE.MeshBasicMaterial; r: Req | null = null;
  constructor(parent: THREE.Object3D) {
    this.mat = new THREE.MeshBasicMaterial({ map: blank, alphaTest: 0.5, side: THREE.DoubleSide });
    this.mat.alphaToCoverage = false;
    this.soft = new THREE.MeshBasicMaterial({ map: blank, transparent: true, depthWrite: false, side: THREE.DoubleSide });
    this.blob = blobMaterial(blank);
    this.mesh = new THREE.Mesh(CARD, this.mat);
    this.mesh.visible = false; this.mesh.layers.set(NOINK);
    parent.add(this.mesh);
  }
  use(soft: boolean) { this.mesh.material = soft ? this.soft : this.mat; }
  bind() {
    const t = this.r?.tex;
    if (!t) return;
    if (this.r!.key.includes("|blob|")) {
      if (t.generateMipmaps) { t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; t.needsUpdate = true; }
      this.blob.map = t; this.mesh.material = this.blob; this.mesh.renderOrder = 0.5;
    }
    else { this.mat.map = t; this.soft.map = t; this.mesh.renderOrder = 0; }
  }
}

// ---------------- placements ----------------
export type Place = {
  key: string; draw: (p: Pen) => void; x: number; y: number; z: number;
  scale?: number; mirror?: boolean; yaw?: number; geo?: "body" | "swing"; roll?: number; size?: [number, number, number];
};
export type FxPlace = { key: string; cw: number; ch: number; draw: (p: Pen) => void; x: number; y: number; z: number; w: number; h: number; flat?: boolean; rot?: number; soft?: boolean };
export type CamInfo = { pos: THREE.Vector3; right: THREE.Vector3; sun?: THREE.Vector3 };

const hh = (i: number, s = 0) => { const v = Math.sin(i * 127.1 + s * 311.7) * 43758.5453; return v - Math.floor(v); };
const q = (v: number, n = 120) => Math.round(v * n) / n;
const seedOf = (i: number) => ((i * 5 + 3) % 7) + 1;
const tier = (d: number): [number, number, number] =>
  d < 3.2 ? [1800, 3000, 3.0] : d < 6.5 ? [1080, 1800, 1.8] : d < 16 ? [480, 800, 0.8] : [240, 400, 0.4];

// ---------------- light ----------------
const SUN = new THREE.Vector3(0.5, 0.75, -0.4).normalize();
const tmp = new THREE.Vector3();
let LNAME: "day" | "golden" | "dusk" | "night" = "day";
const sunOf = (root: THREE.Object3D) => {
  let s: THREE.DirectionalLight | null = null;
  root.traverse((o) => { if (!s && o instanceof THREE.DirectionalLight && o.castShadow) s = o; });
  return s as THREE.DirectionalLight | null;
};
const findSun = (cam: CamInfo, out: THREE.Vector3) => {
  if (cam.sun) return out.copy(cam.sun).normalize();
  let best: THREE.DirectionalLight | null = null, err = Infinity;
  for (const r of ROOTS) {
    if (!r.parent) continue;
    const s = sunOf(r);
    if (!s) continue;
    const d = tmp.copy(s.target.position).sub(cam.pos), e = Math.abs(d.dot(cam.right)) / (d.length() || 1);
    if (e < err) { err = e; best = s; }
  }
  return best ? out.copy(best.position).sub(best.target.position).normalize() : out;
};
const light2D = (cam: CamInfo, mirror: boolean) => {
  const sx = SUN.dot(cam.right) * (mirror ? -1 : 1), sy = -SUN.y;
  return Math.round(Math.atan2(sy, sx) / (Math.PI / 4)) * (Math.PI / 4);
};

const viewOf = (cam: CamInfo, x: number, z: number, dx: number, dz: number) => {
  const tx = cam.pos.x - x, tz = cam.pos.z - z, tl = Math.hypot(tx, tz) || 1;
  const c = (tx * dx + tz * dz) / tl;
  return { side: c < 0.57, mirror: dx * cam.right.x + dz * cam.right.z < 0, fs: Math.round(Math.sqrt(Math.max(0, 1 - c * c)) * 20) / 20 };
};

// ---------------- life: blinks and reaction timing ----------------
const LEAD = 2 / FPS;
const LID = [0.5, 1, 1, 0.5];
const lidAt = (t: number, i: number, swaps: number[] = []) => {
  const f = Math.round(t * FPS);
  for (const ts of swaps) { const k = f - Math.round((ts - LEAD) * FPS) + 1; if (k >= 0 && k < 4) return LID[k]; }
  let s = Math.round(-60 * hh(i, 9));
  for (let n = 0; s <= f && n < 400; n++) {
    const k = f - s;
    if (k >= 0 && k < 4) return LID[k];
    s += Math.round(15 + 54 * hh(i * 31 + n, 13));
  }
  return 0;
};
const fkey = (o: object) => JSON.stringify(o, (_k, v) => (typeof v === "number" ? q(v) : v));

type Who = { i: number; o: Outfit; okey: string };
const person = (cam: CamInfo, who: Who, x: number, y: number, z: number, view: { side: boolean; mirror: boolean }, fo: FrontOpts, so: SideOpts, scale = 1): Place & { tierKey: string } => {
  const d = cam.pos.distanceTo(tmp.set(x, y + 1.2, z)) / scale;
  const [w, h, k] = tier(d);
  const mirror = view.side && view.mirror, light = light2D(cam, mirror), seed = seedOf(who.i);
  const f2: FrontOpts = { ...fo, light, seed }, s2: SideOpts = { ...so, light, seed };
  const key = view.side ? `S|${who.okey}|${fkey(s2)}` : `F|${who.okey}|${fkey(f2)}`;
  return {
    key, x, y, z, scale, mirror, tierKey: `${w}`,
    draw: (p) => (view.side ? bodySide(p, who.o, s2) : bodyFront(p, who.o, f2)),
    size: [w, h, k],
  };
};

const CONTACT: Record<"day" | "golden" | "dusk" | "night", [number, number, number]> = { day: [0.2, 0.21, 0.33], golden: [0.24, 0.2, 0.33], dusk: [0.24, 0.2, 0.33], night: [0.08, 0.09, 0.16] };
const TAIL: [number, number, number] = [0.42, 0.44, 0.62];
const toSrgb = (v: number) => { const c = clamp01(v); return c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055; };
const hexOf = (c: [number, number, number], k: number) => "#" + c.map((v) => Math.round(255 * toSrgb(1 - (1 - v) * k)).toString(16).padStart(2, "0")).join("");
const blob = (out: Stage, x: number, y: number, z: number, sc = 1, k = 1) => {
  const hl = Math.hypot(SUN.x, SUN.z) || 1, ox = -SUN.x / hl, oz = -SUN.z / hl, rot = Math.atan2(-ox, -oz);
  if (LNAME === "day") {
    const el = Math.asin(Math.min(0.99, Math.max(0.1, SUN.y)));
    const len = Math.min(2.4, Math.max(0.5, 1.6 / Math.tan(el))) * sc, h = len + 0.55 * sc, c = 0.3 * h;
    const tc = hexOf(TAIL, k);
    out.fx.push({ key: `blob|shadow|${tc}`, cw: 128, ch: 256, draw: (p) => fxShadow(p, tc), x: x + ox * c, y: y + 0.018, z: z + oz * c,
      w: 0.72 * sc, h, flat: true, rot });
  }
  const cc = hexOf(CONTACT[LNAME], k);
  out.fx.push({ key: `blob|contact|${cc}`, cw: 128, ch: 128, draw: (p) => fxContact(p, cc), x: x + ox * 0.03 * sc, y: y + 0.022, z: z + oz * 0.03 * sc,
    w: 0.52 * sc, h: 0.4 * sc, flat: true, rot });
};

// ---------------- crowd by shot ----------------
export type Stage = { places: Place[]; fx: FxPlace[] };

// ---------------- KURSI KOSONG cast (fresh designs, no presets) ----------------
const IBU: Outfit = { jacket: "#8a5ac9", pants: "#6a4a30", boots: "#5a3b2a", hat: "hair", hair: "#7a6a58", skin: "#f5c9a0", dress: "#6a4a30" };
const ANAK: Outfit = { jacket: "#d93b3b", pants: "#3b5b9a", boots: "#3a3230", hat: "hair", hair: "#2a2018", build: "kid" };
const TETANGGA_PRIA: Outfit = { jacket: "#3f6fb5", pants: "#3b3f52", boots: "#4a3426", hat: "cap", cap: "#2f7a4f", moustache: "#4a3020" };
const TETANGGA_WANITA: Outfit = { jacket: "#c25a7a", pants: "#3b3f52", boots: "#4a3426", hat: "scarf", scarf: "#d9a441", dress: "#d9a441" };
const AYAH: Outfit = { jacket: "#f2ead8", pants: "#6a5a4a", boots: "#5a3b2a", hat: "cap", cap: "#d9b96a", moustache: "#3a2a1a", build: "stout" };

// gentle breathing bob so a locked shot never freezes between blinks (skill 4.5)
const bob = (t: number, ph = 0, amp = 0.012) => amp * Math.sin(t * Math.PI + ph);

// ---- shot 3: neighbours whispering at the fence, face to face (profile), leaning in ----
const neighboursWhisper = (cam: CamInfo, t: number, out: Stage) => {
  const vM = viewOf(cam, NEIGH_MAN_3[0], NEIGH_MAN_3[2], 1, 0);
  const foM: FrontOpts = { mode: "stand", expr: "dazed", blink: lidAt(t, 3) }; // spiral eyes: "keramat?"
  const soM: SideOpts = { mode: "stand", expr: "dazed", blink: lidAt(t, 3) };
  const pM = person(cam, { i: 3, o: TETANGGA_PRIA, okey: "tetangga-pria" }, NEIGH_MAN_3[0], D0 + bob(t), NEIGH_MAN_3[2], vM, foM, soM, 1.0);
  out.places.push({ ...pM, roll: 0.06 }); // leaning in toward her
  blob(out, NEIGH_MAN_3[0], D0, NEIGH_MAN_3[2], 1.0);
  const vW = viewOf(cam, NEIGH_WOMAN_3[0], NEIGH_WOMAN_3[2], -1, 0);
  const foW: FrontOpts = { mode: "stand", expr: "nervous", blink: lidAt(t, 4) };
  const soW: SideOpts = { mode: "stand", expr: "nervous", blink: lidAt(t, 4) };
  const pW = person(cam, { i: 4, o: TETANGGA_WANITA, okey: "tetangga-wanita" }, NEIGH_WOMAN_3[0], D0 + bob(t, 1.3), NEIGH_WOMAN_3[2], vW, foW, soW, 1.0);
  out.places.push({ ...pW, roll: -0.06 }); // leaning in toward him
  blob(out, NEIGH_WOMAN_3[0], D0, NEIGH_WOMAN_3[2], 1.0);
};

// ---- shot 4: the child creeps toward the hero chair; Ibu holds him back gently ----
// (start x -1.9, not -2.3: the child must be in frame from the shot's first frame — at -2.3 he
// walked in from off-frame while the narration already talked about him)
const CHILD_WALK_A = 20.5, CHILD_WALK_B = 24.0, CHILD_X0 = -1.9, CHILD_X1 = -1.6;
const childX = (t: number) => CHILD_X0 + (CHILD_X1 - CHILD_X0) * smooth((t - CHILD_WALK_A) / (CHILD_WALK_B - CHILD_WALK_A));
const child = (cam: CamInfo, t: number, out: Stage) => {
  const x = childX(t);
  const v = viewOf(cam, x, CHILD_4[2], 1, 0); // walking +x toward the chair
  const phase = (x - CHILD_X0) / 0.4; // one full step cycle per 0.4 m (short creep, legs must still visibly step)
  // "oh" moment: smile while creeping, shocked "O" when Ibu's hand stops him (~23 s)
  const expr: Expr = t < 23.0 ? "smile" : "shock";
  const fo: FrontOpts = { mode: "march", phase, expr, blink: lidAt(t, 5, [23.0]) };
  const so: SideOpts = { mode: "march", phase, expr, blink: lidAt(t, 5, [23.0]) };
  out.places.push(person(cam, { i: 5, o: ANAK, okey: "anak" }, x, D0, CHILD_4[2], v, fo, so, 1.0));
  blob(out, x, D0, CHILD_4[2], 0.85);
};
const ibuStopsChild = (cam: CamInfo, t: number, out: Stage) => {
  const v = viewOf(cam, IBU_4[0], IBU_4[2], -1, 0); // facing -x, toward the child
  // arm reaches out as the child gets close (pose ramps 21.5-23 s), hand toward the child's shoulder.
  // hand x=480: Ibu is mirrored (she faces -x, screen-left), so the canvas-RIGHT hand lands
  // screen-left, toward the child. (x=140 was canvas-left = screen-right: the arm pointed away
  // from the child, off the frame edge.)
  const pose = clamp01((t - 21.5) / 1.5);
  const fo: FrontOpts = { mode: "stand", expr: "smile_closed", blink: lidAt(t, 1) };
  const so: SideOpts = { mode: "push", pose, hand: [480, 520], expr: "smile_closed", blink: lidAt(t, 1) };
  out.places.push(person(cam, { i: 1, o: IBU, okey: "ibu" }, IBU_4[0], D0 + bob(t), IBU_4[2], v, fo, so, 1.0));
  blob(out, IBU_4[0], D0, IBU_4[2], 1.0);
};

// ---- shot 5: Ibu behind the tea table, pouring (front view, gentle smile) ----
const ibuPours = (cam: CamInfo, t: number, out: Stage) => {
  const fo: FrontOpts = { mode: "stand", expr: "smile_closed", blink: lidAt(t, 1), tilt: 3 }; // leaning over the teapot
  out.places.push(person(cam, { i: 1, o: IBU, okey: "ibu" }, IBU_5[0], D0 + bob(t), IBU_5[2], { side: false, mirror: false }, fo, {}, 1.0));
  blob(out, IBU_5[0], D0, IBU_5[2], 1.0);
};

// ---- shot 6: neighbours at the fence, pointing at the house; she shakes her head ----
const neighboursPoint = (cam: CamInfo, t: number, out: Stage) => {
  const vM = viewOf(cam, NEIGH_MAN_6[0], NEIGH_MAN_6[2], 1, 0); // facing +x, toward the house
  const foM: FrontOpts = { mode: "stand", expr: "stern", blink: lidAt(t, 3) };
  const soM: SideOpts = { mode: "push", pose: 0.8, hand: [520, 450], expr: "stern", blink: lidAt(t, 3) };
  out.places.push(person(cam, { i: 3, o: TETANGGA_PRIA, okey: "tetangga-pria" }, NEIGH_MAN_6[0], D0 + bob(t), NEIGH_MAN_6[2], vM, foM, soM, 1.0));
  blob(out, NEIGH_MAN_6[0], D0, NEIGH_MAN_6[2], 1.0);
  const vW = viewOf(cam, NEIGH_WOMAN_6[0], NEIGH_WOMAN_6[2], 1, 0);
  const foW: FrontOpts = { mode: "stand", expr: "nervous", blink: lidAt(t, 4) };
  const soW: SideOpts = { mode: "stand", expr: "nervous", blink: lidAt(t, 4) };
  const pW = person(cam, { i: 4, o: TETANGGA_WANITA, okey: "tetangga-wanita" }, NEIGH_WOMAN_6[0], D0 + bob(t, 1.3), NEIGH_WOMAN_6[2], vW, foW, soW, 1.0);
  out.places.push({ ...pW, roll: 0.05 * Math.sin(t * Math.PI * 2 * 0.8) }); // shaking her head
  blob(out, NEIGH_WOMAN_6[0], D0, NEIGH_WOMAN_6[2], 1.0);
};

// ---- shot 7 (flashback): Ayah in the hero chair laughing, Ibu beside him laughing ----
const ayahLaughs = (cam: CamInfo, t: number, out: Stage) => {
  const fo: FrontOpts = { mode: "chair", expr: "laugh", blink: lidAt(t, 6) };
  out.places.push(person(cam, { i: 6, o: AYAH, okey: "ayah" }, AYAH_7[0], D0 + bob(t, 0, 0.008), AYAH_7[2], { side: false, mirror: false }, fo, {}, 1.0));
  blob(out, AYAH_7[0], D0, AYAH_7[2], 1.0);
};
const ibuLaughs = (cam: CamInfo, t: number, out: Stage) => {
  const fo: FrontOpts = { mode: "stand", expr: "laugh", blink: lidAt(t, 1) };
  out.places.push(person(cam, { i: 1, o: IBU, okey: "ibu" }, IBU_7[0], D0 + bob(t, 0.7), IBU_7[2], { side: false, mirror: false }, fo, {}, 1.0));
  blob(out, IBU_7[0], D0, IBU_7[2], 1.0);
};

// ---- shots 8-9: Ibu in the second chair, peaceful; her smile warms at "Ternyata" (48.46 s) ----
const ibuTwist = (cam: CamInfo, t: number, out: Stage) => {
  const expr: Expr = t < 48.46 ? "smile_closed" : "relief"; // gentle smile -> warm relief at the twist
  const fo: FrontOpts = { mode: "chair", expr, blink: lidAt(t, 1, [48.46]) };
  out.places.push(person(cam, { i: 1, o: IBU, okey: "ibu" }, IBU_8[0], D0 + bob(t, 0, 0.008), IBU_8[2], { side: false, mirror: false }, fo, {}, 1.0));
  blob(out, IBU_8[0], D0, IBU_8[2], 1.0);
};

/** everything with a face in shot `id` at time t (seconds) */
export const stage = (id: number, t: number, cam: CamInfo): Stage => {
  const out: Stage = { places: [], fx: [] };
  const s = SHOTS[id - 1];
  LNAME = s.light;
  findSun(cam, SUN);
  if (id === 3) neighboursWhisper(cam, t, out);
  if (id === 4) { child(cam, t, out); ibuStopsChild(cam, t, out); }
  if (id === 5) ibuPours(cam, t, out);
  if (id === 6) neighboursPoint(cam, t, out);
  if (id === 7) { ayahLaughs(cam, t, out); ibuLaughs(cam, t, out); }
  if (id === 8 || id === 9) ibuTwist(cam, t, out);
  return out;
};
export { FPS };
