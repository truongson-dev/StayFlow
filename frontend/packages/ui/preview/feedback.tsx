import { StrictMode, useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
  UIProvider,
  Button,
  Clipboard,
  Headphones,
  NavigationTabs,
  Package,
  YStack,
  Text,
  ToastNotice,
  useAppToast,
  type ToastPlacement,
} from '../src';
import { ContentDialog } from '../src/components/option-dialog.web';
import { DesktopOverlay, Pagination, SelectField } from '../src/desktop.web';

function FeedbackFixture() {
  const toast = useAppToast();
  const [open, setOpen] = useState(false);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [failure, setFailure] = useState<{ message: string } | null>(null);
  const [retry, setRetry] = useState(0);
  const [page, setPage] = useState(0);
  const [value, setValue] = useState('0');
  const [tab, setTab] = useState('services');
  return (
    <YStack>
      <YStack padding={24} gap={16}>
        <Button onPress={() => setOpen(true)}>Open drawer</Button>
        <Button onPress={() => setDialogOpen(true)}>Open dialog</Button>
        {dialogOpen && (
          <ContentDialog
            title="Stable dialog"
            closeLabel="Close dialog"
            fixedHeader
            onClose={() => setDialogOpen(false)}
          >
            <YStack height={360} gap={16} data-testid="dialog-content">
              <Button
                onPress={() =>
                  toast.show({
                    message: 'Long feedback '.repeat(20),
                    tone: 'error',
                    action: { label: 'Retry long', onPress: () => setRetry((value) => value + 1) },
                  })
                }
              >
                Long feedback
              </Button>
              <Button
                onPress={() => {
                  for (let i = 0; i < 4; i++) toast.show({ message: `Overlay queue ${i}`, tone: 'error' });
                }}
              >
                Queue overlays
              </Button>
              <Text data-testid="dialog-retry-count">{retry}</Text>
            </YStack>
          </ContentDialog>
        )}
        <Button onPress={() => toast.show({ message: 'Saved', tone: 'success' })}>Save</Button>
        <Pagination page={page} total={70} size={10} onPage={setPage} />
        <Text data-testid="retry-count">{retry}</Text>
        <SelectField
          appearance="popover"
          accessibilityLabel="Choose"
          value={value}
          onValueChange={setValue}
          options={Array.from({ length: 20 }, (_, i) => ({ value: String(i), label: `Option ${i}` }))}
        />
        {open && (
          <DesktopOverlay
            title="Feedback drawer"
            showClose
            onClose={() => {
              setOpen(false);
              setFailure(null);
            }}
            footer={
              <>
                <Button
                  onPress={() => {
                    setOpen(false);
                    setFailure(null);
                  }}
                >
                  Cancel action
                </Button>
                <Button>Confirm action</Button>
              </>
            }
          >
            <Button onPress={() => setFailure({ message: 'First error' })}>Fail first</Button>
            <Button onPress={() => setFailure({ message: 'Second error' })}>Fail second</Button>
            <Button
              onPress={() => {
                for (let i = 0; i < 4; i++) toast.show({ message: `Queued ${i}`, tone: 'info' });
              }}
            >
              Queue
            </Button>
            <Text data-testid="form-content">Form content</Text>
            {failure && (
              <ToastNotice
                eventKey={failure}
                action={{
                  label: 'Retry',
                  onPress: () => {
                    setRetry((count) => count + 1);
                    setFailure({ message: failure.message });
                  },
                }}
              >
                {failure.message}
              </ToastNotice>
            )}
          </DesktopOverlay>
        )}
      </YStack>
      <NavigationTabs
        label="Sections"
        value={tab}
        onValueChange={setTab}
        options={[
          { value: 'services', label: 'Services', icon: Headphones },
          { value: 'shop', label: 'Shop', icon: Package },
          { value: 'requests', label: 'Requests (12)', icon: Clipboard },
        ]}
      />
    </YStack>
  );
}
const placement = new URLSearchParams(window.location.search).get('placement') as ToastPlacement | null;
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <UIProvider toastPlacement={placement ?? 'top-right'}>
      <FeedbackFixture />
    </UIProvider>
  </StrictMode>,
);
