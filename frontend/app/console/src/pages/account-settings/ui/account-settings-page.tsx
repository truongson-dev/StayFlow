import { useEffect, useRef, useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import type { HttpClient } from '@repo/shared/api';
import {
  changePasswordFieldErrors,
  changePasswordFieldOrder,
  changePasswordMutationOptions,
  changePasswordServerField,
  type ChangePasswordField,
} from '@repo/features/change-password';
import {
  ToastNotice,
  Button,
  Text,
  YStack,
  Field as LabelledField,
  FormScope,
  PasswordInput,
  Tabs,
  useForm,
  ShieldCheck,
  KeyRound,
  Clock,
  HelpCircle,
} from '@di/ui';
import { formatPhone, translateFieldErrors } from '@repo/shared/lib';
import { surfaceStyles as surface } from '@di/ui/desktop.web';
import { formatDateTime, initialsOf, requestError, serverFieldError } from '@/shared/lib';
import { useConsoleText } from '@/shared/i18n';
import { MyAccess } from '@/widgets/my-access';
import styles from './account-settings.module.css';

export interface AccountProfile {
  /** Sign-in email; null when the identity has none. */
  email: string | null;
  /** The translated role text the header shows (e.g. "Chủ khách sạn", "Nhân viên · Quản lý"). */
  role: string;
  /** Current hotel name, if the identity is scoped to one. */
  hotelName?: string;
  /** The caller's own name from `/me`; null for accounts that keep none (Agency). */
  fullName?: string | null;
  /** `/me.phone`: the Staff profile or Owner account phone (R6-web-12); none for Agency and Admin. */
  phone?: string | null;
  /** `/me.signedInAt`: when the current sign-in happened. No device is recorded, so none is shown. */
  signedInAt?: string | null;
}

/** The hotel whose rights the caller's own "Quyền truy cập" card lists; Agency and Admin have none. */
export interface AccountAccess {
  sessionScope: string;
  accommodationId: string;
  /** The account is the hotel Owner, whose rights are the plan's rather than a list of grants. */
  owner: boolean;
}

const EMPTY = 'Chưa có dữ liệu';

/** The two panels of the right-hand card; "security" is the one the page opens on. */
type AccountTab = 'security' | 'access';

function Field({ label, value }: { label: string; value?: string | null }) {
  const { t } = useConsoleText();
  return (
    <div className={styles.field}>
      <dt>{label}</dt>
      <dd className={value ? undefined : styles.empty} title={value ?? undefined}>
        {value || t(EMPTY)}
      </dd>
    </div>
  );
}

export function AccountSettingsPage({
  client,
  onChanged,
  onShowGuide,
  profile,
  access,
  tab,
  onTabChange,
  timeZone,
}: {
  client: HttpClient;
  onChanged: () => void;
  onShowGuide?: () => void;
  profile?: AccountProfile;
  /** Set when the account works in one hotel; the card lists what it may do there. */
  access?: AccountAccess;
  /** The open tab; the host keeps it in the URL, so a link or the account menu can ask for one. */
  tab: AccountTab;
  onTabChange: (tab: AccountTab) => void;
  /** The hotel time zone (the device zone outside a hotel), for the sign-in time. */
  timeZone: string;
}) {
  const { t, message, intl } = useConsoleText();
  const [currentPassword, setCurrent] = useState('');
  const [newPassword, setNew] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const action = useMutation(changePasswordMutationOptions(client));
  const values = { currentPassword, newPassword, confirmation };
  const serverField = changePasswordServerField(action.error);
  // A short form: a failed attempt focuses the first problem, without a summary.
  const form = useForm({
    errors: translateFieldErrors(changePasswordFieldErrors(values), message),
    order: changePasswordFieldOrder,
    values,
    server: serverFieldError(action.error, serverField, message),
    busy: action.isPending,
  });
  const field = (
    name: ChangePasswordField,
    id: string,
    label: string,
    [showLabel, hideLabel]: readonly [string, string],
    value: string,
    onChange: (value: string) => void,
    autocomplete: string,
  ) => (
    <LabelledField label={label} name={name} id={id} required>
      {(control) => (
        <div>
          <PasswordInput
            appearance="desktop"
            id={control.id}
            aria-label={label}
            aria-invalid={control.invalid}
            aria-required={control.required}
            aria-describedby={control.describedBy}
            value={value}
            onChangeText={onChange}
            autoComplete={autocomplete as 'current-password' | 'new-password'}
            disabled={action.isPending}
            height={44}
            fontSize={14}
            showPasswordLabel={showLabel}
            hidePasswordLabel={hideLabel}
            containerProps={{ minHeight: 44 }}
          />
        </div>
      )}
    </LabelledField>
  );
  // An account that works in no hotel has no access tab to open.
  const openTab = access ? tab : 'security';
  const card = useRef<HTMLDivElement>(null);
  const [highlight, setHighlight] = useState(false);
  useEffect(() => {
    // Presentation only: "/account#password" from the account menu lands on the security tab of the card, whichever
    // tab was open (the host drops `?tab=access` from the URL, which brings `openTab` back here).
    if (typeof window === 'undefined' || openTab !== 'security' || window.location.hash !== '#password') return;
    card.current?.scrollIntoView({ block: 'start', behavior: 'smooth' });
    setHighlight(true);
    const timer = window.setTimeout(() => setHighlight(false), 1600);
    return () => window.clearTimeout(timer);
  }, [openTab]);
  const displayName = profile?.fullName || profile?.email || profile?.role || t('Tài khoản');
  const security = (
    <>
      <form
        className={styles.passwordForm}
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          form.submit(() => action.mutate({ currentPassword, newPassword }, { onSuccess: onChanged }));
        }}
      >
        <FormScope form={form}>
          <YStack gap={4}>
            <Text fontSize={18} fontWeight="700">
              <KeyRound size={18} /> {t('Đổi mật khẩu')}
            </Text>
            <Text muted fontSize={13} lineHeight={20}>
              {t(
                'Dùng mật khẩu riêng cho tài khoản này, từ 6 đến 128 ký tự, có chữ và số. Sau khi cập nhật, bạn sẽ đăng nhập lại.',
              )}
            </Text>
          </YStack>
          {field(
            'currentPassword',
            'current-password',
            t('Mật khẩu hiện tại'),
            [t('Hiện mật khẩu hiện tại'), t('Ẩn mật khẩu hiện tại')],
            currentPassword,
            setCurrent,
            'current-password',
          )}
          {field(
            'newPassword',
            'new-password',
            t('Mật khẩu mới'),
            [t('Hiện mật khẩu mới'), t('Ẩn mật khẩu mới')],
            newPassword,
            setNew,
            'new-password',
          )}
          {field(
            'confirmation',
            'confirm-password',
            t('Xác nhận mật khẩu mới'),
            [t('Hiện xác nhận mật khẩu mới'), t('Ẩn xác nhận mật khẩu mới')],
            confirmation,
            setConfirmation,
            'new-password',
          )}
          {action.isError && !serverField && (
            <ToastNotice tone="error" eventKey={action.error}>
              {message(requestError(action.error))}
            </ToastNotice>
          )}
          <div className={styles.passwordFoot}>
            <Button type="submit" disabled={action.isPending}>
              {action.isPending ? t('Đang cập nhật…') : t('Cập nhật mật khẩu')}
            </Button>
          </div>
        </FormScope>
      </form>
      <div className={styles.security}>
        <div className={styles.securityRow}>
          <Clock size={16} />
          <span>
            <b>{t('Phiên hiện tại bắt đầu:')}</b>{' '}
            {profile?.signedInAt ? formatDateTime(profile.signedInAt, intl, timeZone) : <i>{t(EMPTY)}</i>}
          </span>
        </div>
      </div>
    </>
  );

  return (
    <div className={styles.grid}>
      <section className={`${surface.card} ${styles.card}`} aria-label={t('Thông tin cá nhân')}>
        <div className={styles.identity}>
          <span className={styles.avatar} aria-hidden="true">
            {initialsOf(displayName)}
          </span>
          <div className={styles.identityText}>
            <b>{displayName}</b>
            <span>{profile?.role ?? t(EMPTY)}</span>
          </div>
        </div>
        <dl className={styles.fields}>
          <Field label={t('Họ và tên')} value={profile?.fullName} />
          <Field label={t('Số điện thoại')} value={profile?.phone ? formatPhone(profile.phone) : null} />
          <Field label={t('Email')} value={profile?.email} />
          <Field label={t('Vai trò')} value={profile?.role} />
          <Field label={t('Khách sạn')} value={profile?.hotelName} />
        </dl>
        {onShowGuide && (
          <div className={styles.help}>
            <Button intent="link" justifyContent="flex-start" disabled={action.isPending} onPress={onShowGuide}>
              <HelpCircle size={18} />
              {t('Xem hướng dẫn nhanh')}
            </Button>
          </div>
        )}
      </section>

      <div ref={card} className={`${surface.card} ${styles.card}${highlight ? ` ${styles.target}` : ''}`} id="password">
        {access && (
          <Tabs
            label={t('Tài khoản')}
            value={openTab}
            onChange={(next) => onTabChange(next as AccountTab)}
            items={[
              { value: 'security', label: t('Bảo mật') },
              { value: 'access', label: t('Quyền truy cập') },
            ]}
          />
        )}
        {access && openTab === 'access' ? (
          <div role="tabpanel" aria-label={t('Quyền truy cập')}>
            <MyAccess
              client={client}
              sessionScope={access.sessionScope}
              accommodationId={access.accommodationId}
              owner={access.owner}
            />
          </div>
        ) : (
          <div className={styles.panel} role={access ? 'tabpanel' : 'region'} aria-label={t('Bảo mật')}>
            {!access && (
              <h2 className={styles.cardTitle}>
                <ShieldCheck size={18} />
                {t('Bảo mật')}
              </h2>
            )}
            {security}
          </div>
        )}
      </div>
    </div>
  );
}
