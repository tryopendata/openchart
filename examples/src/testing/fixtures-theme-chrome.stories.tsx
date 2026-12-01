import type {
  ChartSpec,
  GeoMapSpec,
  LogoPosition,
  TableSpec,
  ThemeConfig,
} from '@opendata-ai/openchart-core';
import {
  createChart,
  createGeoMap,
  createTable,
  type MountOptions,
} from '@opendata-ai/openchart-vanilla';
import { useEffect, useRef } from 'react';
import usStatesTopo from 'us-atlas/states-albers-10m.json';
import { stateEconomies } from '../data/state-economies';
import './testing.css';

export default { title: 'Testing / Fixtures' };

const positions: LogoPosition[] = ['top-left', 'top-right', 'bottom-left', 'bottom-right'];
const logoSrc = `data:image/svg+xml,${encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" width="90" height="30" viewBox="0 0 90 30"><rect width="90" height="30" fill="#164e63"/><text x="45" y="20" text-anchor="middle" fill="white" font-size="16">Herald</text></svg>',
)}`;
const logo = { src: logoSrc, height: 24, alt: 'Herald' };
const theme: ThemeConfig = {
  chrome: {
    title: { fontFamily: 'Georgia, serif', textAlign: 'center' },
    subtitle: { textAlign: 'center' },
    source: { textAlign: 'right', prefix: 'Source: ' },
  },
  logo,
  colors: {
    sequential: {
      blue: [
        { light: '#e0f2fe', dark: '#0c4a6e' },
        { light: '#38bdf8', dark: '#38bdf8' },
        { light: '#075985', dark: '#e0f2fe' },
      ],
    },
  },
};
const data = [
  { date: '2024-03-01', value: 1234.5 },
  { date: '2024-04-01', value: 1567.8 },
  { date: '2024-05-01', value: 1456.7 },
];
const line: ChartSpec = {
  animation: false,
  locale: 'de-DE',
  mark: 'line',
  data,
  encoding: {
    x: { field: 'date', type: 'temporal', axis: { format: '%B %Y' } },
    y: { field: 'value', type: 'quantitative', axis: { format: ',.1f' } },
  },
  chrome: {
    title: 'Employment rose through spring',
    subtitle: 'Monthly observations, March to May 2024',
    source: 'BLS',
  },
};
const table: TableSpec = {
  animation: false,
  locale: 'de-DE',
  type: 'table',
  data,
  columns: [
    { key: 'date', label: 'Month', type: 'temporal', format: '%B %Y' },
    { key: 'value', label: 'Employment', type: 'quantitative', format: ',.1f' },
  ],
  chrome: { title: 'Monthly employment', source: 'BLS' },
  theme,
};
const map: GeoMapSpec = {
  animation: false,
  type: 'map',
  geo: { features: usStatesTopo, projection: 'identity', idField: 'name' },
  data: stateEconomies.data.map((row) => ({ ...row })),
  encoding: {
    key: { field: 'state', type: 'nominal' },
    color: { field: 'gdp', type: 'quantitative', scale: { scheme: 'blue' } },
  },
  chrome: { title: 'The largest state economies', source: 'BEA' },
  theme,
};

interface ThemeMount {
  instance: { setTheme(options: Pick<MountOptions, 'theme' | 'darkMode'>): void };
  theme: ThemeConfig;
}

/** Fixtures for theme chrome, locale and in-place theme switching as their behavior lands. */
export function ThemeChrome() {
  const chartsHost = useRef<HTMLDivElement>(null);
  const tableHost = useRef<HTMLDivElement>(null);
  const mapHost = useRef<HTMLDivElement>(null);
  const mounts = useRef<ThemeMount[]>([]);
  const dark = useRef(false);

  useEffect(() => {
    if (!chartsHost.current || !tableHost.current || !mapHost.current) return;
    const hosts = chartsHost.current.querySelectorAll<HTMLDivElement>('[data-theme-chart]');
    const charts = positions.map((position, index) => {
      const chartTheme: ThemeConfig = { ...theme, logo: { ...logo, position } };
      const instance = createChart(hosts[index], { ...line, theme: chartTheme });
      return { instance, theme: chartTheme };
    });
    const mountedTable = createTable(tableHost.current, table);
    const mountedMap = createGeoMap(mapHost.current, map, { darkMode: 'force' });
    mounts.current = [
      ...charts,
      { instance: mountedTable, theme },
      { instance: mountedMap, theme },
    ];
    return () => {
      for (const { instance } of charts) instance.destroy();
      mountedTable.destroy();
      mountedMap.destroy();
      mounts.current = [];
    };
  }, []);

  return (
    <div>
      <button
        type="button"
        onClick={() => {
          dark.current = !dark.current;
          for (const mount of mounts.current) {
            mount.instance.setTheme({
              theme: mount.theme,
              darkMode: dark.current ? 'force' : 'off',
            });
          }
        }}
      >
        Toggle dark
      </button>
      <div ref={chartsHost}>
        {positions.map((position) => (
          <div key={position}>
            <p>{position}</p>
            <div data-theme-chart={position} className="tfix-chart tfix-h-400" />
          </div>
        ))}
      </div>
      <div ref={tableHost} className="tfix-chart" />
      <div ref={mapHost} className="tfix-chart tfix-h-400" />
    </div>
  );
}
