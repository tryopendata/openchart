/**
 * Austin 311 service requests created in 2025, by city council district.
 *
 * Pulled from the OpenData mirror of the City of Austin's 311 requests
 * (austin/service-requests-311, public domain) on 2026-12-08. Columns used:
 * sr_location_council_district, created_date. `district` is a string, the
 * same type as the `district_number` property in the council district
 * boundaries (austin/council-districts), so the two join without conversion.
 * Requests with no council district are left out of `data` and counted in
 * `unassigned`.
 *
 * SQL:
 *   SELECT sr_location_council_district AS district, COUNT(*) AS requests
 *   FROM data
 *   WHERE created_date >= TIMESTAMP '2025-01-01'
 *     AND created_date < TIMESTAMP '2026-01-01'
 *   GROUP BY 1
 *   ORDER BY 1
 */
export const austin311ByDistrict = {
  source: 'Source: City of Austin, Austin 311 Public Data (2025)',
  url: 'https://data.austintexas.gov/resource/xwdj-i9he',
  /** Requests created in 2025 that fall in no council district. */
  unassigned: 8202,
  data: [
    { district: '1', requests: 39159 },
    { district: '2', requests: 29987 },
    { district: '3', requests: 35030 },
    { district: '4', requests: 28225 },
    { district: '5', requests: 27265 },
    { district: '6', requests: 13207 },
    { district: '7', requests: 25726 },
    { district: '8', requests: 19054 },
    { district: '9', requests: 48208 },
    { district: '10', requests: 24869 },
  ],
};
