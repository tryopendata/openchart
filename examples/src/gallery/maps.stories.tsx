/**
 * Maps — geographic choropleths, symbols and flows on TopoJSON and GeoJSON geometries.
 *
 * US states (pre-projected Albers), US counties, and world countries under
 * different projections. The interactive demo wires onMarkHover into a live
 * readout panel.
 */

import type { GeoMapSpec } from '@opendata-ai/openchart-core';
import type { GeoMapHandle } from '@opendata-ai/openchart-react';
import { ChartStory, GeoMap } from '@opendata-ai/openchart-react';
import type { FeatureCollection, Polygon } from 'geojson';
import { useEffect, useRef, useState } from 'react';
import usCountiesTopo from 'us-atlas/counties-albers-10m.json';
import usStatesUnprojected from 'us-atlas/states-10m.json';
import usStatesTopo from 'us-atlas/states-albers-10m.json';
import worldTopo from 'world-atlas/countries-110m.json';
import { Demo, GalleryPage, Section, useOcMode } from '../components';
import { usUnemployment, usUnemploymentPrior, worldGdp } from '../data';
import { irsStateFlows } from '../data/irs-state-flows';

// ---------------------------------------------------------------------------
// 1. US state unemployment — pre-projected Albers
// ---------------------------------------------------------------------------

const usStateSpec: GeoMapSpec = {
  type: 'map',
  geo: { features: usStatesTopo, projection: 'identity' },
  data: [...usUnemployment.data],
  encoding: {
    key: { field: 'id', type: 'nominal' },
    color: { field: 'rate', type: 'quantitative', format: '.1f' },
  },

  chrome: {
    title: 'Where the Job Market Is Tightest',
    subtitle: 'State unemployment rate, seasonally adjusted, %',
    source: usUnemployment.source,
    byline: 'Chart: OpenChart',
  },
  animation: true,
};

const continuousRampSpec: GeoMapSpec = {
  ...usStateSpec,
  encoding: {
    ...usStateSpec.encoding,
    color: {
      field: 'rate',
      type: 'quantitative',
      title: 'Unemployment rate (%)',
      format: '.1f',
      scale: { type: 'linear' },
    },
  },
  colorKey: { activeValue: true },
  chrome: {
    ...usStateSpec.chrome,
    title: 'California’s unemployment rate is more than twice South Dakota’s',
    subtitle: 'Illustrative unemployment rates by state (%)',
  },
};

const voteShareSpec: GeoMapSpec = {
  type: 'map',
  geo: { features: usStatesTopo, projection: 'identity' },
  data: [
    { id: '01', voteShare: 34 },
    { id: '12', voteShare: 45 },
    { id: '13', voteShare: 52 },
    { id: '21', voteShare: 39 },
    { id: '37', voteShare: 49 },
    { id: '45', voteShare: 43 },
    { id: '47', voteShare: 42 },
    { id: '51', voteShare: 59 },
  ],
  encoding: {
    key: { field: 'id', type: 'nominal' },
    color: {
      field: 'voteShare',
      type: 'quantitative',
      title: 'Two-party vote share (%)',
      format: '.0f',
      scale: { scheme: 'redBlue', domainMid: 50 },
    },
  },
  chrome: {
    title: 'Georgia was above 50% while both Carolinas were below',
    subtitle: 'Illustrative two-party vote share by state',
  },
};

const stateLibraryVisits = [
  { id: '01', visits: 3.1 },
  { id: '02', visits: 4.2 },
  { id: '04', visits: 4.9 },
  { id: '05', visits: 3.4 },
  { id: '06', visits: 7.2 },
  { id: '08', visits: 5.8 },
  { id: '09', visits: 5.2 },
  { id: '10', visits: 4.4 },
  { id: '12', visits: 3.9 },
  { id: '13', visits: 3.5 },
  { id: '15', visits: 3.7 },
  { id: '16', visits: 4.8 },
  { id: '17', visits: 5.3 },
  { id: '18', visits: 5.6 },
  { id: '19', visits: 6.0 },
  { id: '20', visits: 4.6 },
  { id: '21', visits: 3.8 },
  { id: '22', visits: 3.2 },
  { id: '23', visits: 5.1 },
  { id: '24', visits: 4.4 },
  { id: '25', visits: 6.2 },
  { id: '26', visits: 4.9 },
  { id: '27', visits: 5.9 },
  { id: '28', visits: 2.7 },
  { id: '29', visits: 4.2 },
  { id: '30', visits: 4.7 },
  { id: '31', visits: 4.6 },
  { id: '32', visits: 4.1 },
  { id: '33', visits: 4.8 },
  { id: '34', visits: 5.1 },
  { id: '35', visits: 3.5 },
  { id: '36', visits: 6.1 },
  { id: '37', visits: 4.3 },
  { id: '38', visits: 4.5 },
  { id: '39', visits: 5.7 },
  { id: '40', visits: 3.6 },
  { id: '41', visits: 6.4 },
  { id: '42', visits: 4.6 },
  { id: '44', visits: 4.8 },
  { id: '45', visits: 3.4 },
  { id: '46', visits: 4.3 },
  { id: '47', visits: 3.7 },
  { id: '48', visits: 4.5 },
  { id: '49', visits: 5.2 },
  { id: '50', visits: 5.4 },
  { id: '51', visits: 4.8 },
  { id: '53', visits: 6.3 },
  { id: '54', visits: 3.3 },
  { id: '55', visits: 5.5 },
  { id: '56', visits: 4.5 },
];

const stateLibraryCirclesSpec: GeoMapSpec = {
  type: 'map',
  geo: { features: usStatesTopo, projection: 'identity' },
  data: [],
  encoding: {},
  points: {
    data: stateLibraryVisits,
    feature: { field: 'id', type: 'nominal' },
    size: {
      field: 'visits',
      type: 'quantitative',
      title: 'Visits per resident',
      format: '.1f',
      scale: { range: [3, 13] },
    },
  },
  chrome: {
    title: 'California leads in library visits per resident',
    subtitle: 'Illustrative library visits per resident by state',
  },
};

const libraryVisitsWithPuertoRico = [
  ...stateLibraryVisits,
  { id: '11', visits: 5.6 },
  { id: '72', visits: 1.8 },
];

const libraryVisitsInsetSpec: GeoMapSpec = {
  type: 'map',
  geo: {
    features: {
      ...usStatesUnprojected,
      objects: {
        states: {
          ...usStatesUnprojected.objects.states,
          geometries: usStatesUnprojected.objects.states.geometries.filter(({ id }) =>
            libraryVisitsWithPuertoRico.some((row) => row.id === id),
          ),
        },
      },
    },
    projection: 'albersUsa',
    insets: [
      {
        id: 'pr',
        label: 'Puerto Rico',
        featureIds: ['72'],
        placement: 'bottom-right',
        width: 120,
        projection: 'mercator',
      },
    ],
  },
  data: libraryVisitsWithPuertoRico,
  encoding: {
    key: { field: 'id', type: 'nominal' },
    color: { field: 'visits', type: 'quantitative', title: 'Visits per resident', format: '.1f' },
  },
  chrome: {
    title: 'Puerto Rico has the fewest library visits per resident',
    subtitle: 'Illustrative library visits per resident',
  },
};

// ---------------------------------------------------------------------------
// 2. US counties — pre-projected Albers (no data, topology only)
// ---------------------------------------------------------------------------

const usCountySpec: GeoMapSpec = {
  type: 'map',
  geo: { features: usCountiesTopo, projection: 'identity' },
  data: [],
  encoding: {
    key: { field: 'id', type: 'nominal' },
    color: { field: 'rate', type: 'quantitative' },
  },
  chrome: {
    title: 'County-Level Detail From the Same Pipeline',
    subtitle: '~3,200 features rendered from counties-albers-10m.json',
    byline: 'Chart: OpenChart',
  },
  animation: true,
};

const westernStatesGeoJson: FeatureCollection<Polygon> = {
  type: 'FeatureCollection',
  features: [
    {
      type: 'Feature',
      properties: { stateCode: 'CO', name: 'Colorado' },
      geometry: {
        type: 'Polygon',
        coordinates: [
          [
            [-109.05, 37],
            [-102.05, 37],
            [-102.05, 41],
            [-104.05, 41],
            [-109.05, 41],
            [-109.05, 37],
          ],
        ],
      },
    },
    {
      type: 'Feature',
      properties: { stateCode: 'UT', name: 'Utah' },
      geometry: {
        type: 'Polygon',
        coordinates: [
          [
            [-114.05, 37],
            [-109.05, 37],
            [-109.05, 41],
            [-111.05, 41],
            [-111.05, 42],
            [-114.05, 42],
            [-114.05, 37],
          ],
        ],
      },
    },
    {
      type: 'Feature',
      properties: { stateCode: 'WY', name: 'Wyoming' },
      geometry: {
        type: 'Polygon',
        coordinates: [
          [
            [-111.05, 41],
            [-109.05, 41],
            [-104.05, 41],
            [-104.05, 45],
            [-111.05, 45],
            [-111.05, 42],
            [-111.05, 41],
          ],
        ],
      },
    },
  ],
};

const westernStatesGeoJsonSpec: GeoMapSpec = {
  type: 'map',
  geo: { features: westernStatesGeoJson, idField: 'stateCode' },
  data: [
    { state: 'CO', rate: 2.9 },
    { state: 'UT', rate: 2.5 },
    { state: 'WY', rate: 2.6 },
  ],
  encoding: {
    key: { field: 'state', type: 'nominal' },
    color: { field: 'rate', type: 'quantitative', title: 'Unemployment rate (%)', format: '.1f' },
  },
  chrome: {
    title: 'Colorado has the highest unemployment rate of the three states',
    subtitle: 'Illustrative unemployment rates',
  },
};

// ---------------------------------------------------------------------------
// 3. World equal-earth — GDP per capita
// ---------------------------------------------------------------------------

const worldEqualEarthSpec: GeoMapSpec = {
  type: 'map',
  geo: { features: worldTopo, projection: 'equalEarth' },
  data: [...worldGdp.data],
  encoding: {
    key: { field: 'id', type: 'nominal' },
    color: { field: 'gdp', type: 'quantitative', format: '$,.0f' },
  },

  chrome: {
    title: 'The World in Dollars Per Person',
    subtitle: 'GDP per capita, current US$, 2023',
    source: worldGdp.source,
    byline: 'Chart: OpenChart',
  },
  animation: true,
};

// ---------------------------------------------------------------------------
// 4. World mercator — same data, different projection
// ---------------------------------------------------------------------------

const worldMercatorSpec: GeoMapSpec = {
  type: 'map',
  geo: { features: worldTopo, projection: 'mercator' },
  data: [...worldGdp.data],
  encoding: {
    key: { field: 'id', type: 'nominal' },
    color: { field: 'gdp', type: 'quantitative', format: '$,.0f' },
  },

  chrome: {
    title: 'Same Data, Mercator Projection',
    subtitle: 'Greenland looks enormous, but carries no data here',
    source: worldGdp.source,
    byline: 'Chart: OpenChart',
  },
  animation: true,
};

function selectCountries(countryIds: readonly string[]) {
  const { countries } = worldTopo.objects;
  return {
    ...worldTopo,
    objects: {
      countries: {
        ...countries,
        geometries: countries.geometries.filter(
          ({ id }) => id !== undefined && countryIds.includes(id),
        ),
      },
    },
  };
}

const europeEqualAreaSpec: GeoMapSpec = {
  type: 'map',
  geo: { features: selectCountries(['528', '276', '616']), projection: 'conicEqualArea' },
  data: [
    { id: '528', gdp: 57025 },
    { id: '276', gdp: 51384 },
    { id: '616', gdp: 18321 },
  ],
  encoding: {
    key: { field: 'id', type: 'nominal' },
    color: { field: 'gdp', type: 'quantitative', title: 'GDP per person', format: '$,.0f' },
  },
  chrome: {
    title: 'Dutch GDP per person is more than triple Poland’s',
    subtitle: 'GDP per person in current US dollars, 2023',
    source: worldGdp.source,
  },
};

const germanyConformalSpec: GeoMapSpec = {
  type: 'map',
  geo: { features: selectCountries(['276']), projection: 'conicConformal' },
  data: [],
  encoding: {},
  points: {
    data: [
      { city: 'Hamburg', longitude: 9.99, latitude: 53.55 },
      { city: 'Munich', longitude: 11.58, latitude: 48.14 },
    ],
    longitude: { field: 'longitude', type: 'quantitative' },
    latitude: { field: 'latitude', type: 'quantitative' },
    key: { field: 'city', type: 'nominal' },
    text: { field: 'city', type: 'nominal' },
  },
  chrome: {
    title: 'Hamburg is more than five degrees north of Munich',
    subtitle: 'City locations in Germany',
  },
};

// ---------------------------------------------------------------------------
// 5. Interactive choropleth — hover readout
// ---------------------------------------------------------------------------

const interactiveSpec: GeoMapSpec = {
  type: 'map',
  geo: { features: usStatesTopo, projection: 'identity' },
  data: [...usUnemployment.data],
  encoding: {
    key: { field: 'id', type: 'nominal' },
    color: { field: 'rate', type: 'quantitative', format: '.1f' },
  },

  chrome: {
    title: 'Hover a State to Read Its Rate',
    subtitle: 'onMarkHover drives the live readout below the map',
    source: usUnemployment.source,
  },
};

function InteractiveMap() {
  const [hovered, setHovered] = useState<{
    id: string | number;
    name?: string;
    data: Record<string, unknown> | null;
  } | null>(null);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--gx-space-3)' }}>
      <div style={{ height: 500 }}>
        <GeoMap spec={interactiveSpec} onMarkHover={(feature) => setHovered(feature)} />
      </div>
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 'var(--gx-space-3)',
          padding: 'var(--gx-space-3) var(--gx-space-4)',
          border: '1px solid var(--gx-border)',
          borderRadius: 'var(--gx-radius-control)',
          background: 'var(--gx-surface-raised)',
          fontSize: 'var(--gx-type-caption)',
          color: 'var(--gx-text-muted)',
          fontFamily:
            'ui-monospace, SFMono-Regular, "SF Mono", Menlo, Consolas, "Liberation Mono", monospace',
        }}
      >
        <span style={{ color: 'var(--gx-text-muted)' }}>hovered</span>
        {hovered ? (
          <span style={{ color: 'var(--gx-text)' }}>
            {hovered.name ?? hovered.id}
            {hovered.data?.rate != null ? ` — ${hovered.data.rate}%` : ''}
          </span>
        ) : (
          <span>none</span>
        )}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Shared button style
// ---------------------------------------------------------------------------

const btnStyle: React.CSSProperties = {
  padding: 'var(--gx-space-2) var(--gx-space-4)',
  borderRadius: 'var(--gx-radius-control)',
  border: '1px solid var(--gx-border)',
  background: 'var(--gx-surface-raised)',
  color: 'var(--gx-text)',
  cursor: 'pointer',
  fontSize: 'var(--gx-type-caption)',
  fontFamily: 'inherit',
};

// ---------------------------------------------------------------------------
// 6. Entrance animation — replay via key bump
// ---------------------------------------------------------------------------

function EntranceAnimationDemo() {
  const [key, setKey] = useState(0);
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--gx-space-3)' }}>
      <div style={{ height: 500 }}>
        <GeoMap key={key} spec={usStateSpec} />
      </div>
      <button type="button" onClick={() => setKey((k) => k + 1)} style={btnStyle}>
        Replay entrance
      </button>
    </div>
  );
}

// ---------------------------------------------------------------------------
// 7. Data-update recolor — toggle between datasets
// ---------------------------------------------------------------------------

function RecolorDemo() {
  const [usePrior, setUsePrior] = useState(false);
  const spec: GeoMapSpec = {
    ...usStateSpec,
    data: usePrior ? [...usUnemploymentPrior] : [...usUnemployment.data],
    chrome: {
      ...usStateSpec.chrome,
      subtitle: usePrior ? 'Previous period data' : 'Current period data',
    },
  };
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--gx-space-3)' }}>
      <div style={{ height: 500 }}>
        <GeoMap spec={spec} />
      </div>
      <button type="button" onClick={() => setUsePrior((v) => !v)} style={btnStyle}>
        {usePrior ? 'Show current data' : 'Show previous data'}
      </button>
    </div>
  );
}

// ---------------------------------------------------------------------------
// 8. Zoom to feature — imperative camera API
// ---------------------------------------------------------------------------

function ZoomDemo() {
  const mapRef = useRef<GeoMapHandle>(null);
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--gx-space-3)' }}>
      <div style={{ height: 500 }}>
        <GeoMap ref={mapRef} spec={{ ...usStateSpec, animation: false }} />
      </div>
      <div style={{ display: 'flex', gap: 'var(--gx-space-2)', flexWrap: 'wrap' }}>
        <button
          type="button"
          onClick={() => mapRef.current?.instance?.zoomTo('06')}
          style={btnStyle}
        >
          Zoom to California
        </button>
        <button
          type="button"
          onClick={() => mapRef.current?.instance?.zoomTo('48')}
          style={btnStyle}
        >
          Zoom to Texas
        </button>
        <button
          type="button"
          onClick={() => mapRef.current?.instance?.resetView()}
          style={btnStyle}
        >
          Reset
        </button>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// 9. Map scrollytelling — ChartStory with geo.focus
// ---------------------------------------------------------------------------

const NARRATIVE_CSS = `
.ocs-map-step h3 {
  font-family: var(--gx-font-body, system-ui, -apple-system, sans-serif);
  font-size: 1.375rem;
  font-weight: 600;
  letter-spacing: -0.01em;
  color: var(--gx-text-strong, #0f172a);
  margin: 0 0 0.5rem;
}
.ocs-map-step p {
  font-family: var(--gx-font-body, system-ui, -apple-system, sans-serif);
  font-size: 1rem;
  line-height: 1.65;
  color: var(--gx-text-muted, #64748b);
  margin: 0;
  max-width: 34rem;
}
`;

const mapStoryBase: GeoMapSpec = {
  type: 'map',
  geo: { features: usStatesTopo, projection: 'identity' },
  data: [...usUnemployment.data],
  encoding: {
    key: { field: 'id', type: 'nominal' },
    color: { field: 'rate', type: 'quantitative' },
  },
  chrome: {
    title: 'A Guided Tour of US Unemployment',
    subtitle: 'Scroll to explore regional patterns',
    source: usUnemployment.source,
  },
  animation: true,
};

const mapSteps = [
  { spec: {} },
  { spec: { geo: { focus: '06' }, chrome: { subtitle: 'California: 5.3% unemployment' } } },
  { spec: { geo: { focus: '48' }, chrome: { subtitle: 'Texas: 4.3% unemployment' } } },
  {
    spec: {
      geo: { focus: ['36', '34', '09', '25'] },
      chrome: { subtitle: 'Northeast corridor' },
    },
  },
  { spec: { geo: { focus: null }, chrome: { subtitle: 'Back to the full picture' } } },
];

const mapNarrative = [
  <div className="ocs-map-step" key="0">
    <h3>The national picture</h3>
    <p>
      State unemployment rates range from around 2% to nearly 6%, with the coasts generally running
      hotter than the interior. Scroll to zoom into individual states.
    </p>
  </div>,
  <div className="ocs-map-step" key="1">
    <h3>California</h3>
    <p>
      At 5.3%, California sits above the national average. High housing costs and a services-heavy
      economy contribute to persistent slack in the labor market.
    </p>
  </div>,
  <div className="ocs-map-step" key="2">
    <h3>Texas</h3>
    <p>
      Texas comes in at 4.3%, benefiting from a diversified economy spanning energy, tech, and
      manufacturing. Lower cost of living keeps workforce participation high.
    </p>
  </div>,
  <div className="ocs-map-step" key="3">
    <h3>The Northeast corridor</h3>
    <p>
      New York, New Jersey, Connecticut, and Massachusetts cluster between 4.4% and 4.9%. Dense
      labor markets and higher wages mask pockets of structural unemployment.
    </p>
  </div>,
  <div className="ocs-map-step" key="4">
    <h3>The full map</h3>
    <p>
      Zooming back out, the pattern is clear: low unemployment in the plains and mountain states,
      higher rates along the coasts and in the industrial Midwest.
    </p>
  </div>,
];

function MapScrollyDemo() {
  const mode = useOcMode();
  return (
    <div style={{ maxWidth: 1100, margin: '0 auto' }}>
      {/* biome-ignore lint/security/noDangerouslySetInnerHtml: static CSS constant, no user input */}
      <style dangerouslySetInnerHTML={{ __html: NARRATIVE_CSS }} />
      <ChartStory
        spec={mapStoryBase}
        steps={mapSteps}
        narrative={mapNarrative}
        mountOptions={{ darkMode: mode === 'dark' ? 'force' : 'off' }}
      />
      <div style={{ height: '60vh' }} />
    </div>
  );
}

// ---------------------------------------------------------------------------
// 10. Point layer — basemap with symbol overlay
// ---------------------------------------------------------------------------

const pointLayerSpec: GeoMapSpec = {
  type: 'map',
  geo: {
    features: usStatesUnprojected,
    projection: 'albersUsa',
    focus: { features: '48', padding: 8 },
  },
  data: [],
  encoding: {
    key: { field: 'id', type: 'nominal' },
  },
  points: {
    data: [
      { lat: 30.27, lon: -97.74, name: 'Austin', value: 950, category: 'A' },
      { lat: 29.76, lon: -95.37, name: 'Houston', value: 2300, category: 'B' },
      { lat: 32.78, lon: -96.8, name: 'Dallas', value: 1300, category: 'A' },
      { lat: 29.42, lon: -98.49, name: 'San Antonio', value: 1400, category: 'C' },
      { lat: 31.76, lon: -106.44, name: 'El Paso', value: 680, category: 'B' },
    ],
    longitude: { field: 'lon', type: 'quantitative' },
    latitude: { field: 'lat', type: 'quantitative' },
    size: { field: 'value', type: 'quantitative' },
    color: { field: 'category', type: 'nominal' },
    tooltip: [
      { field: 'name', type: 'nominal', title: 'City' },
      { field: 'value', type: 'quantitative', title: 'Population (k)' },
      { field: 'category', type: 'nominal', title: 'Category' },
    ],
    key: { field: 'name', type: 'nominal' },
  },
  chrome: {
    title: 'Texas Major Cities',
    subtitle: 'Size = population, color = category',
  },
  animation: true,
};

const libraryVisitSpikesSpec: GeoMapSpec = {
  type: 'map',
  geo: {
    features: usStatesUnprojected,
    projection: 'albersUsa',
    focus: { points: true, padding: 60 },
  },
  data: [],
  encoding: {},
  points: {
    data: [
      { lat: 32.78, lon: -96.8, name: 'Dallas', visits: 680000 },
      { lat: 32.75, lon: -97.33, name: 'Fort Worth', visits: 450000 },
      { lat: 32.74, lon: -97.11, name: 'Arlington', visits: 285000 },
      { lat: 32.81, lon: -96.95, name: 'Irving', visits: 215000 },
      { lat: 33.02, lon: -96.7, name: 'Plano', visits: 310000 },
      { lat: 32.91, lon: -96.64, name: 'Garland', visits: 175000 },
      { lat: 29.76, lon: -95.37, name: 'Houston', visits: 840000 },
      { lat: 29.69, lon: -95.21, name: 'Pasadena', visits: 195000 },
      { lat: 29.56, lon: -95.29, name: 'Pearland', visits: 155000 },
      { lat: 29.62, lon: -95.63, name: 'Sugar Land', visits: 235000 },
      { lat: 29.8, lon: -95.82, name: 'Katy', visits: 165000 },
      { lat: 29.74, lon: -94.98, name: 'Baytown', visits: 120000 },
      { lat: 30.27, lon: -97.74, name: 'Austin', visits: 580000 },
      { lat: 30.51, lon: -97.68, name: 'Round Rock', visits: 205000 },
      { lat: 30.5, lon: -97.82, name: 'Cedar Park', visits: 170000 },
      { lat: 30.63, lon: -97.68, name: 'Georgetown', visits: 145000 },
      { lat: 30.44, lon: -97.62, name: 'Pflugerville', visits: 125000 },
      { lat: 30.09, lon: -97.84, name: 'Buda', visits: 75000 },
      { lat: 29.42, lon: -98.49, name: 'San Antonio', visits: 625000 },
      { lat: 29.56, lon: -98.27, name: 'Schertz', visits: 115000 },
      { lat: 29.7, lon: -98.12, name: 'New Braunfels', visits: 195000 },
      { lat: 29.57, lon: -98.33, name: 'Universal City', visits: 85000 },
      { lat: 29.5, lon: -98.32, name: 'Converse', visits: 85000 },
      { lat: 29.79, lon: -98.73, name: 'Boerne', visits: 95000 },
    ],
    longitude: { field: 'lon', type: 'quantitative' },
    latitude: { field: 'lat', type: 'quantitative' },
    shape: 'spike',
    size: { field: 'visits', type: 'quantitative', title: 'Library visits', format: '~s' },
    tooltip: [
      { field: 'name', type: 'nominal', title: 'City' },
      { field: 'visits', type: 'quantitative', title: 'Library visits', format: ',.0f' },
    ],
    key: { field: 'name', type: 'nominal' },
  },
  chrome: {
    title: 'Houston has the most library visits',
    subtitle: 'Illustrative annual library visits by city in Texas',
  },
};

// ---------------------------------------------------------------------------
// 11. Reader zoom — geo.zoom opts the map into wheel/drag/pinch/keyboard zoom
// ---------------------------------------------------------------------------

const readerZoomCountySpec: GeoMapSpec = {
  ...usCountySpec,
  geo: { ...usCountySpec.geo, zoom: true },
  chrome: {
    title: 'Zoom In to Read the Counties',
    subtitle: 'Ctrl/⌘ + scroll, pinch, double-click, or the buttons. Drag to pan.',
    byline: 'Chart: OpenChart',
  },
  animation: false,
};

const readerZoomPointsSpec: GeoMapSpec = {
  ...pointLayerSpec,
  geo: {
    features: usStatesUnprojected,
    projection: 'albersUsa',
    focus: { features: '48', padding: 8 },
    zoom: { maxZoom: 8 },
  },
  chrome: {
    title: 'Points Hold Their Size as You Zoom',
    subtitle: 'Starts on the geo.focus camera; gestures continue from it',
  },
  animation: false,
};

// ---------------------------------------------------------------------------
// Page
// ---------------------------------------------------------------------------

export default { title: 'Maps' };

export const Maps = () => (
  <GalleryPage
    title="Maps"
    lede="Geographic choropleths built on standard TopoJSON or GeoJSON geometries. Swap the boundaries and projection to move between US states, counties, and world maps. The encoding channels work exactly like other chart types: map a key field to join data rows to geo features, then encode color by a quantitative or nominal field."
  >
    <Section
      id="us-choropleth"
      title="US choropleth"
      lede="Pre-projected Albers geometries from us-atlas. The projection: 'identity' setting tells the renderer the coordinates are already in pixel space."
    >
      <Demo
        id="us-state-unemployment"
        title="US state unemployment"
        description="State FIPS codes join the data to states-albers-10m.json features. A sequential color ramp encodes unemployment rate."
        spec={usStateSpec}
        height={500}
      />
      <Demo
        id="continuous-ramp"
        title="A continuous ramp"
        description="This map shades the same unemployment rates on a linear scale. Hover over a state to see its rate on the gradient key."
        specForPanel={continuousRampSpec}
        height={500}
      >
        <GeoMap spec={continuousRampSpec} reader={{}} />
      </Demo>
      <Demo
        id="vote-share-midpoint"
        title="Vote share centered on 50"
        description="The diverging scale puts a class break at 50%."
        spec={voteShareSpec}
        height={500}
      />
      <Demo
        id="fifty-states-dc-and-puerto-rico"
        title="Fifty states, DC and Puerto Rico"
        description="A Mercator inset draws Puerto Rico alongside the Albers USA map. Both views use the same color scale."
        spec={libraryVisitsInsetSpec}
        height={600}
      />
      <Demo
        id="us-counties"
        title="US counties"
        description="Same pipeline, higher-resolution TopoJSON. counties-albers-10m.json has ~3,200 features; the renderer handles the density."
        spec={usCountySpec}
        height={500}
      />
      <Demo
        id="geojson-boundaries"
        title="Boundaries from a GeoJSON file"
        description="The stateCode property joins data to the GeoJSON features. OpenChart repairs the counterclockwise rings and infers Albers USA from the bounds."
        spec={westernStatesGeoJsonSpec}
        height={450}
      />
      <Demo
        id="one-circle-per-state"
        title="One circle per state"
        description="Each row supplies a state id and a value for circle size. The map places the circle inside that state."
        spec={stateLibraryCirclesSpec}
        height={500}
      />
    </Section>

    <Section
      id="world-maps"
      title="World maps"
      lede="Unprojected world geometries from world-atlas rendered through d3-geo projections. The projection choice reshapes the map without touching the data or encoding."
    >
      <Demo
        id="world-equal-earth"
        title="World equal-earth"
        description="Equal Earth preserves area, so country sizes are visually honest. ISO numeric codes in the data join to countries-110m.json features."
        spec={worldEqualEarthSpec}
        height={600}
      />
      <Demo
        id="world-mercator"
        title="World mercator"
        description="Mercator inflates polar regions but preserves local angles. Same data, same encoding, different projection."
        spec={worldMercatorSpec}
        height={600}
      />
      <Demo
        id="europe-conic-equal-area"
        title="An equal-area projection keeps country sizes comparable"
        description="The topology retains its world bounds, so this map sets conicEqualArea explicitly. Its rotation and parallels come from the selected countries."
        spec={europeEqualAreaSpec}
        height={450}
      />
      <Demo
        id="germany-conic-conformal"
        title="A conformal projection preserves local angles"
        description="This map sets conicConformal and derives its rotation and parallels from Germany’s outline."
        spec={germanyConformalSpec}
        height={500}
      />
    </Section>

    <Section
      id="interaction"
      title="Interaction"
      lede="Wire onMarkHover or onMarkClick into your own UI. The callback receives the feature's id, resolved name, and the matched data row."
    >
      <Demo
        id="interactive-choropleth"
        title="Interactive choropleth"
        description="onMarkHover reports the hovered feature's id, name, and data. The escape hatch renders a stateful React component while the spec panel still shows the base spec."
        specForPanel={interactiveSpec}
        height={580}
      >
        <InteractiveMap />
      </Demo>
    </Section>

    <Section
      id="entrance-animation"
      title="Entrance animation"
      lede="Features fade in with a staggered entrance. Hit the button to remount the map and replay the animation."
    >
      <Demo
        id="entrance-animation"
        title="Entrance animation"
        description="Remounting the GeoMap via a React key bump replays the CSS entrance animation. Each feature fades in with a stagger delay."
        specForPanel={usStateSpec}
        height={580}
      >
        <EntranceAnimationDemo />
      </Demo>
    </Section>

    <Section
      id="data-update-recolor"
      title="Data-update recolor"
      lede="Swap the underlying data and the fill colors tween smoothly to the new values. No remount, no flash."
    >
      <Demo
        id="data-update-recolor"
        title="Data-update recolor"
        description="Toggling between two datasets triggers a fill tween on every feature. The map instance stays mounted and calls update() with the new spec."
        specForPanel={usStateSpec}
        height={580}
      >
        <RecolorDemo />
      </Demo>
    </Section>

    <Section
      id="zoom-to-feature"
      title="Zoom to feature"
      lede="The imperative camera API lets you programmatically zoom, pan, and reset the map viewport."
    >
      <Demo
        id="zoom-to-feature"
        title="Zoom to feature"
        description="useRef<GeoMapHandle> exposes the GeoMapInstance with zoomTo, panTo, and resetView methods. Animation is disabled so the camera is the only motion."
        specForPanel={usStateSpec}
        height={580}
      >
        <ZoomDemo />
      </Demo>
    </Section>

    <Section
      id="map-scrollytelling"
      title="Map scrollytelling"
      lede="ChartStory drives a map through a sequence of geo.focus patches as the reader scrolls. Each step zooms to a feature or region while the narrative text describes what the reader is looking at."
    >
      <MapScrollyDemo />
    </Section>

    <Section
      id="point-layer"
      title="Point layer"
      lede="Overlay point symbols on a basemap using lat/lon coordinates. The points layer has independent size and color encodings that project through the same geo projection as the features."
    >
      <Demo
        id="point-layer"
        title="Point layer"
        description="A basemap-only spec (no choropleth color) with synthetic point data overlaid. Size encodes population, color encodes category. Points counter-scale when the camera zooms."
        spec={pointLayerSpec}
        height={500}
      />
      <Demo
        id="point-layer-spikes"
        title="Spikes where circles would merge"
        description="Each spike starts at a city, and its height shows the number of visits."
        spec={libraryVisitSpikesSpec}
        height={500}
      />
    </Section>

    <Section
      id="reader-zoom"
      title="Reader zoom"
      lede="geo.zoom lets readers zoom and pan. A plain wheel still scrolls the page; ctrl/⌘ + wheel or a trackpad pinch zooms around the cursor, drag pans, double-click zooms in, and +/-/arrows/0 work when the map has focus. On touch, two fingers pinch and one finger pans once zoomed in."
    >
      <Demo
        id="reader-zoom-counties"
        title="Reader zoom: counties"
        description="zoom: true on ~3,200 county paths. Strokes stay hairline at every zoom level and panning stops at the map edge."
        spec={readerZoomCountySpec}
        height={500}
      />
      <Demo
        id="reader-zoom-points"
        title="Reader zoom: points"
        description="zoom: { maxZoom: 8 } over a focused point layer. Points keep their screen radius and tooltips track the zoomed geometry."
        spec={readerZoomPointsSpec}
        height={500}
      />
    </Section>
  </GalleryPage>
);

const migrationTitle = 'Texas was the top destination for California movers';
const highlightedRoute = 'California to Texas';
const migrationFlowsSpec: GeoMapSpec = {
  type: 'map',
  geo: {
    features: usStatesUnprojected,
    objectKey: 'states',
    projection: 'albersUsa',
    idField: 'name',
    zoom: true,
  },
  data: [],
  encoding: {},
  lines: {
    data: irsStateFlows.data.map((row) => {
      const route = `${row.from} to ${row.to}`;
      return {
        ...row,
        route,
        story: route === highlightedRoute ? highlightedRoute : 'Other moves',
        label: route === highlightedRoute ? row.people.toLocaleString('en-US') : '',
      };
    }),
    feature: { field: 'from', type: 'nominal', title: 'From' },
    feature2: { field: 'to', type: 'nominal', title: 'To' },
    key: { field: 'route', type: 'nominal' },
    size: { field: 'people', type: 'quantitative', title: 'People', format: ',' },
    color: {
      field: 'story',
      type: 'nominal',
      scale: { domain: [highlightedRoute, 'Other moves'], range: ['#b74925', '#718394'] },
      legend: null,
    },
    arrow: true,
    text: { field: 'label', type: 'nominal' },
    tooltip: [
      { field: 'from', type: 'nominal', title: 'From' },
      { field: 'to', type: 'nominal', title: 'To' },
      { field: 'people', type: 'quantitative', title: 'Estimated movers', format: ',' },
    ],
  },
  legend: { position: 'bottom' },
  chrome: {
    title: migrationTitle,
    subtitle: `15 largest interstate moves, IRS filing year ${irsStateFlows.year}`,
    source: irsStateFlows.source,
  },
};

/** Flow map gallery story with the largest interstate move in the IRS data highlighted. */
export const FlowLines = () => (
  <GalleryPage title="Flow lines">
    <Section id="migration-flows" title="Interstate migration">
      <Demo
        id="state-migration"
        title="The 15 largest interstate moves"
        description="The width at each arrow tip shows how many people moved. The highlighted flow marks 82,481 estimated movers from California to Texas."
        spec={migrationFlowsSpec}
        height={465}
      />
    </Section>
  </GalleryPage>
);

/** Explicit P2 compositions: narrow frames demonstrate the diagnosed top fallback. */
export const SideLegendComposition = () => (
  <GalleryPage
    title="Geography and keys share one measured frame"
    lede="Side keys preserve projection proportions. Narrow frames fall back to the top before fitting the geography."
  >
    <Section id="side-map-keys" title="Side legend composition">
      <Demo
        id="world-side-key"
        title="World, right key"
        description="The same world coverage and color classes, with a measured right gutter."
        spec={{ ...worldEqualEarthSpec, legend: { position: 'right' }, animation: false }}
        height={500}
      />
      <Demo
        id="bubble-side-keys"
        title="Independent color and size keys"
        description="City color and population size use separate keys in one bottom-aligned gutter."
        spec={{ ...pointLayerSpec, legend: { position: 'bottom-right' }, animation: false }}
        height={500}
      />
      <Demo
        id="county-side-key"
        title="County coverage stays intact"
        description="An explicit right key does not remove unjoined counties or alter geographic coverage."
        spec={{ ...usCountySpec, legend: { position: 'right' }, animation: false }}
        height={500}
      />
    </Section>
  </GalleryPage>
);

/** Isolated renderer experiment; no production pattern default or spec API changes. */
function CraftMapPrototype({ spec, candidate }: { spec: GeoMapSpec; candidate: boolean }) {
  const host = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const root = host.current;
    if (!root || !candidate) return;
    const apply = () => {
      for (const pattern of root.querySelectorAll('pattern')) {
        pattern.setAttribute('width', '10');
        pattern.setAttribute('height', '10');
        const base = pattern.querySelector('rect');
        base?.setAttribute('width', '10');
        base?.setAttribute('height', '10');
        const hatch = pattern.querySelector('path');
        hatch?.setAttribute('d', 'M1,3 l2,-2 M6,8 l2,-2');
        hatch?.setAttribute('stroke-width', '0.9');
      }
    };
    apply();
    const observer = new MutationObserver(apply);
    observer.observe(root, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, [candidate]);
  return (
    <div ref={host} style={{ height: 500 }}>
      <GeoMap spec={spec} />
    </div>
  );
}

/** G8 evidence candidate; the toggle changes only explicit authored theme colors. */
export const MapCraftCandidates = () => {
  const [candidate, setCandidate] = useState(false);
  const theme = candidate
    ? {
        colors: {
          mapNoDataFill: { light: '#f5f5f5', dark: '#252525' },
          mapNoDataHatch: { light: '#707070', dark: '#aaaaaa' },
          mapInteriorBorder: { light: 'rgba(0,0,0,0.14)', dark: 'rgba(255,255,255,0.18)' },
          mapOutlineBorder: { light: 'rgba(0,0,0,0.40)', dark: 'rgba(255,255,255,0.38)' },
        },
      }
    : undefined;
  const fixtures: Array<{ id: string; title: string; spec: GeoMapSpec }> = [
    { id: 'craft-world', title: 'Sparse world coverage', spec: worldEqualEarthSpec },
    {
      id: 'craft-county',
      title: 'County values and missingness (synthetic)',
      spec: {
        ...usCountySpec,
        data: (
          usCountiesTopo as {
            objects: { counties: { geometries: Array<{ id: string | number }> } };
          }
        ).objects.counties.geometries
          .filter((_, index) => index % 4 !== 0)
          .map((feature, index) => ({ id: feature.id, rate: [-10, -5, 0, 5, 10][index % 5] })),
        chrome: {
          title: 'Observed Zero and Missing Counties Are Different',
          subtitle:
            'Synthetic illustrative values: 75% observed counties, 25% missing; no geographic exclusions',
        },
        encoding: {
          ...usCountySpec.encoding,
          color: {
            field: 'rate',
            type: 'quantitative',
            scale: { scheme: 'redBlue', domain: [-10, 10] },
          },
        },
      },
    },
    { id: 'craft-bubbles', title: 'Bubble map context', spec: pointLayerSpec },
  ];
  return (
    <GalleryPage
      title="Map craft candidates"
      lede="Review quieter borders and a more distinct missing-data texture. These are explicit theme overrides; current defaults remain available for comparison."
    >
      <button type="button" aria-pressed={candidate} onClick={() => setCandidate(!candidate)}>
        {candidate ? 'Show current defaults' : 'Show candidate colors'}
      </button>
      <Section
        id="map-craft-candidates"
        title={candidate ? 'Candidate colors' : 'Current defaults'}
      >
        {fixtures.map(({ id, title, spec }) => (
          <Demo
            key={id}
            id={id}
            title={title}
            height={500}
            specForPanel={{ ...spec, theme, animation: false }}
          >
            <CraftMapPrototype
              key={candidate ? 'candidate' : 'current'}
              spec={{ ...spec, theme, animation: false }}
              candidate={candidate}
            />
          </Demo>
        ))}
      </Section>
    </GalleryPage>
  );
};
