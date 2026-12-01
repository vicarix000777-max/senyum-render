// "KURSI KOSONG" (60.89 s, 1827 frames): "Di Desaku, Kursi Kosong di Depan Rumah Tidak Boleh
// Diduduki... Kenapa?" — Bang Lucky-style narration, cartoon-audio-short video.
// Same engine as the test video (Remotion + bridge): bean-head 2D cards in a 3D world, ink outlines,
// DOF, bloom, NEUTRAL tone mapping, grade. Standing rules applied:
//   - 9 shots, HARD CUTS only, LOCKED camera per shot, ends on the twist shot.
//   - Subtitles: NEW approved style (rule 1, demo v5) — word-by-word pop following the narration,
//     white + black outline, key word yellow, NO black box, max 3 words per line, font 72 px at
//     1080p, max width 900 px, ALL words on ONE shared baseline. The DOM renders the words as
//     inline spans in a single line, so they share a baseline by construction (the old PIL bug —
//     centring each word by its own bounding box, which floated descender words up ~15 px —
//     cannot happen here); the pop uses transform-origin bottom so the baseline never moves.
//     ROUND 3 (1 Des 2026): the pop used to be laid out on UNSCALED word widths, so a popping
//     word grew past its layout box and fused with its neighbour ("kosong,menghadap",
//     "Ibuberbicara" — verified in stills f0281/f1149). The layout now reserves each word's POP
//     width: every inter-word gap = 0.15 x the wider neighbour + 30 px, measured with canvas
//     measureText at the subtitle font, and a chunk auto-fits (font shrinks) if the reserved
//     line would exceed 900 px. NOTE: the PIL demo v5 itself has the same collision at pop peak
//     (frames4/f0030.png shows "Rudimenyimpan" fused) — its QA stills were all taken at rest
//     frames, so the demo layout was NOT copied here.
//   - Big centre keywords per beat (TERNYATA... yellow, the rest white).
//   - Mouths move as expression animation only; no lip-sync, no character dialogue.
import React, { useEffect, useMemo, useState } from "react";
import * as THREE from "three";
import { AbsoluteFill, continueRender, delayRender, getInputProps, useCurrentFrame, interpolate } from "remotion";
import { ThreeCanvas } from "@remotion/three";
import { useThree } from "@react-three/fiber";
import { EffectComposer } from "@react-three/postprocessing";
import { BlendFunction, BloomEffect, ToneMappingEffect, ToneMappingMode } from "postprocessing";
import { World, loadKit } from "./world";
import { InkPass, noInkFallback } from "./ink";
import { LensBlur, GrainEffect } from "./lensblur";
import { GradeEffect, GRADES, GRADE_STRENGTH, gradeFor } from "./grade";
import { Kit } from "./build";
import { TOTAL, FPS, SHOTS, shotAt, dofAt, keyAt } from "./story";
import { CHUNKS, Chunk } from "./timing";

export const KURSI_FRAMES = TOTAL;

type PostToggles = { ink: boolean; lens: boolean; pre: boolean; bloom: boolean; grade: boolean; grain: boolean };
const toggles = (): PostToggles => ({ ink: true, lens: true, pre: true, bloom: true, grade: true, grain: false, ...((getInputProps() as { post?: Partial<PostToggles> }).post ?? {}) });

const makeBloom = () => {
  const b = new BloomEffect({ blendFunction: BlendFunction.ADD, intensity: 0.5, luminanceThreshold: 1.0, luminanceSmoothing: 0.2, mipmapBlur: true, levels: 6, radius: 0.6 });
  const mip = b.mipmapBlurPass;
  const setSize = mip.setSize.bind(mip);
  mip.setSize = (w: number, h: number) => setSize(Math.round((1920 * w) / Math.max(h, 1)), 1920);
  return b;
};

const fwd = new THREE.Vector3(), fpt = new THREE.Vector3();

const useKit = () => {
  const [kit, setKit] = useState<Kit | null>(null);
  const [handle] = useState(() => delayRender("kursi kit"));
  useEffect(() => { loadKit().then((k) => { setKit(k); continueRender(handle); }); }, [handle]);
  return kit;
};

const Inner: React.FC<{ id: number; kit: Kit }> = ({ id, kit }) => {
  const f = useCurrentFrame();
  const { camera, scene } = useThree();
  const world = useMemo(() => new World(), []);
  const target = useMemo(() => new THREE.Vector3(), []);
  const on = useMemo(toggles, []);
  const fx = useMemo(() => ({
    ink: new InkPass(scene, camera as THREE.PerspectiveCamera),
    lens: new LensBlur({ maxCoC: 24, nearScale: 1.2 }),
    bloom: makeBloom(),
    tone: new ToneMappingEffect({ mode: ToneMappingMode.NEUTRAL }),
    grade: new GradeEffect(GRADES.day, GRADE_STRENGTH.day),
    grain: new GrainEffect({ amount: 0.025, cellPx: 1.5 }),
  }), [camera, scene]);
  useEffect(() => () => { if (typeof fx.ink.dispose === "function") fx.ink.dispose(); }, [fx]);
  // NOTE: no dispose={null} on the ink primitive on purpose (see Senyum.tsx) — R3F would
  // clobber InkPass.dispose() and the cleanup above would throw.
  const post = useMemo(() => (
    <EffectComposer multisampling={4}>
      {on.ink ? <primitive object={fx.ink} /> : <></>}
      {on.lens && on.pre ? <primitive object={fx.lens.pre} dispose={null} /> : <></>}
      {on.lens ? <primitive object={fx.lens.main} dispose={null} /> : <></>}
      {on.bloom ? <primitive object={fx.bloom} dispose={null} /> : <></>}
      <primitive object={fx.tone} dispose={null} />
      {on.grade ? <primitive object={fx.grade} dispose={null} /> : <></>}
      {on.grain ? <primitive object={fx.grain} dispose={null} /> : <></>}
    </EffectComposer>
  ), [fx, on]);
  const cam = camera as THREE.PerspectiveCamera;
  target.copy(world.update(id, f, cam, scene));
  noInkFallback(world.root);
  const d = dofAt(f);
  cam.getWorldDirection(fwd);
  if (d.focus) fpt.set(...d.focus); else fpt.copy(target);
  fx.lens.focus = Math.max(0.3, fpt.sub(cam.position).dot(fwd));
  fx.lens.cInf = d.cInf;
  gradeFor(fx.grade, SHOTS[id - 1].light);
  fx.grain.seed = f;
  return (
    <>
      <primitive object={world.root} dispose={null} />
      {post}
    </>
  );
};

const dprOverride = () => (getInputProps() as { post?: { dpr?: number } }).post?.dpr;
const ShotView: React.FC<{ id: number; kit: Kit }> = ({ id, kit }) => (
  <AbsoluteFill>
    <ThreeCanvas width={1080} height={1920} {...(dprOverride() ? { dpr: dprOverride() } : {})} shadows gl={{ antialias: false, stencil: false, powerPreference: "high-performance", toneMappingExposure: 1.0 }}
      camera={{ fov: 40, near: 0.2, far: 1500 }}>
      <Inner id={id} kit={kit} />
    </ThreeCanvas>
  </AbsoluteFill>
);

// ---------------- subtitles + keywords (standing rule 1) ----------------
const OUTLINE = "0 3px 0 #000, 3px 0 0 #000, -3px 0 0 #000, 0 -3px 0 #000, 3px 3px 0 #000, -3px -3px 0 #000, 3px -3px 0 #000, -3px 3px 0 #000";
const OUTLINE_BIG = "0 5px 0 #000, 5px 0 0 #000, -5px 0 0 #000, 0 -5px 0 #000, 5px 5px 0 #000, -5px -5px 0 #000, 5px -5px 0 #000, -5px 5px 0 #000";
const SUB_FONT = "'DejaVu Sans', Arial, Helvetica, sans-serif";
/** the chunk live at time t (seconds); chunks are per-sentence, max 3 words per line */
const ALL_CHUNKS: Chunk[] = CHUNKS.flat();
const chunkAt = (t: number) => ALL_CHUNKS.find((c) => t >= c.a && t < c.b);
/** keyword font size: 92 px, shrunk so the line fits in 940 px (DejaVu Bold caps ~0.75 em/char
 *  incl. letterSpacing — the old 0.62 estimate let "TIDAK PERNAH PERGI" run off the frame edge) */
const keySize = (text: string) => Math.min(92, Math.floor((940 - (text.length - 1) * 2) / (text.length * 0.75)));

// Pop geometry (round 3): a word popping at POP_MAX grows (POP_MAX - 1) / 2 of its width
// past its layout box on EACH side. The old layout used unscaled widths + one space
// (~25 px), so any word wider than ~170 px fused with its neighbour at pop peak.
// The layout below reserves the pop width instead: each inter-word gap is
// (POP_MAX - 1) / 2 x the WIDER neighbour + MIN_GAP px, measured with canvas measureText
// at the subtitle font. At peak pop of one word the visible gap is >= MIN_GAP; if the
// neighbour is still mid-pop the gap stays >= ~15 px. A chunk whose reserved line would
// exceed 900 px auto-fits by shrinking its font (same mechanism as the approved PIL demo).
const POP_MAX = 1.3; // the approved demo-v5 pop (1.2 was round 2's failed tweak)
const MIN_GAP = 30; // px of clear space kept between words at peak pop (at 72 px font)
const SUB_MAX_W = 900;

const Subtitles: React.FC<{ t: number; f: number }> = ({ t, f }) => {
  const chunk = chunkAt(t);
  const measureCtx = useMemo(() => {
    try { return document.createElement("canvas").getContext("2d"); } catch { return null; }
  }, []);
  const layout = useMemo(() => {
    if (!chunk) return null;
    const measure = (word: string) => {
      if (measureCtx) {
        measureCtx.font = `700 72px ${SUB_FONT}`;
        return measureCtx.measureText(word).width;
      }
      return word.length * 0.68 * 72; // fallback if canvas is unavailable
    };
    const ws = chunk.words.map((w) => measure(w.w));
    const gaps = ws.slice(0, -1).map((wL, i) => ((POP_MAX - 1) / 2) * Math.max(wL, ws[i + 1]) + MIN_GAP);
    const total = ws.reduce((a, b) => a + b, 0) + gaps.reduce((a, b) => a + b, 0);
    const k = Math.min(1, SUB_MAX_W / total);
    return { fontSize: 72 * k, ws: ws.map((v) => v * k), gaps: gaps.map((v) => v * k) };
  }, [chunk, measureCtx]);
  if (!chunk || !layout) return null;
  return (
    <div style={{
      position: "absolute", left: "50%", transform: "translateX(-50%)", bottom: 390,
      width: 900, textAlign: "center",
      fontFamily: SUB_FONT, fontSize: layout.fontSize, fontWeight: 700, lineHeight: 1,
      color: "#ffffff", textShadow: OUTLINE, whiteSpace: "nowrap",
    }}>
      {chunk.words.map((w, i) => {
        const startF = w.s * FPS;
        const shown = f >= startF;
        // pop POP_MAX -> 1.0 over 5 frames after the word starts; origin at the bottom so the
        // baseline (shared by the whole inline line) never moves. The layout already reserves
        // the pop width (see above), so the glyph can never reach its neighbour.
        const scale = shown ? interpolate(f, [startF, startF + 5], [POP_MAX, 1.0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" }) : 1;
        const marginLeft = i === 0 ? 0 : layout.gaps[i - 1] / 2;
        const marginRight = i === chunk.words.length - 1 ? 0 : layout.gaps[i] / 2;
        return (
          <span key={i} style={{
            display: "inline-block", visibility: shown ? "visible" : "hidden",
            transform: `scale(${scale})`, transformOrigin: "50% 100%",
            color: w.key ? "#FFD23F" : "#ffffff",
            marginLeft, marginRight,
          }}>
            {w.w}
          </span>
        );
      })}
    </div>
  );
};

export const KursiKosong: React.FC = () => {
  const f = useCurrentFrame();
  const t = f / FPS;
  const kit = useKit();
  if (!kit) return null;
  const id = shotAt(f).id;
  const key = keyAt(t);
  return (
    <AbsoluteFill style={{ background: "#cfe3f2" }}>
      <ShotView id={id} kit={kit} />
      {key && (
        <div style={{
          position: "absolute", top: "24%", left: "50%", transform: "translateX(-50%)",
          fontFamily: SUB_FONT, fontSize: keySize(key.text), fontWeight: 900,
          color: key.yellow ? "#FFD23F" : "#ffffff", textShadow: OUTLINE_BIG, letterSpacing: 2, whiteSpace: "nowrap",
        }}>
          {key.text}
        </div>
      )}
      <Subtitles t={t} f={f} />
    </AbsoluteFill>
  );
};
