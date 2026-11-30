import { StrictMode, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { UIProvider, YStack, Button, FormField, Text } from '../src';
import {
  DesktopPresentation,
  DesktopOverlay,
  DesktopOverlayClose,
  ChoiceField,
  StepperField,
  useDraftChanges,
} from '../src/desktop.web';

function Draft({ onClose }: { onClose: () => void }) {
  const [form, setForm] = useState({ name: '', role: '', count: 2 });
  const [busy, setBusy] = useState(false);
  const dirty = useDraftChanges(form);
  return (
    <DesktopOverlay
      showClose
      title="Tạo thành viên"
      isDirty={dirty}
      closeDisabled={busy}
      onClose={onClose}
      footer={
        <>
          <DesktopOverlayClose intent="outline" onPress={onClose}>
            Hủy
          </DesktopOverlayClose>
          <Button onPress={onClose} disabled={busy}>
            Lưu
          </Button>
        </>
      }
    >
      <FormField
        appearance="comfortable"
        label="Họ và tên"
        initialValue={form.name}
        onChange={(name) => setForm({ ...form, name })}
      />
      <ChoiceField
        label="Vai trò"
        value={form.role}
        onValueChange={(role) => setForm({ ...form, role })}
        options={[
          { value: '', label: 'Chọn vai trò' },
          { value: 'manager', label: 'Quản lý' },
        ]}
      />
      <StepperField
        label="Số lượng"
        min={1}
        max={20}
        hint="Từ 1 đến 20"
        value={form.count}
        onChange={(count) => setForm({ ...form, count })}
      />
      <Button intent="outline" onPress={() => setBusy(!busy)}>
        {busy ? 'Hoàn tất xử lý' : 'Bắt đầu xử lý'}
      </Button>
      <Text data-testid="draft-value">{JSON.stringify(form)}</Text>
    </DesktopOverlay>
  );
}
function Fixture() {
  const [open, setOpen] = useState(false);
  const [closed, setClosed] = useState(0);
  return (
    <YStack padding={24} gap={16}>
      <Button onPress={() => setOpen(true)}>Thêm thành viên</Button>
      <Text data-testid="close-count">{closed}</Text>
      {open && (
        <Draft
          onClose={() => {
            setOpen(false);
            setClosed((n) => n + 1);
          }}
        />
      )}
    </YStack>
  );
}
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <UIProvider theme="light">
      <DesktopPresentation appearance="comfortable">
        <Fixture />
      </DesktopPresentation>
    </UIProvider>
  </StrictMode>,
);
