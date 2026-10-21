import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { UIProvider, InteractionRow, Text, YStack, TaskPreview, FeedItem, Bell } from '../src';
import { CardActionsMenu } from '../src/components/card-actions-menu.web';

function Fixture() {
  const [opened, setOpened] = useState('None');
  return (
    <YStack padding={12} gap={12}>
      <InteractionRow aria-label="Staff row" onPress={() => setOpened('Staff')}>
        <Text>Nguyễn An · Buồng phòng</Text>
      </InteractionRow>
      <TaskPreview
        title="Bổ sung khăn và nước uống cho khách tại phòng 104"
        status="Đang xử lý"
        openLabel="Open task"
        onOpen={() => setOpened('Task')}
        steps={[
          { label: 'Tiếp nhận', reached: true },
          { label: 'Xử lý', reached: true },
          { label: 'Hoàn tất', reached: false },
        ]}
        actions={
          <CardActionsMenu label="Task actions" options={[{ label: 'Edit task', onSelect: () => setOpened('Edit') }]} />
        }
        footer={
          <InteractionRow aria-label="History" onPress={() => setOpened('History')}>
            <Text>Đã chỉnh sửa · Lễ tân</Text>
          </InteractionRow>
        }
      />
      <FeedItem
        title="Yêu cầu mới từ phòng 104"
        description="Khách cần bổ sung khăn tắm và nước uống."
        metadata="Vừa xong"
        icon={<Bell size={20} />}
        unread
        openLabel="Open notification"
        onOpen={() => setOpened('Notification')}
      />
      <TaskPreview title="Thông tin công việc" status="Đã hoàn thành" openLabel="Static task" />
      <Text role="status">{opened}</Text>
    </YStack>
  );
}
createRoot(document.getElementById('root')!).render(
  <UIProvider>
    <Fixture />
  </UIProvider>,
);
