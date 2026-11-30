import { useMobileHeaderRefresh } from '../../../widgets/mobile-header';
import type { EvidenceCompletion } from '../model/evidence-completion';
import { ContentDialog } from '@di/ui/option-dialog.native';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import {
  ToastNotice,
  Button,
  FormScope,
  NavigationTabs,
  ScrollView,
  LoadFailedState,
  LoadingSkeleton,
  Stack,
  Text,
  useForm,
} from '@di/ui';
import {
  taskDetailQueryOptions,
  taskAttachmentsQueryOptions,
  taskTimelineQueryOptions,
  taskEligibleStaffQueryOptions,
  taskAttachmentPath,
  taskRoutingExplanation,
  isGuestRequest,
  isStaffTaskInProgress,
  isTaskTerminal,
  isStayoverHousekeepingTask,
  isCheckoutInspectionTask,
  MAX_HANDOVER_REASON,
  type Task,
  type TaskAttachment,
} from '@repo/entities/task';
import { claimTaskMutationOptions } from '@repo/features/claim-task';
import {
  assignTaskInputSchema,
  assignTaskMutationOptions,
  taskAssignmentFieldErrors,
  taskAssignmentFieldOrder,
} from '@repo/features/assign-task';
import { useTaskDeferral } from '@repo/features/change-task-deferral';
import { TaskDeferralDialog } from './task-deferral-dialog';
import { releaseTaskMutationOptions } from '@repo/features/release-task';
import { MAX_COMPLETION_NOTE } from '@repo/features/complete-task';
import {
  canUploadTaskEvidence,
  MAX_TASK_EVIDENCE_FILES,
  validateEvidenceSelection,
  type UploadTaskAttachmentDependencies,
} from '@repo/features/upload-task-attachment';
import type { FileInput, MediaPickerSource } from '@repo/shared/platform';
import { translateFieldErrors } from '@repo/shared/lib';
import { TaskSummary } from './task-summary';
import { TaskAssignmentDialog } from './task-assignment-dialog';
import { TaskClaimMenu } from './task-claim-menu';
import { TaskActionButtons, type TaskActionItem } from '../../../widgets/task-card';
import { TaskProgressCard } from './task-progress-card';
import { TaskEvidence, type EvidenceDraft } from './task-evidence';
import { TaskOfferOutcome } from './task-offer-outcome';
import { isTaskForbidden } from '../lib/task-offer-outcome';
import { NoteInput } from './note-input';
import { VideoAttachment as AttachmentVideo } from '@di/ui/video-attachment.native';
import { AttachmentImage } from '../../../widgets/attachment-image';
import { formatMobileMoney, useMobileText } from '../../../shared/lib';
import { MobileDialog } from '../../../shared/ui';
import { cashAnswerTotal } from '../lib/cash-answer';

/** A swipeable strip of a task's photos and videos: what the guest sent, or the evidence of the finished work. */
function TaskMediaStrip({
  items,
  label,
  imageName,
  videoName,
  uri,
  headers,
}: {
  items: readonly TaskAttachment[];
  label: string;
  imageName: string;
  videoName: string;
  uri: (item: TaskAttachment) => string;
  headers: Record<string, string>;
}) {
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      accessibilityLabel={label}
      snapToInterval={172}
      decelerationRate="fast"
      contentContainerStyle={{ gap: 12 }}
    >
      {items.map((item, index) => (
        <Stack key={item.id} width={160} gap={4}>
          {item.mediaType.startsWith('image/') && (
            <AttachmentImage
              autoLoad
              thumbnail
              name={item.filename ?? imageName}
              source={{ uri: uri(item), headers }}
            />
          )}
          {item.mediaType.startsWith('video/') && (
            <AttachmentVideo
              autoLoad
              thumbnail
              name={item.filename ?? videoName}
              source={{ uri: uri(item), headers }}
            />
          )}
          {items.length > 1 && (
            <Text fontSize={12} color="$muted" textAlign="center">
              {index + 1}/{items.length}
            </Text>
          )}
        </Stack>
      ))}
    </ScrollView>
  );
}

export function TaskDetailPage({
  dependencies,
  id,
  staffId,
  roleCodes,
  canClaim,
  canComplete,
  canAssign,
  canDispatch,
  canOpenConversation,
  canReadRooms,
  onPickEvidence,
  onCompleteEvidence,
  renderConversation,
  apiBaseUrl,
  imageHeaders,
  onNavigationState,
}: {
  dependencies: UploadTaskAttachmentDependencies;
  id: string;
  staffId: string;
  roleCodes: readonly string[];
  canClaim: (task: Task) => boolean;
  canComplete: boolean;
  canDispatch: boolean;
  canAssign: (task: Task | undefined) => boolean;
  /** Whether the viewer may read the guest request's chat: the backend refuses it to everyone else. */
  canOpenConversation: (task: Task) => boolean;
  canReadRooms: boolean;
  onCompleteEvidence: EvidenceCompletion;
  onPickEvidence: (source: MediaPickerSource) => Promise<FileInput | null>;
  renderConversation: (task: Task, summary: ReactNode, completion: ReactNode) => ReactNode;
  apiBaseUrl: string;
  imageHeaders: Record<string, string>;
  onNavigationState: (state: { busy: boolean; dirty: boolean }) => void;
}) {
  const { t, message, dateLocale, errorText } = useMobileText();
  const money = (amount: number) => formatMobileMoney(amount, dateLocale, t);
  const { client, sessionScope, accommodationId } = dependencies;
  const detail = useQuery({
    ...taskDetailQueryOptions(client, sessionScope, accommodationId, id),
    refetchInterval: 30000,
  });
  const attachments = useQuery({
    ...taskAttachmentsQueryOptions(client, sessionScope, accommodationId, id),
    enabled: detail.isSuccess,
  });
  const activities = useQuery({
    ...taskTimelineQueryOptions(dependencies, id, detail.data?.updatedAt),
    enabled: detail.isSuccess,
  });
  useEffect(() => {
    if (detail.data?.lastEditedAt) {
      void attachments.refetch();
    }
  }, [detail.data?.lastEditedAt, attachments.refetch]);
  const claim = useMutation(claimTaskMutationOptions(dependencies));
  const assign = useMutation(assignTaskMutationOptions(dependencies));
  const release = useMutation(releaseTaskMutationOptions(dependencies));
  const deferral = useTaskDeferral(dependencies);
  const [releasing, setReleasing] = useState(false);
  const [releaseReason, setReleaseReason] = useState('');
  const [assigning, setAssigning] = useState(false);
  const [assignee, setAssignee] = useState<string | null>(null);
  const eligible = useQuery({
    ...taskEligibleStaffQueryOptions(client, sessionScope, accommodationId, id),
    enabled: assigning && canAssign(detail.data) && detail.isSuccess,
  });
  const [tab, setTab] = useState<'request' | 'chat'>('request');
  const [confirm, setConfirm] = useState(false);
  const [picking, setPicking] = useState(false);
  // Raw failures; described in the active language at render time.
  const [pickerError, setPickerError] = useState<unknown>(null);
  const [drafts, setDrafts] = useState<EvidenceDraft[]>([]);
  const [uploadingKey, setUploadingKey] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  // A guest's cash order: the total the guest owes, while the housekeeper says whether they collected it.
  const [cashTotal, setCashTotal] = useState<number | null>(null);
  // Optional remark for reception, e.g. damage an inspection found; kept across the cash question.
  const [note, setNote] = useState('');
  const active = useRef(true);
  const pickerLock = useRef(false);
  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
    };
  }, []);
  // A denied refresh must not keep the private task or its chat mounted from cached data.
  const staleOffer = detail.isError && isTaskForbidden(detail.error);
  const task = staleOffer ? undefined : detail.data;
  // Internal and inspection tasks have no conversation, so they show the request alone, without the chat tab.
  const hasConversation = task ? isGuestRequest(task) : false;
  // The tab is for who may open that conversation; the pool and unrelated desk staff see the request alone.
  const showConversation = task ? canOpenConversation(task) : false;
  const busy = claim.isPending || assign.isPending || release.isPending || deferral.pending || picking || submitting;
  const dirty =
    deferral.dirty ||
    drafts.length > 0 ||
    note.trim().length > 0 ||
    releaseReason.trim().length > 0 ||
    assignee !== null;
  useEffect(() => {
    onNavigationState({ busy, dirty });
    return () => onNavigationState({ busy: false, dirty: false });
  }, [onNavigationState, busy, dirty]);
  const canRelease = !detail.isError && task !== undefined && isStaffTaskInProgress(task, staffId);
  const requestMedia = attachments.data?.filter((item) => item.purpose === 'request') ?? [];
  // A finished task keeps the photos that proved it, read-only, for whoever opens it later (R6-02).
  const completedEvidence =
    task?.status === 'completed' ? (attachments.data?.filter((item) => item.purpose === 'evidence') ?? []) : [];
  const mediaUri = (item: TaskAttachment) => `${apiBaseUrl}${taskAttachmentPath(accommodationId, id, item.id)}`;
  useMobileHeaderRefresh({
    visible: !(detail.isError && !staleOffer && !task) && !(task && isTaskTerminal(task)),
    disabled: busy || detail.isFetching,
    onPress: () => {
      void detail.refetch();
      void attachments.refetch();
      void activities.refetch();
    },
  });
  const evidenceCount = attachments.data?.filter((item) => item.purpose === 'evidence').length ?? 0;
  const assignment = useForm({
    errors: translateFieldErrors(
      taskAssignmentFieldErrors(
        assignTaskInputSchema.safeParse({
          staffId: assignee && eligible.data?.some((person) => person.id === assignee) ? assignee : '',
        }).error,
      ),
      message,
    ),
    order: taskAssignmentFieldOrder,
    busy,
  });
  const { reset: resetAssignment } = assignment;
  // Each opening of the assignment dialog starts without problems shown.
  useEffect(() => {
    if (!assigning) resetAssignment();
  }, [assigning, resetAssignment]);
  const evidenceLimit = MAX_TASK_EVIDENCE_FILES;
  const canProvideEvidence =
    !detail.isError && !task?.deferredUntil && canUploadTaskEvidence(task, { id: staffId, isStaff: true, canComplete });
  const canDefer = Boolean(
    !detail.isError &&
    task &&
    isStayoverHousekeepingTask(task) &&
    !isTaskTerminal(task) &&
    (canDispatch || (task.ownerStaffId === staffId && canComplete)),
  );
  const hasTaskActions = Boolean(
    task && !detail.isError && (canDefer || canClaim(task) || canRelease || canAssign(task) || canProvideEvidence),
  );
  async function pickEvidence(source: MediaPickerSource, replaceKey?: string) {
    if (
      busy ||
      pickerLock.current ||
      !canProvideEvidence ||
      !attachments.isSuccess ||
      (!replaceKey && evidenceCount + drafts.length >= evidenceLimit)
    )
      return;
    pickerLock.current = true;
    setPicking(true);
    setPickerError(null);
    try {
      const file = await onPickEvidence(source);
      if (file && active.current) {
        const next = drafts.filter((item) => item.key !== replaceKey);
        validateEvidenceSelection([...next.map((item) => item.file), file], evidenceCount);
        const entry = { key: replaceKey ?? `evidence-${Date.now()}-${Math.random()}`, file };
        setDrafts(replaceKey ? drafts.map((item) => (item.key === replaceKey ? entry : item)) : [...drafts, entry]);
      }
    } catch (error) {
      if (active.current) setPickerError(error);
    } finally {
      pickerLock.current = false;
      if (active.current) setPicking(false);
    }
  }
  /** [cashCollected] answers the cash question; any evidence it follows is already on the server. */
  async function finishTask(cashCollected?: boolean, inspectionPassed?: boolean) {
    if (busy || pickerLock.current || !canProvideEvidence) return;
    pickerLock.current = true;
    setSubmitting(true);
    setPickerError(null);
    let currentKey: string | null = null;
    try {
      const completed = await onCompleteEvidence(
        id,
        drafts,
        {
          isCurrent: () => active.current,
          onUploading: (draft) => {
            currentKey = draft.key;
            setUploadingKey(draft.key);
            setDrafts((previous) =>
              previous.map((item) => (item.key === draft.key ? { ...item, error: undefined } : item)),
            );
          },
          onUploaded: (draft) => setDrafts((previous) => previous.filter((item) => item.key !== draft.key)),
          onCompleting: () => {
            currentKey = null;
            setUploadingKey(null);
          },
        },
        { cashCollected, note, inspectionPassed },
      );
      if (!completed) return;
      if (active.current) {
        setCashTotal(null);
        setNote('');
        setConfirm(false);
      }
    } catch (error) {
      if (active.current) {
        const total = cashAnswerTotal(error);
        if (total !== null) setCashTotal(total);
        else if (currentKey)
          setDrafts((previous) => previous.map((item) => (item.key === currentKey ? { ...item, error } : item)));
        else setPickerError(error);
      }
    } finally {
      pickerLock.current = false;
      if (active.current) {
        setSubmitting(false);
        setUploadingKey(null);
      }
    }
  }
  // The page's own trigger steps aside while its dialog is open, so the sheet's submit is the only look-alike
  // action on screen (R7-android-06).
  const completion = canProvideEvidence && (
    <>
      {confirm && cashTotal !== null && (
        <ContentDialog
          title={t('Khách đã trả tiền chưa?')}
          onClose={() => {
            if (!busy) setConfirm(false);
          }}
        >
          <Stack gap={10}>
            <Text>
              {t('Khách chọn trả tiền mặt {0} cho đơn này. Bạn đã thu tiền của khách chưa?', money(cashTotal))}
            </Text>
            {pickerError !== null && (
              <ToastNotice tone="error" eventKey={pickerError}>
                {errorText(pickerError)}
              </ToastNotice>
            )}
            <Button
              disabled={busy}
              onPress={() => {
                void finishTask(true);
              }}
            >
              {submitting ? t('Đang hoàn thành…') : t('Đã thu {0}', money(cashTotal))}
            </Button>
            <Button
              intent="outline"
              disabled={busy}
              onPress={() => {
                void finishTask(false);
              }}
            >
              {t('Khách không trả – ghi vào tiền phòng')}
            </Button>
            <Text color="$muted" fontSize={14}>
              {t('Tiền đã thu chờ bạn nộp cho lễ tân; khách chưa trả sẽ thanh toán khi trả phòng.')}
            </Text>
          </Stack>
        </ContentDialog>
      )}
      {confirm && cashTotal === null && (
        <MobileDialog
          appearance="completion"
          title={task?.origin === 'housekeeping_inspection' ? t('Đánh giá phòng sau dọn') : t('Hoàn thành công việc')}
          onClose={() => {
            if (!busy) setConfirm(false);
          }}
          footer={
            <Stack gap={8}>
              <Button
                disabled={busy}
                height="auto"
                minHeight={52}
                paddingHorizontal={16}
                paddingVertical={14}
                borderRadius={18}
                shadowColor="$primary"
                shadowOpacity={0.14}
                shadowRadius={8}
                shadowOffset={{ width: 0, height: 4 }}
                elevation={2}
                onPress={() => {
                  void finishTask(undefined, task?.origin === 'housekeeping_inspection' ? true : undefined);
                }}
              >
                <Text
                  flexShrink={1}
                  fontSize={14}
                  lineHeight={20}
                  fontWeight="bold"
                  textAlign="center"
                  color="$primaryForeground"
                >
                  {submitting
                    ? t('Đang hoàn thành…')
                    : task?.origin === 'housekeeping_inspection'
                      ? t('Đạt yêu cầu — duyệt phòng')
                      : t('Xác nhận hoàn thành')}
                </Text>
              </Button>
              {task?.origin === 'housekeeping_inspection' && (
                <Button
                  intent="outline"
                  disabled={busy}
                  onPress={() => {
                    void finishTask(undefined, false);
                  }}
                >
                  {t('Chưa đạt — yêu cầu dọn lại')}
                </Button>
              )}
            </Stack>
          }
        >
          <TaskEvidence
            items={(attachments.data ?? [])
              .filter((item) => item.purpose === 'evidence')
              .map((item) => ({
                id: item.id,
                name: item.filename ?? t('Bằng chứng'),
                mediaType: item.mediaType,
                source: { uri: mediaUri(item), headers: imageHeaders },
              }))}
            loading={attachments.isPending}
            loadError={attachments.error}
            onReload={() => {
              void attachments.refetch();
            }}
            editable={canProvideEvidence && attachments.isSuccess}
            busy={busy}
            drafts={drafts}
            uploadingKey={uploadingKey}
            error={pickerError}
            maxFiles={evidenceLimit}
            onRemove={(key) => setDrafts((previous) => previous.filter((item) => item.key !== key))}
            onPick={(source, replaceKey) => {
              void pickEvidence(source, replaceKey);
            }}
            completion={
              <Stack gap={24} paddingTop={2} paddingBottom={4}>
                <NoteInput
                  appearance="completion"
                  name="note"
                  maxLength={MAX_COMPLETION_NOTE}
                  label={
                    task?.origin === 'housekeeping_inspection' ? t('Nhận xét kiểm tra') : t('Ghi chú khi hoàn thành')
                  }
                  placeholder={
                    task?.origin === 'housekeeping_inspection'
                      ? t('Nêu rõ phần cần dọn lại nếu phòng chưa đạt yêu cầu')
                      : t('Ghi chú cho lễ tân (không bắt buộc), ví dụ hư hỏng hoặc đồ khách để quên')
                  }
                  value={note}
                  disabled={busy}
                  onChangeText={setNote}
                />
                <Text color="$mobileTextSecondary" fontSize={12} lineHeight={18}>
                  {task?.origin === 'housekeeping_inspection'
                    ? t('Ảnh và lý do không bắt buộc. Nếu chưa đạt, phòng sẽ chờ dọn lại và kiểm tra lần nữa.')
                    : hasConversation
                      ? t('Sau khi hoàn thành, công việc và trò chuyện với khách sẽ chuyển sang chỉ đọc.')
                      : t('Sau khi hoàn thành, công việc sẽ chuyển sang chỉ đọc.')}
                </Text>
              </Stack>
            }
          />
        </MobileDialog>
      )}
    </>
  );
  const routingExplanation = task ? taskRoutingExplanation(task, activities.data?.items, roleCodes) : null;
  const actionButtons: TaskActionItem[] = [];
  if (task && !detail.isError) {
    if (canDefer)
      actionButtons.push({
        kind: task.deferredUntil ? 'resume' : 'defer',
        label: task.deferredUntil ? t('Tiếp tục dọn phòng') : t('Tạm hoãn dọn phòng'),
        disabled: busy,
        onPress: () => deferral.open(task),
      });
    if (canRelease)
      actionButtons.push({
        kind: 'release',
        label: t('Trả việc'),
        disabled: busy,
        onPress: () => {
          release.reset();
          setReleaseReason('');
          setReleasing(true);
        },
      });
    if (canAssign(task) && !assigning)
      actionButtons.push({
        kind: 'assign',
        label: t('Phân công'),
        disabled: busy,
        onPress: () => {
          assign.reset();
          setAssignee(null);
          setAssigning(true);
        },
      });
    if (canClaim(task))
      actionButtons.push({
        kind: 'claim',
        label: claim.isPending ? t('Đang nhận…') : isCheckoutInspectionTask(task) ? t('Giao cho tôi') : t('Nhận việc'),
        disabled: busy,
        onPress: isCheckoutInspectionTask(task) ? undefined : () => claim.mutate(id),
      });
    if (canProvideEvidence && !confirm)
      actionButtons.push({
        kind: 'complete',
        label: task.origin === 'housekeeping_inspection' ? t('Đánh giá phòng sau dọn') : t('Hoàn thành công việc'),
        disabled: busy,
        onPress: () => {
          setPickerError(null);
          setCashTotal(null);
          setConfirm(true);
        },
      });
  }
  const content = (
    <Stack paddingHorizontal="$lg" paddingVertical={8} gap={8}>
      {detail.isPending && <LoadingSkeleton variant="detail" accessibilityLabel={t('Đang tải công việc')} />}
      {staleOffer && (
        <TaskOfferOutcome client={client} sessionScope={sessionScope} accommodationId={accommodationId} id={id} />
      )}
      {detail.isError && !staleOffer && (
        <ToastNotice tone="error" eventKey={detail.error}>
          {errorText(detail.error)}
        </ToastNotice>
      )}
      {detail.isError && !staleOffer && !task && (
        <LoadFailedState message={t('Chưa tải được công việc.')} onRetry={() => void detail.refetch()} />
      )}
      {task && (
        <>
          <TaskSummary
            task={task}
            dependencies={dependencies}
            canReadRooms={canReadRooms}
            media={
              requestMedia.length > 0 || completedEvidence.length > 0 ? (
                <>
                  {requestMedia.length > 0 && (
                    <TaskMediaStrip
                      items={requestMedia}
                      label={t('Ảnh và video mô tả yêu cầu')}
                      imageName={t('Ảnh yêu cầu')}
                      videoName={t('Video yêu cầu')}
                      uri={mediaUri}
                      headers={imageHeaders}
                    />
                  )}
                  {completedEvidence.length > 0 && (
                    <Stack gap={8}>
                      <Text fontSize={15} lineHeight={20} fontWeight="bold" color="$mobileTextPrimary">
                        {t('Bằng chứng hoàn thành')}
                      </Text>
                      <TaskMediaStrip
                        items={completedEvidence}
                        label={t('Bằng chứng hoàn thành')}
                        imageName={t('Bằng chứng')}
                        videoName={t('Bằng chứng')}
                        uri={mediaUri}
                        headers={imageHeaders}
                      />
                    </Stack>
                  )}
                </>
              ) : undefined
            }
          />
          {routingExplanation && (
            <Stack padding="$md" borderRadius="$surface" backgroundColor="$operationsInfoSurfaceThemed">
              <Text fontSize={14} lineHeight={20} color="$operationsTextThemed">
                {message(routingExplanation)}
              </Text>
            </Stack>
          )}
          {hasTaskActions && (
            <Stack gap={8} paddingVertical={4}>
              {!detail.isError && isCheckoutInspectionTask(task) && canClaim(task) ? (
                <TaskClaimMenu disabled={busy} onClaim={() => claim.mutate(id)} actions={actionButtons} />
              ) : (
                <TaskActionButtons actions={actionButtons} />
              )}
              <TaskDeferralDialog form={deferral} busy={busy} errorText={errorText} />
              {claim.isError && (
                <ToastNotice tone="error" eventKey={claim.error}>
                  {errorText(claim.error)}
                </ToastNotice>
              )}
              {releasing && canRelease && (
                <ContentDialog
                  title={t('Trả việc')}
                  onClose={() => {
                    if (!busy) setReleasing(false);
                  }}
                  footer={
                    <Button
                      intent="danger"
                      disabled={busy}
                      onPress={() =>
                        release.mutate({ id, reason: releaseReason }, { onSuccess: () => setReleasing(false) })
                      }
                    >
                      {release.isPending ? t('Đang trả việc…') : t('Xác nhận trả việc')}
                    </Button>
                  }
                >
                  <Stack gap={10}>
                    <Text>{t('Công việc sẽ trở lại danh sách chờ để nhân viên khác nhận. Lễ tân sẽ được báo.')}</Text>
                    <NoteInput
                      maxLength={MAX_HANDOVER_REASON}
                      label={t('Lý do trả việc')}
                      placeholder={t('Lý do (không bắt buộc)')}
                      value={releaseReason}
                      disabled={busy}
                      onChangeText={setReleaseReason}
                    />
                    {release.isError && (
                      <ToastNotice tone="error" eventKey={release.error}>
                        {errorText(release.error)}
                      </ToastNotice>
                    )}
                  </Stack>
                </ContentDialog>
              )}
              {!detail.isError && canAssign(task) && assigning && (
                <FormScope form={assignment}>
                  <TaskAssignmentDialog
                    people={eligible.data}
                    pending={eligible.isPending}
                    failed={eligible.isError}
                    error={eligible.error}
                    selectedId={assignee}
                    busy={busy}
                    submitting={assign.isPending}
                    submitFailed={assign.isError}
                    submitError={assign.error}
                    onSelect={setAssignee}
                    onRetry={() => void eligible.refetch()}
                    onClose={() => {
                      if (!busy) setAssigning(false);
                    }}
                    onConfirm={() =>
                      assignment.submit(() => {
                        if (assignee)
                          assign.mutate(
                            { id, staffId: assignee },
                            {
                              onSuccess: () => {
                                setAssigning(false);
                                setAssignee(null);
                              },
                            },
                          );
                      })
                    }
                  />
                </FormScope>
              )}
              {assign.isError && !assigning && (
                <ToastNotice tone="error" eventKey={assign.error}>
                  {errorText(assign.error)}
                </ToastNotice>
              )}
              {completion}
            </Stack>
          )}
          <TaskProgressCard
            items={activities.data?.items}
            pending={activities.isPending}
            failed={activities.isError}
            error={activities.error}
            onRetry={() => void activities.refetch()}
          />
        </>
      )}
    </Stack>
  );
  return (
    <Stack flex={1} minHeight={0}>
      {showConversation && (
        <NavigationTabs
          compact
          label={t('Chi tiết công việc')}
          value={tab}
          onValueChange={setTab}
          options={[
            { value: 'request', label: t('Yêu cầu') },
            { value: 'chat', label: t('Trao đổi') },
          ]}
        />
      )}
      {!task || !showConversation || tab === 'request' ? (
        <Stack flex={1} minHeight={0}>
          <ScrollView flex={1} contentContainerStyle={{ flexGrow: 1 }} keyboardShouldPersistTaps="handled">
            {content}
          </ScrollView>
        </Stack>
      ) : (
        <Stack flex={1} minHeight={0}>
          <Stack paddingHorizontal="$lg" paddingVertical={8}>
            <Text numberOfLines={2} fontSize={14} color="$muted">
              {task.content}
            </Text>
          </Stack>
          {renderConversation(task, null, null)}
        </Stack>
      )}
    </Stack>
  );
}
