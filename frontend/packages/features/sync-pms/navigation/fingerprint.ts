import type { AriaNode, BrowserObservation, BrowserCandidate } from '@repo/shared/platform';
import type { NavigationEvidence } from '@repo/entities/pms-automation';
import { treeControls } from './tree';
import { screenSignature } from './screen';

export type MaskRule = { pattern: string; replacement: string };
const textFields = new Set(['name', 'text', 'value', 'placeholder']);
const sensitiveFields = new Set(['password', 'token', 'authorization', 'cookie']);

/** Exact semantic page state (execution guard); the separately validated snapshot retains current execution refs.
 * v3: frames carry their document URL; generated CSS paths are candidate data, not part of the tree. */
export const FINGERPRINT_VERSION = 'aria-semantic-v3';
export function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  return `{${Object.keys(value)
    .sort()
    .filter((key) => (value as Record<string, unknown>)[key] !== undefined)
    .map((key) => `${JSON.stringify(key)}:${canonicalJson((value as Record<string, unknown>)[key])}`)
    .join(',')}}`;
}

export async function fingerprint(
  observation: BrowserObservation,
  rules: MaskRule[] = [],
): Promise<NavigationEvidence> {
  const patterns = rules.map((rule) => ({ expression: new RegExp(rule.pattern, 'gu'), replacement: rule.replacement }));
  const redactText = (text: string) => {
    let result = text
      .normalize('NFC')
      .replace(/\s+/gu, ' ')
      .trim()
      .replace(/[\w.+-]+@[\w.-]+\.[A-Za-z]{2,}/gu, '[email]');
    for (const rule of patterns) result = result.replace(rule.expression, rule.replacement);
    return result;
  };
  const mask = (value: unknown, field = ''): unknown => {
    if (field === 'ref') return value;
    if (sensitiveFields.has(field.toLowerCase())) return '[redacted]';
    if (typeof value === 'string')
      return textFields.has(field) || field === 'children' || field === 'attribute' ? redactText(value) : value;
    // Attribute values (labels, titles, ids) are page text too.
    if (field === 'attributes' && value && typeof value === 'object')
      return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, mask(item, 'attribute')]));
    if (Array.isArray(value)) return value.map((item) => mask(item, field));
    if (value && typeof value === 'object')
      return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, mask(item, key)]));
    return value;
  };
  const frames = [...observation.frames].sort((a, b) => a.frameId - b.frameId);
  if (!frames.length || new Set(frames.map((frame) => frame.frameId)).size !== frames.length)
    throw new Error('NAVIGATION_INVALID_OBSERVATION');
  const snapshot = canonicalJson({
    version: FINGERPRINT_VERSION,
    frames: frames.map((frame) => ({ frameId: frame.frameId, url: frame.url, tree: mask(frame.tree) })),
  });
  const semantic = (value: unknown): unknown => {
    if (Array.isArray(value)) return value.map(semantic);
    if (value && typeof value === 'object')
      return Object.fromEntries(
        Object.entries(value)
          .filter(([key]) => key !== 'ref' && key !== 'frameId')
          .map(([key, item]) => [key, semantic(item)]),
      );
    return value;
  };
  const parsed = JSON.parse(snapshot) as { frames: Array<{ frameId: number; url: string; tree: AriaNode[] }> };
  const canonical = canonicalJson(semantic(parsed));
  // An icon control's place is read from the masked tree, as the server reads it back.
  const places = new Map(
    treeControls(parsed.frames).flatMap((control) =>
      control.ref && control.place ? [[`${control.frameId}:${control.ref}`, control.place] as const] : [],
    ),
  );
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(canonical));
  return {
    state: Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join(''),
    canonical,
    snapshot,
    screen: await screenSignature(parsed.frames),
    candidates: (mask(frames.flatMap((frame) => frame.candidates)) as BrowserCandidate[]).map((candidate) => {
      const place = places.get(`${candidate.frameId}:${candidate.ref}`);
      return place ? { ...candidate, place } : candidate;
    }),
  };
}
