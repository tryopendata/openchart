# Custom boundary assets

Boundaries that no installed atlas (us-atlas, world-atlas) ships live here, one asset per geography. Each asset is two files:

- `<name>.topo.json`: the geometry as compact TopoJSON, quantized (`quantization=1e5`), with stable object names and feature `id`s set to the join key. `site/biome.json` ignores `*.json` in this folder, so the formatter never expands it; keep it minified.
- `<name>.ts`: a small wrapper that imports the JSON and exports it typed for `geo.features`. Its header comment records where the geometry came from and how it was made, so the asset can be rebuilt:
  - the source URL and the boundary vintage
  - the date it was downloaded
  - the exact conversion command (mapshaper via `npx`, which is not a dependency)
  - the object names and the id field
  - the minified size of the `.topo.json` in bytes

Cast the import the way `../geography.ts` does with the atlases (`as unknown as Topology`), because TypeScript widens JSON modules to plain strings and arrays.

Downloads and intermediate files stay outside the repository; commit only the simplified `.topo.json` and its wrapper. Cite the geometry through `sourceWithGeography` in `../sources.ts`, adding an entry to `GEOGRAPHY_SOURCE` for a new source.
