/** Formats what each app of the mixed consumer downloads. */

const kB = (bytes) => `${(bytes / 1024).toFixed(1)} kB`.padStart(10);

/**
 * One heading per app, then a line per family with its file count, minified size and gzip size.
 *
 * @param inspected - `inspectApp` results by app name.
 */
export function ledgerLines(inspected) {
  return Object.entries(inspected).flatMap(([name, { sizes }]) => [
    name,
    ...Object.entries(sizes).map(
      ([family, { files, minified, gzip }]) => `  ${family.padEnd(9)}${String(files).padStart(3)} files ${kB(minified)} ${kB(gzip)} gzip`,
    ),
  ]);
}
