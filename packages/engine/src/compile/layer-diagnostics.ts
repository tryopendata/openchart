/** Route leaf diagnostics to the properties a reader can edit in the source document. */
import type { CompileOptions, DesignDiagnostic } from '@opendata-ai/openchart-core';
import { inheritLayer, type LayerScope } from '../compiler/layer-scope';
import { patchPrecondition } from '../design/patch-precondition';

/** A checked layer document before expansion, with inherited inputs still at their authors. */
export interface LayerDocument {
  layer: object[];
}
type Scope = { node: object; path: string };
type Origin = { scopes: Scope[]; input: LayerScope };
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

function leafScopes(node: LayerDocument, ancestors: Scope[], parent?: LayerScope): Origin[] {
  const path = ancestors[0].path;
  const scope = inheritLayer(parent, node, path);
  return node.layer.flatMap((child, i) => {
    const childPath = `${path}/layer/${i}`;
    const scopes = [{ node: child, path: childPath }, ...ancestors];
    if ('layer' in child && Array.isArray(child.layer))
      return leafScopes(child as LayerDocument, scopes, scope);
    return [{ scopes, input: inheritLayer(scope, child, childPath) }];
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

function channelScope(origin: Origin, axis: string): Scope | undefined {
  const author = origin.input.channels.get(axis);
  return origin.scopes.find((scope) => scope.path === author);
}

function domainScope(origin: Origin, axis: Axis): Scope | undefined {
  // Channels inherit whole. A local y without a scale replaces a parent's y.
  const scope = channelScope(origin, axis);
  const scale = valueAt(scope?.node, ['encoding', axis, 'scale']) as
    | Record<string, unknown>
    | undefined;
  if (scale?.domain || scale?.domainMin !== undefined || scale?.domainMax !== undefined)
    return scope;
}

/** Route checks from synthetic compile inputs back to the document the reader can edit. */
export function layerDiagnosticRouter(spec: LayerDocument, emit: CompileOptions['onDiagnostic']) {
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
    const origin = leaves[index];
    const { scopes } = origin;
    const leaf = scopes[0];
    const scopeFor = (tokens: string[]) => {
      const [field, channel] = tokens;
      if (FIGURE_FIELDS.has(field)) return figureScope(scopes, field);
      if (field === 'encoding' && channel) return channelScope(origin, channel) ?? leaf;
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
          domainScope(origin, axis) ??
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
