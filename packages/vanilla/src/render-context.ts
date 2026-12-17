import type { ResolvedAnimation } from '@opendata-ai/openchart-core';
import type { stampAnimationVars } from './animation-vars';
import type { linePointDelays } from './renderers/entrance-geometry';
import { defaultElementFactory, type ElementFactory } from './renderers/svg-dom';
import { type IdScope, pageIdScope } from './svg-ids';

export { createIdScope, type IdScope, pageIdScope } from './svg-ids';

/**
 * The entrance timing a render calls only while it plays the entrance. Live
 * renderers pass these in; static renders call the shared renderers without
 * them, so headless bundles never carry the choreography or settle tables.
 */
export interface EntranceMotion {
  stampAnimationVars: typeof stampAnimationVars;
  linePointDelays: typeof linePointDelays;
}

export interface MarkRenderState {
  animation?: ResolvedAnimation;
  /** Entrance timing, set together with `animation` by a render that plays the entrance. */
  motion?: EntranceMotion;
  /** Clamped entrance stagger stamped on the root, in ms. */
  staggerMs?: number;
  gradientMap: Map<string, string>;
  patternMap: Map<string, string>;
  surface: string;
}
export interface RenderContext {
  factory: ElementFactory;
  ids: IdScope;
  marks: MarkRenderState;
  interactive: boolean;
  navigable?: boolean;
  precision: number | null;
  bodyFamily?: string;
}
export function createRenderContext(
  opts: {
    factory?: ElementFactory;
    ids?: IdScope;
    interactive?: boolean;
    navigable?: boolean;
    precision?: number | null;
    bodyFamily?: string;
  } = {},
): RenderContext {
  return {
    bodyFamily: opts.bodyFamily,
    factory: opts.factory ?? defaultElementFactory,
    ids: opts.ids ?? pageIdScope,
    marks: { gradientMap: new Map(), patternMap: new Map(), surface: '' },
    interactive: opts.interactive ?? true,
    navigable: opts.navigable,
    precision: opts.precision === undefined ? 3 : opts.precision,
  };
}
