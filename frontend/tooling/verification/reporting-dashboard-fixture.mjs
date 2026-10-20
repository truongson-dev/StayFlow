/**
 * The dashboard of a hotel with nothing counted yet, in the backend's own shape. A page that only needs the dashboard
 * to load answers this; a refusal would be a server failure the app rightly counts as its own.
 */
export function emptyDashboardFixture(date = new Date().toISOString().slice(0, 10)) {
  return {
    date,
    kpi: {
      from: date,
      to: date,
      sold: 0,
      available: 0,
      revenue: 0,
      occupancy: 0,
      adr: 0,
      revpar: 0,
      dayUse: 0,
      dayUseRevenue: 0,
      days: [],
    },
    rooms: { total: 0, byStatus: {}, byBusinessState: {} },
    exceptions: [],
    attention: { items: [] },
    revenue: [],
    sources: [],
  };
}
