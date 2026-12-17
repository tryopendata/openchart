/**
 * Read-only capture data for the legacy chrome geometry check: the inputs of
 * every computeChrome call in chrome.test.ts. The results the pre-feature
 * scaffold returned for them are in __fixtures__/chrome-legacy-results.json.
 */
import type { ChromeMode } from '../../responsive/breakpoints';
import type { Chrome } from '../../types/spec';

/** Every computeChrome call from chrome.test.ts, captured against the scaffold. */
export const legacyFixtures: Array<{
  chrome?: Chrome;
  theme: string;
  width: number;
  measure?: string;
  watermark?: boolean;
  mode?: ChromeMode;
  padding?: number;
  legendHeight?: number;
  cramped?: boolean;
}> = [
  {
    theme: 'default',
    width: 600,
    mode: 'full',
    watermark: false,
  },
  {
    chrome: {
      title: 'Title',
      source: 'Source',
    },
    theme: 'default',
    width: 600,
    mode: 'hidden',
    watermark: false,
  },
  {
    chrome: {
      title: 'Title',
      source: 'Source',
    },
    theme: 'default',
    width: 600,
    mode: 'hidden',
    watermark: true,
  },
  {
    chrome: {
      title: 'Title',
      source: 'Source',
    },
    theme: 'default',
    width: 100,
    mode: 'hidden',
    watermark: true,
  },
  {
    chrome: {},
    theme: 'default',
    width: 600,
  },
  {
    chrome: {},
    theme: 'default',
    width: 100,
  },
  {
    chrome: {
      title: 'Title',
      source: 'Source',
    },
    theme: 'default',
    width: 600,
    mode: 'compact',
  },
  {
    chrome: {
      title: 'Title',
      source: 'Source',
    },
    theme: 'default',
    width: 100,
    mode: 'compact',
  },
  {
    chrome: {
      title: 'GDP Growth Rate',
    },
    theme: 'default',
    width: 600,
  },
  {
    chrome: {
      title: 'Title',
      subtitle: 'Subtitle text',
    },
    theme: 'default',
    width: 600,
  },
  {
    chrome: {
      title: 'Title',
      subtitle: 'Subtitle',
    },
    theme: 'default',
    width: 600,
  },
  {
    chrome: {
      source: 'Source: World Bank',
    },
    theme: 'default',
    width: 600,
  },
  {
    chrome: {
      title: {
        text: 'Custom Title',
        style: {
          fontSize: 24,
          fontWeight: 700,
          color: '#ff0000',
        },
      },
    },
    theme: 'default',
    width: 600,
  },
  {
    chrome: {
      title: 'Title',
    },
    theme: 'default',
    width: 600,
  },
  {
    chrome: {
      title: 'Title',
      subtitle: 'Subtitle',
      source: 'Source',
      byline: 'By Author',
      footer: 'Footer note',
    },
    theme: 'default',
    width: 600,
  },
  {
    chrome: {
      title: 'Global Economic Recovery Trends Show Surprising Resilience Across Major Markets',
      subtitle: 'Subtitle text',
    },
    theme: 'default',
    width: 800,
  },
  {
    chrome: {
      title: 'Global Economic Recovery Trends Show Surprising Resilience Across Major Markets',
      subtitle: 'Subtitle text',
    },
    theme: 'default',
    width: 300,
  },
  {
    chrome: {
      title: 'Global Economic Recovery Trends Show Surprising Resilience Across Major Markets',
    },
    theme: 'default',
    width: 300,
  },
  {
    chrome: {
      title: {
        text: 'Global Economic Recovery Trends Show Surprising Resilience Across Major Markets',
        style: {
          maxLines: 2,
        },
      },
    },
    theme: 'default',
    width: 300,
  },
  {
    chrome: {
      title: 'Line one\nLine two',
    },
    theme: 'default',
    width: 300,
  },
  {
    chrome: {
      title: 'Global Economic Recovery Trends Show Surprising Resilience Across Major Markets',
    },
    theme: 'default',
    width: 300,
  },
  {
    chrome: {
      title: {
        text: 'Global Economic Recovery Trends Show Surprising Resilience Across Major Markets',
        style: {
          maxLines: 20,
        },
      },
    },
    theme: 'default',
    width: 300,
  },
  {
    chrome: {
      title: 'Title',
      subtitle: 'Line one\nLine two',
    },
    theme: 'default',
    width: 600,
  },
  {
    chrome: {
      title: 'Title',
      subtitle: 'Line one Line two',
    },
    theme: 'default',
    width: 600,
  },
  {
    chrome: {
      title: 'Title',
      subtitle: 'Above\n\nBelow',
    },
    theme: 'default',
    width: 600,
  },
  {
    chrome: {
      title: 'Title',
      subtitle: 'Above\nBelow',
    },
    theme: 'default',
    width: 600,
  },
  {
    chrome: {
      title: 'Title',
      subtitle: 'This is a very long segment that should wrap at narrow widths on its own\nShort',
    },
    theme: 'default',
    width: 300,
  },
  {
    chrome: {
      title: 'Title',
      subtitle: 'This is a very long segment that should wrap at narrow widths on its own',
    },
    theme: 'default',
    width: 300,
  },
  {
    chrome: {
      title: 'Quarterly revenue by region',
    },
    theme: 'default',
    width: 600,
    measure: 'wide',
  },
  {
    chrome: {
      title: 'Quarterly revenue by region',
    },
    theme: 'default',
    width: 600,
    measure: 'narrow',
  },
  {
    chrome: {
      title: 'Title',
    },
    theme: 'default',
    width: 600,
    mode: 'full',
    watermark: false,
  },
  {
    chrome: {
      source: 'Source: World Bank',
    },
    theme: 'default',
    width: 600,
    mode: 'full',
    watermark: true,
  },
  {
    chrome: {
      source: 'Source: World Bank',
    },
    theme: 'default',
    width: 600,
    mode: 'full',
    watermark: false,
  },
  {
    chrome: {
      title: 'Title',
    },
    theme: 'default',
    width: 600,
  },
  {
    chrome: {
      eyebrow: 'Kicker',
      title: 'Title',
      subtitle: 'Subtitle',
    },
    theme: 'broadsheet',
    width: 600,
  },
  {
    chrome: {
      eyebrow: 'Kicker',
      title: 'Title',
      subtitle: 'Subtitle',
    },
    theme: 'broadsheet-no-rule',
    width: 600,
  },
  {
    chrome: {
      source: 'Source',
    },
    theme: 'broadsheet',
    width: 600,
  },
  {
    chrome: {
      title: 'Title',
      subtitle: 'Sub',
    },
    theme: 'broadsheet',
    width: 600,
    mode: 'compact',
  },
];
