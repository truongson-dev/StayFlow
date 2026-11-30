import { Spinner } from 'tamagui';
import { Button, type ButtonProps } from './button';
import { useUiText } from '../i18n/use-ui-text';

export type VerifyCodeButtonProps = ButtonProps & {
  /** The entered code is being checked by the server. */
  verifying: boolean;
};

/**
 * The action that submits a one-time code. While the code is checked it is disabled and busy, and shows a spinner
 * with the shared "Đang xác minh…" copy in place of the caller's label.
 */
export function VerifyCodeButton({ verifying, disabled, children, ...props }: VerifyCodeButtonProps) {
  const t = useUiText();
  const filled = props.intent === undefined || props.intent === 'primary' || props.intent === 'danger';
  return (
    <Button {...props} disabled={disabled || verifying} aria-busy={verifying || props['aria-busy']}>
      {/* Siblings, not a fragment: the button styles only the text children it can see. */}
      {verifying && <Spinner size="small" color={filled ? '$primaryForeground' : '$actionTextThemed'} />}
      {verifying ? t('Đang xác minh…') : children}
    </Button>
  );
}
