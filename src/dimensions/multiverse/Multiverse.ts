import * as THREE from "three";
import { projects, type Project } from "../../content/projects";
import { bakeNebulaSlab } from "../../engine/bake";
import { ExitGate } from "../../engine/ExitGate";
import { NOISE } from "../../engine/glsl";
import { createSlab, type Slab } from "../../engine/slab";
import { Starfield } from "../../engine/Starfield";
import { SANS, SERIF, fontsReady, labelMaterial, labelTexture } from "../../engine/text";
import type { Dimension, FrameContext } from "../../engine/types";
import { Fragments } from "../identity/Fragments";
import { D2_EXIT_Z, D2_ORIGIN, D2_SEGMENTS, PALETTES, S, portalSlots, portalStation } from "../layout";
import { WORLDS_GLSL, WORLD_INDEX } from "./worlds";

const PR = 2.15; // portal radius, world units
const PLANE = 1.45; // plane half-size in portal radii

const vert = /* glsl */ `
varying vec2 vP;
varying vec3 vDir;
void main(){
  vP = position.xy;
  // view ray through the portal, in portal radii: gives every world real window parallax
  vec3 camLocal = (inverse(modelMatrix) * vec4(cameraPosition, 1.0)).xyz * ${PLANE.toFixed(2)};
  vDir = normalize(position * ${PLANE.toFixed(2)} - camLocal);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const frag = /* glsl */ `
precision highp float;
varying vec2 vP;
varying vec3 vDir;
uniform float uTime;
uniform float uKind;
uniform float uFocus;
uniform float uHover;
uniform float uOpen;
uniform float uSeed;
uniform float uFade;
uniform vec3 uAccent;
${NOISE}
${WORLDS_GLSL}
void main(){
  vec2 q = vP * ${PLANE.toFixed(2)};
  float r = length(q);
  if (r > 1.5) discard;
  float ang = atan(q.y, q.x);
  float t = uTime + uSeed * 20.0;
  float R = 1.0 + 0.012 * sin(ang * 5.0 + uTime * 0.8) + 0.008 * sin(ang * 9.0 - uTime * 1.3);
  float aa = fwidth(r) * 1.2 + 1e-4;
  float inside = 1.0 - smoothstep(R - aa, R, r);

  vec3 world = vec3(0.0);
  if (inside > 0.0){
    vec2 qz = q * (1.0 - 0.24 * uOpen);
    vec3 d = normalize(vec3(vDir.xy * (1.0 - 0.3 * uOpen), vDir.z));
    if (uKind < 0.5) world = wOrbit(qz, d, t, uAccent);
    else if (uKind < 1.5) world = wCrystal(qz, d, t, uAccent);
    else if (uKind < 2.5) world = wTide(qz, d, t, uAccent);
    else if (uKind < 3.5) world = wLattice(qz, d, t, uAccent);
    else world = wBloom(qz, d, t, uAccent);
    // the throat darkens toward the lip, so the world reads as depth behind glass
    world *= 1.0 - smoothstep(0.5, 1.0, r) * 0.6;
    float lum = dot(world, vec3(0.3, 0.59, 0.11));
    world = mix(vec3(lum), world, 0.45 + 0.55 * uFocus);
    world *= (0.34 + 0.8 * uFocus + 0.4 * uHover + 0.25 * uOpen) * uFade;
  }

  float rd = r - R;
  float line = exp(-pow(rd / 0.011, 2.0));
  float flick = 0.86 + 0.14 * sin(ang * 18.0 + uTime * 2.0);
  vec3 gold = vec3(1.0, 0.62, 0.17);
  vec3 hotc = vec3(1.0, 0.9, 0.7);
  float fi = (0.4 + 0.95 * uFocus + 0.5 * uHover + 0.4 * uOpen) * uFade;
  vec3 glow = (gold * line * flick * 1.3 + hotc * pow(line, 3.0) * 0.55) * fi;
  glow += mix(gold, uAccent, 0.5) * exp(-max(rd, 0.0) * 7.0) * step(0.0, rd) * 0.34 * fi;
  glow += uAccent * exp(-max(-rd, 0.0) * 10.0) * step(rd, 0.0) * 0.22 * fi;
  // runic outer ring: rotating dashes and ticks
  float seg = smoothstep(0.25, 0.45, abs(sin((ang + uTime * 0.07) * 20.0)));
  glow += gold * exp(-pow((r - 1.13) / 0.006, 2.0)) * seg * 0.5 * fi;
  float tick = smoothstep(0.9, 0.98, abs(sin((ang - uTime * 0.05) * 72.0))) * step(1.07, r) * step(r, 1.1);
  glow += gold * tick * fi * 0.55;
  glow += uAccent * exp(-pow((r - 1.28) / 0.004, 2.0)) * smoothstep(0.4, 0.6, abs(sin(ang * 6.0 + uSeed * 9.0))) * 0.4 * fi;
  float pulse = pow(0.5 + 0.5 * cos(ang - uTime * 1.2 + uSeed * 6.0), 8.0);
  glow += hotc * line * pulse * 0.8 * uFocus * uFade;
  glow *= 1.0 - smoothstep(1.34, 1.48, r);

  gl_FragColor = vec4(world * inside + glow, inside);
}
`;

interface PortalItem {
  project: Project;
  group: THREE.Group;
  mesh: THREE.Mesh;
  mat: THREE.ShaderMaterial;
  label?: THREE.Mesh;
  labelMat?: THREE.MeshBasicMaterial;
  labelTex?: THREE.Texture;
  base: THREE.Vector3;
  focus: number;
  hover: number;
  open: number;
}

/**
 * Dimension 02 — The Multiverse. A dim, violet void in which every project is a portal onto its own
 * miniature world. The camera glides along a rail that lingers in front of each portal; the portal in
 * front of the camera wakes up, the others sleep. Click a sleeping portal to be taken to it, click the
 * awake one to read about it (and, if it has a url, to open it).
 */
export class Multiverse implements Dimension {
  readonly id = "multiverse";
  readonly group = new THREE.Group();
  private readonly root = new THREE.Group();
  private readonly items: PortalItem[] = [];
  private readonly slabs: Slab[] = [];
  private readonly textures: THREE.Texture[] = [];
  private readonly stars: Starfield;
  private readonly fragments: Fragments;
  private readonly exit = new ExitGate(2.1, PALETTES[3].accent);
  private openIdx = -1;
  private disposed = false;
  private readonly v = new THREE.Vector3();
  private readonly w = new THREE.Vector3();
  private readonly right = new THREE.Vector3();

  constructor(renderer: THREE.WebGLRenderer) {
    this.root.position.z = D2_ORIGIN;
    this.group.add(this.root);

    this.stars = new Starfield({ count: 2400, near: 2, far: 170, spread: 40, cone: [9, 0.3], size: [0.8, 2.6], warm: 0.2, drift: 0.2 });
    this.root.add(this.stars.points);

    const slots = portalSlots(projects.length);
    this.fragments = new Fragments({
      count: 18,
      seed: 4242,
      depth: 40 + projects.length * 15,
      warm: 0.35,
      avoid: (x, y, z) => {
        if (Math.abs(x) < 2.4 && Math.abs(y) < 3) return true; // the rail
        return slots.some((s) => Math.hypot(x - s.x, y - s.y) < 4.2 && Math.abs(z - s.z) < 5);
      },
    });
    this.root.add(this.fragments.mesh);

    // nebula slabs: amethyst and rose
    const texA = bakeNebulaSlab(renderer, { a: [0.1, 0.03, 0.17], b: [0.2, 0.05, 0.2], c: [0.5, 0.2, 0.55], seed: 11.3, scale: 2.1, gain: 1.0 }, 512);
    const texB = bakeNebulaSlab(renderer, { a: [0.04, 0.03, 0.15], b: [0.12, 0.05, 0.24], c: [0.3, 0.16, 0.6], seed: 5.7, scale: 2.4, gain: 1.0 }, 512);
    this.textures.push(texA, texB);
    const tint: [number, number, number] = [0.3, 0.26, 0.34];
    for (const [tex, x, y, z, size, spd, roll] of [
      [texA, -8, 3, -50, 100, 0.004, 0.5],
      [texB, 10, -4, -95, 150, -0.003, 2.2],
      [texA, -12, 7, -150, 220, 0.002, 4.1],
    ] as [THREE.Texture, number, number, number, number, number, number][]) {
      const slab = createSlab(tex, size, x, y, z, spd, roll, tint);
      this.slabs.push(slab);
      this.root.add(slab.mesh);
    }

    // portals
    const planeGeo = new THREE.PlaneGeometry(2, 2);
    projects.forEach((project, i) => {
      const slot = slots[i];
      const col = new THREE.Color(project.accent);
      const mat = new THREE.ShaderMaterial({
        vertexShader: vert,
        fragmentShader: frag,
        uniforms: {
          uTime: { value: 0 },
          uKind: { value: WORLD_INDEX[project.world] },
          uFocus: { value: 0 },
          uHover: { value: 0 },
          uOpen: { value: 0 },
          uSeed: { value: (i * 0.37 + 0.11) % 1 },
          uFade: { value: 1 },
          uAccent: { value: new THREE.Vector3(col.r, col.g, col.b) },
        },
        transparent: true,
        depthWrite: false,
        depthTest: false,
        side: THREE.DoubleSide,
        blending: THREE.CustomBlending,
        blendEquation: THREE.AddEquation,
        blendSrc: THREE.OneFactor,
        blendDst: THREE.OneMinusSrcAlphaFactor,
        blendSrcAlpha: THREE.OneFactor,
        blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
      });
      const mesh = new THREE.Mesh(planeGeo, mat);
      mesh.scale.setScalar(PR * PLANE);
      mesh.renderOrder = 6;
      mesh.frustumCulled = false;
      const group = new THREE.Group();
      const base = new THREE.Vector3(slot.x, slot.y, slot.z);
      group.position.copy(base);
      group.rotation.y = Math.atan2(slot.x * 0.42 - slot.x, 11.8);
      group.add(mesh);
      this.root.add(group);
      this.items.push({ project, group, mesh, mat, base, focus: 0, hover: 0, open: 0 });
    });

    this.exit.mesh.position.set(0, 0, D2_EXIT_Z - D2_ORIGIN);
    this.root.add(this.exit.mesh);

    void this.buildLabels();
  }

  private async buildLabels() {
    await fontsReady();
    if (this.disposed) return;
    this.items.forEach((it, i) => {
      const p = it.project;
      const num = String(i + 1).padStart(2, "0");
      const tex = labelTexture(1024, 256, [
        { text: `${num}${p.year ? "  ·  " + p.year : ""}`, font: `300 30px ${SANS}`, color: "rgb(226,170,96)", y: 46, track: 14 },
        { text: p.title, font: `italic 300 112px ${SERIF}`, color: "rgb(246,236,214)", y: 162 },
        { text: p.tags.join("  ·  ").toUpperCase(), font: `300 24px ${SANS}`, color: "rgba(238,226,204,0.72)", y: 226, track: 8 },
      ]);
      const mat = labelMaterial(tex);
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(4.8, 1.2), mat);
      mesh.position.set(0, -PR - 1.1, 0.02);
      mesh.renderOrder = 12;
      mesh.frustumCulled = false;
      it.group.add(mesh);
      it.label = mesh;
      it.labelMat = mat;
      it.labelTex = tex;
    });
  }

  prewarm(renderer: THREE.WebGLRenderer) {
    this.textures.forEach((t) => renderer.initTexture(t));
  }

  private setOpen(idx: number, ctx: FrameContext) {
    if (idx === this.openIdx) return;
    this.openIdx = idx;
    if (idx < 0) {
      ctx.host.caption.hide();
      return;
    }
    const p = this.items[idx].project;
    ctx.host.caption.show({
      kicker: `Portal ${String(idx + 1).padStart(2, "0")}${p.year ? " — " + p.year : ""}`,
      title: p.title,
      body: p.summary,
      meta: p.tags.join("  ·  "),
      href: p.url,
      hrefLabel: "Open the project ↗",
    });
  }

  update(ctx: FrameContext) {
    const { state, camera, time, dt, input, host } = ctx;
    const z = ctx.camZ;
    this.group.visible = this.root.visible = z < D2_ORIGIN + 170 && z > D2_ORIGIN - 280;
    if (!this.root.visible) {
      if (this.openIdx >= 0) this.setOpen(-1, ctx);
      return;
    }
    const here = state.dim === 2 && state.phase === "arrival";
    const rail = state.rails[2];
    const s = rail * D2_SEGMENTS;

    this.stars.update(time, ctx.pixelRatio, 1);
    this.fragments.update(time, 1, false);
    for (const sl of this.slabs) {
      sl.mat.uniforms.uFade.value = S((z - (D2_ORIGIN + sl.mesh.position.z)) / 8);
      sl.mat.uniforms.uTime.value = sl.t0 + time;
    }

    // ── hit-testing: project every portal onto the screen ──
    let hit = -1;
    if (here && input.active) {
      this.right.set(1, 0, 0).applyQuaternion(camera.quaternion);
      let bestZ = -Infinity;
      this.items.forEach((it, i) => {
        it.group.getWorldPosition(this.v);
        this.w.copy(this.v).addScaledVector(this.right, PR);
        this.v.project(camera);
        this.w.project(camera);
        if (this.v.z > 1 || this.v.z < -1) return;
        const cx = ((this.v.x + 1) / 2) * ctx.viewport.w;
        const cy = ((1 - this.v.y) / 2) * ctx.viewport.h;
        const rpx = Math.abs(((this.w.x - this.v.x) / 2) * ctx.viewport.w) * 1.08;
        if (Math.hypot(input.px - cx, input.py - cy) < rpx && -this.v.z > bestZ) {
          bestZ = -this.v.z;
          hit = i;
        }
      });
    }
    if (hit >= 0) host.setCursor(true);

    // focus follows the rail: the portal the camera rests in front of wakes up
    let focusIdx = -1;
    let focusMax = 0;
    this.items.forEach((it, i) => {
      const f = S(1 - Math.abs(s - (i + 1)) / 0.8);
      it.focus += (f - it.focus) * (1 - Math.exp(-dt * 5));
      if (f > focusMax) {
        focusMax = f;
        focusIdx = i;
      }
    });

    if (here && input.click && hit >= 0) {
      if (hit === focusIdx && focusMax > 0.6) {
        if (this.openIdx === hit) {
          const url = this.items[hit].project.url;
          if (url) window.open(url, "_blank", "noopener");
          else this.setOpen(-1, ctx);
        } else this.setOpen(hit, ctx);
      } else {
        this.setOpen(-1, ctx);
        host.seekRail(portalStation(hit));
      }
    } else if (here && input.click && this.openIdx >= 0) this.setOpen(-1, ctx);
    // the portal closes again as soon as the traveller moves on, or leaves
    if (this.openIdx >= 0 && (!here || Math.abs(rail - portalStation(this.openIdx)) > 0.035)) this.setOpen(-1, ctx);

    const tension = state.src === 2 ? state.tension : 0;
    this.items.forEach((it, i) => {
      it.hover += ((hit === i ? 1 : 0) - it.hover) * (1 - Math.exp(-dt * 8));
      it.open += ((this.openIdx === i ? 1 : 0) - it.open) * (1 - Math.exp(-dt * 4.5));
      const u = it.mat.uniforms;
      u.uTime.value = time;
      u.uFocus.value = it.focus;
      u.uHover.value = it.hover;
      u.uOpen.value = it.open;
      // the portals gather their light as the exit sigil kindles
      u.uFade.value = 1 - 0.55 * S(tension * 1.2);
      it.group.position.y = it.base.y + Math.sin(time * 0.4 + i * 1.7) * 0.14;
      if (it.labelMat) {
        it.labelMat.opacity = (0.2 + 0.8 * it.focus) * (1 - it.open) * (1 - 0.6 * S(tension * 1.2));
        it.label!.visible = it.labelMat.opacity > 0.01;
      }
    });

    // exit sigil
    let I = 0;
    let fill = 0;
    if (state.src === 2) {
      I = S(tension / 0.85);
      fill = S((tension - 0.55) / 0.45);
      if (state.phase === "crossing" || state.phase === "reverse") {
        I = 1 - S((state.cross - 0.2) / 0.12);
        fill = 1 - S((state.cross - 0.15) / 0.12);
      }
    }
    this.exit.update(time, I, fill);
  }

  dispose() {
    this.disposed = true;
    this.stars.dispose();
    this.fragments.dispose();
    this.exit.dispose();
    this.slabs.forEach((s) => {
      s.mesh.geometry.dispose();
      s.mat.dispose();
    });
    this.textures.forEach((t) => t.dispose());
    const geos = new Set<THREE.BufferGeometry>();
    for (const it of this.items) {
      geos.add(it.mesh.geometry);
      it.mat.dispose();
      if (it.label) {
        it.label.geometry.dispose();
        it.labelMat?.dispose();
        it.labelTex?.dispose();
      }
    }
    geos.forEach((g) => g.dispose());
  }
}
