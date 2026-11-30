// The whole place as one three.js scene: sky, the market street (houses, stalls, the bakso cart, the night bus,
// trees, street lamps) and the cast. update(id, f, camera) poses everything for shot `id` at frame f
// (pure function of id + f). Same sky / light-rig / post grammar as the bridge world, new geometry.
import * as THREE from "three";
import { Batch, boxGeo, V, lam, house, Kit } from "./build";
import { ctex, beam, planksHD, cobbleHD, grassHD, cloudHD } from "./paint";
import { LIGHTS, LOOK, LightPreset } from "./lights";
import { TONE, CHAR, twoTone, untone } from "./shade";
import { NOINK } from "./ink";
import { Pool, Actor, Fx, stage } from "./cast";
import { FPS, D0, SHOTS, camAt, FOREGROUND, ShotDef } from "./story";

// ---------------- assets ----------------
// No Kenney GLBs are used by this world (the cart, bus, stalls and houses are built from boxes); loadKit is a
// stub so Senyum.tsx can mirror Bridge.tsx's loading shape.
export const loadKit = () => Promise.resolve({} as Kit);

// ---------------- helpers ----------------
const beamBetween = (a: THREE.Vector3, b: THREE.Vector3, th: number) => {
  const g = new THREE.BoxGeometry(th, a.distanceTo(b), th);
  const m = new THREE.Matrix4().compose(a.clone().add(b).multiplyScalar(0.5),
    new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), b.clone().sub(a).normalize()), V(1, 1, 1));
  return g.applyMatrix4(m);
};
/** sun/moon disc (solid, soft rim) and the flat halo (lighting.md 6 / depth.md 6.4) */
const discTex = () => ctex("sunDisc", 128, 128, (g) => {
  const gr = g.createRadialGradient(64, 64, 58, 64, 64, 64); gr.addColorStop(0, "rgba(255,255,255,1)"); gr.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
});
const haloTex = () => ctex("sunHalo", 256, 256, (g) => {
  const im = g.createImageData(256, 256);
  for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) {
    const u = Math.hypot(x - 127.5, y - 127.5) / 128;
    const a = (0.55 * Math.exp(-((u / 0.25) ** 2)) + 0.35 * Math.exp(-((u / 0.6) ** 2))) * (1 - Math.min(1, Math.max(0, (u - 0.8) / 0.2)));
    const i = (y * 256 + x) * 4; im.data[i] = im.data[i + 1] = im.data[i + 2] = 255; im.data[i + 3] = Math.round(255 * Math.min(1, a));
  }
  g.putImageData(im, 0, 0);
});
/** vertical stripes for a market awning */
const stripeTex = (name: string, c1: string, c2: string) => ctex(name, 256, 128, (g) => {
  for (let i = 0; i < 8; i++) { g.fillStyle = i % 2 ? c1 : c2; g.fillRect(i * 32, 0, 32, 128); }
});
/** compose a transform matrix (position + euler rotation) for Batch.add */
const mtx = (x: number, y: number, z: number, rx = 0, ry = 0, rz = 0) =>
  new THREE.Matrix4().compose(V(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), V(1, 1, 1));

type Mats = Record<string, THREE.Material>;

/** houses along the street (x, z, yaw facing the street, width, height, style) */
const HOUSES: [number, number, number, number, number, number][] = [
  [-12, -20, Math.PI / 2, 7, 6, 4.5], [-12, -10, Math.PI / 2, 6, 6, 4], [-12, 0, Math.PI / 2, 7, 6, 5],
  [-12, 10, Math.PI / 2, 6, 6, 4.2], [-12, 20, Math.PI / 2, 7, 6, 4.6],
  [12, -20, -Math.PI / 2, 6, 6, 4.2], [12, -10, -Math.PI / 2, 7, 6, 4.8], [12, 0, -Math.PI / 2, 6, 6, 4],
  [12, 10, -Math.PI / 2, 7, 6, 5], [12, 20, -Math.PI / 2, 6, 6, 4.4],
  // the gang: two houses flanking the street end (fronts facing -z, toward the camera), the kid waits in the gap
  [-7, 30, Math.PI, 6, 6, 4.5], [7, 30, Math.PI, 6, 6, 4.2],
];
/** market stalls (x, z, awning material key) — the street side is +x for x = -7, -x for x = +7 */
const STALLS: { x: number; z: number; awn: string }[] = [
  { x: -7, z: -10, awn: "awningR" }, { x: 7, z: -4, awn: "awningG" },
  { x: -7, z: 2, awn: "awningB" }, { x: 7, z: 8, awn: "awningO" },
];
const TREES: [number, number][] = [[-9, -25], [9, -25], [-9, 26], [9, 26], [1.5, 25]]; // last: the big tree at the gang end, behind the kid
const LAMPS: [number, number][] = [[5.5, 12], [-5.5, -12]];

export class World {
  root = new THREE.Group();
  private pool = new Pool();
  private actors: Actor[] = [];
  private fxs: Fx[] = [];
  private hemi: THREE.HemisphereLight; private sun: THREE.DirectionalLight; private fill: THREE.DirectionalLight;
  private sky: THREE.Mesh; private skyMat: THREE.ShaderMaterial;
  private fog = new THREE.Fog("#bccbec", 25, 420);
  private sunDisc: THREE.Sprite; private sunHalo: THREE.Sprite;
  private sunCache = new Map<number, THREE.Vector3>();
  private cloudMaps: Record<"day" | "night", THREE.Texture[]>;
  private clouds: THREE.Mesh[] = [];
  private busWinMat: THREE.MeshLambertMaterial;
  private bus: THREE.Group;
  private nightGlows: THREE.Sprite[] = [];
  private fgs: { o: THREE.Object3D; a: number; b: number }[] = [];
  private frustum = new THREE.Frustum();
  private m4 = new THREE.Matrix4(); private v = new THREE.Vector3(); private sph = new THREE.Sphere();

  constructor() {
    const R = this.root, M: Mats = {};
    // ---- sky + light ----
    // sky: 5 colour stops by elevation (textures.md 5.2 #5 + depth.md 2/6.5), written as tone-map-inverted linear values
    this.skyMat = new THREE.ShaderMaterial({
      uniforms: { c0: { value: new THREE.Color() }, c1: { value: new THREE.Color() }, c2: { value: new THREE.Color() },
        c3: { value: new THREE.Color() }, c4: { value: new THREE.Color() }, e: { value: new THREE.Vector4() } },
      vertexShader: "varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
      fragmentShader: `uniform vec3 c0, c1, c2, c3, c4; uniform vec4 e; varying vec3 vP;
        void main(){ float el = asin(clamp(normalize(vP).y, -1.0, 1.0));
          vec3 c = mix(c0, c1, smoothstep(0.0, e.x, el));
          c = mix(c, c2, smoothstep(e.x, e.y, el));
          c = mix(c, c3, smoothstep(e.y, e.z, el));
          c = mix(c, c4, smoothstep(e.z, e.w, el));
          gl_FragColor = vec4(c, 1.0); }`,
      side: THREE.BackSide, depthWrite: false, fog: false,
    });
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(1100, 48, 24), this.skyMat);
    this.sky.renderOrder = -1; this.sky.frustumCulled = false; this.sky.layers.set(NOINK);
    R.add(this.sky);
    this.sunDisc = new THREE.Sprite(new THREE.SpriteMaterial({ map: discTex(), color: new THREE.Color(1, 1, 1), fog: false, depthWrite: false }));
    this.sunHalo = new THREE.Sprite(new THREE.SpriteMaterial({ map: haloTex(), color: new THREE.Color(1, 1, 1), fog: false, depthWrite: false, depthTest: true,
      transparent: true, blending: THREE.AdditiveBlending }));
    this.sunDisc.renderOrder = -0.5; this.sunHalo.renderOrder = 5;
    for (const m of [this.sunDisc, this.sunHalo]) { m.frustumCulled = false; m.layers.set(NOINK); R.add(m); }
    this.hemi = new THREE.HemisphereLight("#cfe6ff", "#6c5c8c", 1.1);
    this.sun = new THREE.DirectionalLight("#fff0d6", 2.6);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(4096, 4096);
    this.fill = new THREE.DirectionalLight("#9fb8ff", 0.35);
    R.add(this.hemi, this.sun, this.sun.target, this.fill, this.fill.target);
    this.cloudMaps = { day: [0, 1, 2, 3].map((k) => cloudHD(k, LOOK.day.cloud)), night: [0, 1, 2, 3].map((k) => cloudHD(k, LOOK.night.cloud)) };
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2 + 0.3, d = 620 + (i % 3) * 60;
      const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: this.cloudMaps.day[i % 4], color: new THREE.Color(1.1, 1.1, 1.1), transparent: true, depthWrite: false, fog: false }));
      const w = 130 + (i % 4) * 30;
      m.position.set(Math.cos(a) * d, 120 + (i % 4) * 38, Math.sin(a) * d); m.scale.set(w, w / 2, 1);
      m.layers.set(NOINK);
      this.clouds.push(m); R.add(m);
    }

    // ---- ground, houses, stalls, cart, bus, trees, lamps (static batch) ----
    const b = new Batch();
    M.grass = lam("grassHD", () => ({ map: grassHD() }));
    M.cobble = lam("cobbleHD", () => ({ map: cobbleHD() }));
    M.plank = lam("planksHD", () => ({ map: planksHD() }));
    M.beam = lam("beam", () => ({ map: beam() }));
    M.iron = twoTone(new THREE.MeshPhongMaterial({ color: "#3d414c", specular: "#8a8a8a", shininess: 60 }), 0.15);
    M.steel = twoTone(new THREE.MeshPhongMaterial({ color: "#7d8088", specular: "#b0b0b0", shininess: 45 }), 0.15);
    M.glass = lam("glass", () => ({ color: "#bfe3e8", transparent: true, opacity: 0.35 }));
    M.busBody = lam("busBody", () => ({ color: "#2f7a6a" }));
    M.busRoof = lam("busRoof", () => ({ color: "#f2ead8" }));
    this.busWinMat = lam("busWin", () => ({ color: "#22384a", emissive: "#000000" })) as THREE.MeshLambertMaterial;
    M.busWin = this.busWinMat;
    M.door = lam("busDoor", () => ({ color: "#1f5a4e" }));
    M.trunk = lam("trunk", () => ({ color: "#6a4a30" }));
    M.leaf = lam("leaf", () => ({ color: "#5a8a3c" }));
    M.leaf2 = lam("leaf2", () => ({ color: "#6a9a45" }));
    M.fruitR = lam("fruitR", () => ({ color: "#e2453c" }));
    M.fruitO = lam("fruitO", () => ({ color: "#f3a92c" }));
    M.fruitG = lam("fruitG", () => ({ color: "#5a8a3c" }));
    // TEST ATURAN: the last orange needs to READ as an orange — the two-tone Lambert
    // shading turns #f3a92c brown under the awning, so the hero + pile use a flat vivid
    // orange basic material (cartoon-flat, like the awning stripes).
    M.orangeHero = new THREE.MeshBasicMaterial({ color: "#ff8c1a" });
    M.cream = lam("cream", () => ({ color: "#f2ead8" }));
    M.awningR = lam("awningR", () => ({ map: stripeTex("awningR", "#d2453c", "#f7f1e1") }));
    M.awningG = lam("awningG", () => ({ map: stripeTex("awningG", "#2f8a4f", "#f7f1e1") }));
    M.awningB = lam("awningB", () => ({ map: stripeTex("awningB", "#3f6fb5", "#f7f1e1") }));
    M.awningO = lam("awningO", () => ({ map: stripeTex("awningO", "#e07b2c", "#f7f1e1") }));
    const lampMat = new THREE.MeshBasicMaterial({ color: "#ffcf8a" });
    const headMat = new THREE.MeshBasicMaterial({ color: "#fff2c0" });

    // ground: grass everywhere, cobbled street along z
    b.add(quadUp(-900, 900, -900, 900, 225, 225), M.grass);
    b.add(quadUp(-6, 6, -35, 35, 3, 17.5, 0.012), M.cobble);
    // houses facing the street
    HOUSES.forEach(([x, z, yaw, w, d, h], si) => house(b, x, z, yaw, w, d, h, si));
    // market stalls: counter, 4 posts, striped awning sloping down toward the street, goods on the counter
    for (const s of STALLS) {
      const { x, z } = s, sgn = x < 0 ? 1 : -1; // street side: +x for left stalls, -x for right stalls
      b.add(boxGeo(V(x - 0.6, 0, z - 1.0), V(x + 0.6, 0.95, z + 1.0), 2), M.plank);
      for (const [px, pz] of [[-0.55, -0.95], [0.55, -0.95], [-0.55, 0.95], [0.55, 0.95]] as const)
        b.add(new THREE.CylinderGeometry(0.05, 0.05, 2.3, 8), M.beam, mtx(x + px, 1.15, z + pz));
      b.add(new THREE.BoxGeometry(1.9, 0.06, 2.6), M[s.awn], mtx(x, 2.35, z, 0, 0, -sgn * 0.3));
      const goods = [M.fruitR, M.fruitO, M.fruitG];
      goods.forEach((gm, i) => b.add(boxGeo(V(x - 0.45 + i * 0.32, 0.95, z - 0.5), V(x - 0.2 + i * 0.32, 1.15, z - 0.2), 0), gm));
      // TEST ATURAN: the last orange (hero, bigger) + a small pile on the seller's stall (-7, 2) —
      // the visual payoff object for the twist. Counter top y = 0.95.
      if (x === -7 && z === 2) {
        b.add(new THREE.SphereGeometry(0.16, 12, 10), M.orangeHero, mtx(-6.6, 1.12, 2.2));
        for (const [ox, oy, oz] of [[-6.55, 1.04, 2.45], [-6.62, 1.04, 2.6], [-6.57, 1.13, 2.52]] as const)
          b.add(new THREE.SphereGeometry(0.09, 10, 8), M.orangeHero, mtx(ox, oy, oz));
      }
    }
    // ---- the bakso cart (origin, front facing -z toward the street camera) ----
    b.add(boxGeo(V(-0.7, 0.55, -0.45), V(0.7, 1.15, 0.45), 2), M.plank); // body
    b.add(boxGeo(V(-0.6, 0.15, -0.4), V(0.6, 0.5, 0.4), 2), M.beam); // lower shelf
    b.add(boxGeo(V(-0.6, 1.15, -0.35), V(0.6, 1.58, 0.35)), M.glass); // glass case
    b.add(boxGeo(V(-0.75, 1.58, -0.5), V(0.75, 1.66, 0.5), 2), M.beam); // top board
    b.add(new THREE.CylinderGeometry(0.22, 0.22, 0.28, 16), M.steel, mtx(0.35, 1.8, 0)); // pot
    for (let i = 0; i < 3; i++) b.add(new THREE.CylinderGeometry(0.11, 0.09, 0.06, 12), M.cream, mtx(-0.4, 1.69 + i * 0.06, 0.1)); // stacked bowls
    for (const sx of [-1, 1]) {
      b.add(new THREE.CylinderGeometry(0.42, 0.42, 0.08, 20), M.iron, mtx(sx * 0.74, 0.42, 0, 0, 0, Math.PI / 2)); // wheels
      b.add(beamBetween(V(sx * 0.5, 0.9, -0.45), V(sx * 0.5, 0.5, -1.15), 0.07), M.beam); // push handles
    }
    b.add(new THREE.CylinderGeometry(0.03, 0.03, 0.55, 8), M.iron, mtx(0.62, 1.93, 0.35)); // lantern pole
    b.add(new THREE.BoxGeometry(0.14, 0.18, 0.14), lampMat, mtx(0.62, 2.2, 0.35)); // hanging lantern
    // ---- the night bus (parked at z 18..26, front facing -z toward the cart) ----
    // own batch + group so it only exists at night: the bus arrives with the story, it is not parked there all day
    const bb = new Batch();
    bb.add(boxGeo(V(-4.25, 0.35, 18), V(-1.75, 3.15, 26), 2), M.busBody);
    bb.add(boxGeo(V(-4.3, 3.15, 17.9), V(-1.7, 3.32, 26.1), 2), M.busRoof);
    bb.add(boxGeo(V(-4.3, 2.05, 18.2), V(-1.7, 2.9, 25.8)), M.busWin); // window band
    bb.add(boxGeo(V(-4.05, 1.5, 17.96), V(-1.95, 2.3, 18.04)), M.busWin); // windshield
    bb.add(boxGeo(V(-1.78, 0.35, 19.5), V(-1.68, 2.6, 21.0)), M.door); // door on the street side
    bb.add(boxGeo(V(-4.25, 0.35, 17.85), V(-1.75, 0.6, 18.0)), M.iron); // bumper
    for (const [wx, wz] of [[-4.32, 19.6], [-1.68, 19.6], [-4.32, 24.4], [-1.68, 24.4]] as const)
      bb.add(new THREE.CylinderGeometry(0.45, 0.45, 0.1, 18), M.iron, mtx(wx, 0.45, wz, 0, 0, Math.PI / 2));
    for (const hx of [-3.85, -2.15]) bb.add(new THREE.CircleGeometry(0.13, 16), headMat, mtx(hx, 0.95, 17.98, 0, Math.PI, 0));
    this.bus = new THREE.Group();
    bb.build(this.bus);
    R.add(this.bus);
    // ---- trees + street lamps ----
    for (const [tx, tz] of TREES) {
      b.add(new THREE.CylinderGeometry(0.16, 0.22, 1.8, 8), M.trunk, mtx(tx, 0.9, tz));
      b.add(new THREE.SphereGeometry(1.3, 12, 10), M.leaf, mtx(tx, 2.4, tz));
      b.add(new THREE.SphereGeometry(0.9, 12, 10), M.leaf2, mtx(tx + 0.7, 3.1, tz + 0.3));
    }
    for (const [lx, lz] of LAMPS) {
      b.add(new THREE.CylinderGeometry(0.06, 0.08, 3.0, 8), M.iron, mtx(lx, 1.5, lz));
      b.add(new THREE.SphereGeometry(0.13, 10, 8), lampMat, mtx(lx, 3.05, lz));
    }
    b.build(R);

    // ---- warm glows, visible only at night (lantern, lamps, bus headlights) ----
    const glow = (x: number, y: number, z: number, s: number) => {
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: haloTex(), color: new THREE.Color("#ffb84d"), transparent: true,
        blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
      sp.position.set(x, y, z); sp.scale.setScalar(s); sp.layers.set(NOINK); sp.visible = false;
      this.nightGlows.push(sp); R.add(sp);
    };
    glow(0.62, 2.2, 0.35, 1.2); // cart lantern
    for (const [lx, lz] of LAMPS) glow(lx, 3.05, lz, 1.6);
    for (const hx of [-3.85, -2.15]) glow(hx, 0.95, 17.9, 0.9); // bus headlights
    // the CAM agent's near framing objects: built once, never passed through the sight-line filter, toggled per frame
    for (const fg of FOREGROUND) {
      const o = new THREE.Group();
      o.position.set(...fg.pos); o.rotation.y = fg.yaw ?? 0; o.visible = false;
      this.fgs.push({ o, a: fg.a, b: fg.b }); R.add(o);
    }
  }

  /** camera-relative sun, frozen per shot: the shot's mean view direction turned by az toward screen right, lifted by el */
  private shotSun(id: number, s: ShotDef, L: LightPreset) {
    let v = this.sunCache.get(id);
    if (v) return v;
    let fx = 0, fz = 0;
    for (let f = s.a; f < s.b; f += 3) {
      const c = camAt(id, f), x = c.look[0] - c.pos[0], z = c.look[2] - c.pos[2], n = Math.hypot(x, z) || 1;
      fx += x / n; fz += z / n;
    }
    const n = Math.hypot(fx, fz) || 1; fx /= n; fz /= n;
    const az = THREE.MathUtils.degToRad(L.az), el = THREE.MathUtils.degToRad(L.el);
    const hx = fx * Math.cos(az) - fz * Math.sin(az), hz = fz * Math.cos(az) + fx * Math.sin(az); // screen right = (-fz, fx)
    v = new THREE.Vector3(hx * Math.cos(el), Math.sin(el), hz * Math.cos(el)).normalize();
    this.sunCache.set(id, v);
    return v;
  }

  private actor(i: number) { while (this.actors.length <= i) this.actors.push(new Actor(this.root)); return this.actors[i]; }
  private fx(i: number) { while (this.fxs.length <= i) this.fxs.push(new Fx(this.root)); return this.fxs[i]; }

  update(id: number, f: number, cam: THREE.PerspectiveCamera, scene: THREE.Scene) {
    const t = f / FPS, s = SHOTS[id - 1], L = LIGHTS[s.light];
    // ---- camera ----
    const c = camAt(id, f);
    cam.position.set(...c.pos); cam.up.set(0, 1, 0); cam.lookAt(...c.look); cam.rotateZ(c.roll);
    cam.fov = c.fov; cam.near = 0.2; cam.far = 1500; cam.updateProjectionMatrix(); cam.updateMatrixWorld();
    const focus = V(...c.look), dist = cam.position.distanceTo(focus);
    cam.layers.enable(NOINK); // sky, clouds and sun sprites live on the no-ink layer but are still rendered
    // ---- light rig (lighting.md 9.4): camera-relative sun frozen per shot, two-tone uniforms, shadow fit ----
    const K = LOOK[s.light], sunDir = this.shotSun(id, s, L);
    this.hemi.color.set(L.sky); this.hemi.groundColor.set(L.ground); this.hemi.intensity = L.hemiI;
    this.sun.color.set(L.sunCol); this.sun.intensity = L.sunI;
    const Rr = THREE.MathUtils.clamp(dist * 1.15 + 7, 12, 95);
    this.sun.position.copy(focus).addScaledVector(sunDir, 220); this.sun.target.position.copy(focus);
    const sc = this.sun.shadow.camera;
    sc.left = -Rr; sc.right = Rr; sc.top = Rr; sc.bottom = -Rr; sc.near = 20; sc.far = 480; sc.updateProjectionMatrix();
    this.sun.shadow.bias = L.bias; this.sun.shadow.normalBias = L.normalBias * (Rr / 12);
    this.fill.intensity = 0; // not used by the two-tone shading
    TONE.uLitCol.value.set(...L.lit); TONE.uShadeCol.value.set(...L.shade); TONE.uShadeLift.value.set(...L.lift);
    TONE.uLambert.value = L.lambert; TONE.uSideK.value = L.sideK; TONE.uTerm.value = L.term; TONE.uBounce.value.set(...LOOK[s.light].bounce); TONE.uSat.value = LOOK[s.light].sat;
    CHAR.uCharTint.value.set(...L.charTint); CHAR.uCharShade.value = L.charShade; CHAR.uGrad.value = L.charGrad;
    CHAR.uBodyGrad.value = L.bodyGrad; CHAR.uSideTint.value.set(...L.sideTint);
    // ---- sky, fog (colour = horizon colour, linear fogNear -> fogFar), moon disc + halo, clouds ----
    const su = this.skyMat.uniforms;
    K.sky.c.forEach((h, i) => untone(h, su["c" + i].value));
    const e = K.sky.e.map((deg) => THREE.MathUtils.degToRad(deg));
    su.e.value.set(e[1], e[2], e[3], e[4]);
    this.sky.position.copy(cam.position);
    untone(L.fog, this.fog.color); this.fog.near = L.fogNear; this.fog.far = L.fogFar;
    scene.fog = this.fog; scene.background = null;
    const showMoon = s.light === "night";
    this.sunDisc.visible = this.sunHalo.visible = showMoon;
    if (showMoon) {
      this.sunDisc.position.copy(cam.position).addScaledVector(sunDir, 900);
      this.sunDisc.scale.setScalar(2 * 900 * Math.tan(THREE.MathUtils.degToRad(1.2)));
      (this.sunDisc.material as THREE.SpriteMaterial).color.set("#dfe8ff");
      this.sunHalo.position.copy(this.sunDisc.position); this.sunHalo.scale.setScalar(2 * 900 * Math.tan(THREE.MathUtils.degToRad(9)));
      (this.sunHalo.material as THREE.SpriteMaterial).color.set(L.sunDisc).multiplyScalar(0.6);
    }
    for (let i = 0; i < this.clouds.length; i++) {
      const m = this.clouds[i], mat = m.material as THREE.MeshBasicMaterial;
      m.lookAt(cam.position.x, m.position.y, cam.position.z);
      mat.map = this.cloudMaps[s.light][i % 4];
    }
    // ---- night: warm glows on + bus windows lit from inside; day: windows dark, no bus ----
    const night = s.light === "night";
    this.bus.visible = night;
    for (const g of this.nightGlows) g.visible = night;
    this.busWinMat.emissive.set(night ? "#ff9a3c" : "#000000");
    // ---- foreground framing objects: inside their frames AND their own shot (so a crossfade layer never shows them) ----
    for (const g of this.fgs) g.o.visible = f >= g.a && f < g.b && g.a < s.b && g.b > s.a;
    // ---- cast + effects ----
    const right = V(0, 0, 0).setFromMatrixColumn(cam.matrixWorld, 0);
    const st = stage(id, t, { pos: cam.position, right });
    this.frustum.setFromProjectionMatrix(this.m4.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
    const tint = night ? "#ffb84d" : "#ffffff";
    let ai = 0;
    const used: Actor[] = [];
    for (const p of st.places) {
      const sc2 = p.scale ?? 1;
      if (!this.frustum.intersectsSphere(this.sph.set(this.v.set(p.x, p.y + 1.1 * sc2, p.z), 3.5))) continue;
      const a = this.actor(ai++);
      const [w, h, k] = p.size ?? [300, 500, 0.5];
      a.r = this.pool.req(p.key, w, h, k, p.draw);
      a.mesh.visible = true;
      a.mesh.position.set(p.x, p.y, p.z);
      a.mesh.rotation.set(0, p.yaw ?? Math.atan2(cam.position.x - p.x, cam.position.z - p.z), p.roll ?? 0);
      a.mesh.scale.set(p.mirror ? -sc2 : sc2, sc2, sc2);
      if (a.mat.emissiveMap) a.mat.emissive.set(tint); // legacy emissive card until the CHAR agent's cardShade lands
      a.mesh.castShadow = L.actorShadow;
      used.push(a);
    }
    for (let i = ai; i < this.actors.length; i++) this.actors[i].mesh.visible = false;
    let fi = 0;
    const fused: Fx[] = [];
    for (const p of st.fx) {
      if (!this.frustum.intersectsSphere(this.sph.set(this.v.set(p.x, p.y, p.z), Math.max(p.w, p.h)))) continue;
      const e = this.fx(fi++);
      e.r = this.pool.req(p.key, p.cw, p.ch, 1, p.draw);
      e.use(!!p.soft);
      e.mesh.visible = true;
      e.mesh.position.set(p.x, p.y, p.z);
      if (p.flat) e.mesh.rotation.set(-Math.PI / 2, 0, p.rot ?? 0);
      else { e.mesh.quaternion.copy(cam.quaternion); e.mesh.rotateZ(p.rot ?? 0); }
      e.mesh.scale.set(p.w, p.h, 1);
      fused.push(e);
    }
    for (let i = fi; i < this.fxs.length; i++) this.fxs[i].mesh.visible = false;
    this.pool.flush();
    for (const a of used) a.bind();
    for (const e of fused) e.bind();
    return focus;
  }
}

/** horizontal quad facing up at height D0 + dy covering x0..x1, z0..z1 (z0 < z1) */
function quadUp(x0: number, x1: number, z0: number, z1: number, u: number, v: number, dy = 0) {
  const y = D0 + dy, g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute([x0, y, z1, x1, y, z1, x1, y, z0, x0, y, z1, x1, y, z0, x0, y, z0], 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0], 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute([0, 0, u, 0, u, v, 0, 0, u, v, 0, v], 2));
  return g;
}
