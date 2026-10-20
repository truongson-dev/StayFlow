import { expect, it } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';

const root = new URL('../../', import.meta.url).pathname;

function sources(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) return entry.name === 'node_modules' ? [] : sources(path);
    return /\.tsx?$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name) ? [path] : [];
  });
}

/** The text of every `useQuery(...)` call that spreads the account's own access. */
function accessQueries(source: string): string[] {
  const calls: string[] = [];
  for (const match of source.matchAll(/useQuery\(/g)) {
    const start = match.index + match[0].length;
    let depth = 1;
    let end = start;
    while (depth > 0 && end < source.length) {
      const character = source[end++];
      if (character === '(') depth++;
      else if (character === ')') depth--;
    }
    const call = source.slice(start, end);
    if (call.includes('myAccessQueryOptions(')) calls.push(call);
  }
  return calls;
}

it('never reads the account own access on a timer: it is shown again after a refresh, a focus or its own change', () => {
  const files = ['app', 'packages'].flatMap((folder) => sources(join(root, folder)));
  const reads = files.flatMap((file) => accessQueries(readFileSync(file, 'utf8')).map((call) => ({ file, call })));
  // The scan must keep finding the screens that read it, or it would pass by looking at nothing.
  expect(reads.length).toBeGreaterThanOrEqual(8);
  expect(
    reads
      .filter(({ call }) =>
        call.replace('refetchInterval: foreground ? retryFailedAccessRead : false', '').includes('refetchInterval'),
      )
      .map(({ file }) => relative(root, file)),
  ).toEqual([]);
});
