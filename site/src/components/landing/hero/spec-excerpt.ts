/**
 * Projects the active rendered spec into five or six JSON lines showing the
 * form and spotlight controls. Elisions retain the paths to nested settings;
 * markers compare this excerpt with the previous selection.
 */
import type { HeroSpec } from "../../../landing/hero";
import {
  formatSpec,
  type MarkedSpecLine,
  markAddedLines,
  type SpecLine,
  type SpecToken,
} from "../../../landing/spec-lines";

const punct = (text: string): SpecToken => ({ kind: "punct", text });
const elision: SpecToken = { kind: "fold", text: "…" };

function line(depth: number, tokens: SpecToken[]): SpecLine {
  return { depth, tokens, text: tokens.map((token) => token.text).join("") };
}

/** Formats one spec property with the full pane's token colors. */
function property(value: object): SpecToken[] {
  return formatSpec(value)
    .slice(1, -1)
    .flatMap((row, index) => [...(index ? [punct(" ")] : []), ...row.tokens]);
}

function excerptLines(spec: HeroSpec): SpecLine[] {
  const lines = [line(0, [punct("{")])];
  if ("columns" in spec) {
    const source = spec.columns.find((column) => column.key === "source");
    lines.push(line(1, [...property({ type: spec.type }), punct(",")]));
    lines.push(line(1, [elision]));
    lines.push(
      line(1, [
        punct('"columns": [ { '),
        ...property({ key: source?.key }),
        punct(", "),
        elision,
        ...(source?.categoryColors
          ? [punct(", "), ...property({ categoryColors: source.categoryColors })]
          : []),
        punct(" }, "),
        elision,
        punct(" ]"),
      ]),
    );
  } else {
    lines.push(line(1, [...property({ mark: spec.mark }), punct(",")]));
    lines.push(line(1, [elision]));
    const facet = spec.encoding.facet;
    const color = spec.encoding.color;
    const highlight = color && "highlight" in color ? color.highlight : undefined;
    if (facet) {
      lines.push(
        line(1, [
          punct('"encoding": { '),
          ...property({ facet: { field: facet.field, columns: facet.columns } }),
          punct(","),
        ]),
      );
    }
    lines.push(
      line(facet ? 2 : 1, [
        ...(facet ? [] : [punct('"encoding": { ')]),
        elision,
        punct(', "color": { '),
        ...(highlight
          ? [elision, punct(", "), ...property({ highlight })]
          : property({ field: color && "field" in color ? color.field : undefined })),
        punct(" } }"),
      ]),
    );
  }
  lines.push(line(0, [punct("}")]));
  return lines;
}

/** Marks changes against the previous selection when one is supplied. */
export function heroSpecExcerpt(spec: HeroSpec, previous?: HeroSpec): MarkedSpecLine[] {
  const current = excerptLines(spec);
  return previous
    ? markAddedLines(excerptLines(previous), current)
    : current.map((row) => ({ ...row, added: false }));
}
