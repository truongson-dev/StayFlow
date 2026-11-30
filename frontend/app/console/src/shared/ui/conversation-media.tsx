import { useEffect, useRef, useState } from 'react';
import { AttachmentTile, Button, Spinner, Text, YStack } from '@di/ui';
import { MediaViewer } from '@di/ui/media-viewer.web';
import { createConsoleImagePreview } from '@/shared/platform';
import { useConsoleText } from '@/shared/i18n';

/** Authenticated media lifecycle only; DiUI owns tiles and the viewer. Offscreen media is not downloaded. */
export function ConversationMedia({
  name,
  mediaType,
  sizeBytes,
  load,
  appearance = 'thumbnail',
}: {
  appearance?: 'conversation' | 'thumbnail';
  name: string;
  mediaType: string;
  sizeBytes: number;
  load: (signal: AbortSignal) => Promise<Blob>;
}) {
  const { t } = useConsoleText();
  const node = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);
  const [url, setUrl] = useState<string>();
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [expanded, setExpanded] = useState(false);
  const kind = mediaType.startsWith('video/') ? 'video' : 'image';
  useEffect(() => {
    const element = node.current;
    if (!element) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry?.isIntersecting) {
          setVisible(true);
          observer.disconnect();
        }
      },
      { rootMargin: '160px' },
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  const shouldLoad = visible && (kind === 'image' || expanded);
  useEffect(() => {
    if (!shouldLoad) return;
    const controller = new AbortController();
    let preview: ReturnType<typeof createConsoleImagePreview> | undefined;
    setUrl(undefined);
    setFailed(false);
    void load(controller.signal)
      .then((blob) => {
        if (controller.signal.aborted) return;
        preview = createConsoleImagePreview(blob);
        setUrl(preview.url);
      })
      .catch(() => {
        if (!controller.signal.aborted) setFailed(true);
      });
    return () => {
      controller.abort();
      preview?.dispose();
    };
  }, [shouldLoad, load, attempt]);
  const detail = `${sizeBytes >= 1048576 ? (sizeBytes / 1048576).toFixed(1) + ' MB' : Math.ceil(sizeBytes / 1024) + ' KB'}`;
  return (
    <div
      ref={node}
      style={{
        display: 'flex',
        flexDirection: 'column',
        width: appearance === 'conversation' ? 420 : 260,
        maxWidth: '100%',
        minWidth: 0,
        gap: 8,
      }}
    >
      <AttachmentTile
        appearance={appearance}
        kind={kind}
        name={name}
        detail={detail}
        thumbnail={kind === 'image' ? url : undefined}
        actionLabel={t(kind === 'video' ? 'Xem video' : 'Xem ảnh')}
        onOpen={() => {
          setVisible(true);
          setExpanded(true);
        }}
      />
      {visible && !url && !failed && (kind === 'image' || expanded) && <Spinner size="small" />}
      {failed && (
        <YStack gap={4}>
          <Text muted fontSize={12}>
            {t('Chưa tải được tệp.')}
          </Text>
          <Button intent="link" onPress={() => setAttempt((value) => value + 1)}>
            {t('Thử lại')}
          </Button>
        </YStack>
      )}
      {expanded && url && (
        <MediaViewer
          name={name}
          url={url}
          kind={kind}
          closeLabel={t('Đóng xem trước')}
          downloadLabel={t('Tải xuống')}
          zoomInLabel={t('Phóng to')}
          zoomOutLabel={t('Thu nhỏ')}
          onClose={() => {
            setExpanded(false);
            if (kind === 'video') setUrl(undefined);
          }}
        />
      )}
    </div>
  );
}
