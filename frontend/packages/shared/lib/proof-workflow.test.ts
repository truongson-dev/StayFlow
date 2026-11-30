import { describe, expect, it } from 'vitest';
import { createProofWorkflow, ProofSupersededError } from './index';

describe('ephemeral proof workflow', () => {
  it('snapshots command and proof, consumes once and refuses reuse after failure', async () => {
    const sent: unknown[] = [];
    const workflow = createProofWorkflow({
      getScope: () => 'session/hotel',
      request: async (input: { ids: string[] }) => ({ challengeId: input.ids.length ? 'proof' : '' }),
      submit: async (input, proof, code) => {
        sent.push({ input, proof, code });
        throw new Error('conflict');
      },
    });
    const input = { ids: ['a'] };
    const proof = await workflow.request(input);
    input.ids.push('b');
    proof.challengeId = 'changed';
    await expect(workflow.submit('0042')).rejects.toThrow('conflict');
    expect(sent).toEqual([{ input: { ids: ['a'] }, proof: { challengeId: 'proof' }, code: '0042' }]);
    await expect(workflow.submit('0042')).rejects.toBeInstanceOf(ProofSupersededError);
  });
  it('rejects an old challenge response after scope change', async () => {
    let scope: string | null = 'old';
    let finish: (value: string) => void = () => {};
    const workflow = createProofWorkflow({
      getScope: () => scope,
      request: (input: string) =>
        new Promise<string>((resolve) => {
          expect(input).toBe('input');
          finish = resolve;
        }),
      submit: async () => 'done',
    });
    const pending = workflow.request('input');
    scope = 'new';
    finish('proof');
    await expect(pending).rejects.toBeInstanceOf(ProofSupersededError);
    expect(workflow.hasProof()).toBe(false);
    scope = null;
    await expect(workflow.request('input')).rejects.toBeInstanceOf(ProofSupersededError);
  });
  it('reset aborts old requests; late completion cannot replace newer proof', async () => {
    let finish: (value: string) => void = () => {};
    let oldSignal: AbortSignal | undefined;
    const workflow = createProofWorkflow({
      getScope: () => 's',
      request: (input: string, signal) =>
        input === 'old'
          ? new Promise<string>((resolve) => {
              finish = resolve;
              oldSignal = signal;
            })
          : Promise.resolve('new-proof'),
      submit: async (input, proof) => ({ input, proof }),
    });
    const old = workflow.request('old');
    await workflow.request('new');
    finish('old-proof');
    await expect(old).rejects.toBeInstanceOf(ProofSupersededError);
    expect(oldSignal?.aborted).toBe(true);
    expect(await workflow.submit('code')).toEqual({ input: 'new', proof: 'new-proof' });
  });
  it('rejects completed submission after session replacement', async () => {
    let scope = 'old';
    let finish: (value: string) => void = () => {};
    const workflow = createProofWorkflow({
      getScope: () => scope,
      request: async (input: string) => input + '-proof',
      submit: () =>
        new Promise<string>((resolve) => {
          finish = resolve;
        }),
    });
    await workflow.request('input');
    const pending = workflow.submit('code');
    scope = 'new';
    finish('result');
    await expect(pending).rejects.toBeInstanceOf(ProofSupersededError);
    expect(workflow.hasProof()).toBe(false);
  });
});
