/** Consume the published entries exactly as a Node application without browser globals. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { sequenceAt, sequenceSchedule } from '@opendata-ai/openchart-core';
import {
  prepareSequence,
  sequenceCapability,
  validateSequence,
} from '@opendata-ai/openchart-engine';
import { chartSequence } from '@opendata-ai/openchart-vanilla/sequence';
import { renderSequenceStepSVG } from '@opendata-ai/openchart-vanilla/static';

test('the portable JSON, headless target and settled step travel through built package entries', () => {
  const base = {
    mark: 'line',
    data: [
      { date: '2024-01-01', rate: 51, region: 'North' },
      { date: '2024-02-01', rate: 42, region: 'North' },
      { date: '2024-03-01', rate: 107, region: 'South' },
      { date: '2024-04-01', rate: 104, region: 'South' },
    ],
    encoding: {
      x: { field: 'date', type: 'temporal' },
      y: { field: 'rate', type: 'quantitative' },
      color: { field: 'region', type: 'nominal' },
    },
  };
  const sequence = {
    version: 1,
    start: 'manual',
    steps: [
      {
        id: 'north',
        atMs: 500,
        durationMs: 400,
        spec: { transform: [{ filter: { field: 'region', equal: 'North' } }] },
      },
    ],
  };
  assert.equal(sequenceCapability(base).ok, true);
  assert.equal(validateSequence(sequence).ok, true);
  const plan = prepareSequence(base, sequence);
  assert.equal(plan.ok, true);
  assert.deepEqual(plan.value.resolveStep('north').value.series, ['North']);
  assert.equal(sequenceAt(plan.value.schedule, 700).stepId, 'north');
  assert.deepEqual(sequenceSchedule(sequence).value, plan.value.schedule);
  assert.equal(typeof chartSequence(sequence), 'object');
  const svg = renderSequenceStepSVG(base, sequence, 'north');
  assert.equal(svg.ok, true);
  assert.match(svg.value, /data-key="North"/);
  assert.doesNotMatch(svg.value, /class="oc-mark-line[^"]*"[^>]*data-key="South"/);
});
