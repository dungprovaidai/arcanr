import { useEffect, useRef } from "react";
import { chapters } from "./content/chapters";
import { Experience } from "./engine/Experience";

/** Splits a word into inline-block characters so each can condense separately. */
function Chars({ text }: { text: string }) {
  return (
    <span className="word">
      {text.split("").map((c, i) => (
        <span key={i} className="char" data-char>
          {c}
        </span>
      ))}
    </span>
  );
}

export default function App() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const overlayRef = useRef<HTMLDivElement>(null);
  const runwayRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const exp = new Experience({
      canvas: canvasRef.current!,
      overlay: overlayRef.current!,
      runway: runwayRef.current!,
    });
    exp.start();
    return () => exp.dispose();
  }, []);

  const c = chapters[0];

  return (
    <>
      <canvas ref={canvasRef} className="stage" aria-hidden="true" />

      <div
        ref={overlayRef}
        className="pointer-events-none fixed inset-0 z-10 flex items-center justify-center select-none"
      >
        <section className="chapter" aria-label={c.id}>
          <p className="eyebrow" data-eyebrow>
            {c.eyebrow}
          </p>
          <div className="rule" data-rule />
          <h1 className="title">
            {c.title.map((w, i) => (
              <span key={i}>
                {i === c.title.length - 1 ? (
                  <em>
                    <Chars text={w} />
                  </em>
                ) : (
                  <Chars text={w} />
                )}
                {i < c.title.length - 1 ? " " : ""}
              </span>
            ))}
          </h1>
          <p className="statement">
            {c.statement.split(" ").map((w, i) => (
              <span key={i} className="w" data-w>
                {w}
              </span>
            ))}
          </p>
        </section>

        <div className="index-mark" data-index>
          {c.index}
        </div>

        <div className="hint-wrap" data-hint-wrap>
          <div className="hint" data-hint>
            <span>Scroll</span>
            <span className="line" />
          </div>
        </div>
      </div>

      {/* The scroll runway: the only thing that actually scrolls. */}
      <div ref={runwayRef} style={{ height: "700vh" }} aria-hidden="true" />
    </>
  );
}
