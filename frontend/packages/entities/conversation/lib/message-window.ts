/** The API pages forward. Keep two server pages for the current conversation view. */
export async function readMessageWindow<T extends { id: string }>(
  readPage: (afterId?: string) => Promise<T[]>,
  pageSize: number,
  afterId?: string,
): Promise<{ items: T[]; startCursor: string | undefined }> {
  const pages: Array<{ items: T[]; cursor: string | undefined }> = [];
  const seen = new Set<string>();
  let cursor = afterId;
  while (true) {
    const items = await readPage(cursor);
    if (items.length) {
      pages.push({ items, cursor });
      if (pages.length > 2) pages.shift();
    }
    if (items.length < pageSize) break;
    const next = items[items.length - 1]!.id;
    if (next === cursor || seen.has(next)) throw new Error('Message pagination did not advance');
    seen.add(next);
    cursor = next;
  }
  return { items: pages.flatMap((page) => page.items), startCursor: pages[0]?.cursor ?? afterId };
}
