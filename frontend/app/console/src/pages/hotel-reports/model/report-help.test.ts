import { describe, expect, it } from 'vitest';
import { reportColumnHelp } from './report-help';

const identity = (key: string) => key;

describe('report column help', () => {
  it('explains a column by the report it is in, since one word means different things in different reports', () => {
    const total = reportColumnHelp('revenue-daily', 'revenue', identity);
    const roomType = reportColumnHelp('by-room-type', 'revenue', identity);
    const services = reportColumnHelp('services', 'revenue', identity);
    expect(total?.meaning).toContain('Tiền phòng, dịch vụ');
    expect(roomType?.meaning).not.toBe(total?.meaning);
    expect(services?.meaning).not.toBe(total?.meaning);
  });

  it('leaves self-explanatory columns and unknown reports without a "?"', () => {
    expect(reportColumnHelp('revenue-daily', 'period', identity)).toBeUndefined();
    expect(reportColumnHelp('guests', 'name', identity)).toBeUndefined();
    expect(reportColumnHelp('a-report-added-later', 'revenue', identity)).toBeUndefined();
    expect(reportColumnHelp('toString', 'revenue', identity)).toBeUndefined();
    expect(reportColumnHelp(undefined, 'revenue', identity)).toBeUndefined();
  });

  it('explains every money and ratio column of the occupancy report', () => {
    for (const column of [
      'sold',
      'available',
      'occupancy',
      'adr',
      'revpar',
      'dayUse',
      'overnightRevenue',
      'dayUseRevenue',
    ])
      expect(reportColumnHelp('occupancy', column, identity), column).toBeDefined();
  });
});
