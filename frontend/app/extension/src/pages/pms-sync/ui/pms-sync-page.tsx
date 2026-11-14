import type { ComponentProps } from 'react';
import { DiAgentPanel } from '@/widgets/diagent';
export function PmsSyncPage(props: ComponentProps<typeof DiAgentPanel>) {
  return <DiAgentPanel {...props} />;
}
