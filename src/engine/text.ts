import * as THREE from "three";

export const SERIF = '"Cormorant Garamond", "Cormorant", "Iowan Old Style", Georgia, serif';
export const SANS = '"Jost", "Helvetica Neue", Arial, sans-serif';

let fontPromise: Promise<void> | null = null;
/** Resolves once the web fonts used by the in-world typography are loaded (or after a short timeout). */
export function fontsReady(): Promise<void> {
  if (!fontPromise) {
    fontPromise = Promise.race([
      Promise.all([
        document.fonts.load(`300 120px ${SERIF}`),
        document.fonts.load(`italic 300 120px ${SERIF}`),
        document.fonts.load(`400 40px ${SERIF}`),
        document.fonts.load(`300 40px ${SANS}`),
      ]).then(() => undefined),
      new Promise<void>((r) => setTimeout(r, 3500)),
    ]).catch(() => undefined);
  }
  return fontPromise;
}

export interface TextLine {
  text: string;
  font: string;
  color: string;
  /** Baseline y in canvas px. */
  y: number;
  /** Letter spacing in px (0 = none). */
  track?: number;
  align?: "center" | "left";
}

/** Draws tracked / centred lines into a mipmapped, premultiplied texture. */
export function labelTexture(w: number, h: number, lines: TextLine[], aniso = 4): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const ctx = c.getContext("2d")!;
  ctx.clearRect(0, 0, w, h);
  ctx.textBaseline = "alphabetic";
  for (const ln of lines) {
    ctx.font = ln.font;
    ctx.fillStyle = ln.color;
    const track = ln.track ?? 0;
    if (!track) {
      ctx.textAlign = ln.align ?? "center";
      ctx.fillText(ln.text, ln.align === "left" ? 0 : w / 2, ln.y);
    } else {
      ctx.textAlign = "left";
      let total = -track;
      for (const ch of ln.text) total += ctx.measureText(ch).width + track;
      let x = ln.align === "left" ? 0 : (w - total) / 2;
      for (const ch of ln.text) {
        ctx.fillText(ch, x, ln.y);
        x += ctx.measureText(ch).width + track;
      }
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.premultiplyAlpha = true;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.anisotropy = Math.min(8, aniso);
  t.needsUpdate = true;
  return t;
}

/** A transparent textured plane that reads like light, not like a sprite. */
export function labelMaterial(tex: THREE.Texture): THREE.MeshBasicMaterial {
  const m = new THREE.MeshBasicMaterial({
    map: tex,
    transparent: true,
    depthWrite: false,
    depthTest: false,
    toneMapped: false,
    premultipliedAlpha: true,
    opacity: 0,
  });
  m.blending = THREE.CustomBlending;
  m.blendEquation = THREE.AddEquation;
  m.blendSrc = THREE.OneFactor;
  m.blendDst = THREE.OneMinusSrcAlphaFactor;
  return m;
}
