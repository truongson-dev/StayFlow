import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { useMutation } from '@tanstack/react-query';
import {
  ToastNotice,
  Button,
  ScrollView,
  Stack,
  Text,
  XStack,
  MobileChatHeader,
  ChevronDown,
  ChevronRight,
  Users,
  LogOut,
  Spinner,
  SvgAsset,
  mobileRadioOnPrimaryAsset,
} from '../../../shared/mobile-ui';
import type { createVoiceParticipation } from '@repo/features/participate-voice-channel';
import type { VoicePermission } from '@repo/shared/platform';
import type { VoiceParticipants } from '@repo/entities/voice-session';
import { useMobileText } from '../../../shared/lib';
import { VoicePermissionSheet } from './voice-permission-sheet';

/**
 * The voice of a channel as the app hands it over: opening the channel joins it, unless the user left on purpose, and
 * the one `leave` it offers is the user's own, so a session it ends never reads as one that ended by itself.
 */
export type ChannelVoice = Omit<ReturnType<typeof createVoiceParticipation>, 'leave'> & {
  joinOnOpen(): Promise<void>;
  leave(): Promise<void>;
};

export function VoiceControls({
  voice,
  channelName,
  enabled,
  disabledReason,
  onOpenVoice,
  opening = false,
  onBack,
  onLeft,
  participants,
  participantsPending,
  participantsError,
  onRefreshParticipants,
}: {
  voice: ChannelVoice;
  channelName: string;
  enabled: boolean;
  disabledReason?: string;
  onOpenVoice?: () => void;
  opening?: boolean;
  onBack?: () => void;
  /** The user left the voice: the screen goes with it, even if this component is gone by the time the leave ends. */
  onLeft?: () => void;
  onSelectChannel?: () => void;
  participants?: VoiceParticipants;
  participantsPending?: boolean;
  participantsError?: unknown;
  onRefreshParticipants?: () => void;
}) {
  const { t, errorText } = useMobileText();
  const state = useSyncExternalStore(voice.store.subscribe, voice.store.getState);
  const permissions = useSyncExternalStore(voice.permissions.subscribe, voice.permissions.getState);
  // The roster folds into one line so the conversation keeps the screen (R6-07).
  const [showPeople, setShowPeople] = useState(false);
  // Opening the channel joins it unless the user left on purpose; a tap on "Thử lại" always joins.
  const join = useMutation({
    mutationFn: (onOpen?: boolean) => (onOpen ? voice.joinOnOpen() : voice.join()),
    retry: false,
    gcTime: 0,
  });
  const requestPermission = useMutation({
    mutationFn: (permission: VoicePermission) => voice.requestPermission(permission),
    retry: false,
    gcTime: 0,
  });
  // The mutation's own `onSuccess` runs even when the user locked the phone and this component was unmounted meanwhile.
  const leave = useMutation({ mutationFn: () => voice.leave(), onSuccess: () => onLeft?.(), retry: false, gcTime: 0 });
  const skipPermission = useMutation({
    mutationFn: (permission: VoicePermission) => voice.skipPermission(permission),
    retry: false,
    gcTime: 0,
  });
  const joinChannel = join.mutate;
  // The question about the permissions belongs to this screen: leaving the screen withdraws it (no spinner left behind,
  // no join later with nobody looking).
  useEffect(() => () => voice.cancelPermissions(), [voice]);
  // Opening a voice channel joins it. One attempt per channel: a failed or ended session is retried by the user.
  const attempted = useRef<typeof voice | null>(null);
  useEffect(() => {
    if (!enabled) {
      attempted.current = null;
      return;
    }
    if (state.phase === 'leaving') return;
    if (state.phase !== 'idle') {
      attempted.current = voice;
      return;
    }
    if (attempted.current === voice) return;
    attempted.current = voice;
    joinChannel(true);
  }, [enabled, voice, state.phase, joinChannel]);
  const connected = state.phase === 'connected';
  // The roster belongs to a live session; while joining the line holds only the status, as in the approved design.
  const inSession = connected || state.phase === 'standby' || state.phase === 'reconnecting';
  // While the permission sheet waits for the user the join request is still pending, but nothing is connecting.
  const asking = state.phase === 'permission';
  const entering = !connected && !asking && (state.phase === 'joining' || join.isPending);
  const leaving = state.phase === 'leaving' || leave.isPending;
  const canLeave = enabled || state.phase !== 'idle';
  const actionPending = leaving || opening;
  const actionColor = canLeave ? '$actionDangerTextThemed' : '$primaryForeground';
  const actionLabel = canLeave
    ? leaving
      ? t('Đang rời…')
      : t('Rời kênh')
    : opening
      ? t('Đang mở bộ đàm…')
      : t('Mở bộ đàm');
  const leaveChannel = () => leave.mutate();
  const retryJoin = () => join.mutate(false);
  return (
    <MobileChatHeader
      title={channelName}
      onBack={onBack}
      subtitle={
        <XStack gap={6} alignItems="center" flexWrap="wrap">
          {entering ? (
            <Spinner size="small" color="$mobileMessageMeta" />
          ) : (
            <Stack
              width={8}
              height={8}
              borderRadius={4}
              backgroundColor={connected ? '$mobileProgressSuccess' : '$mobileTextHint'}
            />
          )}
          <Text flexShrink={1} numberOfLines={1} fontSize={14} lineHeight={20} color="$mobileMessageMeta">
            {!enabled
              ? (disabledReason ?? t('Bộ đàm chưa khả dụng trên kênh này.'))
              : connected
                ? t('Trong kênh')
                : state.phase === 'standby'
                  ? t('Đang chờ nghe bộ đàm')
                  : state.phase === 'reconnecting'
                    ? t('Đang kết nối lại…')
                    : entering
                      ? t('Đang vào kênh…')
                      : asking
                        ? t('Cần cấp quyền để dùng bộ đàm')
                        : leaving
                          ? t('Đang rời kênh…')
                          : t('Chưa vào kênh')}
          </Text>
          {!inSession ? null : participantsPending ? (
            <Spinner size="small" color="$mobileMessageMeta" accessibilityLabel={t('Đang tải thành viên')} />
          ) : participants && participants.count > 0 ? (
            <Button
              intent="link"
              gap={4}
              hitSlop={{ top: 12, bottom: 12, left: 4, right: 4 }}
              aria-label={t('{0} người đang ở trong', participants.count)}
              aria-expanded={showPeople}
              onPress={() => setShowPeople((value) => !value)}
            >
              <Users size={14} color="$actionTextThemed" />
              <Text fontSize={14} lineHeight={20} color="$actionTextThemed">
                {t('{0} người', participants.count)}
              </Text>
              {showPeople ? (
                <ChevronDown size={12} color="$actionTextThemed" />
              ) : (
                <ChevronRight size={12} color="$actionTextThemed" />
              )}
            </Button>
          ) : null}
        </XStack>
      }
      action={
        (canLeave || onOpenVoice) && (
          <Button
            intent={canLeave ? 'outline' : 'primary'}
            compactAction
            disabled={actionPending}
            aria-label={actionLabel}
            accessibilityState={{ disabled: actionPending, busy: actionPending }}
            onPress={() => {
              if (canLeave) leaveChannel();
              else onOpenVoice?.();
            }}
          >
            {actionPending ? (
              <Spinner color={actionColor} />
            ) : canLeave ? (
              <LogOut size={18} color={actionColor} />
            ) : (
              <SvgAsset asset={mobileRadioOnPrimaryAsset} width={20} height={20} />
            )}
            <Text fontSize={14} lineHeight={20} fontWeight="500" color={actionColor}>
              {actionLabel}
            </Text>
          </Button>
        )
      }
    >
      {participantsError ? (
        <ToastNotice
          tone="error"
          eventKey={participantsError}
          action={
            onRefreshParticipants ? { label: t('Tải lại thành viên'), onPress: onRefreshParticipants } : undefined
          }
        >
          {errorText(participantsError)}
        </ToastNotice>
      ) : (
        participants &&
        participants.count > 0 &&
        showPeople && (
          <ScrollView maxHeight={96} nestedScrollEnabled accessibilityLabel={t('Danh sách người đang tham gia')}>
            {/* Align with the title after the 36px back button and its 8px gap. */}
            <Stack gap={6} paddingLeft={onBack ? 44 : 0} paddingTop={4} paddingBottom={8}>
              {participants.participants.map((person) => (
                <XStack
                  key={person.ownerId ? `owner:${person.ownerId}` : `staff:${person.staffId}`}
                  gap={8}
                  alignItems="flex-start"
                >
                  <Stack
                    width={4}
                    height={4}
                    marginTop={8}
                    borderRadius={2}
                    backgroundColor="$mobileTextSecondary"
                    aria-hidden
                  />
                  <Text flex={1} minWidth={0} fontSize={14} lineHeight={20} color="$mobileTextPrimary">
                    {person.name}
                  </Text>
                </XStack>
              ))}
            </Stack>
          </ScrollView>
        )
      )}
      {state.ended && (
        <ToastNotice tone="info" eventKey={state.endedEvent} action={{ label: t('Thử lại'), onPress: retryJoin }}>
          {t('Kết nối bộ đàm đã kết thúc. Kết nối lại khi cần sử dụng.')}
        </ToastNotice>
      )}
      {join.error && (
        <ToastNotice tone="error" eventKey={join.error} action={{ label: t('Thử lại'), onPress: retryJoin }}>
          {errorText(join.error)}
        </ToastNotice>
      )}
      {leave.error && (
        <ToastNotice tone="error" eventKey={leave.error}>
          {errorText(leave.error)}
        </ToastNotice>
      )}
      {state.phase === 'permission' && (
        <VoicePermissionSheet
          rows={permissions.rows}
          pending={
            requestPermission.isPending
              ? (requestPermission.variables ?? null)
              : skipPermission.isPending
                ? (skipPermission.variables ?? null)
                : null
          }
          error={requestPermission.error ?? skipPermission.error}
          onRequest={requestPermission.mutate}
          onSkip={skipPermission.mutate}
          onLeave={leaveChannel}
        />
      )}
    </MobileChatHeader>
  );
}
