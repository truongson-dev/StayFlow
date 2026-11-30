import { MessageComposer } from '@di/ui/message-composer.web';
import { useEffect, useRef, useState } from 'react';
import { ToastNotice, Button, MultilineInput, Text, XStack, YStack, Plus, Send, X, SelectField } from '@di/ui';
import {
  createSupportSubmission,
  validateSupportFiles,
  SupportSubmissionError,
  supportFileAccept,
  type SupportDependencies,
} from '@repo/features/manage-support-ticket';
import { categorySchema, supportCategoryLabels, type SupportCategory } from '@repo/entities/support';
import type { Message } from '@repo/shared/i18n';
import type { FileInput } from '@repo/shared/platform';
import { pickBrowserFile, browserFileInput } from '@/shared/platform';
import {
  formatUiNumber,
  translateMessage,
  translateUi,
  useNavigationState,
  type NavigationReporter,
} from '@/shared/lib';
import { OperationError } from '@/widgets/operation-feedback';

export function SupportComposer({
  dependencies: d,
  ticketId,
  onSent,
  onNavigationState,
}: {
  dependencies: SupportDependencies;
  ticketId?: string;
  onSent(id: string): void;
  onNavigationState?: NavigationReporter;
}) {
  const [submission] = useState(() => createSupportSubmission(d));
  const [category, setCategory] = useState<SupportCategory>('USAGE');
  const [content, setContent] = useState('');
  // A composer keeps Send locked while there is nothing to send.
  const empty = !content.trim();
  const [files, setFiles] = useState<FileInput[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [fileError, setFileError] = useState<Message | null>(null);
  const lock = useRef(false);
  const mounted = useRef(true);
  const picker = useRef<AbortController | null>(null);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      picker.current?.abort();
    };
  }, []);
  useNavigationState(Boolean(content || files.length), busy, onNavigationState);
  async function addFile() {
    picker.current?.abort();
    const controller = new AbortController();
    picker.current = controller;
    try {
      const file = await pickBrowserFile(supportFileAccept, controller.signal);
      if (!mounted.current || !file) return;
      const next = [...files, file];
      validateSupportFiles(next);
      setFiles(next);
      setFileError(null);
    } catch (cause) {
      if (mounted.current && !controller.signal.aborted)
        setFileError(cause instanceof SupportSubmissionError ? cause.detail : { key: 'Chưa thể chọn tệp.' });
    }
  }
  async function send() {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError(null);
    try {
      const id = await submission.submit(ticketId ? { ticketId, content, files } : { category, content, files });
      if (!mounted.current || d.getScope() !== d.sessionScope) return;
      setContent('');
      setFiles([]);
      onSent(id);
    } catch (cause) {
      if (mounted.current) setError(cause);
    } finally {
      lock.current = false;
      if (mounted.current) setBusy(false);
    }
  }
  const frozen = busy || submission.saved;
  if (ticketId)
    return (
      <YStack
        flexShrink={0}
        minWidth={0}
        gap={8}
        paddingTop={8}
        borderTopWidth={1}
        borderColor="$operationsBorderThemed"
      >
        {submission.saved && (
          <ToastNotice tone="info" action={{ label: translateUi('Thử tải lại tệp'), onPress: () => void send() }}>
            {translateUi('Nội dung đã được gửi. Thử tải lại các tệp còn thiếu.')}
          </ToastNotice>
        )}
        <OperationError error={error} inline />
        {fileError && <ToastNotice tone="error">{translateMessage(fileError)}</ToastNotice>}
        <MessageComposer
          presentation="compact"
          alignment="flush"
          value={content}
          disabled={frozen}
          empty={!content.trim()}
          accept={supportFileAccept}
          placeholder={translateUi('Nhập nội dung phản hồi…')}
          hint={translateUi('Tối đa 5 tệp · 10 MB/tệp · PNG, JPEG, WebP, PDF')}
          labels={{
            input: translateUi('Phản hồi của bạn'),
            attach: translateUi('Đính kèm ảnh / PDF'),
            send: translateUi('Gửi phản hồi'),
            sending: translateUi('Đang gửi…'),
            remove: (name) => translateUi('Gỡ tệp {0}', name),
          }}
          attachments={files.map((file) => ({ name: file.name, mediaType: file.mediaType }))}
          onChange={setContent}
          onFiles={(selected) => {
            try {
              const next = [...files, ...Array.from(selected ?? []).map(browserFileInput)];
              validateSupportFiles(next);
              setFiles(next);
              setFileError(null);
            } catch (cause) {
              setFileError(cause instanceof SupportSubmissionError ? cause.detail : { key: 'Chưa thể chọn tệp.' });
            }
          }}
          onRemove={(index) => setFiles((previous) => previous.filter((_, i) => i !== index))}
          onSend={() => void send()}
        />
      </YStack>
    );
  return (
    <YStack
      gap={16}
      minWidth={0}
      padding={14}
      borderWidth={1}
      borderColor="$operationsBorderThemed"
      borderRadius={12}
      backgroundColor="$surfaceWhiteThemed"
    >
      {!ticketId && (
        <YStack gap={8}>
          <Text fontSize={13} fontWeight="600">
            {translateUi('Bạn cần hỗ trợ về việc gì?')}
          </Text>
          <SelectField
            appearance="desktop"
            accessibilityLabel={translateUi('Loại yêu cầu')}
            value={category}
            options={categorySchema.options.map((value) => ({
              value,
              label: translateMessage(supportCategoryLabels[value]),
            }))}
            onValueChange={setCategory}
            disabled={frozen}
          />
        </YStack>
      )}
      <YStack gap={8}>
        <Text fontSize={13} fontWeight="600">
          {translateUi(ticketId ? 'Phản hồi của bạn' : 'Nội dung yêu cầu')}
        </Text>
        <MultilineInput
          height={ticketId ? 100 : 144}
          textAlignVertical="top"
          fontSize={14}
          lineHeight={21}
          padding={12}
          borderRadius={12}
          aria-label={translateUi(ticketId ? 'Phản hồi của bạn' : 'Nội dung yêu cầu')}
          placeholder={translateUi(
            ticketId ? 'Nhập nội dung phản hồi…' : 'Mô tả vấn đề bạn đang gặp để chúng tôi hỗ trợ tốt hơn…',
          )}
          value={content}
          onChangeText={setContent}
          disabled={frozen}
        />
      </YStack>
      <YStack gap={8}>
        {files.map((file, i) => (
          <XStack
            key={i}
            gap={8}
            padding={10}
            borderRadius={10}
            backgroundColor="$operationsInfoSurfaceThemed"
            alignItems="center"
          >
            <Text fontSize={12} flex={1} minWidth={0} numberOfLines={1}>
              {file.name}
            </Text>
            <Text fontSize={12} muted>
              {formatUiNumber(file.size / 1024 / 1024, 1)} MB
            </Text>
            <Button
              intent="ghost"
              iconOnly
              disabled={frozen}
              aria-label={translateUi('Gỡ tệp {0}', file.name)}
              onPress={() => setFiles((previous) => previous.filter((_, index) => index !== i))}
            >
              <X size={14} color="$actionTextThemed" />
            </Button>
          </XStack>
        ))}
        <Button
          alignSelf="flex-start"
          intent="outline"
          disabled={frozen || files.length >= 5}
          onPress={() => void addFile()}
        >
          <Plus size={16} color="$actionTextThemed" />
          {translateUi('Đính kèm ảnh / PDF')}
        </Button>
        <Text fontSize={12} lineHeight={18} color="$operationsTextMutedThemed">
          {translateUi('Tối đa 5 tệp · 10 MB/tệp · PNG, JPEG, WebP, PDF')}
        </Text>
        {fileError && <ToastNotice tone="error">{translateMessage(fileError)}</ToastNotice>}
      </YStack>
      {submission.saved && (
        <ToastNotice tone="info">{translateUi('Nội dung đã được gửi. Thử tải lại các tệp còn thiếu.')}</ToastNotice>
      )}
      <OperationError error={error} inline />
      <Button disabled={busy || empty} onPress={() => void send()}>
        <Send size={16} color="$primaryForeground" />
        {translateUi(
          busy ? 'Đang gửi…' : submission.saved ? 'Thử tải lại tệp' : ticketId ? 'Gửi phản hồi' : 'Gửi yêu cầu',
        )}
      </Button>
    </YStack>
  );
}
