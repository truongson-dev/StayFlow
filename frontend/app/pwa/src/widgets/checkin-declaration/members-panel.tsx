import { useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { CardActionsMenu } from '@di/ui/desktop.web';
import { ContentDialog } from '@di/ui/option-dialog.web';
import { PagedText } from '@di/ui/paged-text.web';
import {
  ArrowLeft,
  Building,
  Button,
  Calendar,
  ChevronDown,
  SoftPagination,
  ChevronRight,
  Clipboard,
  Eye,
  Text,
  Users,
  XStack,
  YStack,
} from '@di/ui';
import { partyPeople, type DeclarationParty, type PartyTarget } from '@repo/features/declare-checkin-group';
import type { CheckinGroup } from '@repo/entities/checkin-group';
import { formatBusinessDate } from '@repo/shared/lib';
import { intlLocale } from '@repo/shared/i18n';
import { useGuestText } from '@/shared/lib';
import { useElementSize, useGuestViewport } from '@/shared/platform';
import { type PersonDraft } from '@repo/entities/checkin-group';

type MemberRow = {
  id: string;
  name: string;
  representative: boolean;
  draft?: boolean;
  person?: { dateOfBirth?: string | null; documentNumber?: string | null; address?: string | null } | null;
  index?: number;
};
const MEMBER_ROW_HEIGHT = 88;
function memberInitials(name: string) {
  const words = name.trim().split(/\s+/u);
  return [words[0], words.length > 1 ? words.at(-1) : undefined]
    .map((word) => (word ? Array.from(word)[0] : ''))
    .join('')
    .toLocaleUpperCase();
}
function PageControls({ index, count, onChange }: { index: number; count: number; onChange: (index: number) => void }) {
  const { t } = useGuestText();
  return (
    <SoftPagination
      presentation="icons"
      previousLabel={t('Trang trước')}
      nextLabel={t('Trang tiếp')}
      pageLabel={`${index + 1} / ${count}`}
      previousDisabled={index === 0}
      nextDisabled={index + 1 >= count}
      onPrevious={() => onChange(index - 1)}
      onNext={() => onChange(index + 1)}
    />
  );
}
export function DraftMemberDetails({
  person,
  representative,
  onClose,
  onEdit,
}: {
  person: PersonDraft;
  representative: boolean;
  onClose: () => void;
  onEdit?: () => void;
}) {
  return (
    <MemberDetails
      row={{ id: 'existing-member', name: person.fullName, representative, person }}
      onClose={onClose}
      onEdit={onEdit}
    />
  );
}
function MemberDetails({
  row,
  onClose,
  onEdit,
  onRemove,
}: {
  row: MemberRow;
  onClose: () => void;
  onEdit?: () => void;
  onRemove?: () => void;
}) {
  const { t, locale } = useGuestText();
  const viewport = useGuestViewport();
  const [reading, setReading] = useState<{ label: string; text: string } | null>(null);
  const [overflow, setOverflow] = useState({ name: false, address: false });
  const nameRef = useRef<unknown>(null);
  const addressRef = useRef<unknown>(null);
  const address = row.person?.address || t('Chưa nhập');
  useLayoutEffect(() => {
    const name = nameRef.current;
    const location = addressRef.current;
    if (!(name instanceof HTMLElement) || !(location instanceof HTMLElement)) return;
    let disposed = false;
    const exceeds = (node: HTMLElement) =>
      node.scrollHeight > node.clientHeight + 1 || node.scrollWidth > node.clientWidth + 1;
    const measure = () => {
      if (!disposed) setOverflow({ name: exceeds(name), address: exceeds(location) });
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(name);
    observer.observe(location);
    void document.fonts?.ready.then(measure);
    return () => {
      disposed = true;
      observer.disconnect();
    };
  }, [row.name, address, reading, viewport.width, locale]);
  return (
    <ContentDialog
      title={reading?.label ?? t('Thông tin thành viên')}
      closeLabel={t('Đóng')}
      closePlacement="header"
      onClose={onClose}
    >
      {reading ? (
        <>
          <YStack height={Math.max(96, Math.min(280, (viewport.height || 568) - 200))} minHeight={0}>
            <PagedText
              text={reading.text}
              label={reading.label}
              previousLabel={t('Trang trước')}
              nextLabel={t('Trang tiếp')}
            />
          </YStack>
          <Button intent="outline" icon={ArrowLeft} onPress={() => setReading(null)}>
            {t('Quay lại')}
          </Button>
        </>
      ) : (
        <YStack gap="$md">
          <XStack alignItems="center" gap="$sm">
            <YStack
              width={48}
              height={48}
              flexShrink={0}
              alignItems="center"
              justifyContent="center"
              borderRadius="$radius.circle"
              backgroundColor="$subtle"
              aria-hidden
            >
              <Text fontSize={16} fontWeight="700" color="$actionTextThemed">
                {memberInitials(row.name)}
              </Text>
            </YStack>
            <YStack flex={1} minWidth={0} gap="$xs">
              <Text
                ref={(node) => {
                  nameRef.current = node;
                }}
                fontSize={18}
                lineHeight={24}
                fontWeight="700"
                numberOfLines={2}
              >
                {row.name}
              </Text>
              <Text variant="caption" color="$actionTextThemed">
                {t(row.representative ? 'Người đại diện' : 'Người đi cùng')}
              </Text>
              {row.draft && (
                <Text variant="caption" muted>
                  {t('Chưa lưu')}
                </Text>
              )}
            </YStack>
            {overflow.name && (
              <Button
                iconOnly
                intent="ghost"
                icon={Eye}
                aria-label={t('Xem đầy đủ: {0}', t('Họ và tên'))}
                onPress={() => setReading({ label: t('Họ và tên'), text: row.name })}
              />
            )}
          </XStack>
          <XStack gap="$sm" alignItems="stretch" flexWrap="wrap">
            {[
              {
                label: t('Ngày sinh'),
                proportion: 1,
                icon: Calendar,
                value: row.person?.dateOfBirth
                  ? formatBusinessDate(row.person.dateOfBirth, intlLocale(locale))
                  : t('Chưa nhập'),
              },
              {
                label: t('Số giấy tờ'),
                proportion: 1.2,
                icon: Clipboard,
                value: row.person?.documentNumber || t('Chưa nhập'),
              },
            ].map((field) => (
              <YStack
                key={field.label}
                flexGrow={field.proportion}
                flexBasis={field.proportion === 1 ? 100 : 130}
                minWidth={0}
                padding="$sm"
                gap="$xs"
                borderRadius="$radius.field"
                backgroundColor="$subtle"
              >
                <XStack gap="$xs" alignItems="center">
                  <field.icon size={16} color="$actionTextThemed" />
                  <Text flex={1} variant="caption" muted>
                    {field.label}
                  </Text>
                </XStack>
                <Text
                  fontSize={14}
                  lineHeight={20}
                  fontWeight="700"
                  style={{ overflowWrap: 'anywhere', fontVariantNumeric: 'tabular-nums' }}
                >
                  {field.value}
                </Text>
              </YStack>
            ))}
          </XStack>
          <XStack gap="$sm" alignItems="flex-start">
            <YStack padding="$xs" borderRadius="$radius.circle" backgroundColor="$subtle" aria-hidden>
              <Building size={20} color="$actionTextThemed" />
            </YStack>
            <YStack flex={1} minWidth={0} gap="$xs">
              <Text variant="caption" muted>
                {t('Địa chỉ thường trú')}
              </Text>
              <Text
                ref={(node) => {
                  addressRef.current = node;
                }}
                fontWeight="600"
                numberOfLines={2}
              >
                {address}
              </Text>
            </YStack>
            {overflow.address && (
              <Button
                iconOnly
                intent="ghost"
                icon={Eye}
                aria-label={t('Xem đầy đủ: {0}', t('Địa chỉ thường trú'))}
                onPress={() => setReading({ label: t('Địa chỉ thường trú'), text: address })}
              />
            )}
          </XStack>
        </YStack>
      )}
      {!reading && onEdit && (
        <XStack gap="$sm" alignItems="center">
          <Button flex={1} intent="outline" onPress={onEdit}>
            {t(row.draft ? 'Tiếp tục nhập' : 'Sửa')}
          </Button>
          {onRemove && (
            <CardActionsMenu
              label={t('Tùy chọn {0}', row.name)}
              appearance="comfortable"
              options={[{ label: t('Xóa'), destructive: true, onSelect: onRemove }]}
              trigger={({ expanded, controls, onPress }) => (
                <Button
                  iconOnly
                  intent="muted"
                  aria-label={t('Tùy chọn {0}', row.name)}
                  aria-haspopup="menu"
                  aria-expanded={expanded}
                  aria-controls={controls}
                  onPress={onPress}
                >
                  <Text aria-hidden>⋯</Text>
                </Button>
              )}
            />
          )}
        </XStack>
      )}
    </ContentDialog>
  );
}
function MemberCollection({
  rows,
  title,
  summary,
  enabled = false,
  onEdit,
  onRemove,
  children,
}: {
  rows: readonly MemberRow[];
  title: string;
  summary: string;
  enabled?: boolean;
  onEdit?: (row: MemberRow) => void;
  onRemove?: (row: MemberRow) => void;
  children?: ReactNode;
}) {
  const { t } = useGuestText();
  const id = useId();
  const [open, setOpen] = useState(true);
  const [page, setPage] = useState(0);
  const [detail, setDetail] = useState<MemberRow | null>(null);
  const slot = useElementSize();
  const capacity = Math.max(1, Math.floor(slot.height / MEMBER_ROW_HEIGHT));
  const pages = Math.max(1, Math.ceil(rows.length / capacity));
  const current = Math.min(page, pages - 1);
  const visible = rows.slice(current * capacity, (current + 1) * capacity);
  return (
    <YStack flex={1} minHeight={0} gap="$sm">
      <Text variant="subtitle" fontWeight="700" role="heading" aria-level={1}>
        {t('Thành viên')}
      </Text>
      <XStack paddingVertical="$sm" gap="$sm" alignItems="center" flexShrink={0}>
        <YStack
          width={44}
          height={44}
          alignItems="center"
          justifyContent="center"
          borderRadius="$radius.circle"
          backgroundColor="$subtle"
          aria-hidden
        >
          <Users size={22} color="$actionTextThemed" />
        </YStack>
        <YStack flex={1} minWidth={0} gap="$xs">
          <Text fontWeight="700" numberOfLines={1}>
            {title}
          </Text>
          <Text variant="caption" muted numberOfLines={2}>
            {summary}
          </Text>
        </YStack>
        <Button
          iconOnly
          intent="ghost"
          icon={open ? ChevronDown : ChevronRight}
          aria-label={title}
          aria-expanded={open}
          aria-controls={id}
          onPress={() => setOpen((value) => !value)}
        />
      </XStack>
      <YStack ref={slot.ref} flex={1} minHeight={0} id={id} role="region" aria-label={title}>
        {open &&
          visible.map((row, index) => (
            <XStack key={row.id} height={MEMBER_ROW_HEIGHT} flexShrink={0} alignItems="stretch" paddingLeft={22}>
              <YStack width={18} flexShrink={0} aria-hidden>
                <YStack
                  height={MEMBER_ROW_HEIGHT / 2}
                  borderLeftWidth={1}
                  borderBottomWidth={1}
                  borderColor="$borderColor"
                />
                <YStack flex={1} borderLeftWidth={index + 1 < visible.length ? 1 : 0} borderColor="$borderColor" />
              </YStack>
              <XStack flex={1} minWidth={0} gap="$sm" paddingLeft="$sm" alignItems="center">
                <YStack
                  width={36}
                  height={36}
                  flexShrink={0}
                  alignItems="center"
                  justifyContent="center"
                  borderRadius="$radius.circle"
                  backgroundColor="$subtle"
                  aria-hidden
                >
                  <Text fontSize={12} fontWeight="700" color="$actionTextThemed">
                    {memberInitials(row.name)}
                  </Text>
                </YStack>
                <YStack flex={1} minWidth={0} gap="$xs">
                  <Text fontWeight="600" numberOfLines={1}>
                    {row.name}
                  </Text>
                  <XStack gap="$xs" alignItems="center" flexWrap="wrap">
                    {row.representative ? (
                      <Text variant="caption" color="$actionTextThemed" fontWeight="600">
                        {t('Đại diện')}
                      </Text>
                    ) : (
                      <Text variant="caption" muted>
                        {t('Người đi cùng')}
                      </Text>
                    )}
                    {row.draft && (
                      <Text variant="caption" color="$actionTextThemed">
                        {t('Chưa lưu')}
                      </Text>
                    )}
                  </XStack>
                </YStack>
                <Button
                  iconOnly
                  intent="ghost"
                  icon={ChevronRight}
                  aria-label={row.name}
                  aria-expanded={detail?.id === row.id}
                  onPress={() => setDetail(row)}
                />
              </XStack>
            </XStack>
          ))}
      </YStack>
      {open && pages > 1 && <PageControls index={current} count={pages} onChange={setPage} />}
      {children}
      {detail && (
        <MemberDetails
          key={detail.id}
          row={detail}
          onClose={() => setDetail(null)}
          onEdit={
            enabled && onEdit
              ? () => {
                  setDetail(null);
                  onEdit(detail);
                }
              : undefined
          }
          onRemove={
            enabled && onRemove && !detail.representative && detail.id !== 'new'
              ? () => {
                  setDetail(null);
                  onRemove(detail);
                }
              : undefined
          }
        />
      )}
    </YStack>
  );
}
export function DraftMembersPanel({
  party,
  pending,
  enabled,
  onEdit,
  onRemove,
  onAdd,
  onScan,
  onContinue,
}: {
  party: DeclarationParty;
  pending: readonly { target: PartyTarget; person: PersonDraft }[];
  enabled: boolean;
  onEdit: (index: number) => void;
  onRemove: (id: string) => void;
  onAdd: () => void;
  onScan: () => void;
  onContinue: () => void;
}) {
  const { t } = useGuestText();
  const { representative, members } = partyPeople(party);
  const [remove, setRemove] = useState<MemberRow | null>(null);
  const [adding, setAdding] = useState(false);
  const pendingNew = pending.find((item) => item.target === 'new');
  const saved = [representative, ...members].flatMap((person, index): MemberRow[] => {
    const draft = pending.find((item) =>
      index === 0
        ? item.target === 'representative'
        : typeof item.target === 'object' && item.target.memberId === party.members[index - 1]!.id,
    )?.person;
    if (index === 0 && !person.fullName && !draft) return [];
    const displayed = draft ?? person;
    return [
      {
        id: index === 0 ? 'representative' : party.members[index - 1]!.id,
        name: displayed.fullName || t(index === 0 ? 'Người đại diện' : 'Người đi cùng'),
        representative: index === 0,
        draft: Boolean(draft),
        person: displayed,
        index: index - 1,
      },
    ];
  });
  const rows = pendingNew
    ? [
        ...saved,
        {
          id: 'new',
          name: pendingNew.person.fullName || t('Người đi cùng mới'),
          representative: false,
          draft: true,
          person: pendingNew.person,
          index: members.length,
        },
      ]
    : saved;
  const count = representative.fullName ? members.length + 1 : 0;
  if (!rows.length)
    return (
      <YStack flex={1} minHeight={0} gap="$md" justifyContent="center">
        <Users size={40} color="$actionTextThemed" />
        <Text variant="hero">{t('Bắt đầu với người đại diện')}</Text>
        <Text muted>{t('Hoàn thành thông tin của bạn trong Check-in, rồi thêm người đi cùng tại đây.')}</Text>
        <Button onPress={onContinue}>{t('Tiếp tục check-in')}</Button>
      </YStack>
    );
  return (
    <>
      <MemberCollection
        rows={rows}
        title={t('Đoàn của bạn')}
        summary={
          t('{0} thành viên đã lưu', count) + (pending.length ? ' · ' + t('{0} bản nháp chưa lưu', pending.length) : '')
        }
        enabled={enabled}
        onEdit={(row) => onEdit(row.index!)}
        onRemove={setRemove}
      >
        <Button
          disabled={!enabled || !representative.fullName || members.length >= 50}
          onPress={() => (pendingNew ? onAdd() : setAdding(true))}
        >
          {t(pendingNew ? 'Tiếp tục nhập' : 'Thêm người đi cùng')}
        </Button>
      </MemberCollection>
      {adding && (
        <ContentDialog
          title={t('Thêm người đi cùng')}
          closeLabel={t('Hủy')}
          closePlacement="header"
          onClose={() => setAdding(false)}
        >
          <Button
            onPress={() => {
              setAdding(false);
              onScan();
            }}
          >
            {t('Quét CCCD / căn cước')}
          </Button>
          <Button
            intent="outline"
            onPress={() => {
              setAdding(false);
              onAdd();
            }}
          >
            {t('Nhập tay / dùng hộ chiếu')}
          </Button>
        </ContentDialog>
      )}
      {remove && (
        <ContentDialog
          title={t('Xóa thành viên khỏi đoàn?')}
          closeLabel={t('Hủy')}
          closePlacement="header"
          onClose={() => setRemove(null)}
        >
          <Text numberOfLines={2}>{remove.name}</Text>
          <Text muted>{t('Bạn có thể thêm lại người này trước khi gửi khai báo.')}</Text>
          <Button
            intent="danger"
            onPress={() => {
              onRemove(remove.id);
              setRemove(null);
            }}
          >
            {t('Xóa thành viên')}
          </Button>
        </ContentDialog>
      )}
    </>
  );
}
export function SubmittedMembersPanel({ group }: { group: CheckinGroup }) {
  const { t } = useGuestText();
  return (
    <MemberCollection
      title={t('Đoàn {0}', group.code)}
      summary={t('{0} thành viên', group.people.length)}
      rows={group.people.map((identity) => ({
        id: identity.id,
        name: identity.person?.fullName ?? t('Thông tin đã được xóa'),
        representative: identity.role === 'REPRESENTATIVE',
        person: identity.person,
      }))}
    />
  );
}
