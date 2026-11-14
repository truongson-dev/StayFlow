import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { ToastNotice, Button, FieldGroup, Form, Label, MultilineInput, Text, XStack, YStack, useForm } from '@di/ui';
import { ContentDialog, ContentDialogActions } from '@di/ui/option-dialog.web';
import {
  taskDetailQueryOptions,
  taskAttachmentsQueryOptions,
  type Task,
  type TaskAttachment,
} from '@repo/entities/task';
import {
  editInternalTaskFieldErrors,
  editInternalTaskFieldOrder,
  editInternalTaskMutationOptions,
  type EditInternalTaskDependencies,
} from '@repo/features/edit-internal-task';
import { translateFieldErrors } from '@repo/shared/lib';
import { translateMessage, translateUi, useUiLanguage } from '@/shared/lib';
import { browserFileInput } from '@/shared/platform';
import { OperationError, QueryFeedback } from '@/widgets/operation-feedback';
import { TaskAttachments } from '@/widgets/task-attachments';

export function EditTaskDialog({
  task,
  dependencies: d,
  onClose,
  onPendingChange,
}: {
  task: Task;
  dependencies: EditInternalTaskDependencies;
  onClose: () => void;
  onPendingChange: (pending: boolean) => void;
}) {
  useUiLanguage();
  const pending = useRef(false);
  const dirty = useRef(false);
  const [discard, setDiscard] = useState(false);
  function close() {
    if (pending.current) return;
    if (dirty.current) setDiscard(true);
    else onClose();
  }
  function reportPending(value: boolean) {
    pending.current = value;
    onPendingChange(value);
  }
  const detail = useQuery({
    ...taskDetailQueryOptions(d.client, d.sessionScope, d.accommodationId, task.id),
    staleTime: 0,
  });
  const attachments = useQuery({
    ...taskAttachmentsQueryOptions(d.client, d.sessionScope, d.accommodationId, task.id),
    staleTime: 0,
  });
  return (
    <ContentDialog title={translateUi('Sửa yêu cầu nội bộ')} closeLabel={translateUi('Đóng')} onClose={close}>
      <QueryFeedback
        pending={detail.isPending || attachments.isPending}
        error={detail.error ?? attachments.error}
        failed={translateUi('Chưa tải được yêu cầu.')}
        loaded={[detail, attachments].every((query) => !query.isError || !!query.data)}
        onRetry={() => {
          void detail.refetch();
          void attachments.refetch();
        }}
      />
      {detail.data && attachments.data && detail.isFetchedAfterMount && attachments.isFetchedAfterMount && (
        <EditForm
          key={task.id}
          task={detail.data}
          attachments={attachments.data.filter((item) => item.purpose === 'request')}
          dependencies={d}
          onClose={onClose}
          onPendingChange={reportPending}
          onDirtyChange={(value) => {
            dirty.current = value;
          }}
        />
      )}
      {discard && (
        <ContentDialog
          title={translateUi('Bỏ thay đổi chưa lưu?')}
          closeLabel={translateUi('Tiếp tục chỉnh sửa')}
          onClose={() => setDiscard(false)}
        >
          <ContentDialogActions>
            <Button intent="danger" onPress={onClose}>
              {translateUi('Bỏ thay đổi')}
            </Button>
          </ContentDialogActions>
        </ContentDialog>
      )}
    </ContentDialog>
  );
}

function EditForm({
  task,
  attachments,
  dependencies: d,
  onClose,
  onPendingChange,
  onDirtyChange,
}: {
  task: Task;
  attachments: TaskAttachment[];
  dependencies: EditInternalTaskDependencies;
  onClose: () => void;
  onPendingChange: (pending: boolean) => void;
  onDirtyChange: (dirty: boolean) => void;
}) {
  const [snapshot] = useState({ task, attachments });
  const [content, setContent] = useState(task.content);
  const [removed, setRemoved] = useState<string[]>([]);
  const [files, setFiles] = useState<File[]>([]);
  const input = useRef<HTMLInputElement>(null);
  const mutation = useMutation(editInternalTaskMutationOptions(d));
  const dirty = content !== snapshot.task.content || removed.length > 0 || files.length > 0;
  const contentInput = useRef<ComponentRef<typeof MultilineInput>>(null);
  const form = useForm({
    errors: translateFieldErrors(
      editInternalTaskFieldErrors({
        content,
        files: files.map((file) => ({ mediaType: file.type, size: file.size })),
      }),
      translateMessage,
    ),
    order: editInternalTaskFieldOrder,
    busy: mutation.isPending,
    dirty,
  });
  useEffect(() => {
    onDirtyChange(dirty);
  }, [dirty, onDirtyChange]);
  const saving = useRef(false);
  const retained = snapshot.attachments.filter((item) => !removed.includes(item.id));
  async function save() {
    if (saving.current || !dirty) return;
    saving.current = true;
    onPendingChange(true);
    try {
      await mutation.mutateAsync({
        id: task.id,
        changes: {
          content,
          expectedUpdatedAt: snapshot.task.updatedAt,
          retainedAttachmentIds: retained.map((item) => item.id),
        },
        files: files.map(browserFileInput),
      });
      onPendingChange(false);
      onClose();
    } catch {
      /* Keep draft and show mutation error. */
    } finally {
      saving.current = false;
      onPendingChange(false);
    }
  }
  return (
    <Form form={form} onSubmit={() => void save()}>
      <YStack gap={12}>
        <Label htmlFor="edit-task-content">{translateUi('Nội dung yêu cầu')}</Label>
        <FieldGroup control={contentInput} name="content" label={translateUi('Nội dung yêu cầu')}>
          <MultilineInput
            ref={contentInput}
            id="edit-task-content"
            value={content}
            maxLength={10000}
            disabled={mutation.isPending}
            onChangeText={setContent}
          />
        </FieldGroup>
        <Text alignSelf="flex-end" fontSize={11} muted>
          {content.length}/10000
        </Text>
        <XStack justifyContent="space-between" alignItems="center" flexWrap="wrap" gap={8}>
          <Text fontSize={14} fontWeight="600">
            {translateUi('Ảnh / video mô tả')}
          </Text>
          <Button intent="outline" disabled={mutation.isPending} onPress={() => input.current?.click()}>
            {translateUi('Thêm ảnh / video')}
          </Button>
        </XStack>
        <input
          ref={input}
          type="file"
          hidden
          multiple
          accept="image/jpeg,image/png,image/webp,video/mp4,video/webm,video/quicktime"
          onChange={(event) => {
            const selected = Array.from(event.target.files ?? []);
            setFiles((previous) => [...previous, ...selected]);
            event.target.value = '';
          }}
        />
        {retained.length > 0 && (
          <TaskAttachments
            items={retained}
            client={d.client}
            accommodationId={d.accommodationId}
            taskId={task.id}
            renderError={(error) => <OperationError error={error} />}
          />
        )}
        {snapshot.attachments.map((item) => (
          <XStack key={item.id} gap={8} alignItems="center">
            <Text flex={1} minWidth={0} fontSize={12}>
              {item.filename ?? translateUi('Tệp đính kèm')}
            </Text>
            <Button
              intent="ghost"
              disabled={mutation.isPending}
              onPress={() =>
                setRemoved((previous) =>
                  previous.includes(item.id) ? previous.filter((id) => id !== item.id) : [...previous, item.id],
                )
              }
            >
              {translateUi(removed.includes(item.id) ? 'Khôi phục' : 'Gỡ tệp')}
            </Button>
          </XStack>
        ))}
        {files.length > 0 && (
          <FieldGroup name="files" label={translateUi('Ảnh / video mô tả')} gap={12}>
            <YStack gap={12}>
              {files.map((file, index) => (
                <XStack key={index} gap={8} alignItems="center">
                  <Text flex={1} minWidth={0} fontSize={12}>
                    {file.name}
                  </Text>
                  <Button
                    intent="ghost"
                    disabled={mutation.isPending}
                    onPress={() => setFiles((previous) => previous.filter((_, i) => i !== index))}
                  >
                    {translateUi('Bỏ')}
                  </Button>
                </XStack>
              ))}
            </YStack>
          </FieldGroup>
        )}
        <OperationError error={mutation.error} />
        {mutation.isError && (
          <ToastNotice tone="info" eventKey={mutation.error}>
            {translateUi('Nếu yêu cầu đã thay đổi, đóng và mở lại để tải bản mới nhất.')}
          </ToastNotice>
        )}
        <ContentDialogActions>
          <Form.Submit requireDirty>{translateUi(mutation.isPending ? 'Đang lưu…' : 'Lưu thay đổi')}</Form.Submit>
        </ContentDialogActions>
      </YStack>
    </Form>
  );
}
