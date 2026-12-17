import { mergeThemeConfig, type ThemeConfig } from '@opendata-ai/openchart-core';
import { checkThemeOverrides, type ThemeIssue } from '@opendata-ai/openchart-core/internal';

// Keep diagnostic provenance off the portable config. Reader callbacks must only
// receive these issues once the matching layout has been accepted.
const issuesByTheme = /* @__PURE__ */ new WeakMap<object, readonly ThemeIssue[]>();

export function adapterIssues(theme?: object) {
  return theme && issuesByTheme.get(theme);
}

export function copyAdapterIssues(from?: object, to?: object) {
  if (!from || !to) return;
  const issues = issuesByTheme.get(from);
  if (issues) issuesByTheme.set(to, issues);
}

/** Check the nearest provider and component separately before applying per-leaf precedence. */
export function composeMountTheme(
  provider?: ThemeConfig,
  component?: ThemeConfig,
): ThemeConfig | undefined {
  const inherited = checkThemeOverrides(provider, '/provider/theme');
  const local = checkThemeOverrides(component, '/component/theme');
  const merged = mergeThemeConfig(inherited.value, local.value);
  if (!inherited.issues.length && !local.issues.length) return merged;
  // mergeThemeConfig may have returned the provider's object unchanged.
  const theme = { ...merged };
  issuesByTheme.set(theme, [...inherited.issues, ...local.issues]);
  return theme;
}
