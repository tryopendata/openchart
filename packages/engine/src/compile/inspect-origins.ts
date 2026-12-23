/**
 * Attributes the compiler's resolved channels and mark to the authored document.
 *
 * Nothing here resolves a value. Each property the compiler produced is looked up in the authored
 * objects that can supply it, nearest first. A property that is missing there, or holds another
 * value, was derived.
 */
import { jsonPointer } from '@opendata-ai/openchart-core';
import { isRecord } from '../compiler/authored/rule';
import type { ChannelSources, Source } from './inspect-sources';
import type { InspectedOrigin } from './inspect-types';

type Input = Record<string, unknown>;
type Origins = Record<string, InspectedOrigin>;
type Path = (string | number)[];

/** Objects whose properties each get an origin, because a patch can change one of them. */
const DETAILED = ['axis', 'scale', 'legend'];

/** Channel shorthand that replaces the authored field with a generated column. */
const SHORTHAND = ['aggregate', 'bin', 'timeUnit'];

/** The channel whose constant `{ value }` becomes a mark option. */
const CONSTANT_CHANNELS: Record<string, string> = {
  fill: 'color',
  stroke: 'color',
  size: 'size',
  opacity: 'opacity',
};

/** The paths of an object's properties, with one entry for each axis, scale and legend option. */
export function propertyPaths(definition: Input): Path[] {
  return Object.entries(definition).flatMap(([key, value]): Path[] => {
    if (value === undefined) return [];
    const nested =
      DETAILED.includes(key) && isRecord(value)
        ? Object.keys(value).filter((name) => value[name] !== undefined)
        : [];
    return nested.length ? nested.map((name) => [key, name]) : [[key]];
  });
}

function valueAt(value: unknown, path: Path): unknown {
  let current = value;
  for (const key of path) {
    if (current === null || typeof current !== 'object' || !Object.hasOwn(current, key)) return;
    current = (current as Input)[key];
  }
  return current;
}

function lookup(sources: Source[], path: Path): Source | undefined {
  for (const { value, pointer } of sources) {
    const found = valueAt(value, path);
    if (found !== undefined) return { value: found, pointer: pointer + jsonPointer(...path) };
  }
}

/** A derived origin. The first input is its pointer, and several inputs are all listed. */
export function derivedOrigin(inputs: readonly string[], owner: string): InspectedOrigin {
  const unique = [...new Set(inputs)];
  return {
    pointer: unique[0] ?? owner,
    derived: true,
    ...(unique.length > 1 && { inputs: unique }),
  };
}

/** The origin of a generated field name, type or title: its operations, then the field they read. */
export function generatedOrigin(channel: ChannelSources, owner = channel.owner): InspectedOrigin {
  const { sources, operation, ignoresField } = channel;
  const inputs = operation ? [operation] : [];
  if (!ignoresField) {
    for (const key of SHORTHAND) {
      const found = lookup(sources, [key]);
      if (found?.value) inputs.push(found.pointer);
    }
    const field = lookup(sources, ['field']);
    if (field) inputs.push(field.pointer);
  }
  return derivedOrigin(inputs, owner);
}

/** The authored option that a rewritten one was worked out from. */
function rewrittenFrom(sources: Source[], path: Path): string | undefined {
  const [key, option] = path;
  const authored = lookup(sources, path);
  if (authored) return authored.pointer;
  if (key === 'scale' && option === 'range') return lookup(sources, ['scale', 'scheme'])?.pointer;
  if (key === 'legend' && option === 'position')
    return lookup(sources, ['legend', 'orient'])?.pointer;
}

function propertyOrigin(channel: ChannelSources, path: Path, value: unknown): InspectedOrigin {
  const { sources, owner, generated } = channel;
  if (!generated) {
    const authored =
      lookup(sources, path) ??
      // A summarized axis takes its channel title from the axis title.
      (path[0] === 'title' ? lookup(sources, ['axis', 'title']) : undefined);
    if (authored && Object.is(authored.value, value)) return { pointer: authored.pointer };
  }
  if (generated || path[0] === 'field' || path[0] === 'type' || path[0] === 'title')
    return generatedOrigin(channel);
  const input = rewrittenFrom(sources, path);
  return derivedOrigin(input ? [input] : [], owner);
}

/** Origins for each property of one resolved channel, or of each entry in a tooltip list. */
export function channelOrigins(definition: unknown, channel: ChannelSources): Origins {
  const origins: Origins = {};
  if (Array.isArray(definition)) {
    for (const [index, entry] of definition.entries()) {
      const sources = channel.sources.map(({ value, pointer }) => ({
        value: valueAt(value, [index]),
        pointer: pointer + jsonPointer(index),
      }));
      const entryOrigins = channelOrigins(entry, { ...channel, sources });
      for (const [path, origin] of Object.entries(entryOrigins))
        origins[jsonPointer(index) + path] = origin;
    }
  } else if (isRecord(definition)) {
    for (const path of propertyPaths(definition))
      origins[jsonPointer(...path)] = propertyOrigin(channel, path, valueAt(definition, path));
  }
  return origins;
}

/**
 * Origins for each option of the resolved mark. A constant channel such as
 * `color: { value: 'red' }` supplies the option it turns into.
 */
export function markOrigins(
  definition: object,
  mark: Source,
  constants: (channel: string) => Source[],
): Origins {
  const origins: Origins = {};
  for (const [key, value] of Object.entries(definition)) {
    if (value === undefined) continue;
    const constant = CONSTANT_CHANNELS[key];
    const authored =
      key === 'type' && typeof mark.value === 'string'
        ? mark
        : (lookup([mark], [key]) ??
          (constant ? lookup(constants(constant), ['value']) : undefined));
    origins[jsonPointer(key)] =
      authored && Object.is(authored.value, value)
        ? { pointer: authored.pointer }
        : { pointer: authored?.pointer ?? mark.pointer, derived: true };
  }
  return origins;
}
