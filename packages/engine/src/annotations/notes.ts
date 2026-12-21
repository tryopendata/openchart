import type {
  Annotation,
  AnnotationFootnote,
  MeasureTextFn,
  ResolvedTheme,
} from '@opendata-ai/openchart-core';
import { estimateTextWidth } from '@opendata-ai/openchart-core';
import { parseAnnotationSpans } from './rich-text';
import { wrapAnnotationText } from './wrap-text';

/** Resolve note lines once, so figure sizing, SVG rendering and export agree. */
export function wrapAnnotationNotes(
  notes: AnnotationFootnote[],
  width: number,
  theme: ResolvedTheme,
  measureText?: MeasureTextFn,
): AnnotationFootnote[] {
  const size = theme.fonts.sizes.small;
  const weight = theme.fonts.weights.normal;
  // Leave room on every line for the 16px disc and its gap. Keep the ordinal
  // in the public text and rich runs for non-graphical consumers.
  const maxWidth = Math.max(1, width - 2 * theme.spacing.padding - 22);
  const measure = (text: string, style: { fontSize: number; fontWeight?: number | string }) =>
    measureText?.(text, style.fontSize, Number(style.fontWeight) || weight, undefined, 'normal')
      .width ?? estimateTextWidth(text, style.fontSize, Number(style.fontWeight) || weight);
  return notes.map((note) => {
    const lines = wrapAnnotationText(
      `${note.text}${note.subtitle ? `\n${note.subtitle}` : ''}`,
      maxWidth,
      { fontSize: size, fontWeight: weight },
      measure,
    );
    lines[0] = `${note.index}. ${lines[0] ?? ''}`;
    return { ...note, lines, spans: lines.map(parseAnnotationSpans) };
  });
}

export function annotationNoteLineCount(notes: AnnotationFootnote[]): number {
  return notes.reduce((count, note) => count + (note.lines?.length ?? 1), 0);
}

/** Source capacity stays fixed when a drag pins a label or changes which notes demote. */
export function annotationNoteCapacity(
  annotations: Annotation[],
  width: number,
  theme: ResolvedTheme,
  measureText?: MeasureTextFn,
  includeSingle = false,
): number {
  if (annotations.length <= 1 && !includeSingle) return 0;
  const texts = annotations.flatMap((annotation, specIndex) =>
    annotation.type === 'text'
      ? [
          {
            specIndex,
            text: annotation.text,
            subtitle: annotation.subtitle,
          },
        ]
      : [],
  );
  return annotationNoteLineCount(
    wrapAnnotationNotes(
      texts.map((note, i) => ({ ...note, index: i + 1 })),
      width,
      theme,
      measureText,
    ),
  );
}
