import type { DarkMode } from '@opendata-ai/openchart-core';
import { resolveDarkMode } from '../resolve-dark-mode';
import type { HostSample } from './contract';

/** Read explicit publisher inputs, leaving missing roles to the engine. */
export function readHostTheme(host: HTMLElement, mode?: DarkMode): HostSample {
  const title = host.ownerDocument.defaultView
    ?.getComputedStyle(host)
    .getPropertyValue('--oc-title-size')
    .trim();
  const fontSize = title && /^\d+(?:\.\d+)?px$/.test(title) ? Number.parseFloat(title) : undefined;
  return {
    hostTheme: fontSize ? { '--oc-title-size': fontSize } : {},
    darkMode: resolveDarkMode(mode),
    issues: [],
  };
}
