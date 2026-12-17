/* GENERATED FILE — do not edit. Source: packages/core/src/styles/theme-role-catalog.ts. Regenerate: bun run generate:tokens */

import type { HostRole } from './host-roles';

/**
 * Shared theme roles a host snapshot may supply, keyed by public CSS name in
 * registry order: canonical typed path, value kind and inclusive bounds.
 */
// biome-ignore format: generated, one role per line
export const HOST_ROLES = /* @__PURE__ */ (() => {
  const familyRole0 = <const P extends HostRole['path']>(path: P) => ({ kind: 'family', path } as const);
  const lengthRole1 = <const P extends HostRole['path']>(path: P) => ({ kind: 'length', path, min: 1, max: 512 } as const);
  const weightRole2 = <const P extends HostRole['path']>(path: P) => ({ kind: 'weight', path, min: 1, max: 1000 } as const);
  const lengthRole3 = <const P extends HostRole['path']>(path: P) => ({ kind: 'length', path, min: 0, max: 4096 } as const);
  const surfaceRole4 = <const P extends HostRole['path']>(path: P) => ({ kind: 'surface', path } as const);
  const colorRole5 = <const P extends HostRole['path']>(path: P) => ({ kind: 'color', path } as const);
  const lengthRole6 = <const P extends HostRole['path']>(path: P) => ({ kind: 'length', path, min: -16, max: 64 } as const);
  return {
    '--oc-font-family': familyRole0(['fonts', 'family']),
    '--oc-font-mono': familyRole0(['fonts', 'mono']),
    '--oc-title-size': lengthRole1(['chrome', 'title', 'fontSize']),
    '--oc-title-weight': weightRole2(['chrome', 'title', 'fontWeight']),
    '--oc-subtitle-size': lengthRole1(['chrome', 'subtitle', 'fontSize']),
    '--oc-subtitle-weight': weightRole2(['chrome', 'subtitle', 'fontWeight']),
    '--oc-eyebrow-size': lengthRole1(['chrome', 'eyebrow', 'fontSize']),
    '--oc-eyebrow-weight': weightRole2(['chrome', 'eyebrow', 'fontWeight']),
    '--oc-source-size': lengthRole1(['chrome', 'source', 'fontSize']),
    '--oc-source-weight': weightRole2(['chrome', 'source', 'fontWeight']),
    '--oc-body-size': lengthRole1(['fonts', 'sizes', 'body']),
    '--oc-axis-tick-size': lengthRole1(['fonts', 'sizes', 'axisTick']),
    '--oc-endpoint-label-size': lengthRole1(['fonts', 'sizes', 'endpointLabel']),
    '--oc-endpoint-value-size': lengthRole1(['fonts', 'sizes', 'endpointValue']),
    '--oc-endpoint-entry-gap': lengthRole3(['spacing', 'endpointEntryGap']),
    '--oc-endpoint-value-gap': lengthRole3(['spacing', 'endpointValueGap']),
    '--oc-endpoint-column-gap': lengthRole3(['spacing', 'endpointColumnGap']),
    '--oc-border-radius': lengthRole3(['borderRadius']),
    '--oc-bg': surfaceRole4([]),
    '--oc-text': colorRole5(['colors', 'text']),
    '--oc-text-muted': colorRole5(['colors', 'axis']),
    '--oc-gridline': colorRole5(['colors', 'gridline']),
    '--oc-axis': colorRole5(['colors', 'hairline']),
    '--oc-gridline-zero': colorRole5(['colors', 'gridlineZero']),
    '--oc-positive': colorRole5(['colors', 'positive']),
    '--oc-negative': colorRole5(['colors', 'negative']),
    '--oc-annotation-label': colorRole5(['colors', 'annotationLabel']),
    '--oc-annotation-muted': colorRole5(['colors', 'annotationMuted']),
    '--oc-annotation-leader': colorRole5(['colors', 'annotationLeader']),
    '--oc-annotation-rule': colorRole5(['colors', 'annotationRule']),
    '--oc-annotation-range-fill': colorRole5(['colors', 'annotationRangeFill']),
    '--oc-annotation-marker-fill': colorRole5(['colors', 'annotationMarkerFill']),
    '--oc-annotation-plate': colorRole5(['colors', 'annotationPlate']),
    '--oc-map-no-data-fill': colorRole5(['colors', 'mapNoDataFill']),
    '--oc-map-no-data-hatch': colorRole5(['colors', 'mapNoDataHatch']),
    '--oc-map-interior-border': colorRole5(['colors', 'mapInteriorBorder']),
    '--oc-map-outline-border': colorRole5(['colors', 'mapOutlineBorder']),
    '--oc-series-1': colorRole5(['colors', 'categorical', 0]),
    '--oc-series-1-fill': colorRole5(['colors', 'categoricalFill', 0]),
    '--oc-series-2': colorRole5(['colors', 'categorical', 1]),
    '--oc-series-2-fill': colorRole5(['colors', 'categoricalFill', 1]),
    '--oc-series-3': colorRole5(['colors', 'categorical', 2]),
    '--oc-series-3-fill': colorRole5(['colors', 'categoricalFill', 2]),
    '--oc-series-4': colorRole5(['colors', 'categorical', 3]),
    '--oc-series-4-fill': colorRole5(['colors', 'categoricalFill', 3]),
    '--oc-series-5': colorRole5(['colors', 'categorical', 4]),
    '--oc-series-5-fill': colorRole5(['colors', 'categoricalFill', 4]),
    '--oc-series-6': colorRole5(['colors', 'categorical', 5]),
    '--oc-series-6-fill': colorRole5(['colors', 'categoricalFill', 5]),
    '--oc-title-tracking': lengthRole6(['chrome', 'title', 'letterSpacing']),
    '--oc-eyebrow-tracking': lengthRole6(['chrome', 'eyebrow', 'letterSpacing']),
  } as const satisfies Record<string, HostRole>;
})();
