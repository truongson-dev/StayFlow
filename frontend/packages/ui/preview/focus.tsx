import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Button, ContentActionCard, Text, UIProvider, YStack } from '../src';
import { CardActionsMenu } from '../src/components/card-actions-menu.web';
import { MediaViewer } from '../src/components/media-viewer.web';
import { ContentDialog } from '../src/components/option-dialog.web';
import { SelectPopover } from '../src/components/select-popover.web';
import { DesktopOverlay } from '../src/desktop.web';

const IMAGE =
  'data:image/svg+xml;utf8,' +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="64" height="48"><rect width="64" height="48" fill="#888"/></svg>',
  );

/** Every @di/ui web overlay that gives focus back to what opened it, each behind its own trigger. */
function Fixture() {
  const [dialog, setDialog] = useState(false);
  const [overlay, setOverlay] = useState(false);
  const [viewer, setViewer] = useState(false);
  const [choice, setChoice] = useState('a');
  return (
    <YStack padding={16} gap={12}>
      <ContentActionCard appearance="plain" accessibilityLabel="Xem đầy đủ Nước suối" onPress={() => setDialog(true)}>
        <YStack flex={1} minWidth={0} width="100%" alignItems="stretch" data-testid="card-copy">
          <Text fontSize={14} lineHeight={18} fontWeight="500">
            Nước suối
          </Text>
          <Text fontSize={16} lineHeight={20} fontWeight="700">
            12.000 ₫
          </Text>
        </YStack>
      </ContentActionCard>
      <Button intent="link" alignSelf="flex-start" onPress={() => undefined}>
        Xem chi tiết
      </Button>
      <Button onPress={() => setOverlay(true)}>Mở lớp phủ</Button>
      <Button onPress={() => setViewer(true)}>Xem ảnh</Button>
      <SelectPopover
        accessibilityLabel="Chọn mục"
        value={choice}
        onValueChange={setChoice}
        options={[
          { value: 'a', label: 'Mục A' },
          { value: 'b', label: 'Mục B' },
        ]}
      />
      <CardActionsMenu
        label="Tùy chọn"
        options={[
          { label: 'Sửa', onSelect: () => undefined },
          { label: 'Xóa', onSelect: () => undefined },
        ]}
      />
      {dialog && (
        <ContentDialog
          title="Thông tin sản phẩm"
          closeLabel="Đóng"
          closePlacement="header"
          onClose={() => setDialog(false)}
        >
          <Text>Nước suối</Text>
        </ContentDialog>
      )}
      {overlay && (
        <DesktopOverlay showClose title="Lớp phủ" onClose={() => setOverlay(false)}>
          <Text>Nội dung</Text>
        </DesktopOverlay>
      )}
      {viewer && (
        <MediaViewer
          name="Ảnh"
          url={IMAGE}
          kind="image"
          closeLabel="Đóng ảnh"
          downloadLabel="Tải ảnh"
          zoomInLabel="Phóng to"
          zoomOutLabel="Thu nhỏ"
          onClose={() => setViewer(false)}
        />
      )}
    </YStack>
  );
}
createRoot(document.getElementById('root')!).render(
  <UIProvider>
    <Fixture />
  </UIProvider>,
);
