// Light presets per time of day. The sun is CAMERA-RELATIVE and frozen per shot (world.ts update()):
// az = degrees from the shot camera's forward axis (0 = sun straight ahead = backlight, +90 = screen right,
// 180 = behind camera), el = elevation. lit/shade/lift are LINEAR RGB multipliers for shade.ts (may exceed 1).
// Field names follow lighting.md 9.1 exactly (the CHAR and POST agents read them); values are tuned on renders.
type C3 = [number, number, number];
export type LightPreset = {
  az: number; el: number;
  lit: C3; shade: C3; lift: C3; lambert: number; sideK: number; term: number;      // world two-tone (shade.ts)
  charTint: C3; charShade: number; charGrad: number; bodyGrad: number; sideTint: C3; // character cards (cast.ts)
  blob: C3; actorShadow: boolean;                                                    // contact blobs / card shadows
  top: string; hor: string; skyCurve: C3; fog: string; fogNear: number; fogFar: number; sunDisc: string; // depth.md 6.5
  sunCol: string; sunI: number; sky: string; ground: string; hemiI: number;         // three lights (unpatched mats only)
  bias: number; normalBias: number;
};
export const LIGHTS: Record<"day" | "golden" | "dusk" | "night", LightPreset> = {
  day: {
    az: 75, el: 48,
    lit: [1.58, 1.5, 1.33], shade: [0.3, 0.29, 0.36], lift: [0.05, 0.06, 0.11], lambert: 0.35, sideK: 0.84, term: 0.2,
    charTint: [1.0, 0.94, 0.92], charShade: 0.86, charGrad: 0.07, bodyGrad: 0.2, sideTint: [0.92, 0.90, 0.96],
    blob: [0.62, 0.58, 0.58], actorShadow: false,
    top: "#3e7fd2", hor: "#b8d0ec", skyCurve: [0.0, 0.5, 0.6], fog: "#b8d0ec", fogNear: 25, fogFar: 300, sunDisc: "#000000",
    sunCol: "#fff3e0", sunI: 2.8, sky: "#dcecff", ground: "#b49a78", hemiI: 0.55,
    bias: -0.00025, normalBias: 0.015,
  },
  golden: {
    // az 60 (was 6): with az ~0 the sun sits behind the house, so the whole yard falls in the
    // house's shadow and the flashback reads as dark violet night, not sunset. az 60 puts the
    // low sun front-right of the camera, lighting the yard warm from the side.
    az: 60, el: 10,
    lit: [1.5, 0.68, 0.24], shade: [0.15, 0.15, 0.3], lift: [0.04, 0.06, 0.17], lambert: 0.35, sideK: 0.82, term: 0.07,
    charTint: [1.0, 0.78, 0.56], charShade: 0.88, charGrad: 0.1, bodyGrad: 0.25, sideTint: [0.85, 0.80, 0.95],
    blob: [0.75, 0.74, 0.9], actorShadow: true,
    top: "#6a4f8c", hor: "#ffd08a", skyCurve: [0.05, 0.6, 1.0], fog: "#efb489", fogNear: 50, fogFar: 380, sunDisc: "#ffcf9e",
    sunCol: "#ffab5e", sunI: 5.5, sky: "#d8b0b8", ground: "#8a6a60", hemiI: 0.5,
    bias: -0.0006, normalBias: 0.03,
  },
  dusk: {
    // senja (shots 8-9): sun almost down, warm horizon, darker violet sky, lamps not yet on
    // az 60 (was 6) + brighter sun/hemi: same house-shadow problem as golden — the yard was a
    // flat dark purple and the twist shot was hard to read. The dusk sky stays violet; only the
    // yard light is warmed and lifted.
    az: 60, el: 8,
    lit: [1.1, 0.55, 0.25], shade: [0.12, 0.12, 0.24], lift: [0.05, 0.05, 0.14], lambert: 0.35, sideK: 0.82, term: 0.07,
    charTint: [1.0, 0.82, 0.62], charShade: 0.86, charGrad: 0.1, bodyGrad: 0.25, sideTint: [0.85, 0.80, 0.95],
    blob: [0.6, 0.6, 0.8], actorShadow: true,
    top: "#5a4470", hor: "#e89a6a", skyCurve: [0.05, 0.6, 1.0], fog: "#d99a70", fogNear: 40, fogFar: 320, sunDisc: "#ffcf9e",
    sunCol: "#ff9a5e", sunI: 4.0, sky: "#c09090", ground: "#7a5a55", hemiI: 0.5,
    bias: -0.0006, normalBias: 0.03,
  },
  night: {
    // moonlight (cold blue) + warm lanterns: low-key, faces stay readable via the warm lift
    az: 120, el: 40,
    lit: [0.5, 0.58, 0.78], shade: [0.1, 0.11, 0.18], lift: [0.03, 0.03, 0.06], lambert: 0.3, sideK: 0.8, term: 0.15,
    charTint: [0.88, 0.9, 1.0], charShade: 0.8, charGrad: 0.08, bodyGrad: 0.2, sideTint: [0.85, 0.88, 1.0],
    blob: [0.2, 0.2, 0.3], actorShadow: false,
    top: "#0e1a33", hor: "#2c3e5e", skyCurve: [0.0, 0.4, 0.7], fog: "#232f45", fogNear: 20, fogFar: 220, sunDisc: "#e8eefc",
    sunCol: "#a8bce0", sunI: 1.1, sky: "#8fa8d0", ground: "#3a3f4a", hemiI: 0.3,
    bias: -0.00025, normalBias: 0.015,
  },
};

/** world-only look per light (sky stops by elevation in degrees, river colours, cloud palette). All colours are
 *  ON-SCREEN targets under the current PBR-Neutral tone map; world.ts pre-inverts the tone map (shade.ts untone). */
export type WorldLook = {
  sky: { c: string[]; e: number[] };                         // 5 stops: c[i] at elevation e[i] (deg), smoothstep between
  water: { near: string; mid: string; far: string; crest: string; trough: string; glint: string; shade: C3 };
  bounce: C3;                                                 // shade.ts uBounce: albedo x bounce on shaded faces turned to the lens
  sat: number;                                                // shade.ts uSat: world albedo saturation (1 = as painted)
  cloud: { lit: string; mid: string; shade: string };
};
export const LOOK: Record<"day" | "golden" | "dusk" | "night", WorldLook> = {
  day: {
    // depth.md 2.2: horizon #9fb6e6 just above the skyline, upper sky #5e93d9 at ~20 deg (grade: frame top #5997e2)
    sky: { c: ["#b8d0ec", "#9cbfea", "#6a9fe0", "#4f8cdb", "#3373cc"], e: [0, 3, 8, 16, 40] },
    water: { near: "#22a7b6", mid: "#167fb2", far: "#1a5596", crest: "#7ddfe8", trough: "#0e4a80", glint: "#ffffff", shade: [0.5, 0.56, 0.72] },
    cloud: { lit: "#fbf8f1", mid: "#e1e5f3", shade: "#c3cbe9" },
    bounce: [0, 0, 0],
    sat: 1.08,
  },
  golden: {
    // sunset, not dusk: #ffd08a horizon, peach/orange through ~10 deg, warm rose at 20, muted warm mauve only near the top
    // (the golden grade adds ~+11/255 blue to shadows/mids, so these lean warm)
    sky: { c: ["#ffc47c", "#f7ae78", "#e8967c", "#c4848e", "#8a6f8a"], e: [0, 4, 10, 20, 40] },
    water: { near: "#1e3a6e", mid: "#355f96", far: "#d4a48e", crest: "#d9a088", trough: "#16294f", glint: "#ffe2b0", shade: [0.42, 0.46, 0.72] },
    cloud: { lit: "#ffd2a8", mid: "#f2a08f", shade: "#a98fc4" },
    bounce: [0.04, 0.02, 0.0],
    sat: 1.1,
  },
  dusk: {
    // senja: warm orange horizon fading to violet mauve at the top; clouds pink-violet
    sky: { c: ["#e89a6a", "#dd8a6e", "#c0787e", "#8a5f7e", "#5a4470"], e: [0, 4, 10, 20, 40] },
    water: { near: "#1e3a6e", mid: "#355f96", far: "#d4a48e", crest: "#d9a088", trough: "#16294f", glint: "#ffe2b0", shade: [0.42, 0.46, 0.72] },
    cloud: { lit: "#f2b08f", mid: "#d08a8a", shade: "#8a6f9a" },
    bounce: [0.03, 0.02, 0.0],
    sat: 1.05,
  },
  night: {
    // dark blue sky, pale moon horizon, cool clouds; warm lantern light comes from point glows (world.ts)
    sky: { c: ["#2c3e5e", "#22345a", "#16233d", "#101a2e", "#0a1220"], e: [0, 3, 8, 16, 40] },
    water: { near: "#0e2233", mid: "#0a1a2a", far: "#060d18", crest: "#1a3a55", trough: "#04080f", glint: "#cfe0ff", shade: [0.4, 0.45, 0.6] },
    cloud: { lit: "#5a6a8a", mid: "#3a4a6a", shade: "#232f45" },
    bounce: [0.01, 0.01, 0.02],
    sat: 1.0,
  },
};
