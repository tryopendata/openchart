/**
 * Testing / Flow Lines — the map `lines` layer (#192) on real data.
 *
 * The state stories draw the 15 largest 2022-23 state-to-state moves from the
 * IRS migration data between state regions (`feature`/`feature2`). The world
 * story draws long-haul routes by coordinates as great circles. The last click
 * payload is printed under each map so e2e tests can read it.
 */

import type { GeoMapSpec } from '@opendata-ai/openchart-core';
import { GeoMap, type GeoMapProps } from '@opendata-ai/openchart-react';
import { useState } from 'react';
import usStates from 'us-atlas/states-10m.json';
import worldTopo from 'world-atlas/countries-110m.json';
import { irsStateFlows } from '../data/irs-state-flows';
import './testing.css';

export default { title: 'Testing / Flow Lines' };

const stateFlowsSpec: GeoMapSpec = {
  type: 'map',
  geo: { features: usStates, projection: 'albersUsa', idField: 'name' },
  data: [],
  encoding: {},
  lines: {
    data: irsStateFlows.data,
    feature: { field: 'from', type: 'nominal', title: 'From' },
    feature2: { field: 'to', type: 'nominal', title: 'To' },
    size: { field: 'people', type: 'quantitative', title: 'People', format: ',' },
    arrow: true,
  },
  chrome: {
    title: "California's Biggest Exodus Heads to Texas",
    subtitle: `The 15 largest state-to-state moves, IRS filing year ${irsStateFlows.year}. Line width shows people moving.`,
    source: irsStateFlows.source,
  },
};

const straightFlowsSpec: GeoMapSpec = {
  ...stateFlowsSpec,
  lines: {
    ...(stateFlowsSpec.lines as NonNullable<GeoMapSpec['lines']>),
    curve: 'straight',
    color: { field: 'from', type: 'nominal', title: 'Origin' },
  },
};

const longHaulRoutes = [
  { route: 'New York to London', lon: -73.78, lat: 40.64, lon2: -0.45, lat2: 51.47 },
  { route: 'Los Angeles to Tokyo', lon: -118.41, lat: 33.94, lon2: 140.39, lat2: 35.77 },
  { route: 'Dubai to Sydney', lon: 55.36, lat: 25.25, lon2: 151.18, lat2: -33.95 },
  { route: 'Singapore to Frankfurt', lon: 103.99, lat: 1.36, lon2: 8.57, lat2: 50.03 },
  { route: 'Johannesburg to Sao Paulo', lon: 28.24, lat: -26.14, lon2: -46.47, lat2: -23.43 },
];

// Each route's two airports as dots, so a route cut by the map edge still reads
// as ending at a city.
const routeAirports = longHaulRoutes.flatMap(({ route, lon, lat, lon2, lat2 }) => {
  const [from, to] = route.split(' to ');
  return [
    { city: from, lon, lat },
    { city: to, lon: lon2, lat: lat2 },
  ];
});

type GeoMapMarkEvent = Parameters<NonNullable<GeoMapProps['onMarkClick']>>[0];

const greatCircleSpec: GeoMapSpec = {
  type: 'map',
  geo: { features: worldTopo, objectKey: 'countries', projection: 'equalEarth' },
  data: [],
  encoding: {},
  lines: {
    data: longHaulRoutes,
    longitude: { field: 'lon', type: 'quantitative' },
    latitude: { field: 'lat', type: 'quantitative' },
    longitude2: { field: 'lon2', type: 'quantitative' },
    latitude2: { field: 'lat2', type: 'quantitative' },
    key: { field: 'route', type: 'nominal' },
    curve: 'great-circle',
    color: { value: '#c2410c' },
  },
  points: {
    data: routeAirports,
    longitude: { field: 'lon', type: 'quantitative' },
    latitude: { field: 'lat', type: 'quantitative' },
    key: { field: 'city', type: 'nominal' },
    color: { value: '#c2410c' },
  },
  chrome: {
    title: 'Long-Haul Routes Follow the Great Circle',
    subtitle: 'Shortest paths over the globe look curved on a flat map',
  },
};

function ClickableMap({ spec }: { spec: GeoMapSpec }) {
  const [clicked, setClicked] = useState<GeoMapMarkEvent | null>(null);
  return (
    <div className="tfix-chart tfix-h-500">
      <GeoMap spec={spec} onMarkClick={setClicked} />
      <pre data-testid="flow-click-payload">
        {clicked ? JSON.stringify({ kind: clicked.kind, id: clicked.id }) : ''}
      </pre>
    </div>
  );
}

export const StateFlows = () => <ClickableMap spec={stateFlowsSpec} />;
export const StraightColoredFlows = () => <ClickableMap spec={straightFlowsSpec} />;
export const GreatCircleRoutes = () => <ClickableMap spec={greatCircleSpec} />;

const bundledLabeledSpec: GeoMapSpec = {
  ...stateFlowsSpec,
  lines: {
    ...stateFlowsSpec.lines!,
    bundle: true,
    text: { field: 'people', type: 'quantitative', format: ',' },
  },
};

export const BundledLabeledFlows = () => <ClickableMap spec={bundledLabeledSpec} />;
