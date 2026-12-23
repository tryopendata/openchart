/** Finds the authored objects behind each channel of a leaf, and what the mark generates on it. */
import {
  type Breakpoint,
  jsonPointer,
  type MarkDef,
  resolveMarkType,
} from '@opendata-ai/openchart-core';
import { isRecord } from '../compiler/authored/rule';
import type { LayerScope } from '../compiler/layer-scope';
import { thetaSuppliesY } from './spec-sugar';

type Input = Record<string, unknown>;

/** An authored object and its pointer. */
export interface Source {
  value: unknown;
  pointer: string;
}

/** The authored objects behind one channel, nearest first. */
export interface ChannelSources {
  sources: Source[];
  /** Where a property goes when no authored object holds it. */
  owner: string;
  /** The mark, or the mark option, that generates the channel's column. */
  operation?: string;
  /** Set when the generated column takes nothing from the channel's own field. */
  ignoresField?: boolean;
  /** Set for a channel that shorthand on another channel created. */
  generated?: boolean;
}

const hasBin = ({ value }: Source) => isRecord(value) && value.bin != null;

/** What a histogram or density mark generates on x and y. Other marks generate nothing. */
function markGenerates(
  channel: string,
  sources: Source[],
  mark: unknown,
  pointer: string,
): Partial<ChannelSources> {
  const type = resolveMarkType(mark as MarkDef) as string;
  if (type === 'density') {
    if (channel === 'x') return { operation: pointer };
    if (channel === 'y') return { operation: pointer, owner: pointer, ignoresField: true };
  }
  if (type === 'histogram') {
    if (channel === 'x' && !sources.some(hasBin)) return { operation: pointer };
    if (channel === 'y' && isRecord(mark) && mark.normalize === true)
      return { operation: `${pointer}/normalize`, owner: `${pointer}/normalize` };
  }
  return {};
}

/** Look up a channel's sources: the active patch, then the nearest layer that writes the channel. */
export function channelSourcesFor(
  leaf: Input,
  scope: LayerScope,
  pointer: string,
  breakpoint: Breakpoint | undefined,
): (channel: string) => ChannelSources {
  const overrides = leaf.overrides as Record<string, Input | undefined> | undefined;
  const patches = breakpoint && (overrides?.[breakpoint]?.encoding as Input | undefined);
  const authoredSources = (channel: string): Source[] | undefined => {
    const author = scope.channels.get(channel);
    const value = scope.encoding?.[channel];
    if (author === undefined || value == null) return undefined;
    const path = jsonPointer('encoding', channel);
    const base = { value, pointer: author + path };
    return patches && isRecord(patches[channel])
      ? [
          {
            value: patches[channel],
            pointer: pointer + jsonPointer('overrides', breakpoint) + path,
          },
          base,
        ]
      : [base];
  };
  const theta = thetaSuppliesY(resolveMarkType(leaf.mark as MarkDef), scope.encoding?.theta);
  const markPointer = `${pointer}/mark`;
  return (channel) => {
    const own = channel === 'y' && theta ? authoredSources('theta') : authoredSources(channel);
    // A binned x also supplies the bin's other edge, which layout reads as x2.
    const generated = !own && channel === 'x2';
    const sources = own ?? (generated ? authoredSources('x') : undefined) ?? [];
    return {
      sources,
      owner: sources.at(-1)?.pointer ?? markPointer,
      generated,
      ...markGenerates(generated ? 'x' : channel, sources, leaf.mark, markPointer),
    };
  };
}
