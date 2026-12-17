import type { DesignApproval } from './migration-v8-design-changes';

/** 8 fixture widths, 95 exact pairs. */
export const APPROVED_V10_BAR_ROWS: DesignApproval = {
  change:
    'Horizontal bar values stay on their own rows (engine charts/bar/labels.ts, value-box.ts): a ' +
    'crowded value is drawn at its own anchor or hidden there, with its data, tooltip and aria ' +
    'label kept, for plain bars, stacked segments and the value column alike. Released v8 and ' +
    'the earlier v10 solver moved a value that met a neighbour 1.2 line heights (15.84px at 11px ' +
    "type) onto another row, or along its row with a connector, where it read as another bar's " +
    'value. Hidden labels keep their own anchors, so a pair can record a hidden value; the ' +
    'reason lists which.',
  promotion:
    'Not expressible: no labels field moves a value onto another row, and restoring the v8 ' +
    'positions would reintroduce the defect. Independent of the pending defaults; only a change ' +
    'to the value font size or row height moves these finals.',
  approvals: {
    '../charts/mobile-regression.stories.tsx.manyRowsSpec @390': {
      reason:
        'Each of the 33 rows keeps its own value: 7 values drawn 15.84px onto a neighbouring row ' +
        'and 3 pushed along their row with a connector now hide at their own bar ends; 7 more ' +
        'return from another row and 6 drop their connectors at their own bar ends.',
      changes: {
        labels: {
          '3.label.y': [290.41, 175.46],
          '5.label.x': [219.69, 188.61],
          '7.label.y': [264.84, 194.47],
          '8.label.x': [188.5, 157.42],
          '10.label.y': [250.47, 208.84],
          '11.label.x': [148.89, 179.97],
          '11.label.y': [270.95, 213.47],
          '13.label.y': [236.1, 223.21],
          '14.label.x': [129.46, 160.54],
          '16.label.y': [221.74, 237.58],
          '17.label.x': [133.78, 164.86],
          '19.label.y': [207.37, 251.94],
          '20.label.x': [131.62, 162.7],
          '22.label.y': [208.84, 266.31],
          '23.label.y': [197.63, 270.95],
          '26.label.y': [183.26, 285.32],
          '27.label.y': [175.46, 290.41],
          '29.label.y': [168.9, 299.69],
          '30.label.y': [161.09, 304.78],
          '32.label.y': [170.37, 314.06],
        },
      },
      style: {
        'marks.5.label.connector': [undefined, null],
        'marks.5.label.connector.arrow': [false, undefined],
        'marks.5.label.connector.stroke': ['#ffffff', undefined],
        'marks.5.label.connector.style': ['straight', undefined],
        'marks.8.label.connector': [undefined, null],
        'marks.8.label.connector.arrow': [false, undefined],
        'marks.8.label.connector.stroke': ['#587fc8', undefined],
        'marks.8.label.connector.style': ['straight', undefined],
        'marks.11.label.connector': [undefined, null],
        'marks.11.label.connector.arrow': [false, undefined],
        'marks.11.label.connector.stroke': ['#ffffff', undefined],
        'marks.11.label.connector.style': ['straight', undefined],
        'marks.14.label.connector': [undefined, null],
        'marks.14.label.connector.arrow': [false, undefined],
        'marks.14.label.connector.stroke': ['#ffffff', undefined],
        'marks.14.label.connector.style': ['straight', undefined],
        'marks.17.label.connector': [undefined, null],
        'marks.17.label.connector.arrow': [false, undefined],
        'marks.17.label.connector.stroke': ['#ffffff', undefined],
        'marks.17.label.connector.style': ['straight', undefined],
        'marks.20.label.connector': [undefined, null],
        'marks.20.label.connector.arrow': [false, undefined],
        'marks.20.label.connector.stroke': ['#ffffff', undefined],
        'marks.20.label.connector.style': ['straight', undefined],
      },
    },
    '../charts/mobile-regression.stories.tsx.manyRowsSpec @1280': {
      reason:
        'One value drawn 15.84px onto a neighbouring row hides at its own bar end; 3 return ' +
        'there from another row.',
      changes: {
        labels: {
          '3.label.y': [284.66, 150.11],
          '7.label.y': [272.25, 171.35],
          '8.label.y': [260.83, 175.76],
          '11.label.y': [244.01, 192.58],
        },
      },
      style: {},
    },
    '../charts/mobile-regression.stories.tsx.domainScoresSpec @390': {
      reason:
        'Three values drawn 15.84px onto a neighbouring row hide at their own bar ends and 2 ' +
        'return there; 77 meets 80, now back on its own row, and hides at its own bar end.',
      changes: {
        labels: {
          '3.label.y': [244.31, 191.11],
          '9.label.y': [191.11, 244.31],
          '10.label.x': [296.27, 310.4],
          '12.label.y': [164.51, 270.91],
          '14.label.y': [182.24, 288.64],
        },
      },
      style: {},
    },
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
