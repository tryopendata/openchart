import type { FrameRule } from '../playback/frame-styles';

/**
 * race.css, read against the theme block's public tokens. The race's text ink lives only
 * there, so a frame carries these rules instead of the page's computed styles.
 */
export const RACE_THEME_RULES: readonly FrameRule[] = [
  { selector: '.oc-race-axis line', declarations: { stroke: 'var(--oc-gridline)' } },
  {
    selector: '.oc-race-axis text, .oc-race-summary, .oc-race-line-value',
    declarations: { fill: 'var(--oc-text-muted)' },
  },
  { selector: '.oc-race-summary', declarations: { 'font-size': 'var(--oc-source-size)' } },
  {
    selector: '.oc-race-rows text',
    declarations: { fill: 'var(--oc-text)', 'font-size': 'var(--oc-body-size)' },
  },
  {
    selector: '.oc-race-period',
    declarations: { fill: 'var(--oc-text-faint)', 'font-weight': '600' },
  },
  {
    selector: '.oc-race-line-labels',
    declarations: { 'dominant-baseline': 'central', 'font-size': 'var(--oc-body-size)' },
  },
];
