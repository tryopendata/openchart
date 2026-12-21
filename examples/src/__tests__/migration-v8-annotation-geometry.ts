import type { DesignApproval } from './migration-v8-design-changes';

/** Only annotation coordinates change. The v8 marker, leader and rule styles stay exact. */
export const APPROVED_V10_ANNOTATION_GEOMETRY: DesignApproval = {
  change:
    'Callouts align their start edge with the point above or below it. Leaders leave from a text midline or the aligned edge. Automatic placement favors horizontal and vertical leaders.',
  promotion:
    'No spec field restores center-ray attachment or the old placement search. An offset repair depends on the measured text and the original wrap width.',
  approvals: {
    '../gallery/charts-bar-column.stories.tsx.columnsSpec @390': {
      reason:
        'A vertical anchor places the text edge at the point before applying the saved offset.',
      style: {},
      changes: {
        annotations: {
          'a0.connector.from.x': [306.14, 256.69],
          'a0.connector.from.y': [163.5, 161.5],
          'a0.connector.to.x': [306.14, 297.3],
          'a0.connector.to.y': [241.28, 233.39],
          'a0.label.x': [241.49, 256.69],
        },
      },
    },
    '../gallery/charts-bar-column.stories.tsx.columnsSpec @1280': {
      reason:
        'A vertical anchor places the text edge at the point before applying the saved offset.',
      style: {},
      changes: {
        annotations: {
          'a0.connector.from.y': [123, 121],
          'a0.label.x': [938.63, 1003.29],
        },
      },
    },
    '../gallery/charts-bar-column.stories.tsx.divergingColumnsSpec @390': {
      reason:
        'The leader leaves from the text midline or aligned edge and clears the marker on that path.',
      style: {},
      changes: {
        annotations: {
          'a1.connector.from.x': [171.8, 169.82],
          'a1.connector.from.y': [191.99, 190.64],
          'a1.connector.to.y': [175.87, 175.81],
        },
      },
    },
    '../gallery/charts-bar-column.stories.tsx.divergingColumnsSpec @1280': {
      reason:
        'The leader leaves from the text midline or aligned edge and clears the marker on that path.',
      style: {},
      changes: {
        annotations: {
          'a1.connector.from.x': [1015.05, 1013.07],
          'a1.connector.from.y': [146.26, 144.91],
          'a1.connector.to.y': [130.14, 130.08],
        },
      },
    },
    '../gallery/charts-line-area.stories.tsx.singleLineSpec @390': {
      reason:
        'A vertical anchor places the text edge at the point before applying the saved offset.',
      style: {},
      changes: {
        annotations: {
          'a0.label.x': [216.96, 250.2],
        },
      },
    },
    '../gallery/charts-line-area.stories.tsx.singleLineSpec @1280': {
      reason:
        'A vertical anchor places the text edge at the point before applying the saved offset.',
      style: {},
      changes: {
        annotations: {
          'a0.label.x': [757.78, 791.03],
        },
      },
    },
    '../gallery/charts-line-area.stories.tsx.singleAreaSpec @390': {
      reason:
        'A vertical anchor places the text edge at the point before applying the saved offset.',
      style: {},
      changes: {
        annotations: {
          'a0.connector.from.y': [239.35, 237.35],
          'a0.label.x': [189.73, 231.99],
        },
      },
    },
    '../gallery/charts-line-area.stories.tsx.singleAreaSpec @1280': {
      reason:
        'A vertical anchor places the text edge at the point before applying the saved offset.',
      style: {},
      changes: {
        annotations: {
          'a0.connector.from.y': [223.67, 221.68],
          'a0.label.x': [684.92, 727.18],
        },
      },
    },
    '../gallery/charts-scatter-distribution.stories.tsx.basicScatterSpec @390': {
      reason:
        'The leader leaves from the text midline or aligned edge and clears the marker on that path.',
      style: {},
      changes: {
        annotations: {
          'a0.connector.from.x': [279.93, 277.93],
          'a0.connector.from.y': [155.3, 160.65],
          'a0.connector.to.x': [295.93, 296.02],
          'a0.connector.to.y': [155.64, 156.89],
          'a1.connector.from.x': [318.05, 317.59],
          'a1.connector.from.y': [196.76, 214.74],
          'a1.connector.to.x': [299.43, 298.8],
          'a1.connector.to.y': [191.44, 200.78],
          'a2.connector.from.x': [153.89, 151.92],
          'a2.connector.from.y': [174.95, 177.58],
          'a2.connector.to.x': [163.38, 163.46],
          'a2.connector.to.y': [175.82, 180.2],
        },
      },
    },
    '../gallery/charts-scatter-distribution.stories.tsx.basicScatterSpec @1280': {
      reason:
        'The leader leaves from the text midline or aligned edge and clears the marker on that path.',
      style: {},
      changes: {
        annotations: {
          'a0.connector.from.x': [960.72, 958.73],
          'a0.connector.from.y': [91.87, 93.7],
          'a0.connector.to.x': [976.74, 976.77],
          'a0.connector.to.y': [90.92, 91.22],
          'a1.connector.from.x': [984.96, 986.95],
          'a1.connector.from.y': [165.98, 163.68],
          'a1.connector.to.x': [968.94, 968.9],
          'a1.connector.to.y': [166.94, 166.55],
          'a2.connector.from.x': [479.22, 477.24],
          'a2.connector.from.y': [134.32, 132.39],
          'a2.connector.to.x': [495.25, 495.29],
          'a2.connector.to.y': [135.57, 135.26],
        },
      },
    },
    '../gallery/charts-scatter-distribution.stories.tsx.bubbleSpec @390': {
      reason:
        'The leader leaves from the text midline or aligned edge and clears the marker on that path.',
      style: {},
      changes: {
        annotations: {
          'a0.connector.from.x': [299.65, 323.48],
          'a0.connector.from.y': [185.88, 173.5],
          'a0.connector.to.x': [362.14, 363.38],
          'a0.connector.to.y': [207.12, 204.83],
          'a1.connector.from.x': [144.03, 145.99],
          'a1.connector.from.y': [175.31, 175.23],
          'a1.connector.to.y': [179.91, 179.94],
        },
      },
    },
    '../gallery/charts-scatter-distribution.stories.tsx.bubbleSpec @1280': {
      reason:
        'The leader leaves from the text midline or aligned edge and clears the marker on that path.',
      style: {},
      changes: {
        annotations: {
          'a0.connector.from.x': [1064.81, 1090.51],
          'a0.connector.from.y': [172.51, 160.07],
          'a0.connector.to.x': [1129.19, 1130.51],
          'a0.connector.to.y': [195.15, 192.81],
          'a1.connector.from.x': [283.45, 285.4],
          'a1.connector.from.y': [135.01, 134.94],
          'a1.connector.to.y': [139.62, 139.64],
        },
      },
    },
    '../gallery/charts-scatter-distribution.stories.tsx.colorScatterSpec @390': {
      reason:
        'The leader leaves from the text midline or aligned edge and clears the marker on that path.',
      style: {},
      changes: {
        annotations: {
          'a0.connector.from.x': [328.04, 326.06],
          'a0.connector.from.y': [149.47, 147.64],
          'a0.connector.to.x': [344.07, 344.11],
          'a0.connector.to.y': [150.81, 150.52],
          'a1.connector.from.x': [162.58, 162.04],
          'a1.connector.from.y': [173.07, 183.97],
          'a1.connector.to.x': [143.7, 142.95],
          'a1.connector.to.y': [164.8, 165.94],
        },
      },
    },
    '../gallery/charts-scatter-distribution.stories.tsx.colorScatterSpec @1280': {
      reason:
        'The leader leaves from the text midline or aligned edge and clears the marker on that path.',
      style: {},
      changes: {
        annotations: {
          'a0.connector.from.x': [1135.49, 1133.51],
          'a0.connector.from.y': [130.83, 129],
          'a0.connector.to.x': [1151.53, 1151.56],
          'a0.connector.to.y': [132.17, 131.87],
          'a1.connector.from.x': [420.03, 422.01],
          'a1.connector.from.y': [149.57, 147.55],
          'a1.connector.to.x': [404, 403.96],
          'a1.connector.to.y': [150.76, 150.42],
          'a2.connector.from.x': [1059.48, 1061.48],
          'a2.connector.from.y': [184.45, 189],
          'a2.connector.to.x': [1035.47, 1035.45],
          'a2.connector.to.y': [185.35, 185.96],
        },
      },
    },
    '../gallery/charts-scatter-distribution.stories.tsx.trendScatterSpec @390': {
      reason:
        'The leader leaves from the text midline or aligned edge and clears the marker on that path.',
      style: {},
      changes: {
        annotations: {
          'a1.connector.from.x': [303.51, 354.7],
          'a1.connector.from.y': [200.81, 214.6],
          'a1.connector.to.x': [362.26, 366.86],
          'a1.connector.to.y': [161.47, 164.68],
          'a2.connector.from.x': [275.18, 277.17],
          'a2.connector.from.y': [135.2, 133.68],
          'a2.connector.to.x': [251.16, 251.14],
          'a2.connector.to.y': [136.9, 136.72],
          'a3.connector.from.x': [89.57, 91.53],
          'a3.connector.from.y': [173.2, 171.08],
          'a3.connector.to.x': [63.51, 63.48],
          'a3.connector.to.y': [176.13, 175.9],
          'a4.connector.from.x': [84.64, 86.64],
          'a4.connector.from.y': [186.69, 186.93],
          'a4.connector.to.y': [186.46, 186.49],
        },
      },
    },
    '../gallery/charts-scatter-distribution.stories.tsx.trendScatterSpec @1280': {
      reason:
        'The leader leaves from the text midline or aligned edge and clears the marker on that path.',
      style: {},
      changes: {
        annotations: {
          'a1.connector.from.x': [1068.71, 1119.9],
          'a1.connector.from.y': [190.03, 203.82],
          'a1.connector.to.x': [1127.46, 1132.07],
          'a1.connector.to.y': [150.68, 153.9],
          'a2.connector.from.x': [757.37, 759.35],
          'a2.connector.from.y': [128.31, 126.78],
          'a2.connector.to.x': [733.34, 733.32],
          'a2.connector.to.y': [130, 129.82],
          'a3.connector.from.x': [134.78, 136.74],
          'a3.connector.from.y': [158.63, 156.51],
          'a3.connector.to.x': [108.71, 108.68],
          'a3.connector.to.y': [161.56, 161.33],
          'a4.connector.from.x': [118.46, 120.46],
          'a4.connector.from.y': [170.21, 170.44],
          'a4.connector.to.y': [169.98, 170],
        },
      },
    },
    '../gallery/charts-scatter-distribution.stories.tsx.dumbbellSpec @390': {
      reason:
        'The leader leaves from the text midline or aligned edge and clears the marker on that path.',
      style: {},
      changes: {
        annotations: {
          'a0.connector.from.x': [208.64, 210.64],
          'a0.connector.from.y': [180.32, 255.92],
          'a0.connector.to.y': [178.94, 256.88],
        },
      },
    },
    '../gallery/charts-scatter-distribution.stories.tsx.dumbbellSpec @1280': {
      reason:
        'The leader leaves from the text midline or aligned edge and clears the marker on that path.',
      style: {},
      changes: {
        annotations: {
          'a0.connector.from.x': [438.64, 440.64],
          'a0.connector.from.y': [136.24, 262.25],
          'a0.connector.to.y': [134.85, 263.71],
        },
      },
    },
    '../gallery/dashboards.layouts.tsx.opsErrorSpec @390': {
      reason:
        'The leader leaves from the text midline or aligned edge and clears the marker on that path.',
      style: {},
      changes: {
        annotations: {
          'a1.connector.from.x': [125.48, 140.79],
          'a1.connector.from.y': [198.96, 211.51],
          'a1.connector.to.x': [259.47, 259.85],
          'a1.connector.to.y': [148.78, 149.64],
        },
      },
    },
    '../gallery/dashboards.layouts.tsx.opsErrorSpec @1280': {
      reason:
        'The leader leaves from the text midline or aligned edge and clears the marker on that path.',
      style: {},
      changes: {
        annotations: {
          'a1.connector.from.x': [669.4, 670.23],
          'a1.connector.from.y': [159.28, 171.41],
          'a1.connector.to.x': [844.79, 844.94],
          'a1.connector.to.y': [108.13, 108.58],
        },
      },
    },
    '../gallery/dashboards.layouts.tsx.incidentErrorSpec @390': {
      reason:
        'The leader leaves from the text midline or aligned edge and clears the marker on that path.',
      style: {},
      changes: {
        annotations: {
          'a3.connector.from.x': [181.61, 275.19],
          'a3.connector.from.y': [240.78, 253.82],
          'a3.connector.to.x': [305.41, 308.97],
          'a3.connector.to.y': [181.71, 185.32],
        },
      },
    },
    '../gallery/dashboards.layouts.tsx.incidentErrorSpec @1280': {
      reason:
        'The leader leaves from the text midline or aligned edge and clears the marker on that path.',
      style: {},
      changes: {
        annotations: {
          'a3.connector.from.x': [746.28, 797.8],
          'a3.connector.from.y': [179.72, 191.53],
          'a3.connector.to.x': [1012.25, 1012.46],
          'a3.connector.to.y': [117.84, 118.57],
        },
      },
    },
    '../gallery/features-animation.stories.tsx.annotationDelaySpec @390': {
      reason:
        'The leader leaves from the text midline or aligned edge and clears the marker on that path.',
      style: {},
      changes: {
        annotations: {
          'a0.connector.from.x': [224.56, 174.5],
          'a0.connector.from.y': [196.44, 194.45],
          'a0.connector.to.x': [226.06, 220.13],
          'a0.connector.to.y': [222.82, 226.13],
        },
      },
    },
    '../gallery/features-animation.stories.tsx.annotationDelaySpec @1280': {
      reason:
        'The leader leaves from the text midline or aligned edge and clears the marker on that path.',
      style: {},
      changes: {
        annotations: {
          'a0.connector.from.x': [697.49, 647.42],
          'a0.connector.from.y': [178.32, 176.33],
          'a0.connector.to.x': [698.98, 693.05],
          'a0.connector.to.y': [204.69, 208.01],
        },
      },
    },
    '../gallery/features-annotations.stories.tsx.stabilitySpec @390': {
      reason:
        'A vertical anchor places the text edge at the point before applying the saved offset.',
      style: {},
      changes: {
        annotations: {
          'a1.label.x': [213.43, 246.67],
        },
      },
    },
    '../gallery/features-annotations.stories.tsx.stabilitySpec @1280': {
      reason:
        'A vertical anchor places the text edge at the point before applying the saved offset.',
      style: {},
      changes: {
        annotations: {
          'a1.label.x': [754.26, 787.5],
        },
      },
    },
    '../gallery/features-annotations.stories.tsx.thinningDisabledSpec @390': {
      reason: 'Automatic callouts move to favor axis-aligned leaders that clear the other labels.',
      style: {},
      changes: {
        annotations: {
          'a0.connector.from.x': [155.91, 177.91],
          'a0.connector.from.y': [220.6, 318.4],
          'a0.connector.to.x': [155.91, 163.66],
          'a0.connector.to.y': [310.65, 318.4],
          'a0.label.x': [115.46, 183.91],
          'a0.label.y': [208.7, 322.95],
        },
      },
    },
    '../gallery/features-annotations.stories.tsx.thinningDisabledSpec @1280': {
      reason: 'Automatic callouts move to favor axis-aligned leaders that clear the other labels.',
      style: {},
      changes: {
        annotations: {
          'a0.connector.from.y': [271.5, 216.6],
          'a0.label.x': [406.84, 447.3],
          'a0.label.y': [259.6, 206.7],
          'a1.connector.from.y': [218.22, 260.22],
          'a1.connector.to.y': [230.47, 245.97],
          'a1.label.x': [557.14, 605.54],
          'a1.label.y': [206.32, 279.22],
          'a2.connector.from.x': [203.24, 176.66],
          'a2.connector.from.y': [245.69, 238.56],
          'a2.connector.to.x': [183.42, 176.66],
          'a2.connector.to.y': [256.77, 252.81],
          'a2.label.x': [196.46, 176.66],
          'a2.label.y': [236.86, 228.66],
          'a3.connector.from.x': [752.41, 717.2],
          'a3.connector.from.y': [220.11, 226.72],
          'a3.connector.to.x': [724.3, 717.2],
          'a3.connector.to.y': [207.82, 212.47],
          'a3.label.x': [737, 717.2],
          'a3.label.y': [237.51, 245.72],
          'a4.connector.from.y': [185.63, 187.63],
          'a4.label.x': [848.35, 875.44],
          'a5.connector.from.x': [1180.54, 1145.34],
          'a5.connector.from.y': [141.93, 148.54],
          'a5.connector.to.x': [1152.44, 1145.34],
          'a5.connector.to.y': [129.64, 134.29],
          'a5.label.x': [1165.14, 1145.34],
          'a5.label.y': [159.34, 167.54],
        },
      },
    },
    '../gallery/welcome.stories.tsx.heroSpec @390': {
      reason:
        'The leader leaves from the text midline or aligned edge and clears the marker on that path.',
      style: {},
      changes: {
        annotations: {
          'a0.connector.from.x': [343.85, 342],
          'a0.connector.from.y': [140.44, 136.18],
          'a0.connector.to.x': [368.44, 368.67],
          'a0.connector.to.y': [146.05, 145.31],
        },
      },
    },
    '../gallery/welcome.stories.tsx.heroSpec @1280': {
      reason:
        'The leader leaves from the text midline or aligned edge and clears the marker on that path.',
      style: {},
      changes: {
        annotations: {
          'a0.connector.from.x': [1224.85, 1223],
          'a0.connector.from.y': [137.38, 133.07],
          'a0.connector.to.x': [1249.44, 1249.67],
          'a0.connector.to.y': [143, 142.21],
        },
      },
    },
    '../testing/fixtures-bars.stories.tsx.simpleColumnSpec @390': {
      reason:
        'A vertical anchor places the text edge at the point before applying the saved offset.',
      style: {},
      changes: {
        annotations: {
          'a0.connector.from.x': [257.69, 244.14],
          'a0.connector.from.y': [162.73, 161.5],
          'a0.connector.to.y': [242.27, 236.55],
          'a0.label.x': [181.29, 244.14],
        },
      },
    },
    '../testing/fixtures-bars.stories.tsx.simpleColumnSpec @1280': {
      reason:
        'A vertical anchor places the text edge at the point before applying the saved offset.',
      style: {},
      changes: {
        annotations: {
          'a0.connector.from.x': [950.82, 941.29],
          'a0.connector.from.y': [122.59, 121],
          'a0.connector.to.y': [250.12, 237.9],
          'a0.label.x': [878.43, 941.29],
        },
      },
    },
    '../testing/fixtures-bars.stories.tsx.simpleBarSpec @390': {
      reason:
        'The leader leaves from the text midline or aligned edge and clears the marker on that path.',
      style: {},
      changes: {
        annotations: {
          'a0.connector.from.x': [312.1, 336],
          'a0.connector.from.y': [186.26, 156.6],
          'a0.connector.to.y': [209.99, 157.11],
          'a1.connector.from.x': [301.71, 299.99],
          'a1.connector.from.y': [184.97, 156.6],
          'a1.connector.to.y': [204.53, 161.97],
        },
      },
    },
    '../testing/fixtures-bars.stories.tsx.simpleBarSpec @1280': {
      reason:
        'The leader leaves from the text midline or aligned edge and clears the marker on that path.',
      style: {},
      changes: {
        annotations: {
          'a0.connector.from.x': [1167.14, 1217],
          'a0.connector.from.y': [121.08, 89.65],
          'a0.connector.to.y': [199.12, 91.58],
          'a1.connector.from.x': [1163.42, 1161.7],
          'a1.connector.from.y': [170.16, 106.55],
          'a1.connector.to.y': [189.86, 106.83],
        },
      },
    },
    '../testing/fixtures-bars.stories.tsx.tempSpec @390': {
      reason: 'Automatic callouts move to favor axis-aligned leaders that clear the other labels.',
      style: {},
      changes: {
        annotations: {
          'a0.connector.from.x': [156.27, 152.85],
          'a1.connector.from.x': [162.04, 159.79],
        },
      },
    },
    '../testing/fixtures-bars.stories.tsx.tempSpec @1280': {
      reason: 'Automatic callouts move to favor axis-aligned leaders that clear the other labels.',
      style: {},
      changes: {
        annotations: {
          'a0.connector.from.y': [197.88, 178.6],
          'a0.label.x': [257.37, 208.02],
        },
      },
    },
    '../testing/fixtures-lines.stories.tsx.fiveSeriesSpec @390': {
      reason:
        'The leader leaves from the text midline or aligned edge and clears the marker on that path.',
      style: {},
      changes: {
        annotations: {
          'a0.connector.from.x': [120.15, 118.35],
          'a0.connector.from.y': [200.75, 192.45],
          'a0.connector.to.x': [147.28, 147.79],
          'a0.connector.to.y': [208.08, 206.72],
        },
      },
    },
    '../testing/fixtures-lines.stories.tsx.fiveSeriesSpec @1280': {
      reason:
        'The leader leaves from the text midline or aligned edge and clears the marker on that path.',
      style: {},
      changes: {
        annotations: {
          'a0.connector.from.x': [290.97, 288.43],
          'a0.connector.from.y': [195, 194.03],
          'a0.connector.to.x': [393.38, 392.78],
          'a0.connector.to.y': [210.52, 210.47],
        },
      },
    },
    '../testing/fixtures-lines.stories.tsx.multiSeriesAreaOverlapSpec @390': {
      reason:
        'The leader leaves from the text midline or aligned edge and clears the marker on that path.',
      style: {},
      changes: {
        annotations: {
          'a0.connector.from.x': [324.5, 242.57],
          'a0.connector.from.y': [181.86, 180.3],
          'a0.connector.to.x': [331.4, 327.01],
          'a0.connector.to.y': [198.87, 210.44],
        },
      },
    },
    '../testing/fixtures-lines.stories.tsx.multiSeriesAreaOverlapSpec @1280': {
      reason:
        'A vertical anchor places the text edge at the point before applying the saved offset.',
      style: {},
      changes: {
        annotations: {
          'a0.connector.from.y': [145.9, 143.9],
          'a0.label.x': [950.14, 1020.11],
          'a0.subtitle.x': [950.14, 1020.11],
        },
      },
    },
    '../testing/fixtures-lines.stories.tsx.lineSpec @390': {
      reason:
        'A vertical anchor places the text edge at the point before applying the saved offset.',
      style: {},
      changes: {
        annotations: {
          'a0.connector.from.x': [185.74, 198.63],
          'a0.connector.from.y': [213.26, 224.11],
          'a0.connector.to.x': [213.2, 215.04],
          'a0.connector.to.y': [205.16, 208.33],
          'a1.label.x': [69.03, 123.76],
        },
      },
    },
    '../testing/fixtures-lines.stories.tsx.lineSpec @1280': {
      reason:
        'A vertical anchor places the text edge at the point before applying the saved offset.',
      style: {},
      changes: {
        annotations: {
          'a0.connector.from.x': [742.02, 753.49],
          'a0.connector.from.y': [202.58, 213.43],
          'a0.connector.to.x': [769.48, 769.9],
          'a0.connector.to.y': [194.47, 197.65],
          'a1.label.x': [297.68, 351.84],
        },
      },
    },
  },
};
