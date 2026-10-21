import { describe, expect, it } from 'vitest';
import { canUploadTaskEvidence } from './index';
import { taskAttachmentInputSchema } from '@repo/entities/task';

describe('task evidence eligibility', () => {
  const actor = { id: 'housekeeper', isStaff: true, canComplete: true };
  it('allows only the assigned staff member with completion permission while work is in progress', () => {
    for (const status of ['claimed', 'force_assigned'] as const) {
      const task = { ownerStaffId: actor.id, status };
      expect(canUploadTaskEvidence(task, actor)).toBe(true);
      expect(canUploadTaskEvidence(task, { ...actor, id: 'receptionist' })).toBe(false);
      expect(canUploadTaskEvidence(task, { ...actor, canComplete: false })).toBe(false);
      expect(canUploadTaskEvidence(task, { ...actor, isStaff: false })).toBe(false);
    }
    for (const status of ['broadcasted', 'escalated_to_reception', 'completed', 'cancelled_by_guest'] as const) {
      expect(canUploadTaskEvidence({ ownerStaffId: actor.id, status }, actor)).toBe(false);
    }
    expect(canUploadTaskEvidence(undefined, actor)).toBe(false);
  });
  it('accepts supported videos and enforces distinct image/video limits', () => {
    const parse = (mediaType: string, size: number) =>
      taskAttachmentInputSchema.safeParse({ purpose: 'evidence', mediaType, size }).success;
    expect(parse('image/jpeg', 10 * 1024 * 1024)).toBe(true);
    expect(parse('image/jpeg', 10 * 1024 * 1024 + 1)).toBe(false);
    for (const type of ['video/mp4', 'video/webm', 'video/quicktime']) expect(parse(type, 50 * 1024 * 1024)).toBe(true);
    expect(parse('video/mp4', 50 * 1024 * 1024 + 1)).toBe(false);
    expect(parse('application/pdf', 100)).toBe(false);
    expect(parse('video/mp4', 0)).toBe(false);
  });
});
