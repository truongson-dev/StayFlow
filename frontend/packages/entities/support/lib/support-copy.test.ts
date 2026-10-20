import { describe, expect, it } from 'vitest';
import { handlingPartySchema, ticketCategorySchema, ticketSchema, ticketStatusSchema } from '../model/support.schema';
import { supportCategoryLabels, supportPartyLabels, supportStatusLabels } from './support-copy';

const keysOf = (labels: object) => Object.keys(labels).sort();

describe('support copy', () => {
  it('labels every category, status and party the server can send', () => {
    expect(keysOf(supportCategoryLabels)).toEqual([...ticketCategorySchema.options].sort());
    expect(keysOf(supportStatusLabels)).toEqual([...ticketStatusSchema.options].sort());
    expect(keysOf(supportPartyLabels)).toEqual([...ticketSchema.shape.senderType.options].sort());
    for (const party of handlingPartySchema.options) expect(supportPartyLabels[party].key).toBeTruthy();
  });

  it('keeps each status label distinct', () => {
    const keys = Object.values(supportStatusLabels).map((label) => label.key);
    expect(new Set(keys).size).toBe(keys.length);
  });
});
