import { ContentDialog, useDialogChoice } from '@di/ui/option-dialog.native';
import { useEffect, useRef, useState } from 'react';
import {
  ToastNotice,
  Button,
  MultilineInput,
  Field,
  MobileChatComposer,
  Stack,
  Text,
  XStack,
  SelectField,
  X,
  ScrollView,
} from '../../../shared/mobile-ui';
import {
  createSupportSubmission,
  validateSupportFiles,
  type SupportDependencies,
} from '@repo/features/manage-support-ticket';
import { categorySchema, supportCategoryLabels, type SupportCategory } from '@repo/entities/support';
import type { FileInput } from '@repo/shared/platform';
import { pickNativeSupportFile } from '../../../shared/platform';
import { useMobileText } from '../../../shared/lib';
export function SupportComposer({
  d,
  ticketId,
  onSent,
  onState,
}: {
  d: SupportDependencies;
  ticketId?: string;
  onSent(id: string): void;
  onState(dirty: boolean, busy: boolean): void;
}) {
  const { t, message, errorText } = useMobileText();
  const [submission] = useState(() => createSupportSubmission(d));
  const [category, setCategory] = useState<SupportCategory>('USAGE');
  const [content, setContent] = useState('');
  // A composer keeps Send locked while there is nothing to send.
  const empty = !content.trim();
  const [files, setFiles] = useState<FileInput[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const lock = useRef(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  useEffect(() => {
    onState(Boolean(content || files.length), busy);
  }, [content, files.length, busy, onState]);
  const frozen = busy || submission.saved;
  async function pick(kind: 'image' | 'pdf') {
    if (lock.current || frozen) return;
    lock.current = true;
    setBusy(true);
    try {
      const file = await pickNativeSupportFile(kind);
      if (!mounted.current || !file || d.getScope() !== d.sessionScope) return;
      const next = [...files, file];
      validateSupportFiles(next);
      setFiles(next);
      setError(null);
    } catch (cause) {
      if (mounted.current) setError(cause);
    } finally {
      lock.current = false;
      if (mounted.current) setBusy(false);
    }
  }
  // The kind picked in the dialog opens its native sheet only after the dialog has closed (iOS drops it otherwise).
  const attachDialog = useDialogChoice<'image' | 'pdf'>((kind) => {
    void pick(kind);
  });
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
      onState(false, false);
      onSent(id);
    } catch (cause) {
      if (mounted.current) setError(cause);
    } finally {
      lock.current = false;
      if (mounted.current) setBusy(false);
    }
  }
  if (ticketId)
    return (
      <MobileChatComposer
        value={content}
        onChangeText={setContent}
        onSend={() => void send()}
        onAttach={() => attachDialog.open()}
        attachDisabled={files.length >= 5}
        disabled={frozen}
        sending={busy}
        empty={!content.trim()}
        placeholder={t('Nhập nội dung phản hồi…')}
        labels={{
          input: t('Phản hồi của bạn'),
          attach: t('Đính kèm ảnh / PDF'),
          send: busy ? t('Đang gửi…') : t('Gửi phản hồi'),
        }}
      >
        {submission.saved && (
          <ToastNotice tone="info" action={{ label: t('Thử tải lại tệp'), onPress: () => void send() }}>
            {t('Nội dung đã được gửi. Thử tải lại các tệp còn thiếu.')}
          </ToastNotice>
        )}
        {Boolean(error) && (
          <ToastNotice tone="error" eventKey={error}>
            {errorText(error)}
          </ToastNotice>
        )}
        {files.length > 0 && (
          <ScrollView horizontal maxHeight={88}>
            <XStack gap={8}>
              {files.map((file, index) => (
                <XStack key={index} alignItems="center" gap={4}>
                  <Stack
                    width={72}
                    height={72}
                    backgroundColor="$subtle"
                    borderRadius={8}
                    padding={8}
                    justifyContent="center"
                  >
                    <Text fontSize={12} numberOfLines={3}>
                      {file.name}
                    </Text>
                  </Stack>
                  <Button
                    intent="ghost"
                    iconOnly
                    icon={X}
                    disabled={frozen}
                    aria-label={t('Gỡ tệp {0}', file.name)}
                    onPress={() => setFiles((previous) => previous.filter((_, i) => i !== index))}
                  />
                </XStack>
              ))}
            </XStack>
          </ScrollView>
        )}
        {files.length > 0 && (
          <Text fontSize={12} color="$muted">
            {t('Tối đa 5 tệp · 10 MB/tệp · PNG, JPEG, WebP, PDF')}
          </Text>
        )}
        <ContentDialog title={t('Đính kèm ảnh / PDF')} {...attachDialog.dialog}>
          <Button onPress={() => attachDialog.choose('image')}>{t('Chọn ảnh')}</Button>
          <Button onPress={() => attachDialog.choose('pdf')}>{t('Chọn PDF')}</Button>
          <Text fontSize={12} color="$muted">
            {t('Tối đa 5 tệp · 10 MB/tệp · PNG, JPEG, WebP, PDF')}
          </Text>
        </ContentDialog>
      </MobileChatComposer>
    );
  return (
    <Stack gap={10}>
      <Field label={t('Loại yêu cầu')}>
        {({ id }) => (
          <SelectField
            id={id}
            appearance="desktop"
            accessibilityLabel={t('Loại yêu cầu')}
            value={category}
            options={categorySchema.options.map((value) => ({ value, label: message(supportCategoryLabels[value]) }))}
            onValueChange={setCategory}
            disabled={frozen}
          />
        )}
      </Field>
      <Field label={t('Nội dung yêu cầu')}>
        {({ id }) => (
          <MultilineInput
            id={id}
            minHeight={140}
            textAlignVertical="top"
            accessibilityLabel={t('Nội dung yêu cầu')}
            placeholder={t('Mô tả vấn đề bạn đang gặp…')}
            value={content}
            onChangeText={setContent}
            disabled={frozen}
          />
        )}
      </Field>
      {files.map((file, index) => (
        <XStack key={index} alignItems="center" gap={8}>
          <Text flex={1} numberOfLines={1}>
            {file.name}
          </Text>
          <Button
            intent="ghost"
            disabled={frozen}
            onPress={() => setFiles((previous) => previous.filter((_, i) => i !== index))}
          >
            {t('Gỡ')}
          </Button>
        </XStack>
      ))}
      <XStack gap={8}>
        <Button intent="outline" disabled={frozen || files.length >= 5} onPress={() => void pick('image')}>
          {t('Thêm ảnh')}
        </Button>
        <Button intent="outline" disabled={frozen || files.length >= 5} onPress={() => void pick('pdf')}>
          {t('Thêm PDF')}
        </Button>
      </XStack>
      <Text fontSize={12} color="$muted">
        {t('Tối đa 5 tệp · 10 MB/tệp · PNG, JPEG, WebP, PDF')}
      </Text>
      {submission.saved && (
        <ToastNotice tone="success">{t('Nội dung đã được gửi. Thử tải lại các tệp còn thiếu.')}</ToastNotice>
      )}
      {Boolean(error) && (
        <ToastNotice tone="error" eventKey={error}>
          {errorText(error)}
        </ToastNotice>
      )}
      <Button alignSelf="flex-end" disabled={busy || empty} onPress={() => void send()}>
        {busy
          ? t('Đang gửi…')
          : submission.saved
            ? t('Thử tải lại tệp')
            : ticketId
              ? t('Gửi phản hồi')
              : t('Gửi yêu cầu')}
      </Button>
    </Stack>
  );
}
