import * as THREE from "three";
import { domains, knowledge, type Domain } from "../../content/knowledge";
import { bakeNebulaSlab } from "../../engine/bake";
import { createSlab, type Slab } from "../../engine/slab";
import { Starfield } from "../../engine/Starfield";
import { SANS, fontsReady, labelMaterial, labelTexture } from "../../engine/text";
import type { Dimension, FrameContext } from "../../engine/types";
import { D3_ORIGIN, S } from "../layout";

const DOMAIN_INDEX: Record<Domain, number> = { ai: 0, tech: 1, code: 2, create: 3 };
const NODE_SIZE = 0.8;

// ───────────────────────── node glyphs ─────────────────────────
const nodeVert = /* glsl */ `
attribute vec3 aPos;
attribute vec4 aMisc;   // domain, seed, size, index
attribute vec3 aColor;
attribute vec2 aState;  // emphasis, dim
varying vec2 vP;
varying vec4 vMisc;
varying vec3 vColor;
varying vec2 vState;
void main(){
  vP = position.xy;
  vMisc = aMisc;
  vColor = aColor;
  vState = aState;
  vec4 mv = modelViewMatrix * vec4(aPos, 1.0);
  mv.xy += position.xy * aMisc.z * (1.0 + 0.32 * aState.x);
  gl_Position = projectionMatrix * mv;
}
`;

const nodeFrag = /* glsl */ `
precision highp float;
varying vec2 vP;
varying vec4 vMisc;
varying vec3 vColor;
varying vec2 vState;
uniform float uTime;
uniform float uFade;
const float TAU = 6.28318530718;
float ln(float d, float w, float aa){ return 1.0 - smoothstep(w, w + aa, d); }
float seg(vec2 p, vec2 a, vec2 b){
  vec2 pa = p - a, ba = b - a;
  return length(pa - ba * clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0));
}
mat2 rot(float a){ float c = cos(a), s = sin(a); return mat2(c, -s, s, c); }
float poly(vec2 p, float n, float apothem){
  float sector = TAU / n;
  float a = atan(p.y, p.x);
  float q = mod(a + sector * 0.5, sector) - sector * 0.5;
  return abs(length(p) * cos(q) - apothem);
}
void main(){
  float r = length(vP);
  if (r > 1.0) discard;
  float aa = fwidth(r) * 1.4 + 1e-4;
  float ang = atan(vP.y, vP.x);
  float t = uTime;
  float seed = vMisc.y;
  float dom = vMisc.x;
  float em = vState.x;
  float v = 0.0;

  // frame: a ring, a dashed outer ring and one orbiting mote
  v += ln(abs(r - 0.66), 0.012, aa) * 0.95;
  v += ln(abs(r - 0.87), 0.006, aa) * smoothstep(0.3, 0.5, abs(sin(ang * (5.0 + floor(seed * 6.0)) + t * (seed - 0.5) * 0.9))) * 0.8;
  float oa = t * (0.35 + seed * 0.5) + seed * TAU;
  vec2 mote = 0.87 * vec2(cos(oa), sin(oa));
  vec2 dm = vP - mote;
  v += exp(-dot(dm, dm) * 1100.0) * 1.7;

  vec2 p = rot(t * (seed - 0.5) * 0.3) * vP;
  if (dom < 0.5){
    // intelligence: a hexagram around an eye
    v += ln(poly(rot(0.0) * p, 3.0, 0.27), 0.01, aa) * step(r, 0.56);
    v += ln(poly(rot(1.0471976) * p, 3.0, 0.27), 0.01, aa) * step(r, 0.56);
    v += ln(abs(r - 0.1), 0.01, aa) * 0.9 + exp(-r * r * 650.0) * 1.3;
  } else if (dom < 1.5){
    // technology: nested hexagons joined by spokes
    v += ln(poly(p, 6.0, 0.4), 0.01, aa) * step(r, 0.6);
    v += ln(poly(rot(-0.5236) * p, 6.0, 0.2), 0.01, aa) * 0.9;
    v += ln(r * abs(sin(atan(p.y, p.x) * 3.0)), 0.007, aa) * step(0.2, r) * step(r, 0.46) * 0.8;
    v += exp(-r * r * 500.0) * 0.9;
  } else if (dom < 2.5){
    // programming: a diamond holding angle brackets and a slash
    v += ln(poly(rot(0.7853982) * vP, 4.0, 0.33), 0.01, aa) * step(r, 0.56) * 0.9;
    float b = min(min(seg(vP, vec2(-0.1, 0.17), vec2(-0.25, 0.0)), seg(vP, vec2(-0.25, 0.0), vec2(-0.1, -0.17))),
                  min(seg(vP, vec2(0.1, 0.17), vec2(0.25, 0.0)), seg(vP, vec2(0.25, 0.0), vec2(0.1, -0.17))));
    v += ln(b, 0.013, aa);
    v += ln(seg(vP, vec2(0.05, 0.19), vec2(-0.05, -0.19)), 0.01, aa) * 0.85;
  } else {
    // creative: a slow spiral growing from a seed
    float sp = abs(fract(r * 2.9 - ang / TAU + t * 0.05) - 0.5) / 2.9;
    v += ln(sp, 0.007, aa) * step(r, 0.54) * smoothstep(0.03, 0.12, r);
    v += exp(-r * r * 700.0) * 1.2;
  }
  v += exp(-r * r * 22.0) * 0.1;

  float lum = v * (0.62 + 0.95 * em);
  vec3 col = vColor * lum + vec3(1.0, 0.9, 0.75) * pow(clamp(v, 0.0, 1.6), 3.0) * (0.06 + 0.2 * em);
  col += vColor * exp(-r * 3.0) * (0.05 + 0.2 * em);
  float edge = 1.0 - smoothstep(0.93, 1.0, r);
  gl_FragColor = vec4(col * edge * vState.y * uFade, 1.0);
}
`;

// ───────────────────────── energy threads ─────────────────────────
const edgeVert = /* glsl */ `
attribute float aT;
attribute float aLen;
attribute float aSeed;
attribute float aMul;
attribute vec3 aColor;
varying float vT;
varying float vLen;
varying float vSeed;
varying float vMul;
varying vec3 vColor;
void main(){
  vT = aT; vLen = aLen; vSeed = aSeed; vMul = aMul; vColor = aColor;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;
const edgeFrag = /* glsl */ `
precision highp float;
varying float vT;
varying float vLen;
varying float vSeed;
varying float vMul;
varying vec3 vColor;
uniform float uTime;
uniform float uFade;
void main(){
  float pulse = pow(0.5 + 0.5 * sin(vT * vLen * 1.15 - uTime * (0.9 + vSeed * 0.9) + vSeed * 40.0), 7.0);
  float ends = smoothstep(0.0, 0.1, vT) * smoothstep(1.0, 0.9, vT);
  float a = (0.06 + 0.8 * pulse) * vMul * ends * 0.8;
  vec3 c = mix(vColor, vec3(1.0, 0.9, 0.72), pulse * 0.5);
  gl_FragColor = vec4(c * a * uFade, 1.0);
}
`;

interface NodeInfo {
  id: string;
  label: string;
  domain: Domain;
  summary: string;
  pos: THREE.Vector3;
  nbrs: number[];
  emph: number;
  dim: number;
  label3?: THREE.Mesh;
  labelMat?: THREE.MeshBasicMaterial;
  labelTex?: THREE.Texture;
}

/** Deterministic 3D force layout: each domain gathers around its own anchor, links pull related ideas together. */
function layoutNodes(infos: NodeInfo[], links: [number, number][]) {
  const anchors: Record<Domain, THREE.Vector3> = {
    ai: new THREE.Vector3(-6.2, 3.2, -1.5),
    tech: new THREE.Vector3(6.0, 3.0, 1.6),
    code: new THREE.Vector3(4.4, -3.8, -3.0),
    create: new THREE.Vector3(-5.0, -3.4, 3.0),
  };
  let rng = 2024;
  const rand = () => ((rng = (rng * 1664525 + 1013904223) >>> 0) / 4294967296) - 0.5;
  for (const n of infos) n.pos.copy(anchors[n.domain]).add(new THREE.Vector3(rand() * 5, rand() * 5, rand() * 5));
  const vel = infos.map(() => new THREE.Vector3());
  const f = new THREE.Vector3();
  const d = new THREE.Vector3();
  for (let it = 0; it < 320; it++) {
    const forces = infos.map(() => new THREE.Vector3());
    for (let i = 0; i < infos.length; i++) {
      for (let j = i + 1; j < infos.length; j++) {
        d.subVectors(infos[i].pos, infos[j].pos);
        const l2 = d.lengthSq() + 0.6;
        f.copy(d).multiplyScalar(11 / (l2 * Math.sqrt(l2)));
        forces[i].add(f);
        forces[j].sub(f);
      }
      forces[i].addScaledVector(anchors[infos[i].domain].clone().sub(infos[i].pos), 0.05);
      forces[i].addScaledVector(infos[i].pos, -0.004);
    }
    for (const [a, b] of links) {
      d.subVectors(infos[b].pos, infos[a].pos);
      const l = d.length() + 1e-4;
      f.copy(d).multiplyScalar(((l - 4.4) * 0.05) / l);
      forces[a].add(f);
      forces[b].sub(f);
    }
    for (let i = 0; i < infos.length; i++) {
      vel[i].add(forces[i].multiplyScalar(0.6)).multiplyScalar(0.82);
      infos[i].pos.addScaledVector(vel[i], 0.6);
    }
  }
}

/**
 * Dimension 03 — The Archive. Knowledge as a constellation: every topic is a glowing symbol suspended in
 * space, related ideas are joined by threads of travelling light. There is no dashboard: move the cursor
 * to wake a symbol, click it to inspect it (its neighbours light up and the camera leans in), scroll to
 * orbit the whole constellation.
 */
export class Archive implements Dimension {
  readonly id = "archive";
  readonly group = new THREE.Group();
  private readonly root = new THREE.Group();
  private readonly cons = new THREE.Group(); // the rotating constellation
  private readonly infos: NodeInfo[];
  private readonly links: [number, number][] = [];
  private readonly nodeGeo = new THREE.InstancedBufferGeometry();
  private readonly nodeMat: THREE.ShaderMaterial;
  private readonly edgeGeo = new THREE.BufferGeometry();
  private readonly edgeMat: THREE.ShaderMaterial;
  private readonly aState: Float32Array;
  private readonly aMul: Float32Array;
  private readonly rings: THREE.Line[] = [];
  private readonly stars: Starfield;
  private readonly slabs: Slab[] = [];
  private readonly textures: THREE.Texture[] = [];
  private selected = -1;
  private selRail = 0;
  private focusK = 0;
  private spin = 0;
  private disposed = false;
  private readonly lastC = new THREE.Vector3();
  private readonly v = new THREE.Vector3();
  private readonly w = new THREE.Vector3();
  private readonly right = new THREE.Vector3();
  private readonly up = new THREE.Vector3();
  private readonly base = new THREE.Vector3();

  constructor(renderer: THREE.WebGLRenderer) {
    this.root.position.z = D3_ORIGIN;
    this.group.add(this.root);
    this.root.add(this.cons);

    const index = new Map(knowledge.map((k, i) => [k.id, i]));
    this.infos = knowledge.map((k) => ({
      id: k.id, label: k.label, domain: k.domain, summary: k.summary, pos: new THREE.Vector3(), nbrs: [], emph: 0, dim: 1,
    }));
    const seen = new Set<string>();
    knowledge.forEach((k, i) => {
      for (const l of k.links) {
        const j = index.get(l);
        if (j === undefined || j === i) continue;
        const key = i < j ? `${i}-${j}` : `${j}-${i}`;
        if (seen.has(key)) continue;
        seen.add(key);
        this.links.push([i, j]);
        this.infos[i].nbrs.push(j);
        this.infos[j].nbrs.push(i);
      }
    });
    layoutNodes(this.infos, this.links);

    // ── nodes ──
    const n = this.infos.length;
    const quad = new THREE.PlaneGeometry(2, 2);
    this.nodeGeo.index = quad.index;
    this.nodeGeo.setAttribute("position", quad.getAttribute("position"));
    this.nodeGeo.setAttribute("uv", quad.getAttribute("uv"));
    const pos = new Float32Array(n * 3);
    const misc = new Float32Array(n * 4);
    const col = new Float32Array(n * 3);
    this.aState = new Float32Array(n * 2).fill(1);
    this.infos.forEach((nd, i) => {
      pos.set([nd.pos.x, nd.pos.y, nd.pos.z], i * 3);
      misc.set([DOMAIN_INDEX[nd.domain], ((i * 0.6180339) % 1), NODE_SIZE, i], i * 4);
      col.set(domains[nd.domain].color, i * 3);
      this.aState[i * 2] = 0;
    });
    this.nodeGeo.setAttribute("aPos", new THREE.InstancedBufferAttribute(pos, 3));
    this.nodeGeo.setAttribute("aMisc", new THREE.InstancedBufferAttribute(misc, 4));
    this.nodeGeo.setAttribute("aColor", new THREE.InstancedBufferAttribute(col, 3));
    const st = new THREE.InstancedBufferAttribute(this.aState, 2);
    st.setUsage(THREE.DynamicDrawUsage);
    this.nodeGeo.setAttribute("aState", st);
    this.nodeGeo.instanceCount = n;
    quad.dispose();
    this.nodeMat = new THREE.ShaderMaterial({
      vertexShader: nodeVert,
      fragmentShader: nodeFrag,
      uniforms: { uTime: { value: 0 }, uFade: { value: 1 } },
      transparent: true,
      depthWrite: false,
      depthTest: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
    });
    const nodes = new THREE.Mesh(this.nodeGeo, this.nodeMat);
    nodes.frustumCulled = false;
    nodes.renderOrder = 7;
    this.cons.add(nodes);

    // ── threads ──
    const E = this.links.length;
    const ep = new Float32Array(E * 2 * 3);
    const eT = new Float32Array(E * 2);
    const eLen = new Float32Array(E * 2);
    const eSeed = new Float32Array(E * 2);
    const eCol = new Float32Array(E * 2 * 3);
    this.aMul = new Float32Array(E * 2).fill(1);
    this.links.forEach(([a, b], i) => {
      const A = this.infos[a], B = this.infos[b];
      const len = A.pos.distanceTo(B.pos);
      const seed = (i * 0.7548776662) % 1;
      [A, B].forEach((nd, k) => {
        const j = i * 2 + k;
        ep.set([nd.pos.x, nd.pos.y, nd.pos.z], j * 3);
        eT[j] = k;
        eLen[j] = len;
        eSeed[j] = seed;
        eCol.set(domains[nd.domain].color, j * 3);
      });
    });
    this.edgeGeo.setAttribute("position", new THREE.BufferAttribute(ep, 3));
    this.edgeGeo.setAttribute("aT", new THREE.BufferAttribute(eT, 1));
    this.edgeGeo.setAttribute("aLen", new THREE.BufferAttribute(eLen, 1));
    this.edgeGeo.setAttribute("aSeed", new THREE.BufferAttribute(eSeed, 1));
    this.edgeGeo.setAttribute("aColor", new THREE.BufferAttribute(eCol, 3));
    const mulAttr = new THREE.BufferAttribute(this.aMul, 1);
    mulAttr.setUsage(THREE.DynamicDrawUsage);
    this.edgeGeo.setAttribute("aMul", mulAttr);
    this.edgeMat = new THREE.ShaderMaterial({
      vertexShader: edgeVert,
      fragmentShader: edgeFrag,
      uniforms: { uTime: { value: 0 }, uFade: { value: 1 } },
      transparent: true,
      depthWrite: false,
      depthTest: false,
      blending: THREE.AdditiveBlending,
    });
    const edges = new THREE.LineSegments(this.edgeGeo, this.edgeMat);
    edges.frustumCulled = false;
    edges.renderOrder = 5;
    this.cons.add(edges);

    // ── armillary rings: the quiet scaffolding of the archive ──
    const ringMat = (o: number) => new THREE.LineBasicMaterial({ color: new THREE.Color(1.0, 0.62, 0.2), transparent: true, opacity: o, blending: THREE.AdditiveBlending, depthTest: false, depthWrite: false });
    [[13.5, 0.2, 0.5, 0.0], [15.2, 1.1, -0.3, 0.9], [17.0, -0.6, 0.2, 1.7]].forEach(([radius, rx, ry, rz], i) => {
      const pts: THREE.Vector3[] = [];
      for (let k = 0; k <= 256; k++) {
        const a = (k / 256) * Math.PI * 2;
        pts.push(new THREE.Vector3(Math.cos(a) * radius, Math.sin(a) * radius, 0));
      }
      const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), ringMat(0.1 + i * 0.03));
      line.rotation.set(rx, ry, rz);
      line.renderOrder = 3;
      line.frustumCulled = false;
      this.rings.push(line);
      this.root.add(line);
    });

    // ── atmosphere ──
    this.stars = new Starfield({ count: 1500, near: 2, far: 110, spread: 50, cone: [12, 0.1], size: [0.8, 2.4], warm: 0.1, drift: 0.2 });
    this.stars.points.position.z = 28; // the dust surrounds the whole constellation
    this.root.add(this.stars.points);
    const tex = bakeNebulaSlab(renderer, { a: [0.02, 0.08, 0.11], b: [0.03, 0.11, 0.16], c: [0.14, 0.42, 0.48], seed: 21.7, scale: 2.2, gain: 1.0 }, 512);
    const tex2 = bakeNebulaSlab(renderer, { a: [0.03, 0.05, 0.12], b: [0.02, 0.1, 0.14], c: [0.2, 0.3, 0.55], seed: 9.2, scale: 2.0, gain: 1.0 }, 512);
    this.textures.push(tex, tex2);
    for (const [t, x, y, z, size, spd, roll] of [
      [tex, 6, 2, -50, 130, 0.003, 1.0],
      [tex2, -12, -5, -100, 220, -0.002, 3.0],
    ] as [THREE.Texture, number, number, number, number, number, number][]) {
      const slab = createSlab(t, size, x, y, z, spd, roll, [0.34, 0.4, 0.42]);
      this.slabs.push(slab);
      this.root.add(slab.mesh);
    }

    void this.buildLabels();
  }

  private async buildLabels() {
    await fontsReady();
    if (this.disposed) return;
    for (const nd of this.infos) {
      const tex = labelTexture(768, 96, [{ text: nd.label.toUpperCase(), font: `400 50px ${SANS}`, color: "rgb(240,228,206)", y: 62, track: 6 }]);
      const mat = labelMaterial(tex);
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(7.4, 0.925), mat);
      mesh.renderOrder = 9;
      mesh.frustumCulled = false;
      this.root.add(mesh);
      nd.label3 = mesh;
      nd.labelMat = mat;
      nd.labelTex = tex;
    }
  }

  prewarm(renderer: THREE.WebGLRenderer) {
    this.textures.forEach((t) => renderer.initTexture(t));
  }

  private select(i: number, ctx: FrameContext) {
    if (i === this.selected) return;
    this.selected = i;
    this.selRail = ctx.state.rails[3];
    if (i < 0) {
      ctx.host.caption.hide();
      return;
    }
    const nd = this.infos[i];
    ctx.host.caption.show({
      kicker: domains[nd.domain].label,
      title: nd.label,
      body: nd.summary,
      meta: nd.nbrs.length ? "Linked with  ·  " + nd.nbrs.map((j) => this.infos[j].label).join("  ·  ") : undefined,
    });
  }

  update(ctx: FrameContext) {
    const { state, camera, time, dt, input, host } = ctx;
    const z = ctx.camZ;
    this.group.visible = z < D3_ORIGIN + 240 && z > D3_ORIGIN - 160;
    if (!this.group.visible) {
      if (this.selected >= 0) this.select(-1, ctx);
      return;
    }
    const here = state.dim === 3 && state.phase === "arrival";
    const rail = state.rails[3];
    // the constellation turns slowly by itself, and holds still while a symbol is being inspected
    this.spin += dt * 0.018 * (1 - this.focusK);
    this.cons.rotation.y = this.spin;
    this.cons.rotation.x = Math.sin(this.spin * 0.7) * 0.08;
    this.cons.updateMatrixWorld(true);
    this.rings.forEach((r, i) => {
      r.rotation.z += dt * 0.01 * (i % 2 ? -1 : 1);
    });

    this.nodeMat.uniforms.uTime.value = time;
    this.edgeMat.uniforms.uTime.value = time;
    // the archive condenses out of the dark as the camera arrives, and gathers before it ends
    const fade = S((z - (D3_ORIGIN - 130)) / 60) * S((D3_ORIGIN + 230 - z) / 90);
    this.nodeMat.uniforms.uFade.value = fade;
    this.edgeMat.uniforms.uFade.value = fade;
    this.stars.update(time, ctx.pixelRatio, 1);
    for (const sl of this.slabs) {
      sl.mat.uniforms.uFade.value = S((z - (D3_ORIGIN + sl.mesh.position.z)) / 8);
      sl.mat.uniforms.uTime.value = sl.t0 + time;
    }

    camera.getWorldDirection(this.v);
    this.right.set(1, 0, 0).applyQuaternion(camera.quaternion);
    this.up.set(0, 1, 0).applyQuaternion(camera.quaternion);

    // ── picking: nearest symbol under the pointer ──
    let hit = -1;
    let best = 1e9;
    const worldPos: THREE.Vector3[] = [];
    this.infos.forEach((nd, i) => {
      const wp = nd.pos.clone();
      this.cons.localToWorld(wp);
      worldPos.push(wp);
      if (!here || !input.active) return;
      this.w.copy(wp).project(camera);
      if (this.w.z > 1) return;
      const cx = ((this.w.x + 1) / 2) * ctx.viewport.w;
      const cy = ((1 - this.w.y) / 2) * ctx.viewport.h;
      const e = wp.clone().addScaledVector(this.right, NODE_SIZE * 0.8).project(camera);
      const rpx = Math.max(24, Math.abs(((e.x - this.w.x) / 2) * ctx.viewport.w));
      const dpx = Math.hypot(input.px - cx, input.py - cy);
      if (dpx < rpx && dpx < best) {
        best = dpx;
        hit = i;
      }
    });
    if (hit >= 0) host.setCursor(true);

    if (here && input.click) this.select(hit >= 0 && hit !== this.selected ? hit : -1, ctx);
    if (this.selected >= 0 && (!here || Math.abs(rail - this.selRail) > 0.012)) this.select(-1, ctx);

    // ── state: emphasis / dimming of symbols and threads ──
    const sel = this.selected;
    const focus = sel >= 0 ? sel : hit;
    const k = 1 - Math.exp(-dt * 7);
    this.infos.forEach((nd, i) => {
      const isNbr = focus >= 0 && this.infos[focus].nbrs.includes(i);
      const emT = i === sel ? 1 : i === hit ? 0.85 : isNbr ? 0.45 : 0;
      const dimT = focus >= 0 ? (i === focus || isNbr ? 1 : 0.3) : 1;
      nd.emph += (emT - nd.emph) * k;
      nd.dim += (dimT - nd.dim) * k;
      this.aState[i * 2] = nd.emph;
      this.aState[i * 2 + 1] = nd.dim;
    });
    (this.nodeGeo.attributes.aState as THREE.BufferAttribute).needsUpdate = true;
    this.links.forEach(([a, b], i) => {
      const target = focus < 0 ? 1 : a === focus || b === focus ? 3.2 : 0.18;
      const cur = this.aMul[i * 2];
      const nv = cur + (target - cur) * k;
      this.aMul[i * 2] = this.aMul[i * 2 + 1] = nv;
    });
    (this.edgeGeo.attributes.aMul as THREE.BufferAttribute).needsUpdate = true;

    // ── labels: quiet typography that wakes with its symbol ──
    this.infos.forEach((nd, i) => {
      if (!nd.label3 || !nd.labelMat) return;
      const wp = worldPos[i];
      nd.label3.position.copy(wp).sub(this.root.position).addScaledVector(this.up, -(NODE_SIZE * 1.2 + 0.35));
      nd.label3.quaternion.copy(camera.quaternion);
      const dist = wp.distanceTo(camera.position);
      const far = S((78 - dist) / 30);
      nd.labelMat.opacity = (0.3 + 0.7 * nd.emph) * nd.dim * far * fade;
      nd.label3.visible = nd.labelMat.opacity > 0.01;
    });

    // ── camera leans toward the inspected symbol ──
    this.focusK += ((sel >= 0 ? 1 : 0) - this.focusK) * (1 - Math.exp(-dt * 3.2));
    if (this.focusK > 0.002 && sel >= 0) {
      const P = worldPos[sel];
      this.base.copy(camera.position).sub(this.lastC);
      state.shiftC[0] = (P.x - this.base.x) * 0.2 * this.focusK;
      state.shiftC[1] = (P.y - this.base.y) * 0.2 * this.focusK;
      state.shiftC[2] = (P.z - this.base.z) * 0.2 * this.focusK;
      state.shiftL[0] = (P.x - 0) * 0.55 * this.focusK;
      state.shiftL[1] = (P.y - 0) * 0.55 * this.focusK;
      state.shiftL[2] = (P.z - D3_ORIGIN) * 0.55 * this.focusK;
      this.lastC.set(state.shiftC[0], state.shiftC[1], state.shiftC[2]);
    } else this.lastC.set(0, 0, 0);
  }

  dispose() {
    this.disposed = true;
    this.nodeGeo.dispose();
    this.nodeMat.dispose();
    this.edgeGeo.dispose();
    this.edgeMat.dispose();
    this.rings.forEach((r) => {
      r.geometry.dispose();
      (r.material as THREE.Material).dispose();
    });
    this.stars.dispose();
    this.slabs.forEach((s) => {
      s.mesh.geometry.dispose();
      s.mat.dispose();
    });
    this.textures.forEach((t) => t.dispose());
    for (const nd of this.infos) {
      nd.label3?.geometry.dispose();
      nd.labelMat?.dispose();
      nd.labelTex?.dispose();
    }
  }
}
