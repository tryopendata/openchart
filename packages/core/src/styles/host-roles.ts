/**
 * Publisher host roles: the shared theme roles a host snapshot may supply,
 * keyed by public CSS name. The table itself is generated from the
 * documented registry (theme-role-catalog.ts) by `bun run generate:tokens`,
 * so it carries paths, kinds and bounds without any of the documentation.
 */

import { HOST_ROLES } from './host-roles.generated';

export { HOST_ROLES };

/**
 * One host role. `path` is the canonical `ThemeConfig` path; an empty path
 * denotes the reference surface, which never paints the canvas. Numeric
 * kinds carry inclusive bounds.
 */
export interface HostRole {
  readonly kind: 'color' | 'surface' | 'length' | 'weight' | 'family' | 'number';
  readonly path: readonly (string | number)[];
  readonly min?: number;
  readonly max?: number;
}

/** Concrete publisher defaults for the selected mode. Sizes are numbers in CSS pixels. */
export type HostThemeDefaults = {
  [Key in keyof typeof HOST_ROLES]?: (typeof HOST_ROLES)[Key]['kind'] extends
    | 'color'
    | 'surface'
    | 'family'
    ? string
    : number;
};
