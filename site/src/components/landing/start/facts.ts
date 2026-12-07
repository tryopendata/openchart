/** The closing band's package and license facts, linked to their repository sources. */
import { site } from "../../../config";

export const installFacts = [
  {
    label: "ESM-only packages built on d3 modules",
    href: `${site.repo}/blob/main/packages/vanilla/package.json`,
  },
  { label: site.license, href: `${site.repo}/blob/main/LICENSE` },
];
