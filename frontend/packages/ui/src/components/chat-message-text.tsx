import type { ReactNode } from 'react';
import { Text } from './typography';
import { splitMentionText } from './message-composer-mentions';

/** Shared message copy; callers keep message data, selection and media behavior. */
export function ChatMessageText({
  children,
  selectable = false,
  mentionLabels = [],
}: {
  children: ReactNode;
  selectable?: boolean;
  /** Only names attached to real mention recipients, supplied by the caller. */
  mentionLabels?: readonly string[];
}) {
  return (
    <Text
      fontSize={14}
      lineHeight={21}
      textAlign="left"
      selectable={selectable}
      style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}
    >
      {typeof children === 'string' && mentionLabels.length
        ? splitMentionText(children, mentionLabels).map((part, index) =>
            part.mention ? (
              <Text key={index} color="$actionTextThemed" fontWeight="600" fontSize={14} lineHeight={21}>
                {part.text}
              </Text>
            ) : (
              part.text
            ),
          )
        : children}
    </Text>
  );
}
