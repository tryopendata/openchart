import type { FontEmbedWarning, SVGExportOptions } from './export';

type Face = { family: string; weight: string; style: string };
type Source = Face & { url: string; format: string; unicodeRange?: string };
type Embedded = Source;

function inheritedFontProperty(element: SVGElement, root: SVGElement, property: string): string {
  let current: SVGElement | null = element;
  while (current) {
    const value = current.style.getPropertyValue(property) || current.getAttribute(property);
    const keyword = value?.trim().toLowerCase();
    // Unlike inheritance, initial resets to normal weight or the browser's
    // default family, which has no authored font face to embed.
    if (keyword === 'initial') return property === 'font-weight' ? '400' : '';
    if (value && keyword !== 'inherit' && keyword !== 'unset') return value;
    if (current === root) break;
    current = current.parentElement as SVGElement | null;
  }
  return '';
}

function weightOf(value: string): string {
  const weight = value.trim().toLowerCase();
  if (weight === 'normal') return '400';
  if (weight === 'bold') return '700';
  return /^\d{3}$/.test(weight) ? weight : '400';
}
function styleOf(value: string): string {
  return value.trim().toLowerCase() === 'italic' ? 'italic' : 'normal';
}
function key(face: Face): string {
  return JSON.stringify([face.family, face.weight, face.style]);
}
function collectUsedFonts(svg: SVGElement): Face[] {
  const used = new Map<string, Face>();
  for (const el of svg.querySelectorAll<SVGElement>('text, tspan')) {
    const raw = inheritedFontProperty(el, svg, 'font-family').trim();
    if (!raw) continue;
    // Quoted family names can contain punctuation, including commas and quotes.
    const quoted = raw.match(/^(["'])(.*?)\1(?:\s*,|\s*$)/s);
    const family = quoted ? quoted[2] : raw.split(',')[0].trim();
    const face = {
      family,
      weight: weightOf(inheritedFontProperty(el, svg, 'font-weight') || '400'),
      style: styleOf(inheritedFontProperty(el, svg, 'font-style') || 'normal'),
    };
    used.set(key(face), face);
  }
  return [...used.values()];
}
function sourceOf(src: string): { url: string; format: string } | undefined {
  const pattern = /url\(\s*(['"]?)(.*?)\1\s*\)\s*(?:format\(\s*['"]?([^'")]+)['"]?\s*\))?/gi;
  for (const match of src.matchAll(pattern)) {
    const hint = match[3]?.trim().toLowerCase();
    const format =
      hint === 'woff' || hint === 'woff2'
        ? hint
        : (
            match[2].match(/\.(woff2?)(?:[?#]|$)/i)?.[1] ??
            match[2].match(/^data:font\/(woff2?)[;,]/i)?.[1]
          )?.toLowerCase();
    if (format === 'woff' || format === 'woff2') return { url: match[2], format };
  }
}
function findFontFaceRules(used: Face[]): Map<string, Source[]> {
  const found = new Map<string, Source[]>();
  for (const sheet of document.styleSheets) {
    let rules: CSSRuleList;
    try {
      rules = sheet.cssRules;
    } catch {
      continue;
    }
    for (const rule of rules) {
      if (!(rule instanceof CSSFontFaceRule)) continue;
      const family = rule.style
        .getPropertyValue('font-family')
        .trim()
        .replace(/^['"]|['"]$/g, '');
      const rawWeight = rule.style.getPropertyValue('font-weight') || '400';
      const style = styleOf(rule.style.getPropertyValue('font-style') || 'normal');
      const source = sourceOf(rule.style.getPropertyValue('src'));
      if (!source) continue;
      for (const face of used) {
        const range = rawWeight.trim().split(/\s+/).map(Number);
        const matches =
          (range.length === 1 && weightOf(rawWeight) === face.weight) ||
          (range.length === 2 &&
            Number(face.weight) >= range[0] &&
            Number(face.weight) <= range[1]);
        if (face.family !== family || face.style !== style || !matches) continue;
        try {
          const unicodeRange = rule.style.getPropertyValue('unicode-range');
          const entries = found.get(key(face)) ?? [];
          entries.push({
            ...face,
            ...source,
            url: new URL(source.url, sheet.href || document.baseURI).href,
            unicodeRange: /^[uU+0-9a-fA-F?,\s-]+$/.test(unicodeRange) ? unicodeRange : undefined,
          });
          found.set(key(face), entries);
        } catch {}
      }
    }
  }
  return found;
}
function base64(data: ArrayBuffer | Uint8Array): string {
  const bytes = data instanceof Uint8Array ? data : new Uint8Array(data);
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}
function cssString(value: string): string {
  let result = "'";
  for (const char of value) {
    const code = char.codePointAt(0) ?? 0;
    if (char === '\n') result += '\\a ';
    else if (char === "'" || char === '\\') result += `\\${char}`;
    else if (code >= 32 && !(code >= 127 && code <= 159)) result += char;
  }
  return `${result}'`;
}
function injectFontsIntoSVG(svg: SVGElement, fonts: Embedded[]): void {
  if (!fonts.length) return;
  const css = fonts
    .map(
      (f) =>
        `@font-face { font-family: ${cssString(f.family)}; font-weight: ${f.weight}; font-style: ${f.style}; ${f.unicodeRange ? `unicode-range: ${f.unicodeRange}; ` : ''}src: url(${cssString(f.url)}) format('${f.format}'); }`,
    )
    .join('\n');
  const ns = 'http://www.w3.org/2000/svg';
  let defs = svg.querySelector('defs');
  if (!defs) {
    defs = document.createElementNS(ns, 'defs');
    svg.insertBefore(defs, svg.firstChild);
  }
  const style = document.createElementNS(ns, 'style');
  style.textContent = css;
  defs.insertBefore(style, defs.firstChild);
}
function hasLoadedFace(family: string): boolean {
  if (!document.fonts) return false;
  return Array.from(document.fonts).some(
    (face) => face.family.replace(/^['"]|['"]$/g, '') === family && face.status === 'loaded',
  );
}
/** Embed used page or supplied fonts in an SVG, reporting unavailable faces. */
export async function embedFonts(
  svg: SVGElement,
  options?: Pick<SVGExportOptions, 'fonts' | 'onFontWarning'>,
): Promise<void> {
  const used = collectUsedFonts(svg);
  const sources = findFontFaceRules(used);
  const explicit = new Map(
    (options?.fonts ?? []).map((font) => {
      const face = {
        family: font.family,
        weight: weightOf(String(font.weight ?? '400')),
        style: styleOf(font.style ?? 'normal'),
      };
      const format = font.format ?? 'woff2';
      return [
        key(face),
        { ...face, format, url: `data:font/${format};base64,${base64(font.data)}` },
      ] as const;
    }),
  );
  const embedded: Embedded[] = [];
  for (const face of used) {
    const supplied = explicit.get(key(face));
    if (supplied) {
      embedded.push(supplied);
      continue;
    }
    const faceSources = sources.get(key(face));
    if (!faceSources) {
      options?.onFontWarning?.({
        ...face,
        reason: hasLoadedFace(face.family) ? 'unsupported-source' : 'no-source',
      });
      continue;
    }
    let warned = false;
    for (const source of faceSources) {
      if (source.url.startsWith('data:')) {
        embedded.push(source);
        continue;
      }
      try {
        const response = await fetch(source.url);
        if (!response.ok) throw new Error('Font fetch failed');
        embedded.push({
          ...source,
          url: `data:font/${source.format};base64,${base64(await response.arrayBuffer())}`,
        });
      } catch {
        if (!warned) {
          const warning: FontEmbedWarning = { ...face, reason: 'fetch-failed', url: source.url };
          options?.onFontWarning?.(warning);
          warned = true;
        }
      }
    }
  }
  injectFontsIntoSVG(svg, embedded);
}
