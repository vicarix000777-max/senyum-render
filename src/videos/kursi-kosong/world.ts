// The whole place as one three.js scene: sky, the village front yard (main house, two wooden chairs,
// tea table with teapot + two glasses, fence, dirt road, trees, background houses) and the cast.
// update(id, f, camera) poses everything for shot `id` at frame f (pure function of id + f).
// Same sky / light-rig / post grammar as the test world; new geometry for this story.
import * as THREE from "three";
import { Batch, boxGeo, V, lam, house, Kit } from "./build";
import { ctex, beam, planksHD, cobbleHD, grassHD, cloudHD } from "./paint";
import { LIGHTS, LOOK, LightPreset } from "./lights";
import { TONE, CHAR, twoTone, untone } from "./shade";
import { NOINK } from "./ink";
import { Pool, Actor, Fx, stage } from "./cast";
import { FPS, D0, SHOTS, camAt, FOREGROUND, ShotDef, POUR_A, POUR_B, CHAIR_EMPTY, CHAIR_IBU, TEA_TABLE } from "./story";

// ---------------- assets ----------------
// No Kenney GLBs are used by this world (the house, chairs, fence and trees are built from boxes);
// loadKit is a stub so KursiKosong.tsx can mirror the other compositions' loading shape.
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
/** compose a transform matrix (position + euler rotation) for Batch.add */
const mtx = (x: number, y: number, z: number, rx = 0, ry = 0, rz = 0) =>
  new THREE.Matrix4().compose(V(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), V(1, 1, 1));

type Mats = Record<string, THREE.Material>;

/** background houses (x, z, yaw, width, depth, height, style) — behind / beside the main house */
const HOUSES: [number, number, number, number, number, number][] = [
  [-12, -10, Math.PI / 2, 7, 6, 4.5], [12, -10, -Math.PI / 2, 7, 6, 4.2],
  [-8, -14, 0, 7, 6, 4.5], [8, -14, 0, 7, 6, 4.2],
];
const TREES: [number, number][] = [[-7, -6], [7, -4], [-9, 4], [-4.5, -5.5], [9, 8]];
const FENCE_Z = 1.8;

/** a wooden chair facing +z (sitter faces the road/camera). Seat top at 0.50 m — the seated
 *  character's hips (toon.ts "chair" mode) sit at ~0.51 m, feet on the ground. */
const chair = (b: Batch, x: number, z: number, M: Mats) => {
  const wood = M.chairWood, dark = M.chairDark;
  b.add(boxGeo(V(x - 0.25, 0.44, z - 0.22), V(x + 0.25, 0.50, z + 0.22), 2), wood); // seat
  for (const [dx, dz] of [[-0.21, -0.18], [0.21, -0.18], [-0.21, 0.18], [0.21, 0.18]] as const)
    b.add(boxGeo(V(x + dx - 0.025, 0, z + dz - 0.025), V(x + dx + 0.025, 0.44, z + dz + 0.025)), dark); // legs
  for (const dx of [-0.21, 0.21] as const)
    b.add(boxGeo(V(x + dx - 0.025, 0.50, z - 0.22), V(x + dx + 0.025, 1.05, z - 0.18)), dark); // back posts
  b.add(boxGeo(V(x - 0.25, 0.78, z - 0.22), V(x + 0.25, 0.86, z - 0.18), 2), wood); // back slat 1
  b.add(boxGeo(V(x - 0.25, 0.95, z - 0.22), V(x + 0.25, 1.03, z - 0.18), 2), wood); // back slat 2
};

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
  private cloudMaps: Record<"day" | "golden" | "dusk" | "night", THREE.Texture[]>;
  private clouds: THREE.Mesh[] = [];
  private stream: THREE.Mesh;
  private fgs: { o: THREE.Object3D; a: number; b: number }[] = [];
  private frustum = new THREE.Frustum();
  private m4 = new THREE.Matrix4(); private v = new THREE.Vector3(); private sph = new THREE.Sphere();

  constructor() {
    const R = this.root, M: Mats = {};
    // ---- sky + light ----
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
    this.cloudMaps = {
      day: [0, 1, 2, 3].map((k) => cloudHD(k, LOOK.day.cloud)),
      golden: [0, 1, 2, 3].map((k) => cloudHD(k, LOOK.golden.cloud)),
      dusk: [0, 1, 2, 3].map((k) => cloudHD(k, LOOK.dusk.cloud)),
      night: [0, 1, 2, 3].map((k) => cloudHD(k, LOOK.night.cloud)),
    };
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2 + 0.3, d = 620 + (i % 3) * 60;
      const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: this.cloudMaps.day[i % 4], color: new THREE.Color(1.1, 1.1, 1.1), transparent: true, depthWrite: false, fog: false }));
      const w = 130 + (i % 4) * 30;
      m.position.set(Math.cos(a) * d, 120 + (i % 4) * 38, Math.sin(a) * d); m.scale.set(w, w / 2, 1);
      m.layers.set(NOINK);
      this.clouds.push(m); R.add(m);
    }

    // ---- ground, house, fence, chairs, tea table, trees (static batch) ----
    const b = new Batch();
    M.grass = lam("grassHD", () => ({ map: grassHD() }));
    M.cobble = lam("cobbleHD", () => ({ map: cobbleHD() }));
    M.plank = lam("planksHD", () => ({ map: planksHD() }));
    M.beam = lam("beam", () => ({ map: beam() }));
    M.dirt = lam("dirt", () => ({ color: "#a8825a" }));
    M.chairWood = lam("chairWood", () => ({ map: planksHD() }));
    M.chairDark = lam("chairDark", () => ({ color: "#6a4a30" }));
    M.iron = twoTone(new THREE.MeshPhongMaterial({ color: "#3d414c", specular: "#8a8a8a", shininess: 60 }), 0.15);
    M.glass = lam("glass", () => ({ color: "#bfe3e8", transparent: true, opacity: 0.35 }));
    M.tea = lam("tea", () => ({ color: "#c98a3c" }));
    M.teapot = lam("teapot", () => ({ color: "#3f6fb5" }));
    M.trunk = lam("trunk", () => ({ color: "#6a4a30" }));
    M.leaf = lam("leaf", () => ({ color: "#5a8a3c" }));
    M.leaf2 = lam("leaf2", () => ({ color: "#6a9a45" }));

    // ground: grass everywhere, dirt path from the house door to the road, cobbled road along x.
    // Path is 2.8 m wide (was 1.8 m) so both chairs sit fully ON the path instead of straddling
    // the grass/path edge (the edge ran through the hero chair's legs in shot 1).
    b.add(quadUp(-900, 900, -900, 900, 225, 225), M.grass);
    b.add(quadUp(-1.4, 1.4, -6, 4, 1, 5, 0.006), M.dirt);
    b.add(quadUp(-30, 30, 4, 7, 15, 1.5, 0.012), M.cobble);
    // main house (front + door faces +z, toward the yard) + background houses
    house(b, 0, -9, 0, 7, 6, 4.5, 0);
    HOUSES.forEach(([x, z, yaw, w, d, h], si) => house(b, x, z, yaw, w, d, h, si + 1));
    // fence along z = 1.8 with a gate gap at x -0.8..0.8 (the path passes through)
    for (let x = -8; x <= 8.01; x += 1.6) {
      if (Math.abs(x) < 0.8) continue;
      b.add(boxGeo(V(x - 0.045, 0, FENCE_Z - 0.045), V(x + 0.045, 1.1, FENCE_Z + 0.045)), M.beam);
    }
    for (const [x0, x1] of [[-8, -0.8], [0.8, 8]] as const) {
      b.add(boxGeo(V(x0, 0.45, FENCE_Z - 0.04), V(x1, 0.52, FENCE_Z + 0.04)), M.beam);
      b.add(boxGeo(V(x0, 0.85, FENCE_Z - 0.04), V(x1, 0.92, FENCE_Z + 0.04)), M.beam);
    }
    // the two wooden chairs (hero chair + Ibu's chair) + the tea table between them
    chair(b, CHAIR_EMPTY[0], CHAIR_EMPTY[2], M);
    chair(b, CHAIR_IBU[0], CHAIR_IBU[2], M);
    const [tx, , tz] = TEA_TABLE;
    b.add(boxGeo(V(tx - 0.4, 0.47, tz - 0.25), V(tx + 0.4, 0.52, tz + 0.25), 2), M.plank); // table top
    for (const [dx, dz] of [[-0.35, -0.2], [0.35, -0.2], [-0.35, 0.2], [0.35, 0.2]] as const)
      b.add(boxGeo(V(tx + dx - 0.025, 0, tz + dz - 0.025), V(tx + dx + 0.025, 0.47, tz + dz + 0.025)), M.chairDark);
    // teapot on a small stand (trivet) at the table's left edge, spout toward +x over glass 1
    b.add(boxGeo(V(tx - 0.32, 0.52, tz - 0.08), V(tx - 0.18, 0.62, tz + 0.08), 2), M.chairDark); // stand
    b.add(new THREE.CylinderGeometry(0.085, 0.075, 0.16, 16), M.teapot, mtx(tx - 0.25, 0.70, tz)); // body
    b.add(new THREE.CylinderGeometry(0.05, 0.06, 0.03, 12), M.teapot, mtx(tx - 0.25, 0.79, tz)); // lid
    b.add(beamBetween(V(tx - 0.17, 0.74, tz), V(tx - 0.08, 0.70, tz), 0.035), M.teapot); // spout
    const handle = new THREE.TorusGeometry(0.05, 0.012, 8, 16, Math.PI);
    b.add(handle, M.teapot, mtx(tx - 0.335, 0.70, tz, 0, 0, Math.PI / 2));
    // two glasses on the table (glass 1 under the spout, glass 2 beside it), tea inside
    for (const gx of [tx - 0.08, tx + 0.25]) {
      b.add(new THREE.CylinderGeometry(0.035, 0.03, 0.07, 12), M.glass, mtx(gx, 0.555, tz));
      b.add(new THREE.CylinderGeometry(0.03, 0.028, 0.05, 12), M.tea, mtx(gx, 0.55, tz));
    }
    // ---- trees ----
    for (const [tx2, tz2] of TREES) {
      b.add(new THREE.CylinderGeometry(0.16, 0.22, 1.8, 8), M.trunk, mtx(tx2, 0.9, tz2));
      b.add(new THREE.SphereGeometry(1.3, 12, 10), M.leaf, mtx(tx2, 2.4, tz2));
      b.add(new THREE.SphereGeometry(0.9, 12, 10), M.leaf2, mtx(tx2 + 0.7, 3.1, tz2 + 0.3));
    }
    b.build(R);

    // ---- tea pour stream (shot 5): thin pale stream from the spout into glass 1, shown only while pouring ----
    const streamGeo = new THREE.CylinderGeometry(0.012, 0.014, 0.13, 8);
    this.stream = new THREE.Mesh(streamGeo, new THREE.MeshBasicMaterial({ color: "#dceef7", transparent: true, opacity: 0.85 }));
    this.stream.position.set(tx - 0.08, 0.635, tz);
    this.stream.visible = false;
    this.stream.layers.set(NOINK);
    R.add(this.stream);
    // foreground framing objects: built once, never passed through the sight-line filter, toggled per frame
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
    const hx = fx * Math.cos(az) - fz * Math.sin(az), hz = fz * Math.cos(az) + fx * Math.sin(az);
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
    cam.layers.enable(NOINK);
    // ---- light rig (lighting.md 9.4): camera-relative sun frozen per shot, two-tone uniforms, shadow fit ----
    const K = LOOK[s.light], sunDir = this.shotSun(id, s, L);
    this.hemi.color.set(L.sky); this.hemi.groundColor.set(L.ground); this.hemi.intensity = L.hemiI;
    this.sun.color.set(L.sunCol); this.sun.intensity = L.sunI;
    const Rr = THREE.MathUtils.clamp(dist * 1.15 + 7, 12, 95);
    this.sun.position.copy(focus).addScaledVector(sunDir, 220); this.sun.target.position.copy(focus);
    const sc = this.sun.shadow.camera;
    sc.left = -Rr; sc.right = Rr; sc.top = Rr; sc.bottom = -Rr; sc.near = 20; sc.far = 480; sc.updateProjectionMatrix();
    this.sun.shadow.bias = L.bias; this.sun.shadow.normalBias = L.normalBias * (Rr / 12);
    this.fill.intensity = 0;
    TONE.uLitCol.value.set(...L.lit); TONE.uShadeCol.value.set(...L.shade); TONE.uShadeLift.value.set(...L.lift);
    TONE.uLambert.value = L.lambert; TONE.uSideK.value = L.sideK; TONE.uTerm.value = L.term; TONE.uBounce.value.set(...LOOK[s.light].bounce); TONE.uSat.value = LOOK[s.light].sat;
    CHAR.uCharTint.value.set(...L.charTint); CHAR.uCharShade.value = L.charShade; CHAR.uGrad.value = L.charGrad;
    CHAR.uBodyGrad.value = L.bodyGrad; CHAR.uSideTint.value.set(...L.sideTint);
    // ---- sky, fog, sun disc + halo, clouds ----
    const su = this.skyMat.uniforms;
    K.sky.c.forEach((h, i) => untone(h, su["c" + i].value));
    const e = K.sky.e.map((deg) => THREE.MathUtils.degToRad(deg));
    su.e.value.set(e[1], e[2], e[3], e[4]);
    this.sky.position.copy(cam.position);
    untone(L.fog, this.fog.color); this.fog.near = L.fogNear; this.fog.far = L.fogFar;
    scene.fog = this.fog; scene.background = null;
    const showMoon = false; // no night shots in this video (day/golden/dusk only); the moon code below is dead but kept for parity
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
    // ---- tea pour stream: visible only while Ibu pours (shot 5) ----
    this.stream.visible = f >= POUR_A && f < POUR_B;
    // ---- foreground framing objects ----
    for (const g of this.fgs) g.o.visible = f >= g.a && f < g.b && g.a < s.b && g.b > s.a;
    // ---- cast + effects ----
    const right = V(0, 0, 0).setFromMatrixColumn(cam.matrixWorld, 0);
    const st = stage(id, t, { pos: cam.position, right });
    this.frustum.setFromProjectionMatrix(this.m4.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
    const tint = s.light === "dusk" || s.light === "golden" ? "#ffb84d" : "#ffffff";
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
      if (a.mat.emissiveMap) a.mat.emissive.set(tint);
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
