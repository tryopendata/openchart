<!--
  Test harness: one family component under a VizThemeProvider. The test drives both the
  provider's inputs and the child's props through `rerender`, as an app would.
-->
<script lang="ts">
import type { DarkMode, ThemeConfig } from '@opendata-ai/openchart-core';
import type { Component } from 'svelte';
import VizThemeProvider from '../ThemeProvider.svelte';

let {
  component: Child,
  providerTheme,
  providerDarkMode,
  childProps,
}: {
  // biome-ignore lint/suspicious/noExplicitAny: the harness renders every family component.
  component: Component<any>;
  providerTheme?: ThemeConfig;
  providerDarkMode?: DarkMode;
  childProps: Record<string, unknown>;
} = $props();

let child = $state<Record<string, (...args: unknown[]) => unknown>>();

/** Calls one of the child's exported functions, such as `refreshTheme`. */
export function call(name: string, ...args: unknown[]): unknown {
  return child?.[name]?.(...args);
}
</script>

<VizThemeProvider theme={providerTheme} darkMode={providerDarkMode}>
  <Child bind:this={child} {...childProps} />
</VizThemeProvider>
