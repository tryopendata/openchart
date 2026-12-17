/**
 * Reads a mount's publisher inputs: the registry's public `--oc-*` variables
 * as the host's cascade resolves them, in the window that owns the host.
 * Only variables the publisher set are read; anything unset, unresolvable or
 * out of bounds is left out so the next lower theme source supplies it.
 */

import { cssTokenDefault, type DarkMode, encodePointerToken } from '@opendata-ai/openchart-core';
import {
  checkHostDefaults,
  HOST_ROLES,
  type HostRole,
  type ThemeIssue,
} from '@opendata-ai/openchart-core/internal';
import { resolveDarkMode } from '../resolve-dark-mode';
import type { HostSample } from './contract';
import { resolveInHost } from './css/probe';
import { probesFor, ROLE_SUGGESTIONS, roleValue } from './css/role-value';

/** Where host issues are reported; each role adds its escaped CSS name. */
const HOST_PREFIX = '/hostTheme';

/** Enough of a rejected value to recognize it in a warning. */
const QUOTED_LENGTH = 60;

/** A variable the host's cascade sets, before it is resolved. */
interface DeclaredRole {
  readonly name: string;
  readonly role: HostRole;
  readonly raw: string;
}

/**
 * Registry variables with a value at `host`. A variable that is unset, or
 * whose `var()` chain is cyclic or missing, computes to the empty string and
 * is skipped, so it never replaces a typed source.
 */
function declaredRoles(computed: CSSStyleDeclaration): DeclaredRole[] {
  const declared: DeclaredRole[] = [];
  for (const [name, role] of Object.entries(HOST_ROLES as Record<string, HostRole>)) {
    const raw = computed.getPropertyValue(name).trim();
    if (raw !== '') declared.push({ name, role, raw });
  }
  return declared;
}

function quote(raw: string): string {
  return JSON.stringify(raw.length > QUOTED_LENGTH ? `${raw.slice(0, QUOTED_LENGTH)}…` : raw);
}

/**
 * Sample the publisher theme for one mount.
 *
 * Values resolve on hidden probes inside `host`, so aliases, `rem`, `em`,
 * `calc()`, `light-dark()` and modern color spaces follow the browser
 * cascade. The probes are removed before returning and the host's own
 * properties are never written. A host with no window, or one that is not
 * rendered, yields no roles.
 *
 * @param mode - The committed dark mode option; 'auto' follows the OS
 *   preference of the host's own window.
 * @returns Accepted roles keyed by CSS name, the resolved mode, and an issue
 *   at `/hostTheme/<name>` for each variable that was set but unusable.
 */
export function readHostTheme(host: HTMLElement, mode?: DarkMode): HostSample {
  const view = host.ownerDocument.defaultView;
  const darkMode = resolveDarkMode(mode, view);
  if (!view) return { hostTheme: {}, darkMode, issues: [] };

  const declared = declaredRoles(view.getComputedStyle(host));
  const requests = declared.map(({ name, role, raw }) => {
    const probes = probesFor(role.kind, raw);
    if (name !== '--oc-title-tracking' && name !== '--oc-eyebrow-tracking') return probes;
    const size = name.replace('-tracking', '-size');
    const fontSize =
      declared.find((entry) => entry.name === size)?.raw ??
      cssTokenDefault(size, darkMode ? 'dark' : 'light');
    return probes.map((probe) => ({ ...probe, fontSize }));
  });
  const computed = resolveInHost(host, view, requests.flat(), darkMode);

  const candidates: Record<string, string | number> = {};
  const issues: ThemeIssue[] = [];
  let next = 0;
  declared.forEach(({ name, role, raw }, index) => {
    const results = computed.slice(next, next + requests[index].length);
    next += requests[index].length;
    const resolved = roleValue(role.kind, raw, results);
    if ('value' in resolved) {
      candidates[name] = resolved.value;
      return;
    }
    issues.push({
      path: `${HOST_PREFIX}/${encodePointerToken(name)}`,
      message: `${name} ${quote(raw)} ${resolved.problem}.`,
      suggestion: ROLE_SUGGESTIONS[role.kind],
    });
  });

  let checked = checkHostDefaults(candidates, HOST_PREFIX);
  // A rejected size may have resolved em against the body font or an out-of-range
  // size. Only this exceptional case needs a second measurement.
  for (const role of ['title', 'eyebrow'] as const) {
    const size = `--oc-${role}-size` as const;
    const tracking = `--oc-${role}-tracking` as const;
    const item = declared.find((entry) => entry.name === tracking);
    if (
      !item ||
      checked.value?.[size] !== undefined ||
      !declared.some((entry) => entry.name === size)
    )
      continue;
    const fontSize = cssTokenDefault(size, darkMode ? 'dark' : 'light');
    const probes = probesFor('length', item.raw).map((probe) => ({ ...probe, fontSize }));
    const result = roleValue('length', item.raw, resolveInHost(host, view, probes, darkMode));
    if ('value' in result) {
      candidates[tracking] = result.value;
      checked = checkHostDefaults(candidates, HOST_PREFIX);
    }
  }
  return { hostTheme: checked.value ?? {}, darkMode, issues: [...issues, ...checked.issues] };
}
