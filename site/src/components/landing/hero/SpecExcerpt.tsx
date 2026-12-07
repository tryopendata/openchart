/** Renders the desktop spec excerpt unnamed, so it adds no landmark beside the full spec disclosure. */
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
    <div className="hero-spec-excerpt" data-spec-excerpt>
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
    </div>
  );
}
