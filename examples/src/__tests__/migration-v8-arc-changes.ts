import type { APPROVED_PRE_RFC_LAYOUT } from './migration-v8-approved-changes';

/** Exact geometry corrections for authored arc radii and label leaders. */
export const APPROVED_ARC_LAYOUT: typeof APPROVED_PRE_RFC_LAYOUT = {
  // #146 scales pixel holes with label fitting; #151 reserves left/right label columns and shifts only to avoid clipping.
  '../gallery/charts-pie-donut.stories.tsx.basicPieSpec @390': {
    reason:
      '#146 scales pixel holes with label fitting; #151 reserves left/right label columns and shifts only to avoid clipping.',
    changes: {
      labels: {
        '1.label.x': [46.23, 110.47],
        '2.label.x': [71.71, 140.31],
        '3.label.x': [125.69, 180.58],
      },
    },
  },
  // #151 anchors left labels at their leaders and reserves partial-sweep label width.
  '../gallery/charts-pie-donut.stories.tsx.basicPieSpec @1280': {
    reason: '#151 anchors left labels at their leaders and reserves partial-sweep label width.',
    changes: {
      labels: {
        '1.label.x': [464.97, 529.21],
        '2.label.x': [499.72, 568.32],
        '3.label.x': [566.21, 621.1],
      },
    },
  },
  // #146 scales pixel holes with label fitting; #151 reserves left/right label columns and shifts only to avoid clipping.
  '../gallery/charts-pie-donut.stories.tsx.donutSpec @390': {
    reason:
      '#146 scales pixel holes with label fitting; #151 reserves left/right label columns and shifts only to avoid clipping.',
    changes: {
      marks: {
        '0.innerRadius': [43.82, 57.31],
        '1.innerRadius': [43.82, 57.31],
        '2.innerRadius': [43.82, 57.31],
        '3.innerRadius': [43.82, 57.31],
        '4.innerRadius': [43.82, 57.31],
        '0.outerRadius': [73.04, 60.32],
        '1.outerRadius': [73.04, 60.32],
        '2.outerRadius': [73.04, 60.32],
        '3.outerRadius': [73.04, 60.32],
        '4.outerRadius': [73.04, 60.32],
      },
      labels: {
        '2.label.x': [31.83, 141.07],
        '3.label.x': [47.49, 126.83],
        '4.label.x': [77.52, 166.16],
        '0.label.x': [262.07, 252.05],
        '0.label.y': [181.2, 189.02],
        '1.label.x': [240.96, 234.09],
        '1.label.y': [305.02, 294.32],
        '2.label.y': [290.14, 281.67],
        '3.label.y': [205.09, 209.33],
        '4.label.y': [155.49, 167.15],
      },
    },
  },
  // #146 honors authored fractional and pixel inner radii; #151 anchors left labels at their leaders and reserves partial-sweep label width.
  '../gallery/charts-pie-donut.stories.tsx.donutSpec @1280': {
    reason:
      '#146 honors authored fractional and pixel inner radii; #151 anchors left labels at their leaders and reserves partial-sweep label width.',
    changes: {
      marks: {
        '0.innerRadius': [59.67, 70],
        '1.innerRadius': [59.67, 70],
        '2.innerRadius': [59.67, 70],
        '3.innerRadius': [59.67, 70],
        '4.innerRadius': [59.67, 70],
      },
      labels: {
        '2.label.x': [457.13, 556.9],
        '3.label.x': [467.59, 534.94],
        '4.label.x': [511.99, 595.56],
      },
    },
  },
  // #146 scales pixel holes with label fitting; #151 reserves left/right label columns and shifts only to avoid clipping.
  '../gallery/charts-pie-donut.stories.tsx.smallSliceSpec @390': {
    reason:
      '#146 scales pixel holes with label fitting; #151 reserves left/right label columns and shifts only to avoid clipping.',
    changes: {
      labels: {
        '1.label.x': [64.9, 176.6],
        '2.label.x': [55.98, 129.09],
        '3.label.x': [49.17, 126.27],
        '4.label.x': [64.38, 136.78],
        '5.label.x': [96.01, 169.12],
        '0.label.x': [279.63, 279.44],
        '0.label.y': [225.16, 225.87],
        '1.label.y': [313.83, 306.96],
        '2.label.y': [262.93, 260.42],
        '3.label.y': [214.33, 215.97],
        '4.label.y': [187.24, 191.19],
        '5.label.y': [156.44, 163.02],
      },
      marks: {
        '0.outerRadius': [73.04, 65.77],
        '1.outerRadius': [73.04, 65.77],
        '2.outerRadius': [73.04, 65.77],
        '3.outerRadius': [73.04, 65.77],
        '4.outerRadius': [73.04, 65.77],
        '5.outerRadius': [73.04, 65.77],
        '0.cx': [195, 202.04],
        '1.cx': [195, 202.04],
        '2.cx': [195, 202.04],
        '3.cx': [195, 202.04],
        '4.cx': [195, 202.04],
        '5.cx': [195, 202.04],
      },
    },
  },
  // #151 anchors left labels at their leaders and reserves partial-sweep label width.
  '../gallery/charts-pie-donut.stories.tsx.smallSliceSpec @1280': {
    reason: '#151 anchors left labels at their leaders and reserves partial-sweep label width.',
    changes: {
      labels: {
        '1.label.x': [501.25, 603.54],
        '2.label.x': [476.2, 535.45],
        '3.label.x': [468.43, 531.41],
        '4.label.x': [487.21, 546.47],
        '5.label.x': [529.82, 592.81],
      },
    },
  },
  // #146 honors authored fractional and pixel inner radii.
  '../gallery/charts-pie-donut.stories.tsx.electricity2010Spec @390': {
    reason: '#146 honors authored fractional and pixel inner radii.',
    changes: {
      marks: {
        '0.innerRadius': [65.54, 45],
        '1.innerRadius': [65.54, 45],
        '2.innerRadius': [65.54, 45],
        '3.innerRadius': [65.54, 45],
        '4.innerRadius': [65.54, 45],
        '5.innerRadius': [65.54, 45],
      },
    },
  },
  // #146 honors authored fractional and pixel inner radii.
  '../gallery/charts-pie-donut.stories.tsx.electricity2010Spec @1280': {
    reason: '#146 honors authored fractional and pixel inner radii.',
    changes: {
      marks: {
        '0.innerRadius': [64.03, 45],
        '1.innerRadius': [64.03, 45],
        '2.innerRadius': [64.03, 45],
        '3.innerRadius': [64.03, 45],
        '4.innerRadius': [64.03, 45],
        '5.innerRadius': [64.03, 45],
      },
    },
  },
  // #146 honors authored fractional and pixel inner radii.
  '../gallery/charts-pie-donut.stories.tsx.electricity2023Spec @390': {
    reason: '#146 honors authored fractional and pixel inner radii.',
    changes: {
      marks: {
        '0.innerRadius': [65.54, 45],
        '1.innerRadius': [65.54, 45],
        '2.innerRadius': [65.54, 45],
        '3.innerRadius': [65.54, 45],
        '4.innerRadius': [65.54, 45],
        '5.innerRadius': [65.54, 45],
      },
    },
  },
  // #146 honors authored fractional and pixel inner radii.
  '../gallery/charts-pie-donut.stories.tsx.electricity2023Spec @1280': {
    reason: '#146 honors authored fractional and pixel inner radii.',
    changes: {
      marks: {
        '0.innerRadius': [64.03, 45],
        '1.innerRadius': [64.03, 45],
        '2.innerRadius': [64.03, 45],
        '3.innerRadius': [64.03, 45],
        '4.innerRadius': [64.03, 45],
        '5.innerRadius': [64.03, 45],
      },
    },
  },
  // #146 scales pixel holes with label fitting; #151 reserves left/right label columns and shifts only to avoid clipping.
  '../gallery/charts-pie-donut.stories.tsx.leaderLineSpec @390': {
    reason:
      '#146 scales pixel holes with label fitting; #151 reserves left/right label columns and shifts only to avoid clipping.',
    changes: {
      labels: {
        '2.label.x': [107.88, 182.23],
        '3.label.x': [48.62, 116.94],
        '4.label.x': [31.51, 109.38],
        '5.label.x': [77.91, 133.24],
        '6.label.x': [118.73, 172.89],
        '0.label.x': [259.4, 253.1],
        '0.label.y': [131.05, 145.24],
        '1.label.x': [278.76, 270.57],
        '1.label.y': [254.89, 256.97],
        '2.label.y': [301.24, 298.79],
        '3.label.y': [249.98, 252.54],
        '4.label.y': [181.22, 190.5],
        '5.label.y': [134.81, 148.63],
        '6.label.y': [109.95, 126.2],
      },
      marks: {
        '0.outerRadius': [85.72, 76.17],
        '1.outerRadius': [85.72, 76.17],
        '2.outerRadius': [85.72, 76.17],
        '3.outerRadius': [85.72, 76.17],
        '4.outerRadius': [85.72, 76.17],
        '5.outerRadius': [85.72, 76.17],
        '6.outerRadius': [85.72, 76.17],
        '0.innerRadius': [51.43, 45.7],
        '1.innerRadius': [51.43, 45.7],
        '2.innerRadius': [51.43, 45.7],
        '3.innerRadius': [51.43, 45.7],
        '4.innerRadius': [51.43, 45.7],
        '5.innerRadius': [51.43, 45.7],
        '6.innerRadius': [51.43, 45.7],
      },
    },
  },
  // #146 honors authored fractional and pixel inner radii; #151 anchors left labels at their leaders and reserves partial-sweep label width.
  '../gallery/charts-pie-donut.stories.tsx.leaderLineSpec @1280': {
    reason:
      '#146 honors authored fractional and pixel inner radii; #151 anchors left labels at their leaders and reserves partial-sweep label width.',
    changes: {
      marks: {
        '0.innerRadius': [59.67, 55],
        '1.innerRadius': [59.67, 55],
        '2.innerRadius': [59.67, 55],
        '3.innerRadius': [59.67, 55],
        '4.innerRadius': [59.67, 55],
        '5.innerRadius': [59.67, 55],
        '6.innerRadius': [59.67, 55],
      },
      labels: {
        '2.label.x': [550.9, 623.86],
        '3.label.x': [481.47, 541.32],
        '4.label.x': [463.18, 531.77],
        '5.label.x': [513.29, 561.93],
        '6.label.x': [560.29, 612.05],
      },
    },
  },
  // #146 honors authored fractional and pixel inner radii.
  '../gallery/charts-pie-donut.stories.tsx.interactiveSpec @390': {
    reason: '#146 honors authored fractional and pixel inner radii.',
    changes: {
      marks: {
        '0.innerRadius': [52.82, 80],
        '1.innerRadius': [52.82, 80],
        '2.innerRadius': [52.82, 80],
        '3.innerRadius': [52.82, 80],
        '4.innerRadius': [52.82, 80],
      },
    },
  },
  // #146 honors authored fractional and pixel inner radii.
  '../gallery/charts-pie-donut.stories.tsx.interactiveSpec @1280': {
    reason: '#146 honors authored fractional and pixel inner radii.',
    changes: {
      marks: {
        '0.innerRadius': [54.88, 80],
        '1.innerRadius': [54.88, 80],
        '2.innerRadius': [54.88, 80],
        '3.innerRadius': [54.88, 80],
        '4.innerRadius': [54.88, 80],
      },
    },
  },
  // #146 honors authored fractional and pixel inner radii; #151 anchors left labels at their leaders and reserves partial-sweep label width.
  '../gallery/charts-pie-donut.stories.tsx.halfDonutSpec @390': {
    reason:
      '#146 honors authored fractional and pixel inner radii; #151 anchors left labels at their leaders and reserves partial-sweep label width.',
    changes: {
      marks: {
        '0.cy': [302.93, 264.89],
        '0.innerRadius': [91.29, 41.84],
        '0.outerRadius': [152.15, 76.08],
        '1.cy': [302.93, 264.89],
        '1.innerRadius': [91.29, 41.84],
        '1.outerRadius': [152.15, 76.08],
      },
      labels: {
        '0.label.x': [-0.88, 133.74],
        '0.label.y': [178.39, 195.01],
        '1.label.x': [312.93, 258.28],
        '1.label.y': [182.14, 197.02],
      },
    },
  },
  // #146 honors authored fractional and pixel inner radii; #151 anchors left labels at their leaders and reserves partial-sweep label width.
  '../gallery/charts-pie-donut.stories.tsx.halfDonutSpec @1280': {
    reason:
      '#146 honors authored fractional and pixel inner radii; #151 anchors left labels at their leaders and reserves partial-sweep label width.',
    changes: {
      marks: {
        '0.innerRadius': [119.34, 109.4],
        '1.innerRadius': [119.34, 109.4],
      },
      labels: {
        '0.label.x': [411.61, 493.3],
      },
    },
  },
  // #146 honors authored fractional and pixel inner radii.
  '../gallery/dashboards.layouts.tsx.opsStatusSpec @390': {
    reason: '#146 honors authored fractional and pixel inner radii.',
    changes: {
      marks: {
        '0.innerRadius': [77.41, 55],
        '1.innerRadius': [77.41, 55],
        '2.innerRadius': [77.41, 55],
      },
    },
  },
  // #146 honors authored fractional and pixel inner radii.
  '../gallery/dashboards.layouts.tsx.opsStatusSpec @1280': {
    reason: '#146 honors authored fractional and pixel inner radii.',
    changes: {
      marks: {
        '0.innerRadius': [71.94, 55],
        '1.innerRadius': [71.94, 55],
        '2.innerRadius': [71.94, 55],
      },
    },
  },
  // #146 honors authored fractional and pixel inner radii.
  '../gallery/dashboards.layouts.tsx.incidentOutcomesSpec @390': {
    reason: '#146 honors authored fractional and pixel inner radii.',
    changes: {
      marks: {
        '0.innerRadius': [70.66, 55],
        '1.innerRadius': [70.66, 55],
        '2.innerRadius': [70.66, 55],
        '3.innerRadius': [70.66, 55],
      },
    },
  },
  // #146 honors authored fractional and pixel inner radii.
  '../gallery/dashboards.layouts.tsx.incidentOutcomesSpec @1280': {
    reason: '#146 honors authored fractional and pixel inner radii.',
    changes: {
      marks: {
        '0.innerRadius': [71.94, 55],
        '1.innerRadius': [71.94, 55],
        '2.innerRadius': [71.94, 55],
        '3.innerRadius': [71.94, 55],
      },
    },
  },
  // #146 scales pixel holes with label fitting; #151 reserves left/right label columns and shifts only to avoid clipping.
  '../gallery/features-animation.stories.tsx.pieSweepSpec @390': {
    reason:
      '#146 scales pixel holes with label fitting; #151 reserves left/right label columns and shifts only to avoid clipping.',
    changes: {
      labels: {
        '2.label.x': [106.1, 182.23],
        '3.label.x': [37.69, 116.94],
        '4.label.x': [19.53, 109.38],
        '5.label.x': [69.26, 133.24],
        '6.label.x': [115.63, 172.89],
        '0.label.x': [267.54, 253.1],
        '0.label.y': [127.24, 149.91],
        '1.label.x': [289.34, 270.57],
        '1.label.y': [266.72, 261.64],
        '2.label.y': [318.93, 303.46],
        '3.label.y': [261.19, 257.21],
        '4.label.y': [183.75, 195.18],
        '5.label.y': [131.48, 153.31],
        '6.label.y': [103.47, 130.88],
      },
      marks: {
        '0.outerRadius': [98.07, 76.17],
        '1.outerRadius': [98.07, 76.17],
        '2.outerRadius': [98.07, 76.17],
        '3.outerRadius': [98.07, 76.17],
        '4.outerRadius': [98.07, 76.17],
        '5.outerRadius': [98.07, 76.17],
        '6.outerRadius': [98.07, 76.17],
      },
    },
  },
  // #151 anchors left labels at their leaders and reserves partial-sweep label width.
  '../gallery/features-animation.stories.tsx.pieSweepSpec @1280': {
    reason: '#151 anchors left labels at their leaders and reserves partial-sweep label width.',
    changes: {
      labels: {
        '2.label.x': [549.59, 622.56],
        '3.label.x': [473.49, 533.35],
        '4.label.x': [454.43, 523.02],
        '5.label.x': [506.98, 555.62],
        '6.label.x': [558.03, 609.79],
      },
    },
  },
  // #146 scales pixel holes with label fitting; #151 reserves left/right label columns and shifts only to avoid clipping.
  '../gallery/features-animation.stories.tsx.donutSweepSpec @390': {
    reason:
      '#146 scales pixel holes with label fitting; #151 reserves left/right label columns and shifts only to avoid clipping.',
    changes: {
      marks: {
        '0.innerRadius': [58.84, 44.22],
        '1.innerRadius': [58.84, 44.22],
        '2.innerRadius': [58.84, 44.22],
        '3.innerRadius': [58.84, 44.22],
        '4.innerRadius': [58.84, 44.22],
        '5.innerRadius': [58.84, 44.22],
        '6.innerRadius': [58.84, 44.22],
        '0.outerRadius': [98.07, 76.17],
        '1.outerRadius': [98.07, 76.17],
        '2.outerRadius': [98.07, 76.17],
        '3.outerRadius': [98.07, 76.17],
        '4.outerRadius': [98.07, 76.17],
        '5.outerRadius': [98.07, 76.17],
        '6.outerRadius': [98.07, 76.17],
      },
      labels: {
        '2.label.x': [106.1, 182.23],
        '3.label.x': [37.69, 116.94],
        '4.label.x': [19.53, 109.38],
        '5.label.x': [69.26, 133.24],
        '6.label.x': [115.63, 172.89],
        '0.label.x': [267.54, 253.1],
        '0.label.y': [127.24, 149.91],
        '1.label.x': [289.34, 270.57],
        '1.label.y': [266.72, 261.64],
        '2.label.y': [318.93, 303.46],
        '3.label.y': [261.19, 257.21],
        '4.label.y': [183.75, 195.18],
        '5.label.y': [131.48, 153.31],
        '6.label.y': [103.47, 130.88],
      },
    },
  },
  // #146 honors authored fractional and pixel inner radii; #151 anchors left labels at their leaders and reserves partial-sweep label width.
  '../gallery/features-animation.stories.tsx.donutSweepSpec @1280': {
    reason:
      '#146 honors authored fractional and pixel inner radii; #151 anchors left labels at their leaders and reserves partial-sweep label width.',
    changes: {
      marks: {
        '0.innerRadius': [65.08, 60],
        '1.innerRadius': [65.08, 60],
        '2.innerRadius': [65.08, 60],
        '3.innerRadius': [65.08, 60],
        '4.innerRadius': [65.08, 60],
        '5.innerRadius': [65.08, 60],
        '6.innerRadius': [65.08, 60],
      },
      labels: {
        '2.label.x': [549.59, 622.56],
        '3.label.x': [473.49, 533.35],
        '4.label.x': [454.43, 523.02],
        '5.label.x': [506.98, 555.62],
        '6.label.x': [558.03, 609.79],
      },
    },
  },
  // #146 scales pixel holes with label fitting; #151 reserves left/right label columns and shifts only to avoid clipping.
  '../testing/a11y.stories.tsx.patternDonutSpec @390': {
    reason:
      '#146 scales pixel holes with label fitting; #151 reserves left/right label columns and shifts only to avoid clipping.',
    changes: {
      marks: {
        '0.innerRadius': [62, 47.4],
        '1.innerRadius': [62, 47.4],
        '2.innerRadius': [62, 47.4],
        '3.innerRadius': [62, 47.4],
        '4.innerRadius': [62, 47.4],
        '0.outerRadius': [103.34, 81.63],
        '1.outerRadius': [103.34, 81.63],
        '2.outerRadius': [103.34, 81.63],
        '3.outerRadius': [103.34, 81.63],
        '4.outerRadius': [103.34, 81.63],
      },
      labels: {
        '1.label.x': [25.56, 102],
        '2.label.x': [67.99, 133.92],
        '3.label.x': [111, 177.93],
        '4.label.x': [136.23, 193.36],
        '0.label.x': [299.9, 280.15],
        '0.label.y': [264.18, 255.16],
        '1.label.y': [229.57, 227.06],
        '2.label.y': [128.81, 145.26],
        '3.label.y': [102.82, 124.16],
        '4.label.y': [85.06, 106.77],
      },
    },
  },
  // #146 honors authored fractional and pixel inner radii; #151 anchors left labels at their leaders and reserves partial-sweep label width.
  '../testing/a11y.stories.tsx.patternDonutSpec @1280': {
    reason:
      '#146 honors authored fractional and pixel inner radii; #151 anchors left labels at their leaders and reserves partial-sweep label width.',
    changes: {
      marks: {
        '0.innerRadius': [65.08, 60],
        '1.innerRadius': [65.08, 60],
        '2.innerRadius': [65.08, 60],
        '3.innerRadius': [65.08, 60],
        '4.innerRadius': [65.08, 60],
      },
      labels: {
        '1.label.x': [465.47, 520.35],
        '2.label.x': [509.65, 561.42],
        '3.label.x': [555.07, 618.04],
        '4.label.x': [581.15, 637.9],
      },
    },
  },
  // #146 scales pixel holes with label fitting; #151 reserves left/right label columns and shifts only to avoid clipping.
  '../testing/fixtures-donuts.stories.tsx.donutSpec @390': {
    reason:
      '#146 scales pixel holes with label fitting; #151 reserves left/right label columns and shifts only to avoid clipping.',
    changes: {
      marks: {
        '0.innerRadius': [56.53, 30.62],
        '1.innerRadius': [56.53, 30.62],
        '2.innerRadius': [56.53, 30.62],
        '3.innerRadius': [56.53, 30.62],
        '4.innerRadius': [56.53, 30.62],
        '5.innerRadius': [56.53, 30.62],
        '6.innerRadius': [56.53, 30.62],
        '0.outerRadius': [94.22, 76.17],
        '1.outerRadius': [94.22, 76.17],
        '2.outerRadius': [94.22, 76.17],
        '3.outerRadius': [94.22, 76.17],
        '4.outerRadius': [94.22, 76.17],
        '5.outerRadius': [94.22, 76.17],
        '6.outerRadius': [94.22, 76.17],
      },
      labels: {
        '2.label.x': [106.65, 182.23],
        '3.label.x': [41.09, 116.94],
        '4.label.x': [23.26, 109.38],
        '5.label.x': [71.95, 133.24],
        '6.label.x': [116.6, 172.89],
        '0.label.x': [265, 253.1],
        '0.label.y': [134.66, 154.44],
        '1.label.x': [286.04, 270.57],
        '1.label.y': [269.27, 266.17],
        '2.label.y': [319.65, 307.99],
        '3.label.y': [263.93, 261.74],
        '4.label.y': [189.19, 199.7],
        '5.label.y': [138.75, 157.83],
        '6.label.y': [111.72, 135.4],
      },
    },
  },
  // #146 honors authored fractional and pixel inner radii; #151 anchors left labels at their leaders and reserves partial-sweep label width.
  '../testing/fixtures-donuts.stories.tsx.donutSpec @1280': {
    reason:
      '#146 honors authored fractional and pixel inner radii; #151 anchors left labels at their leaders and reserves partial-sweep label width.',
    changes: {
      marks: {
        '0.innerRadius': [65.08, 40],
        '1.innerRadius': [65.08, 40],
        '2.innerRadius': [65.08, 40],
        '3.innerRadius': [65.08, 40],
        '4.innerRadius': [65.08, 40],
        '5.innerRadius': [65.08, 40],
        '6.innerRadius': [65.08, 40],
      },
      labels: {
        '2.label.x': [549.59, 622.56],
        '3.label.x': [473.49, 533.35],
        '4.label.x': [454.43, 523.02],
        '5.label.x': [506.98, 555.62],
        '6.label.x': [558.03, 609.79],
      },
    },
  },
  // #146 scales pixel holes with label fitting; #151 reserves left/right label columns and shifts only to avoid clipping.
  '../testing/fixtures-donuts.stories.tsx.electricity2010 @390': {
    reason:
      '#146 scales pixel holes with label fitting; #151 reserves left/right label columns and shifts only to avoid clipping.',
    changes: {
      marks: {
        '0.innerRadius': [65.54, 26.18],
        '1.innerRadius': [65.54, 26.18],
        '2.innerRadius': [65.54, 26.18],
        '3.innerRadius': [65.54, 26.18],
        '4.innerRadius': [65.54, 26.18],
        '5.innerRadius': [65.54, 26.18],
        '0.outerRadius': [109.23, 71.49],
        '1.outerRadius': [109.23, 71.49],
        '2.outerRadius': [109.23, 71.49],
        '3.outerRadius': [109.23, 71.49],
        '4.outerRadius': [109.23, 71.49],
        '5.outerRadius': [109.23, 71.49],
        '0.cx': [195, 200.42],
        '1.cx': [195, 200.42],
        '2.cx': [195, 200.42],
        '3.cx': [195, 200.42],
        '4.cx': [195, 200.42],
        '5.cx': [195, 200.42],
      },
      labels: {
        '1.label.x': [89.22, 192.85],
        '2.label.x': [13.38, 120],
        '3.label.x': [24.43, 133.62],
        '4.label.x': [66.31, 169.76],
        '5.label.x': [90.8, 190.93],
        '0.label.x': [310.72, 280.12],
        '0.label.y': [137.19, 148.43],
        '1.label.y': [294.03, 256.45],
        '2.label.y': [205.87, 195.73],
        '3.label.y': [100.57, 123.21],
        '4.label.y': [60.54, 95.64],
        '5.label.y': [37.02, 74.51],
      },
    },
  },
  // #146 honors authored fractional and pixel inner radii; #151 anchors left labels at their leaders and reserves partial-sweep label width.
  '../testing/fixtures-donuts.stories.tsx.electricity2010 @1280': {
    reason:
      '#146 honors authored fractional and pixel inner radii; #151 anchors left labels at their leaders and reserves partial-sweep label width.',
    changes: {
      marks: {
        '0.innerRadius': [64.03, 40],
        '1.innerRadius': [64.03, 40],
        '2.innerRadius': [64.03, 40],
        '3.innerRadius': [64.03, 40],
        '4.innerRadius': [64.03, 40],
        '5.innerRadius': [64.03, 40],
      },
      labels: {
        '1.label.x': [534.45, 629.24],
        '2.label.x': [460.8, 525.65],
        '3.label.x': [471.44, 545.02],
        '4.label.x': [512.23, 596.41],
        '5.label.x': [536.08, 626.51],
      },
    },
  },
  // #146 scales pixel holes with label fitting; #151 reserves left/right label columns and shifts only to avoid clipping.
  '../testing/fixtures-donuts.stories.tsx.electricity2023 @390': {
    reason:
      '#146 scales pixel holes with label fitting; #151 reserves left/right label columns and shifts only to avoid clipping.',
    changes: {
      marks: {
        '0.innerRadius': [65.54, 20.28],
        '1.innerRadius': [65.54, 20.28],
        '2.innerRadius': [65.54, 20.28],
        '3.innerRadius': [65.54, 20.28],
        '4.innerRadius': [65.54, 20.28],
        '5.innerRadius': [65.54, 20.28],
        '0.outerRadius': [109.23, 55.38],
        '1.outerRadius': [109.23, 55.38],
        '2.outerRadius': [109.23, 55.38],
        '3.outerRadius': [109.23, 55.38],
        '4.outerRadius': [109.23, 55.38],
        '5.outerRadius': [109.23, 55.38],
      },
      labels: {
        '2.label.x': [-0.94, 139.82],
        '3.label.x': [16.06, 131.58],
        '4.label.x': [72.83, 164.53],
        '5.label.x': [127.47, 189.01],
        '0.label.x': [303.05, 255.06],
        '0.label.y': [118.34, 142.75],
        '1.label.x': [223.34, 210.75],
        '1.label.y': [291.17, 238.81],
        '2.label.y': [242.87, 211.97],
        '3.label.y': [132.33, 150.53],
        '4.label.y': [65.18, 113.2],
        '5.label.y': [36.71, 90.35],
      },
    },
  },
  // #146 honors authored fractional and pixel inner radii; #151 anchors left labels at their leaders and reserves partial-sweep label width.
  '../testing/fixtures-donuts.stories.tsx.electricity2023 @1280': {
    reason:
      '#146 honors authored fractional and pixel inner radii; #151 anchors left labels at their leaders and reserves partial-sweep label width.',
    changes: {
      marks: {
        '0.innerRadius': [64.03, 40],
        '1.innerRadius': [64.03, 40],
        '2.innerRadius': [64.03, 40],
        '3.innerRadius': [64.03, 40],
        '4.innerRadius': [64.03, 40],
        '5.innerRadius': [64.03, 40],
      },
      labels: {
        '2.label.x': [446.11, 542.78],
        '3.label.x': [463.42, 528.27],
        '4.label.x': [518.97, 586.31],
        '5.label.x': [572.7, 629.45],
      },
    },
  },
  // #146 honors authored fractional and pixel inner radii; #151 anchors left labels at their leaders and reserves partial-sweep label width.
  '../testing/fixtures-parliament.stories.tsx.electionDonutSpec @390': {
    reason:
      '#146 honors authored fractional and pixel inner radii; #151 anchors left labels at their leaders and reserves partial-sweep label width.',
    changes: {
      marks: {
        '0.cy': [303.43, 265.39],
        '0.innerRadius': [91.29, 41.84],
        '0.outerRadius': [152.15, 76.08],
        '1.cy': [303.43, 265.39],
        '1.innerRadius': [91.29, 41.84],
        '1.outerRadius': [152.15, 76.08],
      },
      labels: {
        '0.label.x': [-0.88, 133.74],
        '0.label.y': [178.89, 195.51],
        '1.label.x': [312.93, 258.28],
        '1.label.y': [182.64, 197.52],
      },
    },
  },
  // #146 honors authored fractional and pixel inner radii; #151 anchors left labels at their leaders and reserves partial-sweep label width.
  '../testing/fixtures-parliament.stories.tsx.electionDonutSpec @1280': {
    reason:
      '#146 honors authored fractional and pixel inner radii; #151 anchors left labels at their leaders and reserves partial-sweep label width.',
    changes: {
      marks: {
        '0.innerRadius': [130.15, 119.31],
        '1.innerRadius': [130.15, 119.31],
      },
      labels: {
        '0.label.x': [399.07, 480.76],
      },
    },
  },
  // #146 scales pixel holes with label fitting; #151 reserves left/right label columns and shifts only to avoid clipping.
  '../testing/fixtures-refresh.stories.tsx.centerLabelSpec @390': {
    reason:
      '#146 scales pixel holes with label fitting; #151 reserves left/right label columns and shifts only to avoid clipping.',
    changes: {
      marks: {
        '0.innerRadius': [52.95, 68.47],
        '1.innerRadius': [52.95, 68.47],
        '2.innerRadius': [52.95, 68.47],
        '3.innerRadius': [52.95, 68.47],
        '4.innerRadius': [52.95, 68.47],
        '5.innerRadius': [52.95, 68.47],
        '0.outerRadius': [88.25, 77.47],
        '1.outerRadius': [88.25, 77.47],
        '2.outerRadius': [88.25, 77.47],
        '3.outerRadius': [88.25, 77.47],
        '4.outerRadius': [88.25, 77.47],
        '5.outerRadius': [88.25, 77.47],
      },
      labels: {
        '2.label.x': [106.32, 165.39],
        '3.label.x': [34.95, 106.71],
        '4.label.x': [57.43, 130.1],
        '5.label.x': [122.31, 176.32],
        '0.label.x': [263.69, 256.31],
        '0.label.y': [160.96, 168.81],
        '1.label.x': [274.6, 266.04],
        '1.label.y': [294.92, 288.37],
        '2.label.y': [328.58, 318.4],
        '3.label.y': [250.19, 248.45],
        '4.label.y': [164.97, 172.39],
        '5.label.y': [135.93, 146.48],
      },
    },
  },
  // #146 honors authored fractional and pixel inner radii; #151 anchors left labels at their leaders and reserves partial-sweep label width.
  '../testing/fixtures-refresh.stories.tsx.centerLabelSpec @1280': {
    reason:
      '#146 honors authored fractional and pixel inner radii; #151 anchors left labels at their leaders and reserves partial-sweep label width.',
    changes: {
      marks: {
        '0.innerRadius': [65.08, 78],
        '1.innerRadius': [65.08, 78],
        '2.innerRadius': [65.08, 78],
        '3.innerRadius': [65.08, 78],
        '4.innerRadius': [65.08, 78],
        '5.innerRadius': [65.08, 78],
      },
      labels: {
        '2.label.x': [544.63, 600.14],
        '3.label.x': [460.01, 521.13],
        '4.label.x': [487.77, 552.62],
        '5.label.x': [563.09, 614.85],
      },
    },
  },
};
