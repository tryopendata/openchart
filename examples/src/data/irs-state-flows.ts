/**
 * The 15 largest state-to-state moves in the 2022-23 IRS filing year, in
 * tax-filer exemptions (a proxy for people) and returns (a proxy for
 * households). One row per origin-destination pair, largest first. Four
 * corridors appear in both directions (California and Texas, New York and New
 * Jersey, Florida and Georgia, Florida and Texas), which a flow map draws as
 * two arcs bowing apart.
 *
 * VERIFIED 2026-12-10 against the OpenData dataset `irs/state-migration` (view
 * `all`): inflow rows for filing year 2022-2023 with origin and destination
 * state FIPS codes 1 to 56, origin != destination, exemptions > 0, ordered by
 * exemptions. California to Texas is the largest at 82,481 people. Counts come
 * from address changes on individual tax returns, so they approximate people
 * moving between states, not a census of them.
 */
export const irsStateFlows = {
  source: 'Source: IRS Statistics of Income, State-to-State Migration Data',
  url: 'https://www.irs.gov/statistics/soi-tax-stats-migration-data',
  year: '2022-23',
  data: [
    { from: 'California', to: 'Texas', people: 82481, households: 44417 },
    { from: 'New York', to: 'New Jersey', people: 73471, households: 43699 },
    { from: 'New York', to: 'Florida', people: 71476, households: 43187 },
    { from: 'Florida', to: 'Georgia', people: 50483, households: 28263 },
    { from: 'California', to: 'Arizona', people: 47885, households: 28402 },
    { from: 'California', to: 'Nevada', people: 43801, households: 26210 },
    { from: 'Florida', to: 'Texas', people: 41655, households: 24196 },
    { from: 'Texas', to: 'California', people: 41232, households: 24970 },
    { from: 'Georgia', to: 'Florida', people: 40689, households: 23475 },
    { from: 'New Jersey', to: 'New York', people: 38722, households: 26793 },
    { from: 'California', to: 'Washington', people: 38093, households: 24625 },
    { from: 'New York', to: 'Pennsylvania', people: 35081, households: 20643 },
    { from: 'Texas', to: 'Florida', people: 35016, households: 20050 },
    { from: 'Florida', to: 'North Carolina', people: 34859, households: 20553 },
    { from: 'New Jersey', to: 'Florida', people: 34761, households: 20113 },
  ],
};
