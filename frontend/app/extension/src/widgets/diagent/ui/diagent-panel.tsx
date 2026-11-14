import { useEffect, useState, type ReactNode } from 'react';
import {
  Bed,
  Building,
  Button,
  Card,
  Check,
  CheckCircle,
  DataTable,
  Globe,
  Info,
  InfoCallout,
  Layers,
  ShieldCheck,
  Spinner,
  StageSteps,
  Text,
  ToastNotice,
  XStack,
  YStack,
  type DataColumn,
  type IconProps,
} from '@di/ui';
import { RadioCardGroup } from '@di/ui/desktop.web';
import {
  DiAgentMark,
  DiAgentReadingIllustration,
  DiAgentRelearnIllustration,
  DiAgentSignInIllustration,
} from '@di/ui/diagent.web';
import type { RecipeSectionName } from '@repo/entities/pms-automation';
import { PMS_PRODUCTS, type PmsProductId } from '@repo/entities/pms';
import {
  agentProgress,
  catalogCounts,
  checkCatalog,
  syncDue,
  type AgentList,
  type CatalogCount,
  type CatalogProblem,
  type PmsAgentAbilities,
  type PmsAgentActivity,
  type PmsSourceTab,
} from '@repo/features/sync-pms';
import { zonedTime } from '@repo/shared/lib';
import { translateCount, translateMessage, translateUi, useUiLanguage } from '@/shared/lib';
import type { PmsAgent } from '../model/use-pms-agent';

/** How often the getting-to-know screen looks at the tab the person has open, to offer it as the PMS. */
const CANDIDATE_MS = 2000;

const PRODUCT_ICONS: Record<PmsProductId, React.ComponentType<IconProps>> = {
  KIOTVIET: Building,
  KHACH_SAN_SO: Bed,
  OTHER: Layers,
};

const listLabel = (list: AgentList) => (list === 'ROOM_TYPES' ? translateUi('Hạng phòng') : translateUi('Phòng'));
function sectionLabel(section: RecipeSectionName) {
  if (section === 'HOTEL_INFO') return translateUi('Thông tin khách sạn');
  return listLabel(section);
}
function readingLabel(section: RecipeSectionName) {
  if (section === 'HOTEL_INFO') return translateUi('Đang đọc thông tin khách sạn…');
  if (section === 'ROOM_TYPES') return translateUi('Đang đọc danh sách hạng phòng…');
  return translateUi('Đang đọc danh sách phòng…');
}

/**
 * DiAgent's screen for a hotel on an external PMS: getting to know its PMS, learning to read it together, confirming
 * what it read, then reading it daily, and asking the person for help when it needs it. A hotel that runs StayFlow as its
 * PMS has nothing to sync.
 */
export function DiAgentPanel({
  agent,
  abilities,
  nativePms,
  timeZone,
}: {
  agent: PmsAgent;
  abilities: PmsAgentAbilities;
  nativePms: boolean | undefined;
  timeZone: string | null;
}) {
  useUiLanguage();
  const { state } = agent;
  const error = agent.error && (
    <ToastNotice tone="error" eventKey={agent.error}>
      {translateMessage(agent.error)}
    </ToastNotice>
  );
  if (nativePms === true && !state?.running)
    return (
      <Card padding={16}>
        <XStack gap={8} alignItems="flex-start" role="status">
          <Info size={20} color="$operationsAccentThemed" />
          <YStack flex={1} minWidth={0} gap={4}>
            <Text fontSize={16} fontWeight="600">
              {translateUi('Không có PMS cần đồng bộ')}
            </Text>
            <Text fontSize={14} color="$operationsTextMutedThemed">
              {translateUi('Dữ liệu của khách sạn được quản lý trực tiếp trong StayFlow.')}
            </Text>
          </YStack>
        </XStack>
      </Card>
    );
  if (!state)
    return (
      <>
        <Text role="status">{translateUi('Đang tải…')}</Text>
        {error}
      </>
    );
  const { activity } = state;
  let screen: ReactNode;
  if (activity.kind === 'LEARNING' && !activity.again) screen = <Learning agent={agent} activity={activity} />;
  else if (activity.kind === 'LEARNED') screen = <Confirm agent={agent} activity={activity} abilities={abilities} />;
  else if (
    activity.kind === 'LEARNING' ||
    activity.kind === 'SIGNED_OUT' ||
    activity.kind === 'CHANGED' ||
    activity.kind === 'FAILED'
  )
    screen = <NeedsHelp agent={agent} activity={activity} abilities={abilities} />;
  else if (state.origin && state.active !== false)
    screen = <Daily agent={agent} abilities={abilities} timeZone={timeZone} />;
  else screen = <GetToKnow agent={agent} abilities={abilities} />;
  return (
    <YStack gap={16} paddingBottom={16}>
      {screen}
      {error}
    </YStack>
  );
}

/** A screen's heading card: DiAgent's mark beside a title and what the screen is for. */
function Heading({ title, children, description }: { title: string; description?: string; children?: ReactNode }) {
  return (
    <Card padding={16} gap={16}>
      <XStack gap={16} alignItems="center">
        <DiAgentMark size={48} />
        <YStack
          flex={1}
          minWidth={0}
          gap={4}
          paddingLeft={16}
          borderLeftWidth={1}
          borderColor="$operationsCardBorderThemed"
        >
          <Text role="heading" aria-level={2} fontSize={22} lineHeight={28} fontWeight="700">
            {title}
          </Text>
          {description && <Text color="$operationsTextMutedThemed">{description}</Text>}
        </YStack>
      </XStack>
      {children}
    </Card>
  );
}

function ReadOnlyNote() {
  return (
    <XStack gap={10} alignItems="center">
      <ShieldCheck size={20} color="$operationsAccentThemed" />
      <Text color="$operationsTextMutedThemed">
        {translateUi('Tôi chỉ đọc, không bấm Lưu, Xóa hay Thanh toán trên PMS.')}
      </Text>
    </XStack>
  );
}

/** Mock 1: which PMS the hotel uses, opening its login page, or offering the tab the person opened as the PMS. */
function GetToKnow({ agent, abilities }: { agent: PmsAgent; abilities: PmsAgentAbilities }) {
  const [productId, setProductId] = useState<PmsProductId | null>(null);
  const [candidate, setCandidate] = useState<PmsSourceTab | null>(null);
  const [refused, setRefused] = useState<number | null>(null);
  const product = PMS_PRODUCTS.find((item) => item.id === productId);
  const waiting = !!agent.state?.waiting;
  useEffect(() => {
    if (!productId || waiting) return;
    let active = true;
    const read = () => {
      agent.candidate().then(
        (tab) => {
          if (active) setCandidate(tab);
        },
        () => {
          if (active) setCandidate(null);
        },
      );
    };
    read();
    const timer = setInterval(read, CANDIDATE_MS);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [agent, productId, waiting]);
  const offered = candidate && candidate.id !== refused ? candidate : null;
  // Not in the mocks: connected to a PMS with no recipe yet, which only a person who may set DiAgent up can teach it.
  if (!abilities.onboard && agent.state?.active === false)
    return (
      <Heading
        title={translateUi('Làm quen')}
        description={translateUi('Chào bạn, tôi là DiAgent. Tôi sẽ đọc PMS để StayFlow luôn khớp phòng với PMS của bạn.')}
      >
        <InfoCallout>
          {translateUi('Người quản lý cần cho tôi làm quen với PMS này trước khi tôi đọc được.')}
        </InfoCallout>
      </Heading>
    );
  return (
    <>
      <Heading
        title={translateUi('Làm quen')}
        description={translateUi('Chào bạn, tôi là DiAgent. Tôi sẽ đọc PMS để StayFlow luôn khớp phòng với PMS của bạn.')}
      >
        <Text role="heading" aria-level={3} fontSize={18} fontWeight="700">
          {translateUi('Khách sạn bạn đang dùng PMS nào?')}
        </Text>
        <RadioCardGroup
          label={translateUi('Khách sạn bạn đang dùng PMS nào?')}
          value={productId ?? ''}
          minCardWidth={180}
          options={PMS_PRODUCTS.map((item) => ({
            value: item.id,
            title: translateUi(item.name),
            icon: PRODUCT_ICONS[item.id],
          }))}
          onValueChange={(value) => setProductId(PMS_PRODUCTS.find((item) => item.id === value)?.id ?? null)}
        />
        {product?.loginUrl && (
          <XStack>
            <Button
              disabled={agent.busy}
              onPress={() => {
                const loginUrl = product.loginUrl;
                if (loginUrl) void agent.act((control) => control.openLogin(loginUrl));
              }}
            >
              {translateUi('Mở PMS giúp tôi')}
            </Button>
          </XStack>
        )}
        {waiting && (
          <XStack
            gap={12}
            alignItems="center"
            padding={12}
            borderRadius="$field"
            backgroundColor="$operationsInfoSurfaceThemed"
            role="status"
          >
            <YStack width={10} height={10} borderRadius="$circle" backgroundColor="$operationsAccentThemed" />
            <Text flex={1} minWidth={0}>
              {translateUi(
                'Tôi đã mở trang đăng nhập PMS ở tab bên cạnh. Bạn đăng nhập như mọi ngày, tôi sẽ tự nhận ra khi bạn vào được.',
              )}
            </Text>
          </XStack>
        )}
        <ReadOnlyNote />
      </Heading>
      {product && !waiting && (
        <Card padding={16} gap={12}>
          <XStack>
            <YStack
              paddingHorizontal={12}
              paddingVertical={4}
              borderRadius="$circle"
              backgroundColor="$operationsInfoSurfaceThemed"
            >
              <Text fontWeight="600">{translateUi(product.name)}</Text>
            </YStack>
          </XStack>
          <XStack gap={16} alignItems="flex-start">
            <DiAgentMark size={32} />
            <YStack
              flex={1}
              minWidth={0}
              gap={12}
              paddingLeft={16}
              borderLeftWidth={1}
              borderColor="$operationsCardBorderThemed"
            >
              {offered ? (
                <>
                  <XStack gap={8} alignItems="center">
                    <Globe size={18} color="$operationsAccentThemed" />
                    <Text flex={1} minWidth={0} numberOfLines={2} fontWeight="600">
                      {offered.title || new URL(offered.url).host}
                    </Text>
                  </XStack>
                  <Text color="$operationsTextMutedThemed" numberOfLines={1}>
                    {new URL(offered.url).origin}
                  </Text>
                  <Text>{translateUi('Đây có phải PMS của khách sạn không?')}</Text>
                  <XStack gap={12} flexWrap="wrap">
                    <Button disabled={agent.busy} onPress={() => void agent.act((control) => control.connect(offered))}>
                      {translateUi('Đúng')}
                    </Button>
                    <Button intent="outline" disabled={agent.busy} onPress={() => setRefused(offered.id)}>
                      {translateUi('Không phải')}
                    </Button>
                  </XStack>
                </>
              ) : (
                <Text>
                  {translateUi(
                    'Bạn mở PMS của mình ở một tab như mọi ngày và đăng nhập. Tôi sẽ nhận ra và hỏi bạn: Đây có phải PMS của khách sạn không?',
                  )}
                </Text>
              )}
            </YStack>
          </XStack>
        </Card>
      )}
    </>
  );
}

/** Mock 2: the lists DiAgent is learning, what it found so far, and stopping it. */
function Learning({ agent, activity }: { agent: PmsAgent; activity: Extract<PmsAgentActivity, { kind: 'LEARNING' }> }) {
  const progress = agentProgress(activity);
  const stop = () => void agent.act((control) => control.stop());
  return (
    <Heading title={translateUi('Học cùng nhau')}>
      <XStack justifyContent="center">
        <StageSteps labels={progress.lists.map(listLabel)} current={progress.current} />
      </XStack>
      <XStack gap={16} flexWrap="wrap">
        <Card flex={1} flexBasis={280} minWidth={0} padding={16} gap={12} justifyContent="space-between">
          <Findings progress={progress} />
          <XStack>
            <Button disabled={agent.busy} onPress={stop}>
              {translateUi('Dừng')}
            </Button>
          </XStack>
        </Card>
        <Card flex={1} flexBasis={280} minWidth={0} padding={16} gap={12} alignItems="center">
          <XStack
            gap={10}
            alignItems="center"
            paddingLeft={12}
            paddingRight={6}
            paddingVertical={6}
            borderRadius="$circle"
            borderWidth={1}
            borderColor="$operationsCardBorderThemed"
          >
            <DiAgentMark size={22} />
            <Text fontWeight="600">{translateUi('DiAgent đang đọc PMS · chỉ đọc')}</Text>
            <Button size="$2" disabled={agent.busy} onPress={stop}>
              {translateUi('Dừng')}
            </Button>
          </XStack>
          <DiAgentReadingIllustration />
          <Text color="$operationsTextMutedThemed" textAlign="center">
            {translateUi('Bạn có thể xem tôi đọc trên tab PMS')}
          </Text>
        </Card>
      </XStack>
    </Heading>
  );
}

/** What a run is reading now and each list it read whole. */
function Findings({ progress }: { progress: ReturnType<typeof agentProgress> }) {
  return (
    <YStack role="list" aria-live="polite">
      {progress.reading && (
        <XStack role="listitem" gap={12} alignItems="center" paddingVertical={10}>
          <Spinner size="small" color="$operationsAccentThemed" />
          <Text flex={1} minWidth={0}>
            {readingLabel(progress.reading)}
          </Text>
        </XStack>
      )}
      {progress.found.map((found) => (
        <XStack
          key={found.section}
          role="listitem"
          gap={12}
          alignItems="center"
          paddingVertical={10}
          borderTopWidth={1}
          borderColor="$operationsCardBorderThemed"
        >
          <CheckCircle size={20} color="$operationsStatusSuccessThemed" />
          <Text flex={1} minWidth={0}>
            {found.section === 'ROOM_TYPES'
              ? found.names.length
                ? translateUi(
                    'Đã thấy {0} hạng phòng: {1}',
                    found.count,
                    `${found.names.join(', ')}${found.count > found.names.length ? ', …' : ''}`,
                  )
                : translateUi('Đã thấy {0} hạng phòng', found.count)
              : found.floors
                ? translateUi('Đã thấy {0} phòng trên {1} tầng', found.count, found.floors)
                : translateUi('Đã thấy {0} phòng', found.count)}
          </Text>
        </XStack>
      ))}
    </YStack>
  );
}

type CountRow = CatalogCount;
type CapacityRow = {
  name: string;
  standard: [adults: number, children: number];
  max: [adults: number, children: number];
};

function problemText(problem: CatalogProblem) {
  switch (problem.code) {
    case 'CAPACITY_INVALID':
      return translateUi('Tôi chưa đọc được sức chứa của hạng phòng {0}.', problem.roomType);
    case 'ROOM_TYPE_UNKNOWN':
      return translateUi(
        'Phòng {0} thuộc hạng phòng {1}, nhưng tôi không thấy hạng phòng này.',
        problem.room,
        problem.roomType,
      );
    case 'NAME_REPEATED':
      return translateUi('Tên {0} lặp lại trong danh sách {1}.', problem.name, sectionLabel(problem.section));
    case 'NAME_MISSING':
      return translateUi('Có dòng không có tên trong danh sách {0}.', sectionLabel(problem.section));
    case 'TOO_MANY':
      return translateUi('Danh sách {0} dài hơn mức StayFlow nhận một lần.', sectionLabel(problem.section));
    case 'SECTION_MISSING':
      return translateUi('Tôi chưa đọc được danh sách {0}.', sectionLabel(problem.section));
  }
}

/** A capacity's adults and children as text, to sit in a line that wraps in a narrow column. */
const peopleText = ([adults, children]: [adults: number, children: number]) =>
  [translateCount('{0} người lớn', adults), translateCount('{0} trẻ em', children)] as const;

/** Mock 3, part B: what the PMS showed beside what DiAgent read, for the person to confirm before it starts. */
function Confirm({
  agent,
  activity,
  abilities,
}: {
  agent: PmsAgent;
  activity: Extract<PmsAgentActivity, { kind: 'LEARNED' }>;
  abilities: PmsAgentAbilities;
}) {
  const [shownProblem, setShownProblem] = useState(false);
  const check = checkCatalog(activity.readings);
  const counts = catalogCounts(activity.readings);
  // The tables fit the narrowest side panel (360px: 230px of table) with no sideways scroll: column widths add up to 206
  // beside the 24px of outer inset the table adds, headers wrap, and wider they share the width by these weights.
  const countColumns: DataColumn<CountRow>[] = [
    {
      key: 'item',
      title: translateUi('Mục'),
      width: 72,
      render: (row) => <Text>{listLabel(row.section === 'ROOMS' ? 'ROOMS' : 'ROOM_TYPES')}</Text>,
    },
    {
      key: 'shown',
      title: translateUi('PMS hiển thị'),
      width: 66,
      align: 'right',
      render: (row) => (
        <Text textAlign="right">
          {row.shown !== undefined
            ? row.shown
            : row.whole
              ? translateUi('Đọc tới trang cuối')
              : translateUi('Không rõ')}
        </Text>
      ),
    },
    {
      key: 'read',
      title: translateUi('Tôi đọc được'),
      width: 68,
      align: 'right',
      render: (row) => (
        <XStack gap={6} alignItems="center" justifyContent="flex-end" flexWrap="wrap">
          <Text>{row.read}</Text>
          {row.whole ? (
            <CheckCircle size={18} color="$operationsStatusSuccessThemed" aria-label={translateUi('Khớp')} />
          ) : (
            <Text color="$operationsWarningTextThemed">{translateUi('Chưa đủ')}</Text>
          )}
        </XStack>
      ),
    },
  ];
  const capacities: CapacityRow[] =
    check.ok && check.roomTypes
      ? check.roomTypes.map((type) => ({
          name: type.name,
          standard: [type.standardAdult, type.standardChildren],
          max: [type.maxAdult, type.maxChildren],
        }))
      : [];
  const capacityColumns: DataColumn<CapacityRow>[] = [
    { key: 'name', title: translateUi('Hạng phòng'), width: 74, render: (row) => <Text>{row.name}</Text> },
    {
      key: 'capacity',
      title: translateUi('Sức chứa'),
      width: 132,
      render: (row) => (
        <YStack gap={2}>
          <Text>{translateUi('Tiêu chuẩn: {0}, {1}', ...peopleText(row.standard))}</Text>
          <Text>{translateUi('Tối đa: {0}, {1}', ...peopleText(row.max))}</Text>
        </YStack>
      ),
    },
  ];
  return (
    <Heading
      title={translateUi('Bạn xác nhận lại số liệu đọc từ PMS nhé?')}
      description={translateUi('Để theo dõi PMS chính xác, bạn xem nhanh những gì tôi đọc được trước khi tôi bắt đầu.')}
    >
      <DataTable
        label={translateUi('Số liệu PMS hiển thị và tôi đọc được')}
        columns={countColumns}
        rows={counts}
        rowKey={(row) => row.section}
        appearance="soft"
        fit
        dense
      />
      {capacities.length > 0 && (
        <YStack gap={8}>
          <Text role="heading" aria-level={3} fontSize={16} fontWeight="700">
            {translateUi('Sức chứa tôi đọc được')}
          </Text>
          <DataTable
            label={translateUi('Sức chứa tôi đọc được')}
            columns={capacityColumns}
            rows={capacities}
            rowKey={(row) => row.name}
            appearance="soft"
            fit
            dense
          />
        </YStack>
      )}
      {!check.ok && shownProblem && (
        <InfoCallout tone="warning" title={translateUi('Tôi chưa thể bắt đầu theo dõi')}>
          {problemText(check.problem)}
        </InfoCallout>
      )}
      {check.ok && check.currency === 'OTHER' && <ForeignCurrency />}
      {abilities.onboard ? (
        <XStack gap={12} flexWrap="wrap" justifyContent="center">
          <Button
            disabled={agent.busy}
            onPress={() => {
              if (!check.ok) setShownProblem(true);
              else void agent.act((control) => control.confirm());
            }}
          >
            {translateUi('Đúng rồi, bắt đầu theo dõi')}
          </Button>
          <Button intent="outline" disabled={agent.busy} onPress={() => void agent.act((control) => control.relearn())}>
            {translateUi('Chưa đúng, làm lại phần này')}
          </Button>
        </XStack>
      ) : (
        <InfoCallout>
          {translateUi('Người quản lý cần xác nhận số liệu này trước khi tôi bắt đầu theo dõi.')}
        </InfoCallout>
      )}
    </Heading>
  );
}

function ForeignCurrency() {
  return (
    <InfoCallout tone="warning">
      {translateUi('PMS đang hiển thị giá bằng tiền tệ khác VND. StayFlow không lấy giá từ PMS.')}
    </InfoCallout>
  );
}

/** Mock 4, for the catalog: DiAgent watching the PMS, whether today matches it, and reading it now. */
function Daily({
  agent,
  abilities,
  timeZone,
}: {
  agent: PmsAgent;
  abilities: PmsAgentAbilities;
  timeZone: string | null;
}) {
  const state = agent.state!;
  const syncing = state.activity.kind === 'SYNCING' ? state.activity : null;
  const today = state.syncedAt !== null && timeZone !== null && !syncDue(state.syncedAt, Date.now(), timeZone);
  const updated =
    state.syncedAt !== null && timeZone
      ? translateUi('Đang theo dõi PMS · cập nhật lúc {0}', zonedTime(state.syncedAt, timeZone))
      : translateUi('Đang theo dõi PMS');
  return (
    <Heading
      title={translateUi('Đồng hành hằng ngày')}
      description={translateUi('Tôi đọc PMS mỗi ngày và giữ hạng phòng, phòng trong StayFlow khớp với PMS.')}
    >
      <Card padding={16} gap={16}>
        <XStack gap={16} alignItems="center" flexWrap="wrap">
          <YStack padding={12} borderRadius={16} backgroundColor="$operationsInfoSurfaceThemed">
            <DiAgentMark size={40} />
          </YStack>
          <YStack flex={1} minWidth={200} gap={6} role="status">
            <XStack gap={8} alignItems="center">
              <YStack
                width={10}
                height={10}
                borderRadius="$circle"
                backgroundColor={state.source ? '$operationsStatusSuccessThemed' : '$operationsTextMutedThemed'}
              />
              <Text color="$operationsTextMutedThemed">
                {state.source ? updated : translateUi('Chưa thấy tab PMS đang mở')}
              </Text>
            </XStack>
            {syncing ? (
              <XStack gap={8} alignItems="center">
                <Spinner size="small" color="$operationsAccentThemed" />
                <Text fontSize={18} fontWeight="700">
                  {translateUi('Đang đọc PMS…')}
                </Text>
              </XStack>
            ) : today ? (
              <XStack gap={8} alignItems="center">
                <Text fontSize={20} fontWeight="700" color="$operationsSuccessTextThemed">
                  {translateUi('Hôm nay khớp PMS')}
                </Text>
                <Check size={22} color="$operationsSuccessTextThemed" />
              </XStack>
            ) : (
              <Text fontSize={18} fontWeight="700">
                {translateUi('Hôm nay chưa đọc PMS')}
              </Text>
            )}
          </YStack>
          {syncing ? (
            <Button intent="outline" disabled={agent.busy} onPress={() => void agent.act((control) => control.stop())}>
              {translateUi('Dừng')}
            </Button>
          ) : state.source ? (
            abilities.sync && (
              <Button
                disabled={agent.busy || state.running}
                onPress={() => void agent.act((control) => control.syncNow())}
              >
                {translateUi('Đồng bộ ngay')}
              </Button>
            )
          ) : (
            <Button disabled={agent.busy} onPress={() => void agent.act((control) => control.showPms())}>
              {translateUi('Mở PMS')}
            </Button>
          )}
        </XStack>
        {syncing && <Findings progress={agentProgress(syncing)} />}
        {!state.source && !syncing && (
          <Text color="$operationsTextMutedThemed">
            {translateUi('Bạn mở PMS và đăng nhập như mọi ngày, tôi sẽ tự đọc khi thấy tab PMS.')}
          </Text>
        )}
      </Card>
      {state.foreignCurrency && <ForeignCurrency />}
      <ReadOnlyNote />
    </Heading>
  );
}

function failureText(activity: Extract<PmsAgentActivity, { kind: 'FAILED' }>) {
  if (activity.problem) return problemText(activity.problem);
  if (activity.code && /LIMIT$/.test(activity.code))
    return translateUi('Lần đọc này cần nhiều bước hơn mức cho phép. Bạn thử lại sau nhé.');
  return translateUi('Tôi chưa đọc xong PMS lần này. Dữ liệu cũ vẫn giữ nguyên.');
}

/** Mock 5: signing in to the PMS again, learning again a part the PMS changed, or a reading that did not finish. */
function NeedsHelp({
  agent,
  activity,
  abilities,
}: {
  agent: PmsAgent;
  activity: Extract<PmsAgentActivity, { kind: 'LEARNING' | 'SIGNED_OUT' | 'CHANGED' | 'FAILED' }>;
  abilities: PmsAgentAbilities;
}) {
  const state = agent.state!;
  let title: string;
  let card: ReactNode;
  if (activity.kind === 'SIGNED_OUT') {
    title = translateUi('Đăng nhập lại');
    card = (
      <HelpCard
        tone="warning"
        art={<DiAgentSignInIllustration />}
        text={translateUi('Phiên đăng nhập PMS đã hết hạn. Bạn đăng nhập lại giúp tôi nhé, tôi sẽ tiếp tục ngay.')}
      >
        <XStack>
          <Button disabled={agent.busy} onPress={() => void agent.act((control) => control.showPms())}>
            {translateUi('Mở PMS')}
          </Button>
        </XStack>
      </HelpCard>
    );
  } else if (activity.kind === 'LEARNING') {
    const progress = agentProgress(activity);
    title = translateUi('Đang học lại');
    card = (
      <HelpCard
        tone="info"
        art={<DiAgentRelearnIllustration />}
        text={translateUi(
          'PMS vừa đổi giao diện màn {0}. Tôi đang học lại phần này. Dữ liệu cũ vẫn giữ nguyên, buồng phòng không bị ảnh hưởng.',
          activity.sections.map(sectionLabel).join(', '),
        )}
      >
        <XStack
          height={10}
          borderRadius={5}
          overflow="hidden"
          backgroundColor="$operationsTrackThemed"
          role="progressbar"
          aria-label={translateUi('Tiến độ học lại')}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(progress.done * 100)}
        >
          <YStack
            height={10}
            borderRadius={5}
            backgroundColor="$operationsAction"
            width={`${Math.max(8, progress.done * 100)}%`}
          />
        </XStack>
        <Text color="$operationsTextMutedThemed">{translateUi('Tôi sẽ báo khi xong')}</Text>
      </HelpCard>
    );
  } else if (activity.kind === 'CHANGED') {
    title = translateUi('Cần học lại');
    const sections = activity.sections.map(sectionLabel).join(', ');
    // Not in the mocks: someone who cannot teach DiAgent only learns who can, in the plain notice.
    card = abilities.onboard ? (
      <HelpCard
        tone="info"
        art={<DiAgentRelearnIllustration />}
        text={translateUi(
          'PMS vừa đổi giao diện màn {0}. Bạn mở tab PMS để tôi học lại phần này. Dữ liệu cũ vẫn giữ nguyên.',
          sections,
        )}
      >
        <XStack>
          <Button
            disabled={agent.busy}
            onPress={() => void agent.act((control) => (state.source ? control.relearn() : control.showPms()))}
          >
            {state.source ? translateUi('Học lại') : translateUi('Mở PMS')}
          </Button>
        </XStack>
      </HelpCard>
    ) : (
      <InfoCallout>
        {translateUi(
          'PMS vừa đổi giao diện màn {0}. Người quản lý cần mở DiAgent để tôi học lại phần này. Dữ liệu cũ vẫn giữ nguyên.',
          sections,
        )}
      </InfoCallout>
    );
  } else {
    title = translateUi('Chưa đọc xong');
    const retry =
      state.active === true && abilities.sync
        ? { label: translateUi('Thử lại'), run: () => void agent.act((control) => control.syncNow()) }
        : abilities.onboard
          ? { label: translateUi('Học lại'), run: () => void agent.act((control) => control.relearn()) }
          : null;
    card = (
      <HelpCard tone="warning" art={<DiAgentRelearnIllustration />} text={failureText(activity)}>
        {retry && (
          <XStack>
            <Button disabled={agent.busy || !state.source} onPress={retry.run}>
              {retry.label}
            </Button>
          </XStack>
        )}
      </HelpCard>
    );
  }
  return (
    <Heading
      title={translateUi('Khi cần bạn giúp')}
      description={translateUi('Một số việc cần bạn hỗ trợ để tôi có thể tiếp tục làm việc hiệu quả.')}
    >
      <Text role="heading" aria-level={3} fontSize={18} fontWeight="700">
        {title}
      </Text>
      {card}
    </Heading>
  );
}

function HelpCard({
  tone,
  art,
  text,
  children,
}: {
  tone: 'warning' | 'info';
  art: ReactNode;
  text: string;
  children?: ReactNode;
}) {
  return (
    <XStack
      gap={20}
      padding={20}
      borderRadius={16}
      flexWrap="wrap"
      alignItems="center"
      backgroundColor={tone === 'warning' ? '$operationsWarningSurfaceThemed' : '$operationsInfoSurfaceThemed'}
    >
      <XStack flexGrow={1} flexShrink={1} flexBasis={240} minWidth={0} gap={16} alignItems="flex-start">
        <DiAgentMark size={36} />
        <YStack
          flex={1}
          minWidth={0}
          gap={14}
          paddingLeft={16}
          borderLeftWidth={1}
          borderColor="$operationsCardBorderThemed"
        >
          <XStack gap={10} alignItems="flex-start" role="status">
            <YStack
              width={14}
              height={14}
              marginTop={4}
              borderRadius="$circle"
              {...(tone === 'warning'
                ? { backgroundColor: '$operationsWarningTextThemed' }
                : { borderWidth: 2, borderColor: '$operationsAccentThemed' })}
            />
            <Text flex={1} minWidth={0} fontSize={16}>
              {text}
            </Text>
          </XStack>
          {children}
        </YStack>
      </XStack>
      <YStack flexBasis={180} flexGrow={0} flexShrink={1} alignItems="center">
        {art}
      </YStack>
    </XStack>
  );
}
