import type { DarkMode, HostThemeDefaults } from '@opendata-ai/openchart-core';
import type { ThemeIssue } from '@opendata-ai/openchart-core/internal';

export interface HostSample {
  readonly hostTheme: HostThemeDefaults;
  readonly darkMode: boolean;
  readonly issues: readonly ThemeIssue[];
}

/** The document queue separates CSS reads from all commits, including teardown. */
export interface HostClient {
  mode(): DarkMode | undefined;
  sample(): HostSample;
  commit(next: HostSample): void;
}

export interface HostSubscription {
  /** Invalidate pending delivery and track the current ancestors, owner and mode. */
  rebind(): void;
  dispose(): void;
}
