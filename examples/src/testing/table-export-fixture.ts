/**
 * The table-export fixture: one table that uses every cell type, for the
 * "Testing / Fixtures / Table export" story and the table static-parity
 * invariant. Plain data with no React, so a Playwright spec can import it.
 *
 * Frozen: the invariant compares the static SVG against the live table drawn
 * from this spec, so changing a value changes both sides of that check.
 */

import type { TableSpec } from '@opendata-ai/openchart-core';

/** A link that never resolves (`.invalid` is reserved), so its cell shows the image placeholder. */
export const BROKEN_LOGO_URL = 'https://logo.example.invalid/broken.png';

/** A 24 px rounded square in one color, as a data URI, so working logos load with no network. */
function logo(color: string): string {
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='24' height='24'><rect width='24' height='24' rx='5' fill='${color}'/></svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

const LOGO_COLORS = ['#2563eb', '#16a34a', '#db2777', '#ea580c', '#7c3aed'];
const COUNTRIES = ['US', 'GB', 'DE', 'JP', 'FR', 'CA', 'SE', 'KR', 'IN', 'BR'];
const SECTORS = ['Software', 'Retail', 'Energy', 'Health'];
const NAMES = [
  'Northwind',
  'Contoso',
  'Fabrikam',
  'Tailspin',
  'Litware',
  'Adatum',
  'Proseware',
  'Woodgrove',
  'Lucerne',
  'Alpine Ski',
  'Coho Winery',
  'Fourth Coffee',
  'Graphic Design',
  'Humongous',
  'Margie Travel',
  'Wide World',
  'Wingtip',
  'Trey Research',
  'Blue Yonder',
  'City Power',
  'Southridge',
  'Datum Labs',
  'Relecloud',
  'Bellows',
  'Consolidated',
];

/** The row whose logo link is broken; it sorts onto the first page. */
const BROKEN_LOGO_ROW = 2;

/** 25 rows; revenue falls with the row index, so the default sort keeps this order. */
const rows = NAMES.map((name, i) => {
  const revenue = 980 - i * 31;
  // Alternate rising and falling trends so the sparkline column mixes shapes.
  const slope = i % 2 === 0 ? 1 : -1;
  return {
    name,
    logo: i === BROKEN_LOGO_ROW ? BROKEN_LOGO_URL : logo(LOGO_COLORS[i % LOGO_COLORS.length]),
    country: COUNTRIES[i % COUNTRIES.length],
    sector: SECTORS[i % SECTORS.length],
    revenue,
    margin: 8 + ((i * 7) % 23) + (i % 2) / 2,
    change: (((i * 13) % 17) - 8) / 2,
    trend: [0, 1, 2, 3, 4, 5].map((step) => 40 + slope * step * (2 + (i % 4)) + ((i + step) % 3)),
    // ISO dates as stored by hosts that keep dates as strings. Row 0 is "Mar 2024".
    joined: `${2024 - (i % 6)}-${String(((i * 5 + 2) % 12) + 1).padStart(2, '0')}-15`,
  };
});

/** A 25-row table at page size 10 with every cell type, a broken logo and a formatted date column. */
export const tableExportFixture: TableSpec = {
  type: 'table',
  animation: false,
  chrome: {
    title: 'Revenue leaders by company',
    subtitle: 'Fiscal 2024, millions of dollars',
    source: 'Source: Testing fixture',
  },
  data: rows,
  columns: [
    { key: 'name', label: 'Company', priority: 1 },
    { key: 'logo', label: 'Logo', image: { width: 24, height: 24, rounded: true }, priority: 3 },
    { key: 'country', label: 'Country', flag: true, priority: 2 },
    { key: 'sector', label: 'Sector', categoryColors: {}, autoAssign: true, priority: 2 },
    { key: 'revenue', label: 'Revenue', bar: {}, format: ',.0f', priority: 1 },
    { key: 'margin', label: 'Margin', heatmap: {}, format: '.1f', priority: 3 },
    { key: 'change', label: 'Change', delta: true, priority: 2 },
    { key: 'trend', label: 'Trend', sparkline: { type: 'line' }, priority: 3 },
    { key: 'joined', label: 'Joined', type: 'temporal', format: '%b %Y', priority: 2 },
  ],
  sort: { column: 'revenue', direction: 'desc' },
  pagination: { pageSize: 10 },
  mobileLayout: 'priority',
};
