import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  ToastNotice,
  BpmnMap,
  Button,
  Card,
  LoadFailedState,
  LoadingSkeleton,
  Minus,
  Plus,
  Stack,
  Text,
  XStack,
  StatusPill,
  Workflow,
  Clock,
  Layers,
  CheckCircle,
  Info,
  ChevronRight,
  InteractionRow,
} from '@di/ui';
import type { HttpClient } from '@repo/shared/api';
import {
  processActivityQueryOptions,
  processDuration,
  processMapHeat,
  processMapQueryOptions,
  processStatusLabel,
  rankedTransitions,
  type TransitionDetection,
} from '@repo/entities/process-map';
import { mobileListCardFrame, useMobileIconFrame, useMobileText } from '../../../shared/lib';
import { statusColors } from '../../../widgets/process-overview';
import { useProcessTokens } from '../model/use-process-tokens';

/**
 * Màn hình Chi tiết quy trình - Thiết kế tối ưu cho Admin theo dõi vận hành khách sạn.
 * Trực quan, đồng bộ phong cách với trang Thông báo & Nhân viên (Card bo góc, shadow nhẹ, ngôn ngữ nghiệp vụ).
 */
export function ProcessMapPage({
  dependencies,
  processId,
  streamError,
}: {
  dependencies: { client: HttpClient; sessionScope: string; accommodationId: string };
  processId: string;
  streamError: string | null;
}) {
  const { client, sessionScope, accommodationId } = dependencies;
  const { t, message, errorText } = useMobileText();
  const { darkFrame: iconDarkFrame } = useMobileIconFrame();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [zoom, setZoom] = useState(60);

  const map = useQuery(processMapQueryOptions(client, sessionScope, accommodationId, processId));
  const activity = useQuery(processActivityQueryOptions(sessionScope, accommodationId, processId));

  const heat = useMemo(() => (map.data ? processMapHeat(map.data) : {}), [map.data]);
  const names = useMemo(
    () => Object.fromEntries((map.data?.nodes ?? []).map((node) => [node.id, node.name ?? node.id])),
    [map.data],
  );
  const ranking = useMemo(() => rankedTransitions(map.data?.detection ?? null), [map.data]);
  const { standing, tokens, moves, finishMove } = useProcessTokens(map.data, activity.data);

  if (map.isPending)
    return (
      <Stack padding={16} paddingHorizontal="$lg" gap={12} backgroundColor="$surfaceWhiteThemed">
        <LoadingSkeleton />
      </Stack>
    );

  if (map.isError)
    return (
      <Stack padding={16} paddingHorizontal="$lg" gap={12} backgroundColor="$surfaceWhiteThemed">
        <ToastNotice
          tone="error"
          eventKey={map.error}
          action={{ label: t('Thử lại'), onPress: () => void map.refetch() }}
        >
          {errorText(map.error)}
        </ToastNotice>
        <LoadFailedState message={t('Chưa tải được quy trình vận hành.')} onRetry={() => void map.refetch()} />
      </Stack>
    );

  const detection = map.data.detection;
  const live = activity.data !== undefined;
  const counts = activity.data?.activeTokens ?? {};
  const active = Object.entries(counts)
    .filter(([, count]) => count > 0)
    .sort((left, right) => right[1] - left[1]);
  const activeTotal = active.reduce((sum, [, count]) => sum + count, 0);
  const waitingTotal = Object.values(standing).reduce((sum, list) => sum + list.length, 0);
  const bottleneckCount = ranking.filter(
    (row) => row.status === 'RED' || row.status === 'ORANGE' || row.status === 'YELLOW',
  ).length;
  const stepCount =
    (map.data?.nodes ?? []).filter((n) => n.type !== 'startEvent' && n.type !== 'endEvent').length ||
    (map.data?.nodes ?? []).length;

  const step = (row: TransitionDetection) =>
    t(
      '{0} → {1}',
      row.fromElementId ? (names[row.fromElementId] ?? row.fromElementId) : t('Bắt đầu'),
      names[row.elementId] ?? row.elementId,
    );

  return (
    <Stack paddingHorizontal="$lg" paddingTop={8} paddingBottom={48} gap={16} backgroundColor="$surfaceWhiteThemed">
      {streamError && (
        <ToastNotice tone="warning" eventKey={streamError}>
          {streamError}
        </ToastNotice>
      )}
      {/* 1. THÔNG TIN QUY TRÌNH CHÍNH */}
      <Card padding={16} gap={14} {...mobileListCardFrame}>
        <XStack gap={14} alignItems="center">
          <Stack
            width={48}
            height={48}
            flexShrink={0}
            borderRadius={14}
            backgroundColor="$mobileIconSurface"
            alignItems="center"
            justifyContent="center"
            $theme-dark={iconDarkFrame}
          >
            <Workflow size={24} color="$mobileActionLink" />
          </Stack>
          <Stack flex={1} minWidth={0} gap={4}>
            <Text numberOfLines={2} fontSize={18} lineHeight={24} fontWeight="bold" color="$mobileTextPrimary">
              {map.data.name}
            </Text>
            <XStack gap={8} alignItems="center" flexWrap="wrap">
              <StatusPill compact tone={live ? 'success' : 'neutral'}>
                {live ? t('Đang theo dõi trực tiếp') : t('Đang theo dõi')}
              </StatusPill>
              <Text fontSize={13} lineHeight={18} color="$mobileTextSecondary">
                {t('Phiên bản {0}', map.data.processVersion)}
              </Text>
            </XStack>
          </Stack>
        </XStack>

        <XStack
          paddingTop={12}
          borderTopWidth={1}
          borderColor="$operationsBorderThemed"
          alignItems="center"
          justifyContent="space-between"
          gap={8}
        >
          <Text flex={1} fontSize={13} lineHeight={18} color="$mobileTextSecondary">
            {live
              ? t('{0} công việc đang trong quy trình', activeTotal)
              : t('Quy trình vận hành đang theo dõi hoạt động')}
          </Text>
          <StatusPill compact tone={live ? 'success' : 'neutral'}>
            {live ? t('Hoạt động') : t('Ổn định')}
          </StatusPill>
        </XStack>
      </Card>

      {/* 2. HÀNG THÔNG TIN TỔNG QUAN (QUICK METRICS) */}
      <XStack gap={8}>
        <Stack
          flex={1}
          paddingVertical={12}
          paddingHorizontal={6}
          borderRadius={14}
          backgroundColor="$surfaceWhiteThemed"
          borderWidth={1}
          borderColor="$operationsBorderThemed"
          alignItems="center"
          gap={4}
          shadowColor="$shadowColor"
          shadowOpacity={0.04}
          shadowRadius={6}
          elevation={1}
        >
          <Text fontSize={11} lineHeight={14} fontWeight="500" color="$mobileTextSecondary" textAlign="center">
            {t('Số bước')}
          </Text>
          <Text fontSize={16} lineHeight={20} fontWeight="bold" color="$mobileTextPrimary">
            {stepCount}
          </Text>
        </Stack>

        <Stack
          flex={1}
          paddingVertical={12}
          paddingHorizontal={6}
          borderRadius={14}
          backgroundColor="$surfaceWhiteThemed"
          borderWidth={1}
          borderColor="$operationsBorderThemed"
          alignItems="center"
          gap={4}
          shadowColor="$shadowColor"
          shadowOpacity={0.04}
          shadowRadius={6}
          elevation={1}
        >
          <Text fontSize={11} lineHeight={14} fontWeight="500" color="$mobileTextSecondary" textAlign="center">
            {t('Đang xử lý')}
          </Text>
          <Text
            fontSize={16}
            lineHeight={20}
            fontWeight="bold"
            color={live && activeTotal > 0 ? '$primary' : '$mobileTextPrimary'}
          >
            {live ? activeTotal : 0}
          </Text>
        </Stack>

        <Stack
          flex={1}
          paddingVertical={12}
          paddingHorizontal={6}
          borderRadius={14}
          backgroundColor="$surfaceWhiteThemed"
          borderWidth={1}
          borderColor="$operationsBorderThemed"
          alignItems="center"
          gap={4}
          shadowColor="$shadowColor"
          shadowOpacity={0.04}
          shadowRadius={6}
          elevation={1}
        >
          <Text fontSize={11} lineHeight={14} fontWeight="500" color="$mobileTextSecondary" textAlign="center">
            {t('Đang chờ')}
          </Text>
          <Text fontSize={16} lineHeight={20} fontWeight="bold" color="$mobileTextPrimary">
            {live ? waitingTotal : 0}
          </Text>
        </Stack>

        <Stack
          flex={1}
          paddingVertical={12}
          paddingHorizontal={6}
          borderRadius={14}
          backgroundColor="$surfaceWhiteThemed"
          borderWidth={1}
          borderColor="$operationsBorderThemed"
          alignItems="center"
          gap={4}
          shadowColor="$shadowColor"
          shadowOpacity={0.04}
          shadowRadius={6}
          elevation={1}
        >
          <Text fontSize={11} lineHeight={14} fontWeight="500" color="$mobileTextSecondary" textAlign="center">
            {t('Điểm nghẽn')}
          </Text>
          <Text
            fontSize={16}
            lineHeight={20}
            fontWeight="bold"
            color={bottleneckCount > 0 ? '$actionWarningTextThemed' : '$mobileSuccessText'}
          >
            {bottleneckCount > 0 ? bottleneckCount : t('Không')}
          </Text>
        </Stack>
      </XStack>

      {/* 3. CARD ĐIỂM NGHẼN */}
      <Card padding={16} gap={12} {...mobileListCardFrame}>
        <XStack alignItems="center" justifyContent="space-between">
          <XStack alignItems="center" gap={10}>
            <Stack
              width={34}
              height={34}
              borderRadius={10}
              backgroundColor="$operationsInfoSurfaceThemed"
              alignItems="center"
              justifyContent="center"
            >
              <Clock size={18} color="$mobileActionLink" />
            </Stack>
            <Text fontSize={16} lineHeight={22} fontWeight="bold" color="$mobileTextPrimary">
              {t('Điểm nghẽn')}
            </Text>
          </XStack>
          <StatusPill compact tone={bottleneckCount > 0 ? 'warning' : 'neutral'}>
            {bottleneckCount > 0 ? t('{0} bước chậm', bottleneckCount) : t('Chưa ghi nhận')}
          </StatusPill>
        </XStack>

        {!detection || !detection.unlocked || ranking.length === 0 ? (
          <XStack
            gap={10}
            padding={12}
            borderRadius={12}
            backgroundColor="$operationsSurfaceSubtleThemed"
            alignItems="flex-start"
          >
            <Stack marginTop={2}>
              <Info size={18} color="$muted" />
            </Stack>
            <Stack flex={1} gap={2}>
              <Text fontSize={13} lineHeight={18} fontWeight="600" color="$mobileTextPrimary">
                {t('Chưa có dữ liệu để xác định điểm nghẽn')}
              </Text>
              <Text fontSize={13} lineHeight={18} color="$mobileTextSecondary">
                {t(
                  'Hiện tại chưa có bước nào bị chậm hoặc tồn đọng. Hệ thống sẽ tự động ghi nhận khi có lượt xử lý hoàn tất.',
                )}
              </Text>
            </Stack>
          </XStack>
        ) : (
          <Stack gap={8}>
            {ranking.map((row, index) => {
              const [surface, text] = statusColors[row.status];
              const isSelected = selectedId === row.elementId;
              return (
                <Stack
                  key={`${row.fromElementId ?? ''}>${row.elementId}`}
                  gap={6}
                  padding={12}
                  borderRadius={12}
                  borderWidth={1}
                  borderColor={isSelected ? '$primary' : '$operationsBorderThemed'}
                  backgroundColor={isSelected ? '$operationsSelectionSurfaceThemed' : '$operationsSurfaceSubtleThemed'}
                  accessible
                  accessibilityRole="button"
                  accessibilityLabel={t('Xem {0} trên sơ đồ', step(row))}
                  onPress={() => setSelectedId(row.elementId)}
                  pressStyle={{ opacity: 0.8 }}
                >
                  <XStack gap={8} alignItems="center" justifyContent="space-between">
                    <Text flex={1} fontSize={14} lineHeight={20} fontWeight="600" color="$mobileTextPrimary">
                      {index + 1}. {step(row)}
                    </Text>
                    <Stack paddingHorizontal={8} paddingVertical={2} borderRadius={999} backgroundColor={surface}>
                      <Text fontSize={12} lineHeight={16} fontWeight="600" color={text}>
                        {message(processStatusLabel(row.status))}
                      </Text>
                    </Stack>
                  </XStack>
                  <Text fontSize={13} lineHeight={18} color="$mobileTextSecondary">
                    {t(
                      'Thời gian xử lý: {0} (chuẩn: {1}) · {2}/{3} lượt trễ',
                      message(processDuration(row.currentMedianSeconds)),
                      message(processDuration(row.baselineMedianSeconds)),
                      row.delayedCount ?? 0,
                      row.currentCount,
                    )}
                  </Text>
                </Stack>
              );
            })}
          </Stack>
        )}
      </Card>

      {/* 4. CARD BƯỚC ĐANG ĐƯỢC XỬ LÝ */}
      <Card padding={16} gap={12} {...mobileListCardFrame}>
        <XStack alignItems="center" justifyContent="space-between">
          <XStack alignItems="center" gap={10}>
            <Stack
              width={34}
              height={34}
              borderRadius={10}
              backgroundColor="$mobileIconSurface"
              alignItems="center"
              justifyContent="center"
              $theme-dark={iconDarkFrame}
            >
              <Layers size={18} color="$mobileActionLink" />
            </Stack>
            <Text fontSize={16} lineHeight={22} fontWeight="bold" color="$mobileTextPrimary">
              {t('Bước đang được xử lý')}
            </Text>
          </XStack>
          <StatusPill compact tone={active.length > 0 ? 'success' : 'neutral'}>
            {active.length > 0 ? t('{0} bước', active.length) : t('Chưa có')}
          </StatusPill>
        </XStack>

        {!live || active.length === 0 ? (
          <XStack
            gap={10}
            padding={12}
            borderRadius={12}
            backgroundColor="$operationsSurfaceSubtleThemed"
            alignItems="center"
          >
            <CheckCircle size={18} color="$mobileSuccessText" />
            <Text flex={1} fontSize={13} lineHeight={18} color="$mobileTextSecondary">
              {t('Chưa có công việc nào đang được xử lý.')}
            </Text>
          </XStack>
        ) : (
          <Stack gap={8}>
            {active.map(([id, count]) => {
              const isSelected = selectedId === id;
              return (
                <InteractionRow
                  key={id}
                  minHeight={50}
                  paddingHorizontal={12}
                  paddingVertical={10}
                  borderRadius={12}
                  borderWidth={1}
                  borderColor={isSelected ? '$primary' : '$operationsBorderThemed'}
                  backgroundColor={isSelected ? '$operationsSelectionSurfaceThemed' : '$operationsSurfaceSubtleThemed'}
                  accessible
                  accessibilityRole="button"
                  accessibilityLabel={t('Xem {0} trên sơ đồ', names[id] ?? id)}
                  onPress={() => setSelectedId(id)}
                  pressStyle={{ opacity: 0.8 }}
                >
                  <XStack flex={1} alignItems="center" gap={10}>
                    <Stack
                      width={28}
                      height={28}
                      borderRadius="$circle"
                      backgroundColor="$surfaceWhiteThemed"
                      alignItems="center"
                      justifyContent="center"
                    >
                      <Layers size={14} color="$mobileActionLink" />
                    </Stack>
                    <Text flex={1} fontSize={14} lineHeight={20} fontWeight="600" color="$mobileTextPrimary">
                      {names[id] ?? id}
                    </Text>
                    <StatusPill compact tone="neutral">
                      {t('{0} công việc', count)}
                    </StatusPill>
                    <ChevronRight size={16} color="$muted" />
                  </XStack>
                </InteractionRow>
              );
            })}
          </Stack>
        )}
      </Card>

      {/* 5. CARD SƠ ĐỒ QUY TRÌNH */}
      <Card padding={16} gap={12} {...mobileListCardFrame}>
        <XStack alignItems="center" justifyContent="space-between">
          <XStack alignItems="center" gap={10}>
            <Stack
              width={34}
              height={34}
              borderRadius={10}
              backgroundColor="$mobileIconSurface"
              alignItems="center"
              justifyContent="center"
              $theme-dark={iconDarkFrame}
            >
              <Workflow size={18} color="$mobileActionLink" />
            </Stack>
            <Text fontSize={16} lineHeight={22} fontWeight="bold" color="$mobileTextPrimary">
              {t('Sơ đồ quy trình')}
            </Text>
          </XStack>

          {/* Bộ zoom nhỏ gọn, bo góc mềm */}
          <XStack
            alignItems="center"
            gap={2}
            padding={2}
            borderRadius={10}
            backgroundColor="$operationsSurfaceSubtleThemed"
            borderWidth={1}
            borderColor="$operationsBorderThemed"
          >
            <Button
              size="$2"
              height={28}
              width={28}
              minWidth={28}
              minHeight={28}
              borderRadius={8}
              intent="ghost"
              iconOnly
              aria-label={t('Thu nhỏ sơ đồ')}
              disabled={zoom <= 40}
              onPress={() => setZoom(Math.max(40, zoom - 20))}
            >
              <Minus size={14} color="$actionTextThemed" />
            </Button>
            <Text
              fontSize={12}
              lineHeight={16}
              fontWeight="600"
              minWidth={36}
              textAlign="center"
              color="$mobileTextPrimary"
            >
              {zoom}%
            </Text>
            <Button
              size="$2"
              height={28}
              width={28}
              minWidth={28}
              minHeight={28}
              borderRadius={8}
              intent="ghost"
              iconOnly
              aria-label={t('Phóng to sơ đồ')}
              disabled={zoom >= 140}
              onPress={() => setZoom(Math.min(140, zoom + 20))}
            >
              <Plus size={14} color="$actionTextThemed" />
            </Button>
          </XStack>
        </XStack>

        {/* Thanh trạng thái bước đang chọn */}
        {selectedId && (
          <XStack
            padding={10}
            paddingHorizontal={12}
            borderRadius={10}
            backgroundColor="$operationsSelectionSurfaceThemed"
            borderWidth={1}
            borderColor="$operationsBorderThemed"
            alignItems="center"
            justifyContent="space-between"
          >
            <XStack gap={8} alignItems="center" flex={1} minWidth={0}>
              <Info size={16} color="$mobileActionLink" />
              <Text flex={1} numberOfLines={1} fontSize={13} fontWeight="600" color="$mobileActionLink">
                {t('Đang xem: {0}', names[selectedId] ?? selectedId)}
              </Text>
            </XStack>
            <Button intent="ghost" height={26} paddingHorizontal={8} onPress={() => setSelectedId(null)}>
              <Text fontSize={12} color="$muted">
                {t('Bỏ chọn')}
              </Text>
            </Button>
          </XStack>
        )}

        {/* Vùng sơ đồ BPMN cuộn ngang mượt mà */}
        <Stack
          borderRadius={14}
          borderWidth={1}
          borderColor="$operationsBorderThemed"
          backgroundColor="$surfaceWhiteThemed"
          overflow="hidden"
          padding={8}
        >
          <BpmnMap
            label={t('Sơ đồ quy trình {0}', map.data.name)}
            nodes={map.data.nodes}
            edges={map.data.edges}
            tones={heat}
            counts={counts}
            tokens={tokens}
            moves={moves}
            onMoveEnd={finishMove}
            selectedId={selectedId}
            onSelect={setSelectedId}
            scale={zoom / 100}
          />
        </Stack>
      </Card>
    </Stack>
  );
}
