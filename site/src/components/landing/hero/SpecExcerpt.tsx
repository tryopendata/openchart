/** Renders a named region for the desktop spec excerpt. */
import type { MarkedSpecLine, SpecToken } from "../../../landing/spec-lines";

function Tokens({ tokens }: { tokens: SpecToken[] }) {
  let offset = 0;
  return tokens.map((token) => {
    const start = offset;
    offset += token.text.length;
    return (
      <span className={`spec-${token.kind}`} key={start}>
        {token.text}
      </span>
    );
  });
}

/** Shows syntax colors and change markers on the excerpt's lines. */
export function SpecExcerpt({ lines }: { lines: MarkedSpecLine[] }) {
  return (
    <section className="hero-spec-excerpt" aria-label="Spec lines these controls change">
      <pre>
        <code>
          {lines.map((line) => (
            <span
              className="hero-spec-line"
              key={`${line.depth}:${line.text}`}
              data-spec-added={line.added ? "" : undefined}
            >
              {"  ".repeat(line.depth)}
              <Tokens tokens={line.tokens} />
              {"\n"}
            </span>
          ))}
        </code>
      </pre>
    </section>
  );
}
