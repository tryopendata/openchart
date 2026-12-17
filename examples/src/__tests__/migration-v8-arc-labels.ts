import type { DesignApproval } from './migration-v8-design-changes';

/** 11 fixture widths, 23 exact pairs. */
export const APPROVED_V10_ARC_LABELS: DesignApproval = {
  change:
    'Pie and donut labels follow the leader circle to keep the whole line inside the plot. ' +
    'Collision offsets also respect the top and bottom edges.',
  promotion:
    'No spec field restores a clipped label. A change to the plot height or text metrics can move these anchors.',
  approvals: {
    '../gallery/charts-pie-donut.stories.tsx.basicPieSpec @390': {
      reason: 'Edge 5.3% stays clear of the top clip.',
      changes: {
        labels: {
          '3.label.x': [125.69, 218.57],
          '3.label.y': [149.67, 160.75],
        },
      },
      style: {},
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
      reason: 'Other 0.4% stays clear of the top clip.',
      changes: {
        labels: {
          '4.label.y': [85.06, 138.45],
        },
      },
      style: {},
    },
    '../testing/a11y.stories.tsx.patternDonutSpec @1280': {
      reason: 'Firefox 4.6% and Other 0.4% stay clear of the top clip.',
      changes: {
        labels: {
          '3.label.x': [555.07, 602.27],
          '3.label.y': [89.76, 93.8],
          '4.label.x': [581.15, 671.96],
          '4.label.y': [71.92, 93.8],
        },
      },
      style: {},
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
      reason: 'Renewables 3.5% stays clear of the top clip.',
      changes: {
        labels: {
          '5.label.x': [536.08, 601.64],
          '5.label.y': [36.46, 73.74],
        },
      },
      style: {},
    },
    '../testing/fixtures-donuts.stories.tsx.electricity2023 @1280': {
      reason: 'Other 2.7% stays clear of the top clip.',
      changes: {
        labels: {
          '5.label.x': [572.7, 671.33],
          '5.label.y': [36.16, 57.9],
        },
      },
      style: {},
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
