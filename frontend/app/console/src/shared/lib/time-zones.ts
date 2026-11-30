/**
 * C10: the hotel time zone is chosen, not typed. Property accepts any IANA region id (`ZoneId.getAvailableZoneIds`,
 * `Accommodation.requireTimeZone`); the choices are the IANA zones this runtime knows (`Intl.supportedValuesOf`),
 * each shown with its current UTC offset. A stored zone missing from that list stays selectable as it is.
 */
export function timeZoneOptions(current: string, at: Date = new Date()): { value: string; label: string }[] {
  const zones = Intl.supportedValuesOf('timeZone');
  const ids = current && !zones.includes(current) ? [current, ...zones] : zones;
  return ids.map((zone) => ({ value: zone, label: timeZoneLabel(zone, at) }));
}

/**
 * A zone as people read it: its UTC offset first, then the region and city without the id's underscores,
 * "(GMT+07:00) Asia / Ho Chi Minh", instead of the raw id "Asia/Ho_Chi_Minh".
 */
export function timeZoneLabel(zone: string, at: Date = new Date()): string {
  return `(${utcOffset(zone, at)}) ${zone.replaceAll('_', ' ').split('/').join(' / ')}`;
}

/** `GMT+07:00`, `GMT-03:30` or `GMT` for a zone at an instant; the bare id when the runtime cannot resolve it. */
function utcOffset(zone: string, at: Date): string {
  try {
    const name = new Intl.DateTimeFormat('en-US', { timeZone: zone, timeZoneName: 'longOffset' })
      .formatToParts(at)
      .find((part) => part.type === 'timeZoneName');
    return name?.value ?? zone;
  } catch {
    return zone;
  }
}
