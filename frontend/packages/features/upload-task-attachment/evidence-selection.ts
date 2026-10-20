import { taskAttachmentInputSchema } from '@repo/entities/task';
import type { FileInput } from '@repo/shared/platform';
import type { Message } from '@repo/shared/i18n';

export const MAX_TASK_EVIDENCE_FILES = 3;

/** `detail` is Vietnamese source copy the app translates; `message` keeps the Vietnamese text for logs. */
export class EvidenceSelectionError extends Error {
  override readonly name = 'EvidenceSelectionError';
  constructor(readonly detail: Message) {
    super(
      detail.key.replace(/\{(\d+)\}/g, (marker, index: string) => String(detail.values?.[Number(index)] ?? marker)),
    );
  }
}

export function validateEvidenceSelection(files: readonly FileInput[], existingCount: number): void {
  if (existingCount + files.length > MAX_TASK_EVIDENCE_FILES)
    throw new EvidenceSelectionError({
      key: 'Mỗi công việc được thêm tối đa {0} tệp bằng chứng.',
      values: [MAX_TASK_EVIDENCE_FILES],
    });
  for (const file of files) {
    if (
      !taskAttachmentInputSchema.safeParse({
        purpose: 'evidence',
        mediaType: file.mediaType.split(';')[0]?.trim().toLowerCase(),
        size: file.size,
      }).success
    )
      throw new EvidenceSelectionError({
        key: 'Chọn ảnh JPG, PNG, WebP tối đa 10 MB hoặc video MP4, WebM, MOV tối đa 50 MB.',
      });
  }
}

/** Stop on the first failure; callers retain only drafts not acknowledged by onUploaded. */
export async function uploadEvidenceSelection<T extends { file: FileInput }>(
  drafts: readonly T[],
  operations: {
    isCurrent(): boolean;
    readExistingCount(): Promise<number>;
    upload(file: FileInput): Promise<unknown>;
    onUploading(draft: T): void;
    onUploaded(draft: T): void;
  },
): Promise<boolean> {
  for (const draft of drafts) {
    if (!operations.isCurrent()) return false;
    operations.onUploading(draft);
    const existingCount = await operations.readExistingCount();
    if (!operations.isCurrent()) return false;
    validateEvidenceSelection([draft.file], existingCount);
    await operations.upload(draft.file);
    if (!operations.isCurrent()) return false;
    operations.onUploaded(draft);
  }
  return operations.isCurrent();
}
