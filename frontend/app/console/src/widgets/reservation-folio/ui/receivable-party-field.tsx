import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Button, CirclePlus, Field, FormField, Search, ToastNotice, XStack } from '@di/ui';
import { DesktopCombobox } from '@di/ui/desktop.web';
import { debtContactLine, noDebtContact } from '@repo/entities/debt';
import { receivablePartiesQueryOptions } from '@repo/entities/folio';
import { noReceivableParty, type ReceivablePartyDraft } from '@repo/features/transfer-folio-receivable';
import { formatMoney } from '@repo/shared/lib';
import { useConsoleText } from '@/shared/i18n';
import { requestError } from '@/shared/lib';
import { ContactFields } from '@/shared/ui';
import type { ReservationFolioDependencies } from './reservation-folio-dialog';

type SearchDraft = Extract<ReceivablePartyDraft, { mode: 'search' }>;
interface PartyFieldProps<Party extends ReceivablePartyDraft> {
  dependencies: ReservationFolioDependencies;
  party: Party;
  disabled: boolean;
  onChange: (party: ReceivablePartyDraft) => void;
}
const SEARCH_DELAY_MS = 300;

/** Who a balance is transferred to: search the parties the hotel has, or name a new one, inside the transfer popup. */
export function ReceivablePartyField(props: PartyFieldProps<ReceivablePartyDraft>) {
  const { t } = useConsoleText();
  const { party, disabled, onChange } = props;
  if (party.mode === 'search') return <PartySearch {...props} party={party} />;
  const backToSearch = (
    <Button intent="link" disabled={disabled} onPress={() => onChange(noReceivableParty)}>
      {t('Tìm bên khác')}
    </Button>
  );
  if (party.mode === 'picked')
    return (
      <FormField
        appearance="comfortable"
        label={t('Bên trả')}
        labelAction={backToSearch}
        name="partyName"
        required
        disabled
        value={party.party.name}
        hint={debtContactLine(party.party) ?? t('Chưa có liên hệ')}
      />
    );
  return (
    <>
      <FormField
        appearance="comfortable"
        label={t('Bên trả')}
        labelAction={backToSearch}
        name="partyName"
        required
        disabled={disabled}
        value={party.name}
        onChange={(name) => onChange({ ...party, name })}
      />
      <ContactFields
        value={party.contact}
        disabled={disabled}
        onChange={(contact) => onChange({ ...party, contact })}
      />
    </>
  );
}

function PartySearch({ dependencies, party, disabled, onChange }: PartyFieldProps<SearchDraft>) {
  const { t, message, intl } = useConsoleText();
  const { client, sessionScope, accommodationId } = dependencies;
  const text = party.text;
  const typed = text.trim();
  const [searched, setSearched] = useState('');
  useEffect(() => {
    const timer = setTimeout(() => setSearched(typed), SEARCH_DELAY_MS);
    return () => clearTimeout(timer);
  }, [typed]);
  const parties = useQuery({
    ...receivablePartiesQueryOptions(client, sessionScope, accommodationId, searched),
    enabled: searched !== '',
  });
  const upToDate = searched === typed;
  const found = upToDate ? parties.data?.parties : undefined;
  const failed = upToDate && !found && parties.isError && !parties.isFetching;
  const create = () => onChange({ mode: 'create', name: typed, contact: noDebtContact });
  return (
    <>
      <Field
        label={t('Bên trả')}
        // The spacer keeps the label's line as tall as the link, so the field stays put while typing starts.
        labelAction={
          text ? (
            <XStack height={20} />
          ) : (
            <Button intent="link" disabled={disabled} onPress={create}>
              <CirclePlus size={16} color="$actionTextThemed" />
              {t('Tạo bên mới')}
            </Button>
          )
        }
        name="partyName"
        required
      >
        {({ id, describedBy, invalid, required, ref }) => (
          <DesktopCombobox
            ref={ref}
            id={id}
            label={t('Bên trả')}
            placeholder={t('Tìm bên trả theo tên')}
            leadingIcon={<Search size={16} color="$muted" />}
            value={text}
            disabled={disabled}
            invalid={invalid}
            required={required}
            describedBy={describedBy}
            onChange={(next) => onChange({ mode: 'search', text: next })}
            options={(found ?? []).map((candidate) => ({
              value: candidate.name,
              label: candidate.name,
              description: debtContactLine(candidate) ?? t('Chưa có liên hệ'),
              trailing:
                candidate.remaining === null ? undefined : t('Đang nợ {0}', formatMoney(candidate.remaining, intl)),
            }))}
            onSelect={(name) => {
              const candidate = found?.find((option) => option.name === name);
              if (candidate) onChange({ mode: 'picked', party: candidate });
            }}
            notice={
              failed
                ? { text: t('Chưa tải được danh sách bên trả.') }
                : !found
                  ? { text: t('Đang tìm…'), busy: true }
                  : found.length === 0
                    ? { text: t('Không tìm thấy bên trả phù hợp.') }
                    : undefined
            }
            actions={[
              ...(failed ? [{ key: 'retry', label: t('Thử lại'), onPress: () => void parties.refetch() }] : []),
              {
                key: 'create',
                label: t('Tạo bên mới “{0}”', typed),
                icon: <CirclePlus size={16} color="$actionTextThemed" />,
                onPress: create,
              },
            ]}
          />
        )}
      </Field>
      {failed && <ToastNotice eventKey={parties.error}>{message(requestError(parties.error))}</ToastNotice>}
    </>
  );
}
