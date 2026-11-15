import { useState } from 'react';
import {
  Button,
  Check,
  Disclosure,
  Field,
  FormScope,
  InteractionRow,
  SelectField,
  Stack,
  Text,
  XStack,
  useForm,
  useUiText,
} from '../../../shared/mobile-ui';
import { permissionLabel, permissionPresentation } from '@repo/entities/access';
import { grantPermissionPickFieldErrors } from '@repo/features/grant-permissions';
import { translateFieldErrors } from '@repo/shared/lib';
import { markText, useMobileText } from '../../../shared/lib';
const groups: Record<string, string> = {
  property: markText('Khách sạn'),
  reservation: markText('Lưu trú'),
  task: markText('Công việc'),
  staff: markText('Nhân viên'),
  communication: markText('Trao đổi'),
  authorization: markText('Phân quyền'),
  configuration: markText('Cấu hình'),
};
const resourceOf = (code: string) => code.slice(0, code.lastIndexOf('.'));

/** Groups only the already-authorized options supplied by the access policy. */
export function GrantPermissionPicker({
  options,
  selected,
  busy,
  onChange,
}: {
  options: readonly { code: string }[];
  selected: string[];
  busy: boolean;
  onChange(codes: string[]): void;
}) {
  const { t, message } = useMobileText();
  const uiText = useUiText();
  const [group, setGroup] = useState('');
  const [resource, setResource] = useState('');
  const [checked, setChecked] = useState<string[]>([]);
  const remaining = options.filter((item) => !selected.includes(item.code));
  const groupOptions = [...new Set(remaining.map((item) => item.code.split('.')[0]!))].map((value) => ({
    value,
    label: groups[value] ? t(groups[value]) : value,
  }));
  const activeGroup = groupOptions.some((item) => item.value === group) ? group : (groupOptions[0]?.value ?? '');
  const resources = [
    ...new Set(
      remaining.filter((item) => item.code.startsWith(`${activeGroup}.`)).map((item) => resourceOf(item.code)),
    ),
  ];
  const activeResource = resources.includes(resource) ? resource : (resources[0] ?? '');
  const actions = remaining.filter((item) => resourceOf(item.code) === activeResource);
  const pending = checked.filter((code) => actions.some((item) => item.code === code));
  const pick = useForm({
    errors: translateFieldErrors(grantPermissionPickFieldErrors(pending.length, selected.length), message),
    order: ['actions'],
    busy,
  });
  return (
    <Stack gap={8}>
      <Text fontSize={14} color="$muted">
        {t('Chọn chức năng và thao tác cần cấp cho nhân viên.')}
      </Text>
      {groupOptions.length > 0 ? (
        <FormScope form={pick}>
          <Field label={t('Nhóm chức năng')}>
            {({ id }) => (
              <SelectField
                id={id}
                appearance="desktop"
                accessibilityLabel={t('Nhóm chức năng')}
                value={activeGroup}
                options={groupOptions}
                disabled={busy}
                onValueChange={(value) => {
                  setGroup(value);
                  setResource('');
                  setChecked([]);
                }}
              />
            )}
          </Field>
          <Field label={t('Chức năng')}>
            {({ id }) => (
              <SelectField
                id={id}
                appearance="desktop"
                accessibilityLabel={t('Chức năng')}
                value={activeResource}
                options={resources.map((value) => ({
                  value,
                  label: uiText(permissionPresentation(`${value}.read`).resource),
                }))}
                disabled={busy}
                onValueChange={(value) => {
                  setResource(value);
                  setChecked([]);
                }}
              />
            )}
          </Field>
          <Field name="actions" label={t('Thao tác được phép')}>
            <XStack flexWrap="wrap" gap={8}>
              {actions.map((item) => (
                <InteractionRow
                  key={item.code}
                  intent={pending.includes(item.code) ? 'secondary' : 'ghost'}
                  disabled={busy}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: pending.includes(item.code) }}
                  onPress={() =>
                    setChecked((previous) =>
                      previous.includes(item.code)
                        ? previous.filter((code) => code !== item.code)
                        : [...previous, item.code],
                    )
                  }
                >
                  {pending.includes(item.code) && <Check size={16} />}
                  <Text fontSize={14}>{uiText(permissionPresentation(item.code).action)}</Text>
                </InteractionRow>
              ))}
            </XStack>
          </Field>
          <Button
            intent="outline"
            disabled={busy}
            onPress={() =>
              pick.submit(() => {
                onChange([...selected, ...pending]);
                setChecked([]);
                pick.reset();
              })
            }
          >
            {t('Thêm vào danh sách')}
          </Button>
        </FormScope>
      ) : (
        <Text color="$muted">{t('Không còn quyền nào có thể cấp thêm trong phạm vi của bạn.')}</Text>
      )}
      <Disclosure appearance="unboxed" defaultOpen title={t('Đã chọn ({0}/100)', selected.length)}>
        {!selected.length && (
          <Text fontSize={14} color="$muted">
            {t('Chưa chọn quyền nào.')}
          </Text>
        )}
        {selected.map((code) => (
          <XStack key={code} gap={8} alignItems="center">
            <Stack flex={1} minWidth={0}>
              <Text fontSize={14}>{permissionLabel(code, uiText)}</Text>
              {!options.some((item) => item.code === code) && (
                <Text color="$mobileDanger" fontSize={12}>
                  {t('Quyền không còn khả dụng, hãy gỡ khỏi danh sách.')}
                </Text>
              )}
            </Stack>
            <Button
              intent="outline"
              disabled={busy}
              aria-label={t('Gỡ {0}', permissionLabel(code, uiText))}
              onPress={() => onChange(selected.filter((value) => value !== code))}
            >
              {t('Gỡ')}
            </Button>
          </XStack>
        ))}
      </Disclosure>
    </Stack>
  );
}
