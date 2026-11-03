import { useEffect, useState } from 'react';
import {
  MobileSubHeader,
  Button,
  SoftPagination,
  ContentActionCard,
  Eye,
  Image,
  Images,
  Input,
  Label,
  Send,
  Text,
  Video,
  X,
  XStack,
  YStack,
  useForm,
} from '@di/ui';
import { AttachmentPicker } from '@di/ui/attachment-picker.web';
import { ContentDialog } from '@di/ui/option-dialog.web';
import { MediaViewer } from '@di/ui/media-viewer.web';
import { PagedText } from '@di/ui/paged-text.web';
import { SelectPopover } from '@di/ui/select-popover.web';
import { taskCategorySchema, type Task } from '@repo/entities/task';
import { createTaskInputSchema } from '@repo/features/create-task';
import type { FileInput } from '@repo/shared/platform';
import { createAttachmentPreview, filesFromInput, useGuestViewport } from '@/shared/platform';
import { useGuestText } from '@/shared/lib';
import { categoryLabel } from './labels';
import { categoryIcons } from './category-presentation';
import type { RequestFormProcess, RequestSubmission } from './types';
import { validateMessageFiles } from '@repo/entities/conversation';

const mediaAccept = 'image/jpeg,image/png,image/webp,video/mp4,video/webm,video/quicktime';

/** Brings a refused field into view inside the form body's scroller, then focuses it without a second jump. */
function revealAndFocus(id: string) {
  const element = document.getElementById(id);
  element?.scrollIntoView({ block: 'center', inline: 'nearest' });
  element?.focus({ preventScroll: true });
}

export function RequestForm({
  submission,
  process,
  onCreated,
  onBackToServices,
  active = true,
}: {
  submission: RequestSubmission;
  process: RequestFormProcess;
  onCreated: (id: string) => void;
  onBackToServices?: () => void;
  active?: boolean;
}) {
  const { t, message } = useGuestText();
  const viewport = useGuestViewport();
  const [category, setCategory] = useState<Task['category'] | null>(null);
  const [content, setContent] = useState('');
  const [files, setFiles] = useState<readonly FileInput[]>([]);
  const [fileError, setFileError] = useState<string | undefined>();
  const [gallery, setGallery] = useState<number | null>(null);
  const [preview, setPreview] = useState<number | null>(null);
  const [previewError, setPreviewError] = useState(false);
  const [previews, setPreviews] = useState<
    readonly { name: string; url?: string; mediaType: string; sizeBytes: number }[]
  >([]);
  const locked = submission.pending || Boolean(submission.createdId);
  // Each time the form is shown the request's case is opened, or taken up again after the guest went back.
  useEffect(() => {
    if (active) process.shown();
  }, [active, process]);
  useEffect(() => {
    const chosen = files.map((file) => ({
      name: file.name,
      mediaType: file.mediaType,
      sizeBytes: file.size,
      preview: file.kind === 'blob' ? createAttachmentPreview(file.blob) : undefined,
    }));
    setPreviews(
      chosen.map((file) => ({
        name: file.name,
        mediaType: file.mediaType,
        sizeBytes: file.sizeBytes,
        url: file.preview?.url,
      })),
    );
    return () => chosen.forEach((file) => file.preview?.dispose());
  }, [files]);
  const validation = createTaskInputSchema.safeParse({ category, content });
  const categoryIssue = validation.success
    ? undefined
    : validation.error.issues.find((issue) => issue.path[0] === 'category');
  const contentIssue = validation.success
    ? undefined
    : validation.error.issues.find((issue) => issue.path[0] === 'content');
  const form = useForm({
    errors: {
      category: categoryIssue ? t('Vui lòng chọn một mục.') : undefined,
      content: contentIssue
        ? t(
            contentIssue.code === 'too_big'
              ? 'Nội dung yêu cầu tối đa 10.000 ký tự.'
              : 'Vui lòng nhập nội dung yêu cầu.',
          )
        : undefined,
    },
    order: ['category', 'content'],
    busy: submission.pending,
  });
  const categoryInvalid = Boolean(form.error('category')),
    contentInvalid = Boolean(form.error('content'));
  // A refused send scrolls the form body to the category, else the content, and focuses it in place.
  const { register } = form.scope;
  useEffect(() => register('category', { focus: () => revealAndFocus('request-category') }), [register]);
  useEffect(() => register('content', { focus: () => revealAndFocus('request-content') }), [register]);
  const SelectedIcon = category ? categoryIcons[category] : null;
  const selectedGallery = Math.min(gallery ?? 0, Math.max(0, previews.length - 1));
  const previewFile = preview === null ? undefined : previews[preview];
  const galleryHeight = Math.max(164, Math.min(360, (viewport.height || 568) - 220));
  const expandedPreviewHeight =
    galleryHeight >= 260 + (fileError ? 40 : 0) ? galleryHeight - 144 - (fileError ? 40 : 0) : undefined;
  const addFiles = (selected: FileList | null) => {
    if (!selected?.length || locked) return;
    const next = [...files, ...filesFromInput(selected)];
    try {
      validateMessageFiles(next);
      setFiles(next);
      setFileError(undefined);
      submission.reset();
    } catch {
      setFileError(t('Chọn tối đa 10 ảnh/video hợp lệ, mỗi tệp từ 1 byte đến 25 MB.'));
    }
  };
  const removeFile = (index: number) => {
    if (locked) return;
    setFiles(files.filter((_, position) => position !== index));
    setFileError(undefined);
    submission.reset();
  };
  const openPreview = (index: number) => {
    setPreviewError(false);
    setPreview(index);
  };
  const complete = (id: string) => {
    form.reset();
    setCategory(null);
    setContent('');
    setFiles([]);
    setFileError(undefined);
    setGallery(null);
    setPreview(null);
    onCreated(id);
  };
  const failure =
    submission.error === 'upload-closed'
      ? t('Yêu cầu đã đóng. Bạn có thể xem lại yêu cầu, nhưng không thể gửi thêm ảnh/video.')
      : submission.createdId
        ? t('Yêu cầu đã được tạo, nhưng ảnh/video chưa gửi xong. Thử gửi lại hoặc mở yêu cầu.')
        : submission.detail
          ? message(submission.detail)
          : submission.error === 'case-used'
            ? t('Yêu cầu này có thể đã được gửi. Vui lòng kiểm tra danh sách yêu cầu trước khi gửi lại.')
            : submission.error === 'case-invalid'
              ? t('Phiên tạo yêu cầu không còn hợp lệ. Vui lòng gửi lại yêu cầu.')
              : t('Chưa gửi được yêu cầu. Vui lòng kiểm tra kết nối và thử lại.');
  const send = () =>
    form.submit(() => {
      if (!category || submission.pending) return;
      void submission
        .submit({ category, content }, files)
        .then(complete)
        .catch(() => {
          /* The existing task/retry payload remains intact. */
        });
    });
  const changeContent = (value: string) => {
    setContent(value);
    process.begun();
    submission.reset();
  };
  const contentError = form.error('content');
  return (
    <YStack flex={1} minHeight={0} gap="$sm" aria-label={t('Gửi yêu cầu mới')}>
      <MobileSubHeader
        presentation="guest"
        headingLevel={1}
        title={t('Gọi dịch vụ')}
        backLabel={t('Quay lại dịch vụ')}
        busy={submission.pending}
        onBack={
          onBackToServices &&
          (() => {
            process.back();
            onBackToServices();
          })
        }
      />
      {/* The scroller: when the space is short (keyboard open, small phone) the form scrolls instead of collapsing. */}
      <YStack
        data-testid="new-request-body"
        flex={1}
        minHeight={0}
        gap="$sm"
        style={{ overflowY: 'auto', overscrollBehavior: 'contain' }}
      >
        <YStack
          flexGrow={1}
          flexShrink={0}
          gap="$sm"
          padding="$sm"
          backgroundColor="$subtle"
          borderRadius="$radius.surface"
        >
          <YStack gap="$xs" flexShrink={0}>
            <Label htmlFor="request-category">
              {t('Thể loại dịch vụ')}{' '}
              <Text color="$desktopDestructiveAction" aria-hidden>
                *
              </Text>
            </Label>
            <SelectPopover
              id="request-category"
              value={category ?? ''}
              accessibilityLabel={t('Thể loại dịch vụ')}
              placeholder={t('Chọn loại dịch vụ')}
              size="comfortable"
              required
              invalid={categoryInvalid}
              describedBy={categoryInvalid ? 'request-category-error' : undefined}
              disabled={locked}
              leadingIcon={SelectedIcon ? <SelectedIcon size={20} color="$actionTextThemed" /> : undefined}
              options={taskCategorySchema.options.map((value) => ({ value, label: t(categoryLabel(value)) }))}
              onValueChange={(value) => {
                const selected = taskCategorySchema.safeParse(value);
                if (!selected.success) return;
                setCategory(selected.data);
                process.begun();
                submission.reset();
              }}
            />
            {categoryInvalid && (
              <Text id="request-category-error" color="$desktopDestructiveAction" variant="caption" aria-live="polite">
                {form.error('category')}
              </Text>
            )}
          </YStack>
          <YStack flexGrow={1} flexShrink={0} gap="$xs">
            <XStack justifyContent="space-between" alignItems="center" gap="$xs">
              <Label htmlFor="request-content">
                {t('Nội dung yêu cầu')}{' '}
                <Text color="$desktopDestructiveAction" aria-hidden>
                  *
                </Text>
              </Label>
              <Text variant="caption" muted>
                {content.length}/10000
              </Text>
            </XStack>
            <Input
              render="textarea"
              style={{ resize: 'none' }}
              rows={3}
              id="request-content"
              flexGrow={1}
              flexShrink={0}
              minHeight={88}
              height="auto"
              aria-required
              aria-invalid={contentInvalid}
              aria-describedby={contentInvalid ? 'request-content-error' : undefined}
              borderColor={contentInvalid ? '$desktopDestructiveAction' : '$borderColor'}
              focusStyle={contentInvalid ? { borderColor: '$desktopDestructiveAction' } : undefined}
              maxLength={10000}
              value={content}
              disabled={locked}
              onChangeText={changeContent}
              placeholder={t('Ví dụ: Tôi cần thêm hai khăn tắm.')}
            />
            {contentInvalid && (
              <Text id="request-content-error" color="$desktopDestructiveAction" variant="caption" aria-live="polite">
                {contentError}
              </Text>
            )}
          </YStack>
          {previews[selectedGallery] && (
            <ChosenAttachment
              file={previews[selectedGallery]!}
              disabled={locked}
              onPreview={() => openPreview(selectedGallery)}
              onRemove={() => removeFile(selectedGallery)}
              onDetails={() => setGallery(selectedGallery)}
            />
          )}
          {!files.length && !fileError && (
            <Text variant="caption" muted>
              {t('Ảnh/video tùy chọn · Tối đa 10 tệp, 25 MB/tệp')}
            </Text>
          )}
          {fileError && (
            <Text role="alert" variant="caption" color="$desktopDestructiveAction">
              {fileError}
            </Text>
          )}

          {active && submission.error && (
            <Text role="status" variant="caption" color="$desktopDestructiveAction">
              {failure}
            </Text>
          )}
        </YStack>
        <XStack gap="$sm" flexShrink={0} alignItems="center">
          {!submission.createdId && gallery === null && (
            <AttachmentPicker
              triggerOnly
              attachments={[]}
              disabled={locked}
              accept={mediaAccept}
              hint={t('Ảnh/video tùy chọn · Tối đa 10 tệp, 25 MB/tệp')}
              error={fileError}
              onFiles={addFiles}
              onRemove={removeFile}
            />
          )}
          {!submission.createdId && files.length > 0 && (
            <Button
              intent="ghost"
              iconOnly
              aria-label={t('Ảnh và video đã chọn')}
              onPress={() => setGallery(selectedGallery)}
            >
              <XStack gap={2} alignItems="center">
                <Images size={18} color="$actionTextThemed" />
                <Text variant="caption">{files.length}</Text>
              </XStack>
            </Button>
          )}
          {submission.createdId && (
            <Button
              intent={submission.error === 'upload-closed' ? 'primary' : 'outline'}
              iconOnly={submission.error !== 'upload-closed'}
              icon={Eye}
              aria-label={t('Mở yêu cầu đã tạo')}
              flex={submission.error === 'upload-closed' ? 1 : undefined}
              disabled={submission.pending}
              onPress={() => {
                if (submission.createdId) complete(submission.createdId);
              }}
            >
              {submission.error === 'upload-closed' ? t('Mở yêu cầu đã tạo') : undefined}
            </Button>
          )}
          {submission.error !== 'upload-closed' && (
            <Button flex={1} disabled={submission.pending} icon={Send} onPress={send}>
              {submission.pending
                ? t(submission.createdId ? 'Đang gửi ảnh/video…' : 'Đang gửi…')
                : t(submission.createdId ? 'Gửi lại ảnh/video' : 'Gửi yêu cầu')}
            </Button>
          )}
        </XStack>
      </YStack>
      {active && gallery !== null && (
        <ContentDialog
          title={t('Ảnh và video đã chọn')}
          dismissOnOutsidePress={false}
          closeLabel={t('Đóng')}
          closePlacement="header"
          onClose={() => setGallery(null)}
        >
          <YStack height={galleryHeight} minHeight={0} gap="$sm">
            {previews[selectedGallery] ? (
              <>
                <ChosenAttachment
                  file={previews[selectedGallery]!}
                  disabled={locked}
                  expandedHeight={expandedPreviewHeight}
                  onPreview={() => openPreview(selectedGallery)}
                  onRemove={() => removeFile(selectedGallery)}
                />
                <YStack flex={1} minHeight={0}>
                  <PagedText
                    text={previews[selectedGallery]?.name ?? ''}
                    label={t('Tên tệp')}
                    previousLabel={t('Trang trước')}
                    nextLabel={t('Trang sau')}
                  />
                </YStack>
              </>
            ) : (
              <Text muted>{t('Chưa có ảnh/video.')}</Text>
            )}
            {fileError && (
              <Text role="alert" variant="caption" color="$desktopDestructiveAction">
                {fileError}
              </Text>
            )}
          </YStack>
          <XStack justifyContent="space-between" alignItems="center" gap="$sm">
            <AttachmentPicker
              triggerOnly
              attachments={[]}
              disabled={locked}
              accept={mediaAccept}
              hint={t('Ảnh/video tùy chọn · Tối đa 10 tệp, 25 MB/tệp')}
              error={fileError}
              onFiles={addFiles}
              onRemove={removeFile}
            />
            <SoftPagination
              presentation="icons"
              previousLabel={t('Tệp trước')}
              nextLabel={t('Tệp sau')}
              pageLabel={`${previews.length ? selectedGallery + 1 : 0} / ${previews.length}`}
              previousDisabled={selectedGallery === 0}
              nextDisabled={selectedGallery + 1 >= previews.length}
              onPrevious={() => setGallery(selectedGallery - 1)}
              onNext={() => setGallery(selectedGallery + 1)}
            />
          </XStack>
        </ContentDialog>
      )}
      {active && previewFile?.url && (
        <MediaViewer
          name={previewFile.name}
          url={previewFile.url}
          kind={previewFile.mediaType.startsWith('video/') ? 'video' : 'image'}
          closeLabel={t('Đóng xem trước')}
          downloadLabel={t('Tải xuống')}
          zoomInLabel={t('Phóng to')}
          zoomOutLabel={t('Thu nhỏ')}
          errorMessage={
            previewError ? t('Trình duyệt chưa phát được tệp này. Bạn có thể tải xuống để xem.') : undefined
          }
          onClose={() => setPreview(null)}
          onError={() => setPreviewError(true)}
        />
      )}
    </YStack>
  );
}

/** Fixed preview geometry keeps original image proportions; uploads retain the original FileInput. */
function ChosenAttachment({
  file,
  disabled,
  onPreview,
  onRemove,
  onDetails,
  expandedHeight,
}: {
  file: { name: string; url?: string; mediaType: string; sizeBytes: number };
  disabled: boolean;
  onPreview: () => void;
  onRemove: () => void;
  onDetails?: () => void;
  expandedHeight?: number;
}) {
  const { t } = useGuestText();
  if (expandedHeight !== undefined) {
    return (
      <YStack gap="$xs" minWidth={0} flexShrink={0}>
        <YStack height={expandedHeight} overflow="hidden" borderRadius="$radius.field" backgroundColor="$subtle">
          <ContentActionCard
            appearance="plain"
            fill
            accessibilityLabel={t('Xem tệp {0}', file.name)}
            onPress={onPreview}
          >
            {file.url && file.mediaType.startsWith('image/') ? (
              <Image src={file.url} alt="" width="100%" height={expandedHeight} objectFit="contain" />
            ) : (
              <YStack flex={1} height={expandedHeight} alignItems="center" justifyContent="center">
                <Video size={32} color="$actionTextThemed" />
              </YStack>
            )}
          </ContentActionCard>
        </YStack>
        <XStack alignItems="center" justifyContent="space-between" gap="$sm">
          <Text variant="caption" muted>
            {file.mediaType.split('/')[1]?.toUpperCase()} · {Math.ceil(file.sizeBytes / 1024)} KB
          </Text>
          <Button
            intent="ghost"
            iconOnly
            icon={X}
            aria-label={t('Bỏ tệp {0}', file.name)}
            disabled={disabled}
            onPress={onRemove}
          />
        </XStack>
      </YStack>
    );
  }
  return (
    <XStack gap="$sm" alignItems="center" minWidth={0} flexShrink={0}>
      <YStack
        width={88}
        height={64}
        flexShrink={0}
        overflow="hidden"
        borderRadius="$radius.field"
        backgroundColor="$background"
      >
        <ContentActionCard appearance="plain" fill accessibilityLabel={t('Xem tệp {0}', file.name)} onPress={onPreview}>
          {file.url && file.mediaType.startsWith('image/') ? (
            <Image src={file.url} alt="" width={88} height={64} objectFit="contain" />
          ) : (
            <Video size={24} color="$actionTextThemed" />
          )}
        </ContentActionCard>
      </YStack>
      <YStack flex={1} minWidth={0} gap="$xs">
        {onDetails ? (
          <ContentActionCard appearance="plain" accessibilityLabel={t('Tên tệp')} onPress={onDetails}>
            <YStack minWidth={0} gap="$xs">
              <Text variant="caption" numberOfLines={1}>
                {file.name}
              </Text>
              <Text variant="caption" muted>
                {file.mediaType.split('/')[1]?.toUpperCase()} · {Math.ceil(file.sizeBytes / 1024)} KB
              </Text>
            </YStack>
          </ContentActionCard>
        ) : (
          <Text variant="caption" muted>
            {file.mediaType.split('/')[1]?.toUpperCase()} · {Math.ceil(file.sizeBytes / 1024)} KB
          </Text>
        )}
      </YStack>
      <Button
        intent="ghost"
        iconOnly
        icon={X}
        aria-label={t('Bỏ tệp {0}', file.name)}
        disabled={disabled}
        onPress={onRemove}
      />
    </XStack>
  );
}
