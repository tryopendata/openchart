export { colorChannels } from './colors/contrast';
export { hasExplicitColor } from './explicit-color';
export { activeAnnotationSource } from './helpers/annotation-source';
export { measureNoteBand, noteLineHeight } from './layout/chrome';
export { chromeTracking, measureChromeRun } from './layout/chrome-tracking';
export { ENTRANCE_MATCHERS } from './motion/choreography';
/** Pixel metrics shared by the version-matched compiler and renderers. */
export {
  AXIS_TITLE_GAP,
  AXIS_TITLE_OFFSET_COMPACT,
  AXIS_TITLE_OFFSET_DEFAULT,
  AXIS_TITLE_TRAILING_PAD,
  HPAD_COMPACT_FRACTION,
  HPAD_COMPACT_MIN,
  INLINE_Y_TICK_OFFSET,
  LABEL_GAP_COMPACT,
  LABEL_GAP_DEFAULT,
  MAX_LEFT_LABEL_FRACTION_COMPACT,
  MAX_LEFT_LABEL_FRACTION_DEFAULT,
  MAX_LEFT_LABEL_FRACTION_MEDIUM,
  MAX_LEFT_LABEL_FRACTION_MEDIUM_MAX,
  TICK_LABEL_OFFSET,
  TICK_LINE_HEIGHT_FACTOR,
  TOP_PAD_EXTRA_NARROW,
  X_AXIS_BAND_HEIGHT,
  X_AXIS_ROTATED_EXTENT_CAP,
  X_AXIS_TITLE_BAND,
  X_AXIS_TITLE_BAND_ROTATED,
} from './responsive/metrics';
export { HOST_ROLES, type HostRole } from './styles/host-roles';
/** Public CSS token names in catalog order, without the catalog's documentation. */
export { CSS_TOKEN_NAMES } from './styles/token-runtime';
export { resolveThemeScope } from './theme/scope';
export { checkHostDefaults, checkThemeOverrides, type ThemeIssue } from './theme/validation';
