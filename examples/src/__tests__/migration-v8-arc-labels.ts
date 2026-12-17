import type { DesignApproval } from './migration-v8-design-changes';

/** 11 fixture widths, 24 geometry pairs and 5 leader styles. */
export const APPROVED_V10_ARC_LABELS: DesignApproval = {
  change:
    'Pie and donut labels follow the leader circle to keep the whole line inside the plot. ' +
    'Collision offsets also respect the top and bottom edges, move a line only outward on its own side, ' +
    'and slide a nudged line back out to its leader circle. When a straight line to the centroid ' +
    'would enter through a neighboring slice, the leader curves through its own arc midpoint.',
  promotion:
    'No spec field restores a clipped label. A change to the plot height or text metrics can move these anchors.',
  approvals: {
    '../gallery/charts-pie-donut.stories.tsx.basicPieSpec @390': {
      reason:
        'Edge 5.3% no longer ends right of the 195 center at 218.57. Others 11.3% and the top clip ' +
        'block the nearer rows, so it drops 2.4 lines and slides out to its 85.04 leader circle below Others.',
      changes: {
        labels: {
          '3.label.x': [125.69, 120.53],
          '3.label.y': [149.67, 192.43],
        },
      },
      style: { 'marks.3.label.connector.style': ['straight', 'curve'] },
    },
    '../gallery/charts-pie-donut.stories.tsx.basicPieSpec @1280': {
      reason: 'Edge 5.3% stays clear of the top clip.',
      changes: {
        labels: {
          '3.label.x': [566.21, 599.42],
          '3.label.y': [87.76, 93.8],
        },
      },
      style: {},
    },
    '../gallery/charts-pie-donut.stories.tsx.leaderLineSpec @1280': {
      reason: 'OPPO 8% stays clear of the top clip.',
      changes: {
        labels: {
          '6.label.x': [560.29, 599.42],
          '6.label.y': [89.71, 93.8],
        },
      },
      style: {},
    },
    '../gallery/features-animation.stories.tsx.pieSweepSpec @1280': {
      reason: 'OPPO 8% stays clear of the top clip.',
      changes: {
        labels: {
          '6.label.x': [558.03, 602.27],
          '6.label.y': [91.59, 93.8],
        },
      },
      style: {},
    },
    '../gallery/features-animation.stories.tsx.donutSweepSpec @1280': {
      reason: 'OPPO 8% stays clear of the top clip.',
      changes: {
        labels: {
          '6.label.x': [558.03, 602.27],
          '6.label.y': [91.59, 93.8],
        },
      },
      style: {},
    },
    '../testing/a11y.stories.tsx.patternDonutSpec @390': {
      reason:
        'Other 0.4% no longer reaches 77.8 from the center, inside the 81.63 ring. The top clip, Firefox and ' +
        'Edge block the nearer rows, so it drops 3.6 lines and slides out to its 93.63 leader circle.',
      changes: {
        labels: {
          '4.label.x': [136.23, 113.5],
          '4.label.y': [85.06, 170.13],
        },
      },
      style: { 'marks.4.label.connector.style': ['straight', 'curve'] },
    },
    '../testing/a11y.stories.tsx.patternDonutSpec @1280': {
      reason:
        'Firefox 4.6% and Other 0.4% stay clear of the top clip. Other no longer ends right of the 640 ' +
        'center at 671.96; it takes the top row outward, 6.7px left of Firefox.',
      changes: {
        labels: {
          '3.label.x': [555.07, 602.27],
          '3.label.y': [89.76, 93.8],
          '4.label.x': [581.15, 532.59],
          '4.label.y': [71.92, 93.8],
        },
      },
      style: { 'marks.4.label.connector.style': ['straight', 'curve'] },
    },
    '../testing/fixtures-donuts.stories.tsx.donutSpec @1280': {
      reason: 'OPPO 8% stays clear of the top clip.',
      changes: {
        labels: {
          '6.label.x': [558.03, 602.27],
          '6.label.y': [91.59, 93.8],
        },
      },
      style: {},
    },
    '../testing/fixtures-donuts.stories.tsx.electricity2010 @1280': {
      reason:
        'Renewables 3.5% stays clear of the top clip. Nudged one row down, its leader end no longer sits ' +
        '103.86 from the center, inside the 106.72 ring; it slides out to its 118.72 leader circle.',
      changes: {
        labels: {
          '5.label.x': [536.08, 570.86],
          '5.label.y': [36.46, 73.74],
        },
      },
      style: { 'marks.5.label.connector.style': ['straight', 'curve'] },
    },
    '../testing/fixtures-donuts.stories.tsx.electricity2023 @1280': {
      reason:
        'Other 2.7% no longer ends right of the 640 center at 671.33. Nuclear 9.2% and the top clip block ' +
        'the nearer rows, so it drops 2.4 lines and slides out to its 118.72 leader circle.',
      changes: {
        labels: {
          '5.label.x': [572.7, 552.9],
          '5.label.y': [36.16, 89.58],
        },
      },
      style: { 'marks.5.label.connector.style': ['straight', 'curve'] },
    },
    '../testing/fixtures-refresh.stories.tsx.centerLabelSpec @1280': {
      reason: 'Coal 6.6% stays clear of the top clip.',
      changes: {
        labels: {
          '5.label.x': [563.09, 602.27],
          '5.label.y': [90.4, 93.8],
        },
      },
      style: {},
    },
  },
};
