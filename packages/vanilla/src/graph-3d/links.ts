/**
 * Per-link three.js objects.
 *
 * Same reason as `nodes.ts`: `linkOpacity` is a single global number in
 * 3d-force-graph, so per-edge hover dimming needs each link to own its
 * material. (An rgba `linkColor` IS honoured for per-link opacity — see
 * `../graph-3d/README` notes in the RFC report — but changing it only takes
 * effect on a `refresh()`, which rebuilds every link object. That is exactly
 * what hover must not do.)
 *
 * Two shapes: a `Line` (constant screen width, cheap) and a cylinder `Mesh`
 * (true world-space width, needed when `edgeWidth` is encoded). Above
 * `LINK_WIDTH_MAX_EDGES` the mount stays on lines and maps `edgeWidth` to a
 * resting alpha instead.
 *
 * Positioning: three-forcegraph's own tick loop positions custom `Line` and
 * `Mesh` link objects generically (it branches on `obj.type` and, for meshes,
 * on the geometry already being a `CylinderGeometry`). The mount still installs
 * a `linkPositionUpdate` because dashed lines need `computeLineDistances()`
 * after every move, which the library's path does not call.
 */

import type { CompiledGraphEdge } from '@opendata-ai/openchart-engine';
import {
  BufferAttribute,
  BufferGeometry,
  CylinderGeometry,
  Line,
  LineBasicMaterial,
  LineDashedMaterial,
  Matrix4,
  Mesh,
  MeshLambertMaterial,
  Vector2,
  Vector3,
} from 'three';
import { materialPaint } from './material-paint';

/** Above this edge count `edgeWidth` maps to opacity steps, not cylinder radius. */
export const LINK_WIDTH_MAX_EDGES = 2000;
/** Cylinder tessellation for width-encoded edges. */
const CYLINDER_SEGMENTS = 6;
/** Dash geometry in world units for `edgeStyle: 'dashed' | 'dotted'`. */
const DASH = { dashed: { dash: 6, gap: 4 }, dotted: { dash: 1.5, gap: 3 } };

/** A link's scene object plus the resources the mount must dispose. */
export interface LinkObject3D {
  object: Line | Mesh;
  geometry: BufferGeometry | CylinderGeometry;
  material: LineBasicMaterial | LineDashedMaterial | MeshLambertMaterial;
  /** The stroke's own alpha, multiplied into every opacity the mount writes. */
  paintAlpha: number;
  /** True when the material needs `computeLineDistances()` after every move. */
  dashed: boolean;
}

/** True when `edge` asks for a dashed or dotted line material. */
function isDashed(edge: CompiledGraphEdge): boolean {
  return edge.style === 'dashed' || edge.style === 'dotted';
}

/** Cylinder radius for a width-encoded edge. */
function cylinderRadius(edge: CompiledGraphEdge): number {
  return Math.max(edge.strokeWidth, 0.1) / 2;
}

function buildCylinder(edge: CompiledGraphEdge): CylinderGeometry {
  const r = cylinderRadius(edge);
  const geometry = new CylinderGeometry(r, r, 1, CYLINDER_SEGMENTS, 1, false);
  // Match the library's cylinder convention: origin at the start point,
  // length along +z, so its tick loop can position with scale.z + lookAt.
  geometry.applyMatrix4(new Matrix4().makeTranslation(0, 0.5, 0));
  geometry.applyMatrix4(new Matrix4().makeRotationX(Math.PI / 2));
  return geometry;
}

/**
 * A WebGL line is one device pixel wide. When a nearly horizontal or
 * vertical segment straddles a pixel boundary, MSAA can halve the contrast
 * along its entire length. Center that axis in a pixel, keeping the real
 * geometry for picking, the force layout and dash distances. Only align
 * endpoints within a pixel of their shared center along that axis.
 */
function alignThinLink(material: LineBasicMaterial): void {
  const size = new Vector2();
  const midpoint = new Vector3();
  material.onBeforeRender = (renderer, _scene, _camera, geometry) => {
    renderer.getDrawingBufferSize(size);
    if (geometry.boundingSphere) midpoint.copy(geometry.boundingSphere.center);
  };
  material.onBeforeCompile = (shader) => {
    shader.uniforms.graphSize = { value: size };
    shader.uniforms.linkCenter = { value: midpoint };
    shader.vertexShader = `uniform vec2 graphSize;
      uniform vec3 linkCenter;
      ${shader.vertexShader}`.replace(
      '#include <project_vertex>',
      `#include <project_vertex>
      vec4 other = projectionMatrix * modelViewMatrix * vec4(2.0 * linkCenter - position, 1.0);
      if (gl_Position.w > 0.0 && other.w > 0.0) {
        vec2 p = (gl_Position.xy / gl_Position.w + 1.0) * graphSize * 0.5;
        vec2 q = (other.xy / other.w + 1.0) * graphSize * 0.5;
        vec2 center = floor((p + q) * 0.5) + 0.5;
        vec2 aligned = mix(center, p, step(vec2(2.0), abs(p - q)));
        gl_Position.xy = (aligned * 2.0 / graphSize - 1.0) * gl_Position.w;
      }`,
    );
  };
}

function buildLineMaterial(
  edge: CompiledGraphEdge,
  color: string,
  opacity: number,
): LineBasicMaterial | LineDashedMaterial {
  const params = {
    color,
    transparent: true,
    opacity,
    depthWrite: false,
  };
  const dash = edge.style === 'solid' ? undefined : DASH[edge.style];
  const material = dash
    ? new LineDashedMaterial({ ...params, dashSize: dash.dash, gapSize: dash.gap })
    : new LineBasicMaterial(params);
  alignThinLink(material);
  return material;
}

/**
 * Build the scene object for one compiled edge.
 *
 * @param useWidth - Render a cylinder of `edge.strokeWidth` instead of a line.
 * @param restingAlpha - Starting emphasis alpha; the material starts at this
 *   times the stroke's own alpha (the emphasis pass retargets it).
 */
export function createLinkObject(
  edge: CompiledGraphEdge,
  useWidth: boolean,
  restingAlpha: number,
): LinkObject3D {
  const paint = materialPaint(edge.stroke);
  const opacity = restingAlpha * paint.alpha;
  if (useWidth) {
    const geometry = buildCylinder(edge);
    const material = new MeshLambertMaterial({
      color: paint.color,
      transparent: true,
      opacity,
      depthWrite: false,
    });
    return {
      object: new Mesh(geometry, material),
      geometry,
      material,
      paintAlpha: paint.alpha,
      dashed: false,
    };
  }

  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(2 * 3), 3));
  const material = buildLineMaterial(edge, paint.color, opacity);
  return {
    object: new Line(geometry, material),
    geometry,
    material,
    paintAlpha: paint.alpha,
    dashed: isDashed(edge),
  };
}

/**
 * Re-apply compiled visuals to an existing link object, in place.
 *
 * The visual-only update path must not touch `graphData()`, and it cannot swap
 * the scene object either: the library binds objects to datums by identity, so
 * a replacement object would never reach the scene. Geometry and material CAN
 * be swapped under the same object, which is what a changed cylinder radius or
 * a changed dash pattern needs; the old resource is disposed here.
 *
 * The shape class (line vs cylinder) is the one thing that cannot change in
 * place — see {@link linkShapeMatches}. Opacity is left to the mount's next
 * paint, which composes the new `paintAlpha`.
 */
export function applyLinkVisuals(
  obj: LinkObject3D,
  edge: CompiledGraphEdge,
  useWidth: boolean,
): void {
  const paint = materialPaint(edge.stroke);
  obj.material.color.set(paint.color);
  obj.paintAlpha = paint.alpha;

  if (useWidth) {
    const r = cylinderRadius(edge);
    if ((obj.geometry as CylinderGeometry).parameters.radiusTop === r) return;
    const next = buildCylinder(edge);
    (obj.object as Mesh).geometry = next;
    obj.geometry.dispose();
    obj.geometry = next;
    return;
  }

  const dashed = isDashed(edge);
  const current = obj.material as LineDashedMaterial;
  const dash = dashed ? DASH[edge.style as 'dashed' | 'dotted'] : null;
  const sameDash =
    dashed === obj.dashed &&
    (dash === null || (current.dashSize === dash.dash && current.gapSize === dash.gap));
  if (sameDash) return;

  // Carry the live opacity across so a style change mid-hover doesn't flash;
  // the emphasis pass retargets it on the next paint anyway.
  const next = buildLineMaterial(edge, paint.color, obj.material.opacity);
  (obj.object as Line).material = next;
  obj.material.dispose();
  obj.material = next;
  obj.dashed = dashed;
  if (dashed) (obj.object as Line).computeLineDistances();
}

/**
 * Whether an existing link object still has the right shape class for the
 * current `useLinkWidth` setting. A mismatch means the object has to be rebuilt
 * through `graphData()`, because the scene binding is by object identity.
 */
export function linkShapeMatches(obj: LinkObject3D, useWidth: boolean): boolean {
  return useWidth ? obj.object instanceof Mesh : obj.object instanceof Line;
}

/**
 * Write a straight segment into a line link's position buffer.
 *
 * Returns true when it handled the object (the mount reports that back to
 * `linkPositionUpdate` so the library skips its own pass); false for cylinder
 * meshes, which the library positions correctly on its own.
 */
export function updateLinkPosition(
  obj: LinkObject3D,
  start: { x: number; y: number; z: number },
  end: { x: number; y: number; z: number },
): boolean {
  if (!(obj.object instanceof Line)) return false;
  const attr = obj.geometry.getAttribute('position') as BufferAttribute;
  const a = attr.array as Float32Array;
  a[0] = start.x;
  a[1] = start.y || 0;
  a[2] = start.z || 0;
  a[3] = end.x;
  a[4] = end.y || 0;
  a[5] = end.z || 0;
  attr.needsUpdate = true;
  obj.geometry.computeBoundingSphere();
  // A dashed material renders nothing until line distances exist, and they go
  // stale on every tick because the endpoints move.
  if (obj.dashed) (obj.object as Line).computeLineDistances();
  return true;
}

/**
 * Park a link object on a fixed segment, outside the library's tick loop.
 *
 * `updateLinkPosition` deliberately reports cylinders back to the library, which
 * owns their placement. An exit ghost has left the data binding, so nothing
 * positions it any more and both shape classes have to be handled here.
 */
export function placeGhostLink(
  obj: LinkObject3D,
  start: { x: number; y: number; z: number },
  end: { x: number; y: number; z: number },
): void {
  if (updateLinkPosition(obj, start, end)) return;
  const mesh = obj.object as Mesh;
  mesh.position.set(start.x, start.y, start.z);
  mesh.lookAt(end.x, end.y, end.z);
  mesh.scale.z = Math.hypot(end.x - start.x, end.y - start.y, end.z - start.z);
}

/** Dispose every GPU resource this link object owns. */
export function disposeLinkObject(obj: LinkObject3D): void {
  obj.geometry.dispose();
  obj.material.dispose();
}

/**
 * Resting alpha per edge when `edgeWidth` is encoded but the graph is too big
 * for cylinders: map the compiled stroke width onto four opacity steps between
 * `min` and 1. Quantized so a hairball reads as tiers rather than noise.
 */
export function widthAsAlpha(edges: CompiledGraphEdge[], min = 0.15): Map<number, number> {
  const out = new Map<number, number>();
  if (edges.length === 0) return out;
  let lo = Number.POSITIVE_INFINITY;
  let hi = Number.NEGATIVE_INFINITY;
  for (const e of edges) {
    if (e.strokeWidth < lo) lo = e.strokeWidth;
    if (e.strokeWidth > hi) hi = e.strokeWidth;
  }
  const span = hi - lo;
  for (let i = 0; i < edges.length; i++) {
    const t = span > 0 ? (edges[i].strokeWidth - lo) / span : 1;
    const step = Math.round(t * 3) / 3;
    out.set(i, min + (1 - min) * step);
  }
  return out;
}
