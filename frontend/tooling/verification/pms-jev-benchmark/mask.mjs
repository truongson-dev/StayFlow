import { createHmac } from 'node:crypto';

/**
 * Deterministic PII masker for PMS fixtures. Equal input values map to equal
 * pseudonyms under one key, so masking never creates or hides a difference
 * between two captures of the same screen. Phones and identity numbers keep
 * their shape (a later engine phase must still be able to recognize them);
 * every pseudonym is registered so leaks can be counted by kind afterwards.
 * Originals are never returned or logged.
 */
const EMAIL = String.raw`[\w.+-]+@[\w-]+(?:\.[\w-]+)*\.[A-Za-z]{2,}`;
// Vietnamese numbers have 9 digits after +84/84/0 since 2018. A hyphen or word
// character next to a match means a longer token (UUID, element id), not PII,
// and a following " 1 ngày" must stay outside a phone.
const PHONE = String.raw`(?<![\w+-])(?:\+84|84|0)(?:[ .-]?\d){9}(?![\w-])`;
const CARD = String.raw`(?<![\w-])\d(?:[ -]?\d){12,18}(?![\w-])`;
const ID_NUMBER = String.raw`(?<![\w-])(?:\d{12}|\d{9})(?![\w-])`;
const PASSPORT = String.raw`(?<![\w-])[A-Z]\d{7}(?![\w-])`;
const PATTERNS = [
  ['email', EMAIL],
  ['phone', PHONE],
  ['card', CARD],
  ['id', ID_NUMBER],
  ['passport', PASSPORT],
];

const escape = (value) => value.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');
/** NFC and NFD spellings plus upper case: vendors render Vietnamese text in either form. */
function spellings(value) {
  const forms = new Set();
  for (const base of [value, value.toUpperCase(), value.toLowerCase()])
    for (const form of ['NFC', 'NFD']) forms.add(base.normalize(form));
  return [...forms];
}

export function createMasker({ key, secrets = [], names = [] }) {
  if (typeof key !== 'string' || key.length < 16) throw new Error('Masking key must have at least 16 characters');
  const originals = new Set();
  const registry = new Map();
  const literal = new Map();
  for (const [kind, values] of [
    ['secret', secrets],
    ['name', names],
  ])
    for (const value of values) {
      if (typeof value !== 'string' || value.trim().length < 2) continue;
      for (const spelling of spellings(value.trim())) {
        if (!literal.has(spelling)) literal.set(spelling, { kind, canonical: value.trim().normalize('NFC') });
        originals.add(spelling);
      }
    }
  const literals = [...literal.keys()].sort((a, b) => b.length - a.length).map(escape);
  const expression = new RegExp(
    [
      ...(literals.length ? [`(?<literal>${literals.join('|')})`] : []),
      ...PATTERNS.map(([k, p]) => `(?<${k}>${p})`),
    ].join('|'),
    'gu',
  );
  const stream = (kind, value) => createHmac('sha256', key).update(`${kind}\0${value}`).digest();
  /** Replaces digits after an unchanged prefix (a phone keeps +84/84/0), keeping separators. */
  const digits = (kind, value, keep = 0) => {
    const bytes = stream(kind, value);
    let index = 0;
    return value.slice(0, keep) + value.slice(keep).replace(/\d/gu, () => String(bytes[index++ % bytes.length] % 10));
  };
  const letters = (kind, value, length) =>
    Array.from(stream(kind, value).subarray(0, length), (byte) => String.fromCharCode(65 + (byte % 26))).join('');
  const pseudonym = (kind, original) => {
    if (registry.has(original)) return original;
    originals.add(original);
    let result;
    // A secret made of digits (a phone-number username) stays digits, as the engine must still find it.
    if (kind === 'secret')
      result = /^\d+$/u.test(original) ? digits(kind, original) : `masked-${letters(kind, original, 6).toLowerCase()}`;
    else if (kind === 'name') result = `Khách ${letters(kind, original, 4)}`;
    else if (kind === 'email') result = `user-${letters(kind, original, 6).toLowerCase()}@example.invalid`;
    else if (kind === 'passport') result = `X${digits(kind, original.slice(1))}`;
    else if (kind === 'phone') result = digits(kind, original, /^(?:\+84|84|0)/u.exec(original)[0].length);
    else result = digits(kind, original);
    registry.set(result, kind);
    return result;
  };
  const text = (value) =>
    value.replace(expression, (match, ...rest) => {
      const groups = rest.at(-1);
      if (groups.literal !== undefined) {
        const entry = literal.get(match);
        const result = pseudonym(entry.kind, entry.canonical);
        // Keep an upper-case rendering upper-case; the pseudonym itself stays per value.
        if (entry.kind !== 'name' || match !== match.toUpperCase() || match === match.toLowerCase()) return result;
        registry.set(result.toUpperCase(), entry.kind);
        return result.toUpperCase();
      }
      const kind = PATTERNS.find(([name]) => groups[name] !== undefined)[0];
      return pseudonym(kind, match);
    });
  const mask = (value) => {
    if (typeof value === 'string') return text(value);
    if (Array.isArray(value)) return value.map(mask);
    if (value && typeof value === 'object')
      return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, mask(v)]));
    return value;
  };
  return {
    mask,
    /** Registered pseudonyms only; safe to store next to fixtures. */
    pseudonyms: () =>
      [...registry].map(([value, kind]) => ({ value, kind })).sort((a, b) => a.value.localeCompare(b.value)),
    /** True when any original value (never a pseudonym) occurs in the text. */
    leaksOriginal: (serialized) =>
      [...originals].some((original) => !registry.has(original) && serialized.includes(original)),
  };
}

/**
 * Counts registered pseudonyms by kind in text that would reach a model, plus
 * PII-shaped values that are NOT registered (an unmasked fixture or a masker gap).
 */
export function scanPii(serialized, pseudonyms) {
  const found = {};
  for (const { value, kind } of pseudonyms) {
    let index = serialized.indexOf(value);
    while (index >= 0) {
      found[kind] = (found[kind] ?? 0) + 1;
      index = serialized.indexOf(value, index + value.length);
    }
  }
  const known = new Set(pseudonyms.map((item) => item.value));
  const unregistered = {};
  for (const [kind, pattern] of PATTERNS) {
    for (const match of serialized.matchAll(new RegExp(pattern, 'gu')))
      if (!known.has(match[0]) && !(kind === 'email' && match[0].endsWith('@example.invalid')))
        unregistered[kind] = (unregistered[kind] ?? 0) + 1;
  }
  return { found, unregistered };
}
