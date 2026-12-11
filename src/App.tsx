import { useEffect, useRef, useState } from "react";
import { chapters } from "./content/chapters";
import { domains, knowledge } from "./content/knowledge";
import { projects } from "./content/projects";
import { Experience, webglAvailable } from "./engine/Experience";

/** Screen-reader / no-script copy of the introduction. The visible version is set inside the 3D world. */
function Copy({ visible }: { visible: boolean }) {
  const c = chapters[0];
  return (
    <section className={visible ? "fallback-copy" : "sr-only"} aria-label={c.eyebrow}>
      <p className="eyebrow">{c.eyebrow}</p>
      <h1 className="title">
        {c.title.map((w, i) => (
          <span key={i}>
            {i === c.title.length - 1 ? <em>{w}</em> : w}
            {i < c.title.length - 1 ? " " : ""}
          </span>
        ))}
      </h1>
      <p className="statement">{c.statement}</p>
      <h2>Projects</h2>
      <ul>
        {projects.map((p) => (
          <li key={p.id}>
            {p.title} — {p.summary} {p.tags.join(", ")}
          </li>
        ))}
      </ul>
      <h2>Knowledge</h2>
      <ul>
        {knowledge.map((k) => (
          <li key={k.id}>
            {k.label} ({domains[k.domain].label}) — {k.summary}
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Minimal, static, CSS-only version of the gate for browsers without WebGL. */
function Fallback() {
  return (
    <main className="fallback">
      <svg className="fallback-sigil" viewBox="-100 -100 200 200" aria-hidden="true">
        <g fill="none" stroke="currentColor" strokeLinecap="round">
          <circle r="94" strokeWidth="0.6" />
          <circle r="86" strokeWidth="0.25" strokeDasharray="1.2 2.4" />
          <circle r="62" strokeWidth="0.5" />
          <g className="fallback-spin">
            <polygon points="0,-72 62.4,36 -62.4,36" strokeWidth="0.45" />
            <polygon points="0,72 62.4,-36 -62.4,-36" strokeWidth="0.45" />
            <circle r="72" strokeWidth="0.25" />
          </g>
          <circle r="34" strokeWidth="0.9" />
        </g>
      </svg>
      <Copy visible />
    </main>
  );
}

export default function App() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const overlayRef = useRef<HTMLDivElement>(null);
  const [fallback, setFallback] = useState(() => !webglAvailable());

  useEffect(() => {
    if (fallback) return;
    let exp: Experience | undefined;
    try {
      exp = new Experience({
        canvas: canvasRef.current!,
        overlay: overlayRef.current!,
        onFatal: () => setFallback(true),
      });
      exp.start();
    } catch {
      setFallback(true);
    }
    return () => exp?.dispose();
  }, [fallback]);

  if (fallback) return <Fallback />;

  return (
    <>
      <canvas ref={canvasRef} className="stage" aria-hidden="true" />
      <div ref={overlayRef} className="pointer-events-none fixed inset-0 z-10 select-none">
        <Copy visible={false} />
        <div className="card" data-card aria-hidden="true">
          <p className="k-kicker" data-k-kicker />
          <h2 className="k-title" data-k-title />
          <p className="k-line" data-k-line />
        </div>
        <aside className="caption" data-caption>
          <p className="c-kicker" data-c-kicker />
          <h3 className="c-title" data-c-title />
          <p className="c-body" data-c-body />
          <p className="c-meta" data-c-meta />
          <a className="c-link" data-c-link target="_blank" rel="noopener noreferrer" />
        </aside>
        <div className="hint-wrap" data-hint-wrap>
          <div className="hint">
            <span className="line" />
          </div>
        </div>
      </div>
    </>
  );
}
