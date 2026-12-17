/** Paired publication colors used to exercise the public compilers in both modes. */
import type { ThemeConfig } from '@opendata-ai/openchart-core';

function pair(light: string, dark: string) {
  const right = dark.split(' ');
  return light.split(' ').map((hex, i) => ({ light: `#${hex}`, dark: `#${right[i]}` }));
}

/** The review palette as an authored override, independent of the library defaults. */
export const publicationTheme = {
  colors: {
    categorical: pair(
      '0066a7 9b6d1d 0b4c39 83628d 4d5c1d 6e1957',
      '75c2f2 fecf7e 1f9a7c f8d6fa 9bb272 af639d',
    ),
    categoricalFill: pair(
      '2278ae b08652 06593f 987e9c 5a6725 6c345b',
      '67b6e7 fcc48e 449171 eacff5 9aa35d a16691',
    ),
    sequential: {
      blue: pair(
        'e2eff5 b7d8ea 84bbd9 509bc5 2176a9 08456e',
        'd4e9f5 afd6ee 84bbdb 5095be 367da9 1d6591',
      ),
    },
    defaultSequential: 'blue',
  },
} satisfies ThemeConfig;
