import type { FileInput } from '@repo/shared/platform';

/**
 * Page input: App composes upload and completion; the page observes progress. `cashCollected` answers, for a guest's
 * cash order delivery, whether the guest paid the housekeeper (the backend asks for it when it is missing); `note` is
 * the housekeeper's optional remark, e.g. damage an inspection found.
 */
export type EvidenceCompletion = (
  id: string,
  drafts: readonly { key: string; file: FileInput }[],
  observer: {
    isCurrent(): boolean;
    onUploading(draft: { key: string; file: FileInput }): void;
    onUploaded(draft: { key: string; file: FileInput }): void;
    onCompleting(): void;
  },
  finish?: { cashCollected?: boolean; note?: string; inspectionPassed?: boolean },
) => Promise<boolean>;
