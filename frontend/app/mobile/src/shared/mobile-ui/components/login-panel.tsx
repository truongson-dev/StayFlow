import { useRef, type ComponentRef, type PropsWithChildren, type ReactNode } from 'react';
import { isWeb, Spinner, XStack, YStack, type TamaguiElement } from '../primitives';
import { Button } from '@di/ui';
import { Checkbox } from '@di/ui';
import { focusFieldById } from './focus-field';
import { FieldErrorText } from '@di/ui';
import { useFormFieldFocus } from '@di/ui';
import { useFormScrollHost } from './form-scroll-context';
import { InputField } from './input-field';
import { InputOTP } from '@di/ui';
import { PasswordInput } from './password-input';
import { Label, Text } from '@di/ui';
import { SvgAsset } from '@di/ui';
import { VerifyCodeButton } from '@di/ui';
import { authVerificationAsset } from '../assets/index';
import { ArrowLeft, ArrowRight } from '../icons';

/**
 * Presentation only. Authentication, validation and translated copy belong to the caller: it passes the problems to
 * show (`errors`, after a submit press) and, inside its `FormScope`, the fields register for focus by name.
 */
function LoginForm({ children, onSubmit }: PropsWithChildren<{ onSubmit: () => void }>) {
  if (!isWeb) return <YStack gap={16}>{children}</YStack>;
  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        onSubmit();
      }}
      style={{ display: 'flex', flexDirection: 'column', gap: 16, margin: 0 }}
    >
      {children}
    </form>
  );
}

interface FeedbackProps {
  error?: string | null;
  notice?: ReactNode;
}
function LoginFeedback({ error, notice }: FeedbackProps) {
  return (
    <>
      {error && (
        <Text id="auth-error" role="alert" accessibilityLiveRegion="polite" color="$actionDanger">
          {error}
        </Text>
      )}
      {notice}
    </>
  );
}

export interface LoginPanelProps extends FeedbackProps {
  title: string;
  subtitle: string;
  email: string;
  password: string;
  rememberEmail: boolean;
  /** The problems to show under the email and password, named `email` / `password` in the caller's form. */
  errors?: { email?: string; password?: string };
  busy: boolean;
  /** Compact mobile welcome treatment; authentication behavior remains unchanged. */
  welcomeStyle?: boolean;
  labels: {
    email: string;
    emailPlaceholder: string;
    password: string;
    showPassword: string;
    hidePassword: string;
    remember: string;
    forgot: string;
    submit: string;
    pending: string;
    noAccount: string;
    contact: string;
  };
  onEmail: (value: string) => void;
  onPassword: (value: string) => void;
  onRememberEmail: (value: boolean) => void;
  onSubmit: () => void;
  onForgotPassword: () => void;
  onHelp: () => void;
}

export function LoginPanel(p: LoginPanelProps) {
  const email = useRef<ComponentRef<typeof InputField>>(null);
  const password = useRef<ComponentRef<typeof PasswordInput>>(null);
  const emailFrame = useRef<TamaguiElement>(null);
  const passwordFrame = useRef<TamaguiElement>(null);
  const scrollHost = useFormScrollHost();
  const { labels: l, busy } = p;
  const errors = p.errors ?? {};
  useFormFieldFocus('email', () => {
    scrollHost?.reveal(emailFrame.current);
    email.current?.focus();
  });
  useFormFieldFocus('password', () => {
    scrollHost?.reveal(passwordFrame.current);
    password.current?.focus();
  });
  return (
    <YStack gap={p.welcomeStyle ? 12 : 20} flexGrow={1}>
      {!p.welcomeStyle && (
        <YStack gap={6}>
          <Text testID="sign-in-title" role="heading" aria-level={1} variant="hero" fontSize={32} lineHeight={38}>
            {p.title}
          </Text>
          <Text fontSize={15} lineHeight={22} color="$muted">
            {p.subtitle}
          </Text>
        </YStack>
      )}
      <LoginForm onSubmit={p.onSubmit}>
        <YStack ref={emailFrame} gap={6}>
          <Label htmlFor="login-email" fontSize={14} fontWeight="400">
            {l.email}
          </Label>
          <InputField
            ref={email}
            appearance="comfortable"
            fontSize={16}
            containerProps={{
              backgroundColor: '$surfaceWhiteThemed',
              borderRadius: p.welcomeStyle ? 14 : 10,
              minHeight: p.welcomeStyle ? 52 : undefined,
              height: p.welcomeStyle ? 52 : undefined,
            }}
            id="login-email"
            testID="sign-in-email"
            aria-label={l.email}
            aria-invalid={errors.email ? true : undefined}
            aria-describedby={errors.email ? 'login-email-error' : undefined}
            value={p.email}
            onChangeText={p.onEmail}
            placeholder={l.emailPlaceholder}
            autoComplete="username"
            keyboardType="email-address"
            inputMode="email"
            autoCapitalize="none"
            autoCorrect={false}
            maxLength={254}
            disabled={busy}
            returnKeyType="next"
            submitBehavior="submit"
            onSubmitEditing={() => password.current?.focus()}
          />
          {errors.email && <FieldErrorText id="login-email-error">{errors.email}</FieldErrorText>}
        </YStack>
        <YStack ref={passwordFrame} gap={p.welcomeStyle ? 12 : 20}>
          <YStack gap={6}>
            <Label htmlFor="login-password" fontSize={14} fontWeight="400">
              {l.password}
            </Label>
            <PasswordInput
              ref={password}
              appearance="comfortable"
              fontSize={16}
              containerProps={{
                backgroundColor: '$surfaceWhiteThemed',
                borderRadius: p.welcomeStyle ? 14 : 10,
                minHeight: p.welcomeStyle ? 52 : undefined,
                height: p.welcomeStyle ? 52 : undefined,
              }}
              startAdornment={null}
              placeholder={l.password}
              id="login-password"
              testID="sign-in-password"
              aria-label={l.password}
              aria-invalid={errors.password ? true : undefined}
              aria-describedby={errors.password ? 'login-password-error' : undefined}
              value={p.password}
              onChangeText={p.onPassword}
              autoComplete="current-password"
              autoCapitalize="none"
              autoCorrect={false}
              maxLength={128}
              showPasswordLabel={l.showPassword}
              hidePasswordLabel={l.hidePassword}
              disabled={busy}
              returnKeyType="go"
              submitBehavior="submit"
              onSubmitEditing={isWeb ? undefined : p.onSubmit}
            />
            {errors.password && <FieldErrorText id="login-password-error">{errors.password}</FieldErrorText>}
          </YStack>
          <XStack gap={8} alignItems="center" justifyContent="space-between" flexWrap="wrap">
            <XStack gap={6} alignItems="center" minHeight={48}>
              <Checkbox
                id="remember-email"
                testID="sign-in-remember-email"
                aria-label={l.remember}
                checked={p.rememberEmail}
                disabled={busy}
                onCheckedChange={(value) => p.onRememberEmail(value === true)}
              />
              <Label
                htmlFor={isWeb ? 'remember-email' : undefined}
                fontSize={12}
                fontWeight="400"
                cursor={busy ? 'not-allowed' : 'pointer'}
                onPress={isWeb || busy ? undefined : () => p.onRememberEmail(!p.rememberEmail)}
              >
                {l.remember}
              </Label>
            </XStack>
            <Button intent="link" minHeight={48} height="auto" disabled={busy} onPress={p.onForgotPassword}>
              {l.forgot}
            </Button>
          </XStack>
          <LoginFeedback error={p.error} notice={p.notice} />
          <Button
            type="submit"
            testID="auth-submit"
            minHeight={48}
            height="auto"
            borderRadius={p.welcomeStyle ? 14 : undefined}
            disabled={busy}
            aria-busy={busy}
            onPress={isWeb ? undefined : p.onSubmit}
          >
            {busy && <Spinner color="$primaryForeground" />}
            {busy ? l.pending : l.submit}
            {!busy && !p.welcomeStyle && <ArrowRight size={22} color="$primaryForeground" />}
          </Button>
        </YStack>
      </LoginForm>
      <XStack gap={8} flexWrap="wrap" alignItems="center" justifyContent="center">
        <Text color="$muted">{l.noAccount}</Text>
        <Button intent="link" minHeight={48} height="auto" onPress={p.onHelp}>
          {l.contact}
        </Button>
      </XStack>
    </YStack>
  );
}

export interface LoginVerificationPanelProps extends FeedbackProps {
  title: string;
  subtitle: string;
  email: string;
  code: string;
  length: number;
  busy: boolean;
  /** The entered code is being checked; `busy` alone covers other work such as a resend. */
  verifying: boolean;
  /** The problem to show under the code, named `code` in the caller's form. */
  errors?: { code?: string };
  labels: { back: string; code: string; submit: string; pending: string; resend: string; changeAccount: string };
  onCode: (value: string) => void;
  onSubmit: () => void;
  onBack: () => void;
  onResend: () => void;
  onChangeAccount: () => void;
}

export function LoginVerificationPanel(p: LoginVerificationPanelProps) {
  const { labels: l } = p;
  const [name = '', domain = ''] = p.email.split('@');
  // The OTP cells have no single focusable ref: focus the hidden code input by its id (web; native shows the error).
  useFormFieldFocus('code', () => void focusFieldById('auth-code'));
  return (
    <YStack gap={16} flexGrow={1}>
      <Button intent="link" alignSelf="flex-start" minHeight={48} height="auto" disabled={p.busy} onPress={p.onBack}>
        <ArrowLeft size={20} />
        {l.back}
      </Button>
      <YStack
        width={76}
        height={76}
        borderRadius={40}
        backgroundColor="$subtle"
        alignSelf="center"
        alignItems="center"
        justifyContent="center"
      >
        <SvgAsset asset={authVerificationAsset} width={64} height={64} />
      </YStack>
      <YStack gap={6} alignItems="center">
        <Text role="heading" aria-level={1} variant="hero" fontSize={24} lineHeight={30} textAlign="center">
          {p.title}
        </Text>
        <Text variant="subtitle" color="$muted" textAlign="center">
          {p.subtitle}
        </Text>
        <Text color="$primary" fontWeight="600" textAlign="center">
          {name.slice(0, 2)}***{domain ? `@${domain}` : ''}
        </Text>
      </YStack>
      <LoginForm onSubmit={p.onSubmit}>
        <YStack gap={6}>
          <Label htmlFor="auth-code" alignSelf="center" fontSize={14} fontWeight="400">
            {l.code}
          </Label>
          <InputOTP
            visualCells
            containerProps={{ alignSelf: 'center', width: '100%', maxWidth: 300 }}
            id="auth-code"
            testID="auth-code"
            aria-label={l.code}
            aria-invalid={p.errors?.code ? true : undefined}
            aria-describedby={p.errors?.code ? 'auth-code-error' : p.error ? 'auth-error' : undefined}
            value={p.code}
            length={p.length}
            gap={4}
            cellProps={{ height: 48, borderRadius: 8 }}
            onChangeText={p.onCode}
            disabled={p.busy}
            returnKeyType="done"
            submitBehavior="submit"
            onSubmitEditing={isWeb ? undefined : p.onSubmit}
          />
          {p.errors?.code && (
            <YStack alignSelf="center" width="100%" maxWidth={300}>
              <FieldErrorText id="auth-code-error">{p.errors.code}</FieldErrorText>
            </YStack>
          )}
        </YStack>
        <LoginFeedback error={p.error} notice={p.notice} />
        <VerifyCodeButton
          type="submit"
          testID="auth-submit"
          minHeight={48}
          height="auto"
          verifying={p.verifying}
          disabled={p.busy}
          aria-busy={p.busy}
          onPress={isWeb ? undefined : p.onSubmit}
        >
          {p.busy && <Spinner color="$primaryForeground" />}
          {p.busy ? l.pending : l.submit}
        </VerifyCodeButton>
      </LoginForm>
      <Button
        intent="secondary"
        minHeight={48}
        height="auto"
        // A resend during the wait is the caller's to answer with its countdown, so only work in flight locks it.
        disabled={p.busy}
        onPress={p.onResend}
      >
        {l.resend}
      </Button>
      <Button intent="link" minHeight={48} height="auto" disabled={p.busy} onPress={p.onChangeAccount}>
        {l.changeAccount}
      </Button>
    </YStack>
  );
}
