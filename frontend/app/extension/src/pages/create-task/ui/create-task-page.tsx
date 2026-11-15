import { ContentDialogActions } from '@di/ui/option-dialog.web';
import { FieldGroup, Form, MultilineInput, applicationColorCss, useForm } from '@di/ui';
import { translateCount, translateMessage, translateUi, useUiLanguage } from '@/shared/lib';
import { useNavigationState, type NavigationReporter } from '@/shared/lib';
import { useRef, useState, type ComponentRef } from 'react';
import { useMutation } from '@tanstack/react-query';
import { Button, Label, Text, XStack, YStack, ClipboardPen } from '@di/ui';
import { taskCategoryLabels, taskCategorySchema, type Task, taskAttachmentInputSchema } from '@repo/entities/task';
import { useTaskRooms } from '../model/use-task-rooms';
import {
  createTaskFieldErrors,
  createTaskFieldOrder,
  createTaskInputSchema,
  createTaskMutationOptions,
} from '@repo/features/create-task';
import { translateFieldErrors } from '@repo/shared/lib';
import {
  uploadTaskAttachmentMutationOptions,
  type UploadTaskAttachmentDependencies,
} from '@repo/features/upload-task-attachment';
import { browserFileInput } from '@/shared/platform';
import { OperationError, QueryFeedback } from '@/widgets/operation-feedback';

export function CreateTaskPage({
  dependencies: d,
  initialRoomId = '',
  canReadRooms,
  onCreated,
  onCancel,
  onNavigationState,
  inDialog = false,
}: {
  dependencies: UploadTaskAttachmentDependencies;
  initialRoomId?: string;
  canReadRooms: boolean;
  onCreated: (id: string) => void;
  onCancel?: () => void;
  onNavigationState?: NavigationReporter;
  inDialog?: boolean;
}) {
  useUiLanguage();
  const [category, setCategory] = useState<Task['category'] | null>(null);
  const [content, setContent] = useState('');
  const [roomId, setRoomId] = useState(canReadRooms ? initialRoomId : '');
  const rooms = useTaskRooms(d, canReadRooms);
  const create = useMutation(createTaskMutationOptions(d));
  const upload = useMutation(uploadTaskAttachmentMutationOptions(d));
  const [files, setFiles] = useState<File[]>([]);
  const [createdId, setCreatedId] = useState<string>();
  const [uploadedCount, setUploadedCount] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const submitLock = useRef(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const busy = submitting || create.isPending || upload.isPending;
  const frozen = busy || Boolean(createdId);
  const validFiles = files.every(
    (file) =>
      taskAttachmentInputSchema.safeParse({ purpose: 'request', mediaType: file.type, size: file.size }).success,
  );
  useNavigationState(
    Boolean(content || category || roomId !== (canReadRooms ? initialRoomId : '') || files.length || createdId),
    busy,
    onNavigationState,
  );
  const input = { category, content, roomId: roomId || null };
  const parsed = createTaskInputSchema.safeParse(input);
  const contentInput = useRef<ComponentRef<typeof MultilineInput>>(null);
  const categorySelect = useRef<HTMLSelectElement>(null);
  const form = useForm({
    errors: translateFieldErrors(createTaskFieldErrors(input, validFiles), translateMessage),
    order: createTaskFieldOrder,
    busy,
  });
  async function submit() {
    if (submitLock.current || !parsed.success || !validFiles) return;
    submitLock.current = true;
    setSubmitting(true);
    try {
      const id = createdId ?? (await create.mutateAsync(parsed.data)).id;
      setCreatedId(id);
      for (let index = uploadedCount; index < files.length; index += 1) {
        await upload.mutateAsync({ id, purpose: 'request', file: browserFileInput(files[index]!) });
        setUploadedCount(index + 1);
      }
      onCreated(id);
    } catch {
      /* Mutation state supplies the recoverable error below. */
    } finally {
      submitLock.current = false;
      setSubmitting(false);
    }
  }
  return (
    <Form form={form} onSubmit={() => void submit()}>
      <YStack flexGrow={1} gap={16}>
        {!inDialog && (
          <XStack
            minHeight={70}
            gap={12}
            paddingHorizontal={12}
            paddingVertical={8}
            borderRadius={8}
            backgroundColor="$operationsInfoSurfaceThemed"
            alignItems="center"
          >
            <ClipboardPen size={24} color="$primary" />
            <YStack flex={1} gap={4}>
              <Text variant="body" fontWeight="700" color="$operationsActionThemed">
                {translateUi('Tạo công việc cho đội ngũ')}
              </Text>
              <Text fontSize={12} lineHeight={15} color="$operationsTextMutedThemed">
                {translateUi('Tạo công việc và theo dõi tiến độ thực hiện.')}
              </Text>
            </YStack>
          </XStack>
        )}
        <YStack gap={8}>
          <FieldGroup control={categorySelect} name="category" label={translateUi('Nhóm công việc')} gap={4}>
            <YStack gap={4}>
              <Label
                htmlFor="task-category"
                fontSize={12}
                lineHeight={14}
                fontWeight="400"
                color="$operationsTextMutedThemed"
              >
                {translateUi('Nhóm công việc')}
              </Label>
              <select
                ref={categorySelect}
                id="task-category"
                value={category ?? ''}
                disabled={frozen}
                onChange={(event) => setCategory(taskCategorySchema.parse(event.target.value))}
                style={{
                  height: 32,
                  width: '100%',
                  border: '1px solid var(--operationsControlBorderThemed)',
                  borderRadius: 6,
                  background: applicationColorCss('surfaceWhiteThemed'),
                  color: applicationColorCss('operationsTextThemed'),
                  padding: '0 8px',
                  fontSize: 14,
                }}
              >
                <option value="" disabled>
                  {translateUi('Chọn nhóm công việc')}
                </option>
                {taskCategorySchema.options.map((value) => (
                  <option key={value} value={value}>
                    {translateMessage(taskCategoryLabels[value])}
                  </option>
                ))}
              </select>
            </YStack>
          </FieldGroup>
          {canReadRooms && (
            <YStack gap={4}>
              <Label
                htmlFor="task-room"
                fontSize={12}
                lineHeight={14}
                fontWeight="400"
                color="$operationsTextMutedThemed"
              >
                {translateUi('Phòng (nếu có)')}
              </Label>
              <select
                id="task-room"
                value={roomId}
                disabled={frozen}
                onChange={(event) => setRoomId(event.target.value)}
                style={{
                  height: 32,
                  width: '100%',
                  border: '1px solid var(--operationsControlBorderThemed)',
                  borderRadius: 6,
                  background: applicationColorCss('surfaceWhiteThemed'),
                  color: applicationColorCss('operationsTextThemed'),
                  padding: '0 8px',
                  fontSize: 14,
                }}
              >
                <option value="">{translateUi('Không gắn phòng')}</option>
                {roomId && !rooms.data?.some((room) => room.id === roomId) && (
                  <option value={roomId}>{translateUi('Phòng đã chọn')}</option>
                )}
                {rooms.data?.map((room) => (
                  <option key={room.id} value={room.id}>
                    {room.code}
                  </option>
                ))}
              </select>
              <QueryFeedback
                pending={rooms.isPending}
                error={rooms.error}
                loaded={!!rooms.data}
                onRetry={() => void rooms.refetch()}
              />
            </YStack>
          )}
        </YStack>
        <FieldGroup control={contentInput} name="content" label={translateUi('Mô tả công việc')} gap={4}>
          <YStack gap={4}>
            <Label
              htmlFor="task-content"
              fontSize={12}
              lineHeight={14}
              fontWeight="400"
              color="$operationsTextMutedThemed"
            >
              {translateUi('Mô tả công việc')}
            </Label>
            <YStack
              className="task-content-field"
              minHeight={49}
              borderWidth={1}
              borderColor="$operationsControlBorderThemed"
              borderRadius={6}
              paddingHorizontal={8}
            >
              <MultilineInput
                ref={contentInput}
                id="task-content"
                numberOfLines={2}
                value={content}
                onChangeText={setContent}
                maxLength={10000}
                disabled={frozen}
                placeholder={translateUi('Mô tả công việc cần thực hiện…')}
                height={31}
                minHeight={31}
                borderWidth={0}
                borderRadius={6}
                paddingHorizontal={0}
                paddingVertical={4}
                fontFamily="$body"
                fontSize="$body"
                lineHeight={18}
                color="$operationsTextThemed"
                backgroundColor="$surfaceWhiteThemed"
                style={{ resize: 'vertical' }}
              />
              <Text alignSelf="flex-end" fontSize={10} lineHeight={14} color="$operationsTextMutedThemed">
                {content.length}/10000
              </Text>
            </YStack>
          </YStack>
        </FieldGroup>
        <FieldGroup name="files" label={translateUi('Tài liệu đính kèm')}>
          <YStack gap={8}>
            <XStack gap={8} alignItems="center">
              <Text flex={1} fontSize={12} lineHeight={16}>
                {translateUi('Tài liệu đính kèm')}
              </Text>
              <Button intent="outline" disabled={frozen} onPress={() => fileInput.current?.click()}>
                {translateUi('Thêm ảnh / video')}
              </Button>
            </XStack>
            <input
              ref={fileInput}
              type="file"
              multiple
              hidden
              accept="image/jpeg,image/png,image/webp,video/mp4,video/webm,video/quicktime"
              aria-label={translateUi('Tài liệu đính kèm công việc')}
              disabled={frozen}
              onChange={(event) => {
                const selected = Array.from(event.target.files ?? []);
                setFiles((previous) => [
                  ...previous,
                  ...selected.filter(
                    (file) =>
                      !previous.some(
                        (item) =>
                          item.name === file.name && item.size === file.size && item.lastModified === file.lastModified,
                      ),
                  ),
                ]);
                event.target.value = '';
              }}
            />
            {files.map((file, index) => (
              <XStack key={index} gap={8} alignItems="center">
                <Text flex={1} minWidth={0} fontSize={12} style={{ overflowWrap: 'anywhere' }}>
                  {file.name}
                  {index < uploadedCount ? translateUi(' · Đã tải') : ''}
                </Text>
                <Button
                  intent="ghost"
                  aria-label={translateUi('Bỏ tệp {0}', file.name)}
                  disabled={frozen}
                  onPress={() => setFiles((previous) => previous.filter((_, itemIndex) => itemIndex !== index))}
                >
                  {translateUi('Bỏ')}
                </Button>
              </XStack>
            ))}
          </YStack>
        </FieldGroup>
        <OperationError error={create.error ?? upload.error} />
        {createdId && !busy && (
          <Text role="status" fontSize={12}>
            {translateCount('Công việc đã tạo. Còn {0} tệp chưa tải xong.', files.length - uploadedCount)}
          </Text>
        )}
        <ContentDialogActions>
          <XStack gap={8}>
            {createdId ? (
              <Button flex={131} intent="outline" disabled={busy} onPress={() => onCreated(createdId)}>
                {translateUi('Xem công việc')}
              </Button>
            ) : (
              onCancel && (
                <Button flex={131} intent="outline" disabled={busy} onPress={onCancel}>
                  {translateUi('Hủy')}
                </Button>
              )
            )}
            <Form.Submit flex={168}>
              {busy
                ? translateUi('Đang lưu…')
                : createdId
                  ? translateUi('Thử tải lại tệp')
                  : translateUi('Tạo công việc')}
            </Form.Submit>
          </XStack>
        </ContentDialogActions>
      </YStack>
    </Form>
  );
}
