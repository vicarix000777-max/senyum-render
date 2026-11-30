// Our cast as lit flat sprites in the 3D world. Each frame every character asks for a drawing (a key + a draw call);
// the pool keeps one canvas per distinct drawing, so soldiers marching in step share canvases (7 head shapes x 4
// outfits). Characters are yaw-only billboards shaded by cardShade() (scene tint, bright floor, side gradient toward
// the sun, painted crescent in the drawing); standing ones get a soft multiply contact blob. Effects are unlit cards.
// Cards, effects and blobs live on the NOINK layer so the world ink pass never outlines their quads.
import * as THREE from "three";
import {
  Pen, bodyFront, bodySide, townsfolk, DARMAN, SON, KID, fxPuff, fxRing, fxShadow, fxContact,
  Outfit, Expr, FrontOpts, SideOpts,
} from "./toon";
import {
  FPS, D0, SHOTS, clamp01, smooth, SON_X, sonWalkZ, DARMAN as DARMAN_AT, SON_AT_CART, KID_AT,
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
export const SU_SWING = 2.3 / 1830; // swing canvas: rope of 1830 units = 2.3 m
const BODY = (() => { const g = new THREE.PlaneGeometry(600 * SU, 1000 * SU); g.translate(0, (975 - 500) * SU, 0); return g; })();
const CARD = new THREE.PlaneGeometry(1, 1);
/** world roots that hold actors (to find the scene's sun when world.ts does not pass it) */
const ROOTS = new Set<THREE.Object3D>();

/** lit flat character: cardShade() material, receives shadows (dims to the bright floor only), casts its silhouette
 *  when world.ts says so (golden). Drawn after the contact blobs (renderOrder 1). */
export class Actor {
  mesh: THREE.Mesh; mat: THREE.MeshLambertMaterial; dmat: THREE.MeshDepthMaterial; r: Req | null = null;
  constructor(parent: THREE.Object3D, geo: THREE.BufferGeometry = BODY) {
    this.mat = cardShade(new THREE.MeshLambertMaterial({ map: blank, alphaTest: 0.5, side: THREE.DoubleSide }));
    this.mat.alphaToCoverage = false; // A2C + MSAA left 1 px sky-depth seams on blurred far cards (POST)
    this.dmat = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: blank, alphaTest: 0.5, side: THREE.DoubleSide });
    this.mesh = new THREE.Mesh(geo, this.mat);
    this.mesh.customDepthMaterial = this.dmat;
    // rim width is in output pixels: tell the card shader the render height (1920 = 1080 x 1920 frame)
    this.mesh.onBeforeRender = (r) => { const rt = r.getRenderTarget(); CARD_K.uPx.value = (rt ? rt.height : r.domElement.height) / 1920; };
    this.mesh.castShadow = false; this.mesh.receiveShadow = true; this.mesh.visible = false;
    this.mesh.rotation.order = "YXZ"; this.mesh.renderOrder = 1; this.mesh.layers.set(NOINK);
    parent.add(this.mesh);
    ROOTS.add(parent);
  }
  bind() { const t = this.r?.tex; if (t) { this.mat.map = t; this.dmat.map = t; } }
}
/** unlit effect card: hard cut-out (ink drawings), soft see-through (dust, mist) or a multiply ground blob */
export class Fx {
  mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial; soft: THREE.MeshBasicMaterial; blob: THREE.MeshBasicMaterial; r: Req | null = null;
  constructor(parent: THREE.Object3D) {
    this.mat = new THREE.MeshBasicMaterial({ map: blank, alphaTest: 0.5, side: THREE.DoubleSide });
    this.mat.alphaToCoverage = false; // A2C + MSAA left 1 px sky-depth seams on blurred far cards (POST)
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
      // no mipmaps: at grazing views the mip chain averages the blob with its white surround and it fades out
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
/** sun = world direction TOWARD the sun (optional: when absent the scene's shadow-casting light is used) */
export type CamInfo = { pos: THREE.Vector3; right: THREE.Vector3; sun?: THREE.Vector3 };

const hh = (i: number, s = 0) => { const v = Math.sin(i * 127.1 + s * 311.7) * 43758.5453; return v - Math.floor(v); };
const q = (v: number, n = 120) => Math.round(v * n) / n;
const FOLK = [0, 1, 2, 3, 4, 5].map((v) => townsfolk(v));
/** head-shape seed: 7 shapes, so marching soldiers in step still share canvases */
const seedOf = (i: number) => ((i * 5 + 3) % 7) + 1;
/** drawing resolution by distance: [canvas w, h, scale from the 600 x 1000 design]; sized for the 1440 x 2560 final */
const tier = (d: number): [number, number, number] =>
  d < 3.2 ? [1800, 3000, 3.0] : d < 6.5 ? [1080, 1800, 1.8] : d < 16 ? [480, 800, 0.8] : [240, 400, 0.4];

// ---------------- light ----------------
const SUN = new THREE.Vector3(0.5, 0.75, -0.4).normalize();
const tmp = new THREE.Vector3();
let LNAME: "day" | "golden" | "night" = "day";
const sunOf = (root: THREE.Object3D) => {
  let s: THREE.DirectionalLight | null = null;
  root.traverse((o) => { if (!s && o instanceof THREE.DirectionalLight && o.castShadow) s = o; });
  return s as THREE.DirectionalLight | null;
};
/** the sun of the world that is calling: the attached root whose sun target sits on this camera's view axis */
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
/** canvas angle the sun comes FROM on an upright card facing the camera, in 45-degree steps (small texture cache) */
const light2D = (cam: CamInfo, mirror: boolean) => {
  const sx = SUN.dot(cam.right) * (mirror ? -1 : 1), sy = -SUN.y;
  return Math.round(Math.atan2(sy, sx) / (Math.PI / 4)) * (Math.PI / 4);
};

/** front / side view and mirroring for someone at (x, z) walking along (dx, dz); fs = foreshortening of the walk */
const viewOf = (cam: CamInfo, x: number, z: number, dx: number, dz: number) => {
  const tx = cam.pos.x - x, tz = cam.pos.z - z, tl = Math.hypot(tx, tz) || 1;
  const c = (tx * dx + tz * dz) / tl;
  return { side: c < 0.57, mirror: dx * cam.right.x + dz * cam.right.z < 0, fs: Math.round(Math.sqrt(Math.max(0, 1 - c * c)) * 20) / 20 };
};

// ---------------- life: blinks and reaction timing ----------------
/** reference expression and action changes land 0-3 f before the word onset */
const LEAD = 2 / FPS;
/** eyelid 0 open .. 1 shut. Reference: gaps 0.5-2.3 s, 4-frame blink half / shut / shut / half, plus a blink across
 *  every expression swap (the shut frames hide the swap) */
const LID = [0.5, 1, 1, 0.5];
/** expression swaps per character: a blink across each swap hides the face change (lidAt) */
const DARMAN_SWAPS = [20.4, 22.64, 25.74, 29.02, 50.98, 55.5, 58.2, 61.76];
const KID_SWAPS = [22.64, 25.74];
const SON_SWAPS = [50.98, 58.2, 61.76];
const lidAt = (t: number, i: number, swaps: number[] = []) => {
  const f = Math.round(t * FPS);
  for (const ts of swaps) { const k = f - Math.round((ts - LEAD) * FPS) + 1; if (k >= 0 && k < 4) return LID[k]; }
  let s = Math.round(-60 * hh(i, 9));
  for (let n = 0; s <= f && n < 400; n++) {
    const k = f - s;
    if (k >= 0 && k < 4) return LID[k];
    s += Math.round(15 + 54 * hh(i * 31 + n, 13)); // next blink 0.5-2.3 s later
  }
  return 0;
};
const fkey = (o: object) => JSON.stringify(o, (_k, v) => (typeof v === "number" ? q(v) : v));

type Who = { i: number; o: Outfit; okey: string };
/** one character drawing in the 600 x 1000 design space, sized by distance, lit from the scene's sun */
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

/** ground shadow under a standing / sitting card (review rounds 2-4), multiply, blue-violet: a TIGHT contact pool right under
 *  the feet (~.5 on screen at the core) so nobody floats, plus by day (cards cast no real shadow) a lighter soft tail
 *  stretched AWAY from the sun, length ~1.6 m / tan(sun elevation), capped. Golden: world.ts casts real card shadows. */
const CONTACT: Record<"day" | "golden" | "night", [number, number, number]> = { day: [0.2, 0.21, 0.33], golden: [0.24, 0.2, 0.33], night: [0.08, 0.09, 0.16] };
const TAIL: [number, number, number] = [0.42, 0.44, 0.62];
const toSrgb = (v: number) => { const c = clamp01(v); return c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055; };
const hexOf = (c: [number, number, number], k: number) => "#" + c.map((v) => Math.round(255 * toSrgb(1 - (1 - v) * k)).toString(16).padStart(2, "0")).join("");
const blob = (out: Stage, x: number, y: number, z: number, sc = 1, k = 1) => {
  const hl = Math.hypot(SUN.x, SUN.z) || 1, ox = -SUN.x / hl, oz = -SUN.z / hl, rot = Math.atan2(-ox, -oz);
  if (LNAME === "day") {
    const el = Math.asin(Math.min(0.99, Math.max(0.1, SUN.y)));
    const len = Math.min(2.4, Math.max(0.5, 1.6 / Math.tan(el))) * sc, h = len + 0.55 * sc, c = 0.3 * h; // feet at v = .2 of the card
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

// ---------------- Senyum staging ----------------
// Expression timing follows the voice words (words.json):
//   20.38-22.12 smile 1 (first customer) | 22.64-25.74 smile 2 (kid at the gang) | 25.74-29.02 saved | 29.02-33.5 "sombong"
//   50.98-52.64 son smiles first | 53.3-54.8 "menatapnya lama" | 55.5-58.2 third smile | 58.2+ twist
const darmanExpr = (t: number): Expr => {
  if (t < 20.38) return "neutral";
  if (t < 22.12) return "smile";        // smile 1: the first customer
  if (t < 22.64) return "neutral";
  if (t < 25.74) return "smile_closed"; // smile 2: the kid at the end of the gang
  if (t < 29.02) return "neutral";      // holding the third smile
  if (t < 33.5) return "stern";         // the neighbours think he is arrogant
  if (t < 50.98) return "neutral";      // waiting for the night bus, staring at his son
  if (t < 52.64) return "shock";        // ...but his son smiles first
  if (t < 55.5) return "neutral";       // staring long
  if (t < 58.2) return "smile_closed";  // using his third smile
  if (t < 61.76) return "grin";         // the twist: his son saved one smile too
  return "smile";                        // "Satu senyum, untuk ayahnya"
};
const kidExpr = (t: number): Expr => (t >= 22.64 && t < 25.74 ? "smile" : "neutral");
const sonExpr = (t: number): Expr => {
  if (t < 50.98) return "neutral";      // tired from the night bus
  if (t < 58.2) return "smile_closed";  // smiles first at his father
  if (t < 61.76) return "grin";
  return "smile";
};

/** Pak Darman behind his cart, always facing the street camera (-z) */
const darman = (cam: CamInfo, t: number, out: Stage) => {
  const fo: FrontOpts = { mode: "stand", expr: darmanExpr(t), blink: lidAt(t, 1, DARMAN_SWAPS) };
  out.places.push(person(cam, { i: 1, o: DARMAN, okey: "darman" }, DARMAN_AT[0], D0, DARMAN_AT[2], { side: false, mirror: false }, fo, {}, 1.05));
  blob(out, DARMAN_AT[0], D0, DARMAN_AT[2], 1.05);
};

/** the kid waiting at the end of the gang; waves when Darman gives him smile 2 */
const kid = (cam: CamInfo, t: number, out: Stage) => {
  const waving = t >= 22.64 && t < 25.74;
  const fo: FrontOpts = { mode: "stand", expr: kidExpr(t), wave: waving ? q(Math.sin(t * 9), 30) : undefined, blink: lidAt(t, 2, KID_SWAPS) };
  out.places.push(person(cam, { i: 2, o: KID, okey: "kid" }, KID_AT[0], D0, KID_AT[2], { side: false, mirror: false }, fo, {}, 0.72));
  blob(out, KID_AT[0], D0, KID_AT[2], 0.72);
};

/** the son beside the cart (shots 5 and 7) */
const sonAtCart = (cam: CamInfo, t: number, out: Stage) => {
  const fo: FrontOpts = { mode: "stand", expr: sonExpr(t), blink: lidAt(t, 3, SON_SWAPS) };
  out.places.push(person(cam, { i: 3, o: SON, okey: "son" }, SON_AT_CART[0], D0, SON_AT_CART[2], { side: false, mirror: false }, fo, {}));
  blob(out, SON_AT_CART[0], D0, SON_AT_CART[2]);
};

/** the son walking from the bus to the cart (shot 4, from ~40 s); brisk, eager walk */
const sonWalking = (cam: CamInfo, t: number, out: Stage) => {
  const f = t * FPS, z = sonWalkZ(f);
  const phase = q(((t - 40) * 1.75) % 1, 120);
  const view = viewOf(cam, SON_X, z, 0, -1);
  const expr = sonExpr(t);
  const fo: FrontOpts = { mode: "stroll", phase, expr, blink: lidAt(t, 3, SON_SWAPS) };
  const so: SideOpts = { mode: "march", phase, expr, stomp: 0.55, stride: 0.875 * view.fs, blink: lidAt(t, 3, SON_SWAPS) };
  out.places.push(person(cam, { i: 3, o: SON, okey: "son" }, SON_X, D0, z, view, fo, so));
  blob(out, SON_X, D0, z);
};

/** market folk (shots 1-3): browsers at the stalls, customer 1 at the cart, one walker down the street axis
 *  (the vertical frame is only ~22 deg wide: extras off the look axis never make it into frame, so the walker
 *  stays on the axis and the browsers stay at their stalls for the wider shots) */
const market = (cam: CamInfo, t: number, out: Stage, whisper: boolean) => {
  const spots: { x: number; z: number; v: number; dx: number; dz: number; walk?: boolean }[] = [
    { x: -6.2, z: -4, v: 0, dx: 1, dz: 0 },    // browsing the left stall
    { x: 6.4, z: 2, v: 1, dx: -1, dz: 0 },     // browsing the right stall
    { x: 0.9, z: -2.2, v: 2, dx: -0.63, dz: 0.77 }, // customer 1 at the cart, facing Darman
    { x: 1.5, z: 0, v: 3, dx: 0, dz: -1, walk: true }, // walker down the street axis, z 10 -> -6
  ];
  spots.forEach((s, k) => {
    const i = 10 + k;
    // customer 1 walks up to the cart during shot 2 (11-20.4 s) and is at the cart for smile 1: he stays out of
    // frame while approaching and arrives exactly at the shot-2/3 cut, so he never blocks Darman in shot 2
    let x = s.x, z = s.z, dx = s.dx, dz = s.dz, mode: "stand" | "stroll" = s.walk ? "stroll" : "stand";
    if (k === 2) {
      if (t < 11) { x = 2.2; z = -5.0; dx = -0.47; dz = 0.88; mode = "stand"; }
      else if (t < 20.38) {
        const u = smooth((t - 11) / 9.38);
        x = 2.2 + (0.9 - 2.2) * u; z = -5.0 + (-2.2 + 5.0) * u; dx = -0.47; dz = 0.88; mode = "stroll";
      }
    }
    if (s.walk) z = 10 - 0.53 * t;
    const phase = q((t * 0.9 + hh(i, 5)) % 1, 120);
    const view = viewOf(cam, x, z, dx, dz);
    const expr: Expr = whisper && k < 2 ? "nervous" : k === 2 && t >= 20.38 && t < 22.12 ? "smile" : "neutral";
    const fo: FrontOpts = { mode, phase, expr, blink: lidAt(t, i) };
    const so: SideOpts = { mode: mode === "stroll" ? "march" : "stand", phase, expr, blink: lidAt(t, i), stride: 0.875 * view.fs };
    out.places.push(person(cam, { i, o: FOLK[s.v], okey: `f${s.v}` }, x, D0, z, view, fo, so));
    blob(out, x, D0, z);
  });
};

/** two neighbours whispering that Darman is arrogant (shot 3, from 29 s), with a "?" bubble */
const qBubble = (p: Pen) => {
  const g = p.g;
  g.fillStyle = "#ffffff"; g.strokeStyle = "#2b2440"; g.lineWidth = 8;
  g.beginPath(); g.ellipse(100, 82, 78, 62, 0, 0, Math.PI * 2); g.fill(); g.stroke();
  g.beginPath(); g.moveTo(70, 132); g.lineTo(58, 168); g.lineTo(96, 138); g.closePath(); g.fill(); g.stroke();
  g.fillStyle = "#2b2440"; g.font = "bold 96px sans-serif"; g.textAlign = "center"; g.textBaseline = "middle";
  g.fillText("?", 100, 88);
};
const whisper = (cam: CamInfo, t: number, out: Stage) => {
  // the two stand one behind the other along the S3c look axis (the frame is only ~22 deg wide: side by side
  // they cannot both fit), leaning in to whisper, with a "?" bubble above them
  const spots: [number, number, number, number][] = [[0.5, -2.6, 0.4, 0.9], [0.9, -1.6, -0.4, -0.9]];
  spots.forEach(([x, z, dx, dz], k) => {
    const i = 20 + k;
    const view = viewOf(cam, x, z, dx, dz);
    const fo: FrontOpts = { mode: "stand", expr: "nervous", blink: lidAt(t, i) };
    const so: SideOpts = { mode: "stand", expr: "nervous", blink: lidAt(t, i) };
    out.places.push(person(cam, { i, o: FOLK[(k + 2) % 6], okey: `f${(k + 2) % 6}` }, x, D0, z, view, fo, so));
    blob(out, x, D0, z);
  });
  out.fx.push({ key: "qbubble", cw: 200, ch: 200, draw: qBubble, x: 0.7, y: 2.3, z: -2.1, w: 0.55, h: 0.55 });
};

/** steam over the bakso pot (every shot the cart is in): above the pot lid, never inside the glass case */
const steam = (t: number, out: Stage) => {
  for (let n = 0; n < 2; n++) {
    const u = q(((t * 0.45 + n * 0.5) % 1), 30);
    out.fx.push({ key: `steam${n}${u}`, cw: 300, ch: 300, draw: (p) => fxPuff(p, u), x: 0.25 + n * 0.2, y: 2.0, z: 0, w: 0.55, h: 0.55 });
  }
};

/** warm ring spreading under the cart at the twist (shot 7, from 58.2 s) */
const twistRing = (t: number, out: Stage) => {
  if (t < 58.2) return;
  const u = q(((t - 58.2) / 3) % 1, 30);
  out.fx.push({ key: `twistring${u}`, cw: 600, ch: 600, draw: (p) => fxRing(p, u), x: -0.4, y: 0.03, z: 0, w: 3.5, h: 3.5, flat: true });
};

/** everything with a face in shot `id` at time t (seconds) */
export const stage = (id: number, t: number, cam: CamInfo): Stage => {
  const out: Stage = { places: [], fx: [] };
  const s = SHOTS[id - 1];
  LNAME = s.light;
  findSun(cam, SUN);
  steam(t, out);
  if (id <= 3) {
    darman(cam, t, out);
    kid(cam, t, out);
    market(cam, t, out, id === 3 && t >= 29.02);
    if (id === 3 && t >= 29.02) whisper(cam, t, out);
  }
  if (id === 4) {
    darman(cam, t, out);
    if (t >= 40) sonWalking(cam, t, out);
  }
  if (id === 5) { darman(cam, t, out); sonAtCart(cam, t, out); }
  if (id === 6) { darman(cam, t, out); }
  if (id === 7) { darman(cam, t, out); sonAtCart(cam, t, out); twistRing(t, out); }
  return out;
};
export { FPS };
