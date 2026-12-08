/**
 * Reduces the counties atlas for the boundary guide while keeping its three
 * named objects on the same shared arcs.
 */
import { toMapTopology } from "@opendata-ai/openchart-engine";
import type { Topology } from "topojson-specification";
import countiesAtlas from "us-atlas/counties-10m.json";
import { type AtlasGeometry, coarsenTopology } from "./topology";

const atlas = toMapTopology(countiesAtlas, { rewind: false });

/** Read the area geometries of a collection from the installed counties atlas. */
function areasIn(objectKey: string): AtlasGeometry[] {
  const collection = atlas.objects[objectKey];
  if (collection?.type !== "GeometryCollection") {
    throw new Error(`The counties atlas needs a "${objectKey}" geometry collection.`);
  }
  return collection.geometries
    .filter((geometry) => geometry.type === "Polygon" || geometry.type === "MultiPolygon")
    .map((geometry) => ({ ...geometry, properties: geometry.properties ?? undefined }));
}

function guideTopology(): Topology {
  if (!atlas.transform) throw new Error("The counties atlas needs a coordinate transform.");
  const nation = areasIn("nation").map((geometry) => ({
    ...geometry,
    id: "US",
    properties: { ...geometry.properties, name: "United States" },
  }));
  const states = areasIn("states").filter(({ id }) => id === "23" || id === "33" || id === "50");
  const counties = areasIn("counties").filter(({ id }) => String(id).startsWith("50"));
  // Simplify the three groups together so a border can still share an arc across groups.
  const simplified = coarsenTopology(
    {
      type: "Topology",
      transform: atlas.transform,
      arcs: atlas.arcs,
      objects: {
        boundaries: { type: "GeometryCollection", geometries: [...nation, ...states, ...counties] },
      },
    },
    { object: "boundaries", tolerance: 0.25, relativeTolerance: 0.12, minArea: 0.06 },
  );
  const collection = simplified.objects.boundaries;
  if (collection?.type !== "GeometryCollection") {
    throw new Error('The reduced counties atlas needs a "boundaries" geometry collection.');
  }
  const { geometries } = collection;
  const countyStart = nation.length + states.length;
  return {
    ...simplified,
    objects: {
      nation: { type: "GeometryCollection", geometries: geometries.slice(0, nation.length) },
      states: {
        type: "GeometryCollection",
        geometries: geometries.slice(nation.length, countyStart),
      },
      counties: { type: "GeometryCollection", geometries: geometries.slice(countyStart) },
    },
  };
}

/**
 * The US outline, northern New England states and Vermont counties, with an ID added to the outline.
 * @throws If the atlas cannot supply the area collections or a coordinate transform.
 */
export const guideCountiesTopology = guideTopology();
