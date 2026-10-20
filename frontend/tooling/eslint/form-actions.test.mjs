import { describe, expect, it } from 'vitest';
import { Linter } from 'eslint';
import formActions from './form-actions.mjs';

const lint = (code) =>
  new Linter().verify(code, [
    {
      languageOptions: { parserOptions: { ecmaFeatures: { jsx: true } } },
      plugins: { architecture: { rules: { 'form-actions': formActions } } },
      rules: { 'architecture/form-actions': 'error' },
    },
  ]);

describe('form actions are never locked for invalid input', () => {
  it.each([
    '<Button disabled={!valid} />',
    '<button disabled={busy || !isValid} />',
    '<Form.Submit disabled={!schema.safeParse(body).success} />',
    '<SaveButton disabled={!name.trim()} />',
    '<DialogAction disabled={Object.keys(stayFieldErrors(draft)).length > 0} />',
    '<Button disabled={busy || !emailValid} />',
    '<Button disabled={!form.canSubmit} />',
    '<LoginPanel canSubmit={ready} />',
    'const ok = schema.safeParse(body).success; <Button disabled={busy || !ok} />',
    'const draft = lineDraft(lines); const filled = draft.valid; <Button disabled={!filled} />',
    'const contentEmpty = !content.trim(); <Button disabled={contentEmpty} />',
    "<Button disabled={code.trim() === ''} />",
    'const code = draft.trim(); <Button disabled={busy || !code} />',
    'const same = a === b; <Button disabled={same || !schema.safeParse(a).success} />',
  ])('reports %s', (code) => {
    const messages = lint(code);
    expect(messages).toHaveLength(1);
    expect(messages[0].messageId).toBe('validity');
  });

  it('asks a composer for `empty` instead of a validity `canSend`', () => {
    const messages = lint('<MessageComposer canSend={!value.trim()} />');
    expect(messages).toHaveLength(1);
    expect(messages[0].messageId).toBe('composer');
  });

  it.each([
    '<Button disabled={busy} />',
    '<Form.Submit disabled={!loaded || pending} />',
    '<Button disabled={!dirty} />',
    '<Button disabled={rows.length >= 20} />',
    '<Button disabled={page === pages} />',
    '<Checkbox disabled={!valid} />',
    '<SelectPopover disabled={!complete} />',
    '<MessageComposer empty={!value.trim()} disabled={busy} />',
    '<Button disabled={busy || empty} />',
    '<ChannelChat canSend={allowed} />',
    'const pending = query.isFetching; <Button disabled={busy || pending} />',
    'const empty = !body.trim(); <Button disabled={sending || empty} />',
    'function Row({ open }) { const shown = open; return <Button disabled={!shown} />; }',
    // Comparing the typed code with the one already quoted is a same-request lock, not an emptiness check.
    'const draft = code.trim(); const fresh = draft !== applied; <Button disabled={busy || (fetching && !fresh)} />',
  ])('allows %s', (code) => {
    expect(lint(code)).toEqual([]);
  });
});
