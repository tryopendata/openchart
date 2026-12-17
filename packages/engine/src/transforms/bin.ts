/**
 * Bin transform: discretizes a continuous field into bins.
 *
 * Adds bin start (and optionally bin end) fields to each row.
 */

import type { BinParams, BinTransform, DataRow } from '@opendata-ai/openchart-core';
import { finiteNumber } from '../data/finite-number';

/**
 * Compute a nice step size for binning.
 */
function computeStep(extent: [number, number], maxbins: number, nice: boolean): number {
  const span = extent[1] - extent[0];
  if (span === 0) return 1;

  let step = span / maxbins;

  if (nice) {
    // Round to a nice step: 1, 2, 5, 10, 20, 50, etc.
    const magnitude = 10 ** Math.floor(Math.log10(step));
    const residual = step / magnitude;

    if (residual <= 1.5) {
      step = magnitude;
    } else if (residual <= 3.5) {
      step = 2 * magnitude;
    } else if (residual <= 7.5) {
      step = 5 * magnitude;
    } else {
      step = 10 * magnitude;
    }
  }

  return step;
}

/** Decimal places in the shortest round-trip form of `x`: 2 for 0.05, 6 for 1e-6. */
function decimalPlaces(x: number): number {
  const [mantissa, exponent = '0'] = String(Math.abs(x)).split('e');
  return Math.max(0, (mantissa.split('.')[1]?.length ?? 0) - Number(exponent));
}

/**
 * Edge `k` of the linear bin grid that starts at `origin` and steps by `step`.
 *
 * Works in scaled integers when the decimals allow it, so a grid of 0.1 has
 * an edge at 0.3 rather than 0.30000000000000004.
 */
function linearEdges(origin: number, step: number): (k: number) => number {
  const scale = 10 ** Math.max(decimalPlaces(origin), decimalPlaces(step));
  const scaledOrigin = Math.round(origin * scale);
  const scaledStep = Math.round(step * scale);
  if (Number.isSafeInteger(scaledOrigin) && Number.isSafeInteger(scaledStep) && scaledStep > 0) {
    return (k) => (scaledOrigin + k * scaledStep) / scale;
  }
  return (k) => origin + k * step;
}

/**
 * Compute log-spaced bin edges for a given extent and bin count.
 *
 * Edges are equally spaced in log10 space: for domain [min, max] with N bins,
 * edge_i = 10^(log10(min) + i * (log10(max) - log10(min)) / N).
 *
 * Values <= 0 are excluded from extent computation since log is undefined there.
 */
function computeLogBinEdges(extent: [number, number], maxbins: number): number[] {
  const lo = Math.max(extent[0], Number.MIN_VALUE);
  const hi = Math.max(extent[1], lo);
  const logMin = Math.log10(lo);
  const logMax = Math.log10(hi);
  const logSpan = logMax - logMin;

  if (logSpan === 0) return [lo, lo * 10];

  const edges: number[] = [];
  for (let i = 0; i <= maxbins; i++) {
    edges.push(10 ** (logMin + (i / maxbins) * logSpan));
  }
  return edges;
}

/**
 * Apply a bin transform to data rows.
 *
 * Adds one or two fields to each row:
 * - If `as` is a string: adds `as` with the bin start value.
 * - If `as` is [start, end]: adds both bin start and bin end fields.
 *
 * When `params.scaleType` is `'log'`, bins are log-spaced (equal width in log
 * space). This is auto-detected by the histogram mark when the x scale is
 * logarithmic.
 *
 * @param data - Input rows.
 * @param transform - Bin transform definition.
 * @returns New rows with binned field(s) added.
 */
export function runBin(data: DataRow[], transform: BinTransform): DataRow[] {
  const params: BinParams = transform.bin === true ? {} : transform.bin;
  const maxbins = params.maxbins ?? 10;
  const roundWidth = params.nice ?? true;
  const field = transform.field;

  // Compute extent from data if not provided
  let extent = params.extent;
  if (!extent) {
    let min = Infinity;
    let max = -Infinity;
    for (const row of data) {
      const v = finiteNumber(row[field]);
      if (v !== undefined) {
        // For log scale, skip non-positive values
        if (params.scaleType === 'log' && v <= 0) continue;
        if (v < min) min = v;
        if (v > max) max = v;
      }
    }
    extent = [min === Infinity ? 0 : min, max === -Infinity ? 0 : max];
  }

  const [startAs, endAs] = Array.isArray(transform.as) ? transform.as : [transform.as, undefined];

  // Log-spaced binning
  if (params.scaleType === 'log') {
    const edges = computeLogBinEdges(extent, maxbins);
    return data.map((row) => {
      const v = finiteNumber(row[field]);
      const newRow = { ...row };

      if (v === undefined || v <= 0) {
        newRow[startAs] = null;
        if (endAs) newRow[endAs] = null;
      } else {
        // Binary search for the bin: find the last edge <= v
        let lo = 0;
        let hi = edges.length - 2; // last valid bin start index
        while (lo < hi) {
          const mid = (lo + hi + 1) >> 1;
          if (edges[mid] <= v) lo = mid;
          else hi = mid - 1;
        }
        // Clamp to the last bin if v equals the max edge
        const idx = Math.min(lo, edges.length - 2);
        newRow[startAs] = edges[idx];
        if (endAs) newRow[endAs] = edges[idx + 1];
      }

      return newRow;
    });
  }

  // Published histograms round the width but start at the extent minimum.
  // Only an explicit nice request moves the grid to multiples of the step.
  const step = params.step ?? computeStep(extent, maxbins, roundWidth);
  const origin = params.nice === true ? 0 : extent[0];
  const edge = linearEdges(origin, step);

  return data.map((row) => {
    const v = finiteNumber(row[field]);
    const newRow = { ...row };

    if (v === undefined) {
      newRow[startAs] = null;
      if (endAs) newRow[endAs] = null;
    } else {
      // The division can land a value on an edge one bin low or high (0.3 / 0.1
      // is 2.9999999999999996), so settle on the bin whose edges hold it.
      let k = Math.floor((v - origin) / step);
      if (edge(k) > v) k -= 1;
      else if (edge(k + 1) <= v) k += 1;
      newRow[startAs] = edge(k);
      if (endAs) newRow[endAs] = edge(k + 1);
    }

    return newRow;
  });
}
