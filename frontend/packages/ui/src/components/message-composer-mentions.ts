export type ComposerMention = { id: string; label: string; description?: string };

export function activeMention(value: string, caret: number) {
  const end = Math.max(0, Math.min(value.length, caret));
  const match = /(?:^|\s)@([^@\n]{0,80})$/u.exec(value.slice(0, end));
  return match ? { start: end - match[1]!.length - 1, end, query: match[1]! } : null;
}
const normalize = (text: string) =>
  text.normalize('NFD').replace(/\p{M}/gu, '').replace(/đ/gi, 'd').toLocaleLowerCase();
export function matchingMentions(options: readonly ComposerMention[], query: string) {
  return options
    .filter((option) => normalize(`${option.label} ${option.description ?? ''}`).includes(normalize(query)))
    .slice(0, 8);
}
export function retainedMentions(value: string, ids: readonly string[], options: readonly ComposerMention[]) {
  return ids.filter((id) => {
    const label = options.find((option) => option.id === id)?.label;
    if (!label) return false;
    const token = `@${label}`;
    let at = value.indexOf(token);
    while (at >= 0) {
      const before = value[at - 1],
        after = value[at + token.length];
      if ((!before || /\s/u.test(before)) && (!after || /[\s.,!?;:]/u.test(after))) return true;
      at = value.indexOf(token, at + token.length);
    }
    return false;
  });
}

/** Matches complete recipient names only; plain email addresses and partial names stay ordinary text. */
export function splitMentionText(value: string, labels: readonly string[]) {
  const names = [...new Set(labels.filter(Boolean))]
    .sort((a, b) => b.length - a.length)
    .map((label) => label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  if (!names.length) return [{ text: value, mention: false }];
  const pattern = new RegExp(`(^|\\s)(@(?:${names.join('|')}))(?=$|[\\s.,!?;:])`, 'gu');
  const parts: { text: string; mention: boolean }[] = [];
  let from = 0;
  for (const match of value.matchAll(pattern)) {
    const start = match.index + match[1]!.length;
    if (start > from) parts.push({ text: value.slice(from, start), mention: false });
    parts.push({ text: match[2]!, mention: true });
    from = start + match[2]!.length;
  }
  if (from < value.length) parts.push({ text: value.slice(from), mention: false });
  return parts;
}
