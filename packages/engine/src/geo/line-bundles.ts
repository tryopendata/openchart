import { arcCubic, cubicPoint, type LinePathGeometry, type ScreenPoint } from './line-geometry';

/** A feature key or the projected coordinate before the line's end gap. */
type AnchorKey = string | ScreenPoint;

export interface BundleInput {
  key: string;
  startAnchor: AnchorKey;
  endAnchor: AnchorKey;
  start: ScreenPoint;
  end: ScreenPoint;
  strokeWidth: number;
  /** Pixels removed along the chord at each end before bundling. */
  gap?: number;
}

export interface BundleResult {
  cubic: NonNullable<LinePathGeometry['cubic']>;
  bundled: boolean;
}

interface Member {
  index: number;
  point: ScreenPoint;
  angle: number;
  chord: number;
  width: number;
  key: string;
  gap: number;
}

interface CoordinateGroup {
  anchor: ScreenPoint;
  members: Member[];
  order: number;
}

interface Cluster {
  members: Member[];
  atStart: boolean;
}

interface Trunk {
  center: ScreenPoint;
  axis: ScreenPoint;
  length: number;
  width: number;
}

const ANCHOR_TOLERANCE = 0.5;
const MAX_NEIGHBOR_ANGLE = (35 * Math.PI) / 180;
const MAX_CLUSTER_SPAN = (70 * Math.PI) / 180;
const FULL_TURN = 2 * Math.PI;
const CROSSING_STEPS = 32;

/** Group feature keys exactly and coordinate anchors within half a screen pixel. */
function groupMembers(lines: BundleInput[], atStart: boolean): Member[][] {
  const groups: Member[][] = [];
  const features = new Map<string, Member[]>();
  const cells = new Map<string, CoordinateGroup[]>();
  for (const [index, line] of lines.entries()) {
    const anchor = atStart ? line.startAnchor : line.endAnchor;
    const point = atStart ? line.start : line.end;
    const other = atStart ? line.end : line.start;
    const dx = other.x - point.x;
    const dy = other.y - point.y;
    const member = {
      index,
      point,
      angle: Math.atan2(dy, dx),
      chord: Math.hypot(dx, dy),
      width: line.strokeWidth,
      key: line.key,
      gap: line.gap ?? 0,
    };
    if (typeof anchor === 'string') {
      const group = features.get(anchor);
      if (group) group.push(member);
      else {
        const members = [member];
        groups.push(members);
        features.set(anchor, members);
      }
      continue;
    }

    // Index representatives so a map with many distinct coordinates does
    // not compare every endpoint to every other one.
    const x = Math.floor(anchor.x / ANCHOR_TOLERANCE);
    const y = Math.floor(anchor.y / ANCHOR_TOLERANCE);
    let group: CoordinateGroup | undefined;
    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        for (const candidate of cells.get(`${x + dx},${y + dy}`) ?? []) {
          // Choose the earliest representative so later groups cannot split
          // repeated coordinates that already matched it.
          if (
            (!group || candidate.order < group.order) &&
            Math.hypot(candidate.anchor.x - anchor.x, candidate.anchor.y - anchor.y) <=
              ANCHOR_TOLERANCE
          )
            group = candidate;
        }
      }
    }
    if (group) group.members.push(member);
    else {
      const members = [member];
      const coordinateGroup = { anchor, members, order: groups.length };
      groups.push(members);
      const cellKey = `${x},${y}`;
      const cell = cells.get(cellKey);
      if (cell) cell.push(coordinateGroup);
      else cells.set(cellKey, [coordinateGroup]);
    }
  }
  return groups;
}

/** Start the greedy sweep after the largest angular gap, across the ±π seam if needed. */
function angleClusters(members: Member[], atStart: boolean): Member[][] {
  members.sort((a, b) => {
    // Reverse ties for fan-in: opposite normals should place coincident
    // routes in the same physical order at both ends.
    const keyOrder = a.key < b.key ? -1 : a.key > b.key ? 1 : 0;
    return a.angle - b.angle || (atStart ? keyOrder : -keyOrder);
  });
  let first = 0;
  let largestGap = members[0].angle + FULL_TURN - members[members.length - 1].angle;
  for (let i = 1; i < members.length; i++) {
    const gap = members[i].angle - members[i - 1].angle;
    if (gap > largestGap) {
      first = i;
      largestGap = gap;
    }
  }

  const clusters: Member[][] = [];
  let cluster: Member[] = [];
  let firstAngle = 0;
  let previousAngle = 0;
  for (let step = 0; step < members.length; step++) {
    const i = first + step;
    const member = members[i % members.length];
    const angle = member.angle + (i >= members.length ? FULL_TURN : 0);
    if (
      !cluster.length ||
      angle - previousAngle > MAX_NEIGHBOR_ANGLE + 1e-12 ||
      angle - firstAngle > MAX_CLUSTER_SPAN + 1e-12
    ) {
      cluster = [];
      clusters.push(cluster);
      firstAngle = angle;
    }
    cluster.push(member);
    previousAngle = angle;
  }
  return clusters;
}

function stackCluster({ members, atStart }: Cluster, results: BundleResult[]): Trunk {
  let width = 0;
  let shortestChord = Infinity;
  let dx = 0;
  let dy = 0;
  let x = 0;
  let y = 0;
  const weighted = members.some(({ width }) => width > 0);
  for (const member of members) {
    const weight = weighted ? member.width : 1;
    dx += Math.cos(member.angle) * weight;
    dy += Math.sin(member.angle) * weight;
    x += member.point.x / members.length;
    y += member.point.y / members.length;
    width += member.width;
    shortestChord = Math.min(shortestChord, member.chord);
  }
  const direction = Math.atan2(dy, dx);
  const ux = Math.cos(direction);
  const uy = Math.sin(direction);
  let edge = -width / 2;
  const slices = members.map((member) => {
    const offset = edge + member.width / 2;
    edge += member.width;
    return { member, offset };
  });
  let shift = 0;
  for (const {
    member: { point, angle, gap },
    offset,
  } of slices) {
    // Keep the whole cross-section at least one end gap from each anchor,
    // even though the chord gaps point in different directions.
    const along = Math.cos(angle - direction);
    const projection = (x - point.x) * ux + (y - point.y) * uy + gap * along;
    // An uneven slice can also land past its anchor along its own chord.
    const dx = x - point.x - uy * offset;
    const dy = y - point.y + ux * offset;
    const chordDepth = dx * Math.cos(angle) + dy * Math.sin(angle) + gap;
    shift = Math.max(shift, gap - projection, -chordDepth / along);
  }
  x += ux * shift;
  y += uy * shift;
  // With a length based on the shortest chord, the 45% cap holds for every member.
  const length = 0.3 * shortestChord;
  for (const { member, offset } of slices) {
    // Start each slice on the same perpendicular to give the trunk no gaps.
    const point = { x: x - uy * offset, y: y + ux * offset };
    const control = { x: point.x + ux * length, y: point.y + uy * length };
    const result = results[member.index];
    result.cubic[atStart ? 0 : 3] = point;
    result.cubic[atStart ? 1 : 2] = control;
    result.bundled = true;
  }
  return { center: { x, y }, axis: { x: ux, y: uy }, length, width };
}

function inTrunk(x: number, y: number, trunk: Trunk): boolean {
  const dx = x - trunk.center.x;
  const dy = y - trunk.center.y;
  const along = dx * trunk.axis.x + dy * trunk.axis.y;
  const across = dy * trunk.axis.x - dx * trunk.axis.y;
  return (
    along >= -1e-9 && along <= trunk.length + 1e-9 && Math.abs(across) <= trunk.width / 2 + 1e-9
  );
}

function curvesCross(a: ScreenPoint[], b: ScreenPoint[], trunk: Trunk, other?: Trunk): boolean {
  for (let i = 1; i < a.length; i++) {
    const p = a[i - 1];
    const vx = a[i].x - p.x;
    const vy = a[i].y - p.y;
    for (let j = 1; j < b.length; j++) {
      const q = b[j - 1];
      const wx = b[j].x - q.x;
      const wy = b[j].y - q.y;
      const denominator = vx * wy - vy * wx;
      if (denominator === 0) continue;
      const dx = q.x - p.x;
      const dy = q.y - p.y;
      const t = (dx * wy - dy * wx) / denominator;
      const s = (dx * vy - dy * vx) / denominator;
      // Skip touches at flow endpoints. Interior sample endpoints are
      // checked by the segment that starts there.
      if (t < 0 || t >= 1 || s < 0 || s >= 1 || (i === 1 && t === 0) || (j === 1 && s === 0))
        continue;
      const x = p.x + vx * t;
      const y = p.y + vy * t;
      if (!inTrunk(x, y, trunk) && (!other || !inTrunk(x, y, other))) return true;
    }
  }
  return false;
}

function crossingMember(
  { members }: Cluster,
  trunk: Trunk,
  otherTrunks: Map<number, Trunk>,
  samples: (index: number) => ScreenPoint[],
): Member | undefined {
  for (let i = 1; i < members.length; i++) {
    const a = members[i];
    for (let j = 0; j < i; j++) {
      const b = members[j];
      const other = otherTrunks.get(a.index);
      if (
        curvesCross(
          samples(a.index),
          samples(b.index),
          trunk,
          other === otherTrunks.get(b.index) ? other : undefined,
        )
      ) {
        return a.chord < b.chord ? a : b;
      }
    }
  }
}

function eligibleClusters(members: Member[], atStart: boolean): Cluster[] {
  if (members.length < 2) return [];
  return angleClusters(members, atStart)
    .filter((cluster) => cluster.length >= 2)
    .map((members) => ({ members, atStart }));
}

/** Return one cubic per line, in input order, after independently bundling both ends. */
export function bundleLines(lines: BundleInput[]): BundleResult[] {
  const clusters: Cluster[] = [];
  for (const atStart of [true, false]) {
    for (const members of groupMembers(lines, atStart)) {
      if (members.length < 2) continue;
      for (const cluster of angleClusters(members, atStart)) {
        const width = cluster.reduce((sum, { width }) => sum + width, 0);
        const eligible = cluster.filter(({ chord }) => chord >= 4 * width);
        clusters.push(...eligibleClusters(eligible, atStart));
      }
    }
  }

  // Both ends contribute to the evaluated curve. After removing a member,
  // rebuild before looking for another crossing.
  for (;;) {
    const results = lines.map(({ start, end }) => ({
      cubic: arcCubic(start, end),
      bundled: false,
    }));
    const startTrunks = new Map<number, Trunk>();
    const endTrunks = new Map<number, Trunk>();
    const trunks = clusters.map((cluster) => {
      const trunk = stackCluster(cluster, results);
      const map = cluster.atStart ? startTrunks : endTrunks;
      for (const { index } of cluster.members) map.set(index, trunk);
      return trunk;
    });
    const sampled = new Map<number, ScreenPoint[]>();
    const samples = (index: number) => {
      const cached = sampled.get(index);
      if (cached) return cached;
      const points = Array.from({ length: CROSSING_STEPS + 1 }, (_, step) =>
        cubicPoint(results[index].cubic, step / CROSSING_STEPS),
      );
      sampled.set(index, points);
      return points;
    };
    let crossing = false;
    for (const [i, cluster] of clusters.entries()) {
      const member = crossingMember(
        cluster,
        trunks[i],
        cluster.atStart ? endTrunks : startTrunks,
        samples,
      );
      if (!member) continue;
      const remaining = cluster.members.filter(({ index }) => index !== member.index);
      clusters.splice(i, 1, ...eligibleClusters(remaining, cluster.atStart));
      crossing = true;
      break;
    }
    if (!crossing) return results;
  }
}
