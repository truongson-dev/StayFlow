import { MessageFileError, validateMessageFiles, type MessageFileProblem } from '@repo/entities/conversation';
import type { FileInput } from '@repo/shared/platform';

export interface MessageMediaSelection {
  file: FileInput;
  problem?: MessageFileProblem;
}

/** Keep every refused file visible, but never include it in the message payload. */
export function appendMessageMedia(
  current: readonly MessageMediaSelection[],
  incoming: readonly FileInput[],
): MessageMediaSelection[] {
  const files = selectedMessageFiles(current);
  return [
    ...current,
    ...incoming.map((file): MessageMediaSelection => {
      try {
        validateMessageFiles([...files, file]);
        files.push(file);
        return { file };
      } catch (error) {
        if (!(error instanceof MessageFileError)) throw error;
        return { file, problem: error.problem };
      }
    }),
  ];
}

export function selectedMessageFiles(selection: readonly MessageMediaSelection[]): FileInput[] {
  return selection.filter((item) => !item.problem).map((item) => item.file);
}

export function removeMessageMedia(
  selection: readonly MessageMediaSelection[],
  index: number,
): MessageMediaSelection[] {
  return selection.filter((_, position) => position !== index);
}
