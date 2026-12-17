import {
  type CompileOptions,
  type DesignDiagnostic,
  isLayerSpec,
  type LayerSpec,
} from '@opendata-ai/openchart-core';
import { patchPrecondition } from '../design/patch-precondition';

type Scope = { node: LayerSpec['layer'][number]; path: string };
type Axis = 'x' | 'y';
export type DomainSources = Partial<Record<Axis, number>>;

const FIGURE_FIELDS = new Set([
  'theme',
  'chrome',
  'annotations',
  'labels',
  'endpointLabels',
  'chromeLayout',
  'frame',
]);
const INHERITED_FIGURE_FIELDS = new Set(['labels', 'endpointLabels', 'frame']);

function leafScopes(node: LayerSpec, ancestors: Scope[]): Scope[][] {
  const path = ancestors[0].path;
  return node.layer.flatMap((child, i) => {
    const scopes = [{ node: child, path: `${path}/layer/${i}` }, ...ancestors];
    return isLayerSpec(child) ? leafScopes(child, scopes) : [scopes];
  });
}

function pointerTokens(path: string): string[] {
  return path
    .slice(1)
    .split('/')
    .map((token) => token.replace(/~1/g, '/').replace(/~0/g, '~'));
}

function valueAt(node: unknown, tokens: string[]): unknown {
  for (const token of tokens) {
    if (node === null || typeof node !== 'object' || !Object.hasOwn(node, token)) return undefined;
    node = (node as Record<string, unknown>)[token];
  }
  return node;
}

function channelScope(scopes: Scope[], axis: string): Scope | undefined {
  return scopes.find(({ node }) => valueAt(node, ['encoding', axis]) !== undefined);
}

function domainScope(scopes: Scope[], axis: Axis): Scope | undefined {
  // Channels inherit whole. A local y without a scale replaces a parent's y.
  const scope = channelScope(scopes, axis);
  const scale = scope?.node.encoding?.[axis]?.scale;
  if (scale?.domain || scale?.domainMin !== undefined || scale?.domainMax !== undefined)
    return scope;
}

/** Route checks from synthetic compile inputs back to the document the reader can edit. */
export function layerDiagnosticRouter(spec: LayerSpec, emit: CompileOptions['onDiagnostic']) {
  if (!emit) return undefined;
  const root = { node: spec, path: '' };
  const leaves = leafScopes(spec, [root]);
  const reported = new Set<string>();

  function figureScope(scopes: Scope[], field: string): Scope {
    if (valueAt(spec, [field]) != null) return root;
    const leaf = scopes[0];
    if (valueAt(leaf.node, [field]) != null) return leaf;
    if (INHERITED_FIGURE_FIELDS.has(field))
      return scopes.find(({ node }) => valueAt(node, [field]) != null) ?? root;
    return root;
  }

  return (index: number, from: 'leaf' | 'figure' | 'both', sharedDomains: DomainSources = {}) => {
    const scopes = leaves[index];
    const leaf = scopes[0];
    const scopeFor = (tokens: string[]) => {
      const [field, channel] = tokens;
      if (FIGURE_FIELDS.has(field)) return figureScope(scopes, field);
      if (field === 'encoding' && channel) return channelScope(scopes, channel) ?? leaf;
      return scopes.find(({ node }) => valueAt(node, [field]) !== undefined) ?? leaf;
    };

    return (report: DesignDiagnostic) => {
      const tokens = pointerTokens(report.path);
      const figure = FIGURE_FIELDS.has(tokens[0]);
      if ((figure && from === 'leaf') || (!figure && from === 'figure')) return;
      let scope = scopeFor(tokens);
      if (report.code === 'data.outside-domain') {
        const axis = tokens[1] === 'x' ? 'x' : 'y';
        const source = sharedDomains[axis];
        const owner =
          domainScope(scopes, axis) ??
          (source === undefined ? undefined : domainScope(leaves[source], axis));
        // Inferred unions and dual-axis alignment also write synthetic domains.
        if (!owner) return;
        scope = owner;
      }
      const path = scope.path + report.path;
      if (figure || report.code === 'data.outside-domain' || report.code === 'area.stacked-flat') {
        const key = `${report.code}:${path}`;
        if (reported.has(key)) return;
        reported.add(key);
      }
      const { fix, ...diagnostic } = report;
      const precondition = fix && patchPrecondition(spec);
      if (fix && precondition !== undefined) {
        const mapped = {
          ...fix,
          precondition,
          changes: fix.changes.map((change) => {
            const parts = pointerTokens(change.path);
            const target = scopeFor(parts);
            const parent = valueAt(target.node, parts.slice(0, -1));
            return {
              ...change,
              op:
                change.op === 'set' && (parent === null || typeof parent !== 'object')
                  ? ('add' as const)
                  : change.op,
              path: target.path + change.path,
            };
          }),
        };
        emit({ ...diagnostic, path, fix: mapped });
      } else emit({ ...diagnostic, path });
    };
  };
}
