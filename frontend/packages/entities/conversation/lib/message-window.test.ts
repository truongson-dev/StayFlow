import { describe, expect, it } from 'vitest';
import { readMessageWindow } from './message-window';

describe('conversation window', () => {
  it('keeps the newest two pages and reloads their content on resync', async () => {
    const rows = Array.from({ length: 13 }, (_, index) => ({ id: String(index), body: String(index) }));
    const load = async (after?: string) =>
      rows.slice(after ? Number(after) + 1 : 0, (after ? Number(after) + 1 : 0) + 5);
    const first = await readMessageWindow(load, 5);
    expect(first.items.map((item) => item.id)).toEqual(['5', '6', '7', '8', '9', '10', '11', '12']);
    expect(first.startCursor).toBe('4');
    rows[8]!.body = 'edited';
    rows.push({ id: '13', body: 'new' });
    const refreshed = await readMessageWindow(load, 5, first.startCursor);
    expect(refreshed.items.find((item) => item.id === '8')?.body).toBe('edited');
    expect(refreshed.items.at(-1)?.id).toBe('13');
  });
  it('keeps both full pages when the final request is empty', async () => {
    const rows = Array.from({ length: 10 }, (_, index) => ({ id: String(index) }));
    const result = await readMessageWindow(
      async (after) => rows.slice(after ? Number(after) + 1 : 0, (after ? Number(after) + 1 : 0) + 5),
      5,
    );
    expect(result.items).toHaveLength(10);
    expect(result.startCursor).toBeUndefined();
  });
  it('stops malformed cursors instead of fetching forever', async () => {
    await expect(readMessageWindow(async () => [{ id: 'same' }], 1)).rejects.toThrow('did not advance');
  });
});
