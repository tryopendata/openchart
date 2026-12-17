import type { DesignApproval } from './migration-v8-design-changes';

/** 5 fixture widths, 42 exact pairs. */
export const APPROVED_V10_BAR_ROWS: DesignApproval = {
  change:
    'Horizontal bar values stay on their own rows. A value that cannot fit hides at its anchor, ' +
    'keeping the data, tooltip and accessible name. The former collision solver moved values ' +
    'onto adjacent bars or attached them to connectors along the row.',
  promotion:
    'No authored field restores a misplaced label. Font size and row height affect which values fit.',
  approvals: {
    '../gallery/charts-bar-column.stories.tsx.simpleBarsSpec @390': {
      reason:
        'All 10 values stay visible: 5 return from a neighbouring row (15.84px off) to their own ' +
        'bar ends and 2 drop the connectors that pushed them along their row.',
      changes: {
        labels: {
          '1.label.y': [227.99, 156.92],
          '3.label.y': [203.16, 181.75],
          '4.label.x': [91.11, 122.88],
          '5.label.y': [178.33, 206.58],
          '7.label.y': [153.5, 231.41],
          '8.label.x': [82.71, 114.49],
          '9.label.y': [128.67, 256.24],
        },
      },
      style: {
        'marks.4.label.connector': [undefined, null],
        'marks.4.label.connector.arrow': [false, undefined],
        'marks.4.label.connector.stroke': ['#ffffff', undefined],
        'marks.4.label.connector.style': ['straight', undefined],
        'marks.8.label.connector': [undefined, null],
        'marks.8.label.connector.arrow': [false, undefined],
        'marks.8.label.connector.stroke': ['#0e7490', undefined],
        'marks.8.label.connector.style': ['straight', undefined],
      },
    },
    '../gallery/charts-bar-column.stories.tsx.stackedBarsSpec @390': {
      reason:
        'Three segment values drawn 15.84px onto a neighbouring stack hide centred in their own ' +
        'segments.',
      changes: {
        labels: {
          '4.label.y': [239.37, 198.94],
          '17.label.y': [197.17, 241.14],
          '22.label.y': [183.1, 255.21],
        },
      },
      style: {},
    },
    '../gallery/showcase.stories.tsx.fullChromeSpec @390': {
      reason:
        'Four values drawn 15.84px onto a neighbouring row hide at their own bar ends, 2 return ' +
        'to their own bar ends and 1 drops the connector that pushed it along its row.',
      changes: {
        labels: {
          '1.label.y': [202.55, 168.36],
          '3.label.y': [188.25, 182.66],
          '4.label.x': [91.11, 122.88],
          '5.label.y': [173.96, 196.95],
          '6.label.y': [166.82, 204.09],
          '7.label.x': [88.41, 120.19],
          '7.label.y': [159.67, 211.24],
          '8.label.y': [152.52, 218.39],
        },
      },
      style: {
        'marks.4.label.connector': [undefined, null],
        'marks.4.label.connector.arrow': [false, undefined],
        'marks.4.label.connector.stroke': ['#ffffff', undefined],
        'marks.4.label.connector.style': ['straight', undefined],
        'marks.7.label.connector': [undefined, null],
        'marks.7.label.connector.arrow': [false, undefined],
        'marks.7.label.connector.stroke': ['#0e7490', undefined],
        'marks.7.label.connector.style': ['straight', undefined],
      },
    },
    '../testing/fixtures-bars.stories.tsx.simpleBarSpec @390': {
      reason:
        'Two values drawn 15.84px onto a neighbouring row hide at their own bar ends and 2 ' +
        'return there; 1.6 and the last 1.4 meet those restored values and hide at their own bar ' +
        'ends.',
      changes: {
        labels: {
          '1.label.y': [191.03, 164.08],
          '5.label.y': [166.58, 188.53],
          '6.label.y': [192.15, 194.64],
          '7.label.x': [166.92, 184.58],
          '8.label.y': [148.24, 206.87],
          '9.label.x': [209.23, 191.57],
        },
      },
      style: {},
    },
    '../testing/fixtures-bars.stories.tsx.simpleBarSpec @1280': {
      reason: 'Two values drawn 15.84px onto a neighbouring row return to their own bar ends.',
      changes: {
        labels: {
          '6.label.y': [115.5, 167.86],
          '9.label.y': [78.97, 204.39],
        },
      },
      style: {},
    },
  },
};
