export interface CaptionData {
  kicker: string;
  title: string;
  body?: string;
  meta?: string;
  href?: string;
  hrefLabel?: string;
}

/**
 * The only DOM text of the experience besides the accessible copy: a quiet typographic caption (no
 * panel, no background) used to inspect a portal or a knowledge node, and a title card shown on arrival
 * in a new dimension. Elements are declared in App.tsx and found by data attribute.
 */
export class Caption {
  private readonly el: HTMLElement | null;
  private readonly card: HTMLElement | null;
  private readonly q: (root: HTMLElement | null, key: string) => HTMLElement | null = (root, key) =>
    root?.querySelector<HTMLElement>(`[data-${key}]`) ?? null;
  private cardTimer = 0;
  private shown = false;

  constructor(overlay: HTMLElement) {
    this.el = overlay.querySelector<HTMLElement>("[data-caption]");
    this.card = overlay.querySelector<HTMLElement>("[data-card]");
  }

  get visible() {
    return this.shown;
  }

  show(d: CaptionData) {
    if (!this.el) return;
    const set = (k: string, v?: string) => {
      const n = this.q(this.el, k);
      if (n) {
        n.textContent = v ?? "";
        n.style.display = v ? "" : "none";
      }
    };
    set("c-kicker", d.kicker);
    set("c-title", d.title);
    set("c-body", d.body);
    set("c-meta", d.meta);
    const a = this.q(this.el, "c-link") as HTMLAnchorElement | null;
    if (a) {
      if (d.href) {
        a.href = d.href;
        a.textContent = d.hrefLabel ?? "Open";
        a.style.display = "";
      } else a.style.display = "none";
    }
    this.el.classList.add("on");
    this.el.style.pointerEvents = d.href ? "auto" : "none";
    this.shown = true;
  }

  hide() {
    if (!this.el || !this.shown) return;
    this.el.classList.remove("on");
    this.el.style.pointerEvents = "none";
    this.shown = false;
  }

  /** Arrival title: appears, rests for a few seconds, leaves. */
  showCard(kicker: string, title: string, line: string, ms = 5200) {
    if (!this.card) return;
    const set = (k: string, v: string) => {
      const n = this.q(this.card, k);
      if (n) {
        n.textContent = v;
        n.style.display = v ? "" : "none";
      }
    };
    set("k-kicker", kicker);
    set("k-title", title);
    set("k-line", line);
    window.clearTimeout(this.cardTimer);
    this.card.classList.add("on");
    this.cardTimer = window.setTimeout(() => this.hideCard(), ms);
  }

  hideCard() {
    window.clearTimeout(this.cardTimer);
    this.card?.classList.remove("on");
  }

  dispose() {
    window.clearTimeout(this.cardTimer);
  }
}
